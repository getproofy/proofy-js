import type { ProofyConfig, ProofyRunBegin, ProofyRunEnd, ProofyTestResult } from './types';
import { ProofyArtifactType, ProofyResultStatus, ProofyRunStatus } from './types';

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

class HttpError extends Error {
  readonly status: number;
  readonly url: string;
  readonly responseBody?: unknown;

  constructor(message: string, status: number, url: string, responseBody?: unknown) {
    super(message);
    this.status = status;
    this.url = url;
    this.responseBody = responseBody;
  }
}

function joinUrl(base: string, path: string): string {
  if (!base) return path;
  const b = base.endsWith('/') ? base.slice(0, -1) : base;
  const p = path.startsWith('/') ? path : `/${path}`;
  return `${b}${p}`;
}

function isRetriableStatus(status: number): boolean {
  return status === 408 || status === 429 || (status >= 500 && status < 600);
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export class ProofyClient {
  private readonly config: ProofyConfig;
  private readonly defaultTimeoutMs = 30000;
  private readonly maxRetries = 2;

  constructor(config: ProofyConfig) {
    this.config = config;
  }

  private async request<T>(method: HttpMethod, path: string, body?: unknown): Promise<T> {
    const url = joinUrl(this.config.endpoint, path);
    const headers: Record<string, string> = {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${this.config.token}`,
    };
    const debug = String(process.env.PROOFY_DEBUG || '').toLowerCase();
    const isDebug = debug === '1' || debug === 'true' || debug === 'yes';
    if (isDebug) {
      // eslint-disable-next-line no-console
      console.log('[ProofyClient]', 'request', method, url, body);
    }

    let lastError: unknown;
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.defaultTimeoutMs);
      try {
        const res = await fetch(url, {
          method,
          headers,
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: controller.signal,
        } as RequestInit);
        clearTimeout(timer);

        const contentType = res.headers.get('content-type') || '';
        const isJson = contentType.includes('application/json');
        const data = isJson ? await res.json().catch(() => undefined) : await res.text().catch(() => undefined);

        if (!res.ok) {
          if (isRetriableStatus(res.status) && attempt < this.maxRetries) {
            const retryAfter = Number(res.headers.get('retry-after'));
            const baseDelay = Math.min(1000 * (2 ** attempt), 4000);
            const delay = Number.isFinite(retryAfter) ? retryAfter * 1000 : baseDelay;
            await sleep(delay);
            continue;
          }
          throw new HttpError(`HTTP ${res.status} when calling ${url}`, res.status, url, data);
        }

        return (data as T) ?? (undefined as unknown as T);
      } catch (err) {
        clearTimeout(timer);
        lastError = err;
        // Retry on abort or network errors
        const message = String((err as Error)?.message || err);
        const isAbort = message.includes('AbortError');
        if (attempt < this.maxRetries && (isAbort || err instanceof TypeError)) {
          await sleep(Math.min(1000 * (2 ** attempt), 4000));
          continue;
        }
        throw err;
      }
    }
    // Should not reach here, but TypeScript needs a throw or return
    throw lastError instanceof Error ? lastError : new Error('Unknown HTTP error');
  }

  async beginRun(payload: ProofyRunBegin): Promise<{ runId: string }> {
    // Map commons payload to API fields
    const projectId =
      typeof payload.project === 'number'
        ? payload.project
        : payload.project !== undefined
          ? Number(payload.project)
          : undefined;

    if (payload.project !== undefined && (!Number.isFinite(projectId) || !Number.isInteger(projectId))) {
      throw new Error('Invalid project: expected integer ID (number or numeric string)');
    }

    const body: Record<string, unknown> = {
      project_id: projectId,
      name: payload.name ?? 'Unnamed Run',
      started_at: payload.startedAt,
      attributes: payload.runAttributes,
    };
    const res = await this.request<{ id: number; started_at: string }>('POST', '/v1/runs', body);
    return { runId: String(res.id) };
  }

  async sendTestResult(runId: string, result: ProofyTestResult): Promise<{ resultId: string }> {
    const statusMap: Record<ProofyTestResult['outcome'], ProofyResultStatus> = {
      passed: ProofyResultStatus.PASSED,
      failed: ProofyResultStatus.FAILED,
      skipped: ProofyResultStatus.SKIPPED,
      timedOut: ProofyResultStatus.BROKEN,
      interrupted: ProofyResultStatus.BROKEN,
    };
    const isTerminal = ['passed', 'failed', 'timedOut', 'interrupted', 'skipped'].includes(result.outcome);

    // Determine timestamps
    const computedStartedAt = (() => {
      if (result.startedAt) return result.startedAt;
      if (result.endedAt && Number.isFinite(result.durationMs)) {
        const end = Date.parse(result.endedAt);
        if (Number.isFinite(end)) return new Date(end - result.durationMs).toISOString();
      }
      const now = Date.now();
      const startMs = Number.isFinite(result.durationMs) ? now - result.durationMs : now;
      return new Date(startMs).toISOString();
    })();

    const computedEndedAt = (() => {
      if (!isTerminal) return undefined;
      if (result.endedAt) return result.endedAt;
      const startMs = Date.parse(computedStartedAt);
      if (Number.isFinite(startMs) && Number.isFinite(result.durationMs)) {
        return new Date(startMs + result.durationMs).toISOString();
      }
      return new Date().toISOString();
    })();
    const body: Record<string, unknown> = {
      name: result.title,
      path: result.path,
      test_identifier: result.testIdentifier,
      status: statusMap[result.outcome] ?? ProofyResultStatus.IN_PROGRESS,
      started_at: computedStartedAt,
      ended_at: computedEndedAt,
      duration_ms: typeof result.durationMs === 'number' ? result.durationMs : undefined,
      message: result.error?.message,
      // attributes: {
      //   file: result.file,
      //   line: result.line,
      //   column: result.column,
      //   retry: result.retry,
      //   stdout: result.stdout,
      //   stderr: result.stderr,
      //   annotations: result.annotations,
      //   parameters: result.parameters,
      //   // attachments are not uploaded here; presign/upload/finalize would be separate
      // },
    };
    const res = await this.request<{ id: number; started_at: string; }>('POST', `/v1/runs/${encodeURIComponent(runId)}/results`, body);
    return { resultId: String(res.id) };
  }

  async endRun(runId: string, payload: ProofyRunEnd): Promise<void> {
    const body: Record<string, unknown> = {
      status: ProofyRunStatus.FINISHED,
      ended_at: payload.finishedAt,
    };
    await this.request('PATCH', `/v1/runs/${encodeURIComponent(runId)}`, body);
  }

  async presignArtifact(
    runId: string,
    resultId: string,
    req: { filename: string; mimeType: string; sizeBytes: number; hashSha256: string; type?: number }
  ): Promise<{
    artifactId: string;
    upload: { method: string; url: string; headers: Record<string, string>; expires_at: string };
    reservation_expires_at: string;
  }> {
    const body = {
      filename: req.filename,
      mime_type: req.mimeType,
      size_bytes: req.sizeBytes,
      hash_sha256: req.hashSha256,
      type: req.type ?? ProofyArtifactType.OTHER,
    } as const;
    const res = await this.request<{
      artifact_id: number;
      upload: { method: string; url: string; headers: Record<string, string>; expires_at: string };
      reservation_expires_at: string;
    }>('POST', `/v1/runs/${encodeURIComponent(runId)}/results/${encodeURIComponent(resultId)}/artifacts/presign`, body);
    return { artifactId: String(res.artifact_id), upload: res.upload, reservation_expires_at: res.reservation_expires_at };
  }

  async finalizeArtifact(runId: string, resultId: string, artifactId: string): Promise<void> {
    await this.request('POST', `/v1/runs/${encodeURIComponent(runId)}/results/${encodeURIComponent(resultId)}/artifacts/${encodeURIComponent(artifactId)}/finalize`, {});
  }
}


