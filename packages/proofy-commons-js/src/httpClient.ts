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
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class ProofyClient {
  private readonly config: ProofyConfig;
  private readonly defaultTimeoutMs = 30000;
  private readonly maxRetries = 2;

  constructor(config: ProofyConfig) {
    this.config = config;
  }

  private guessMimeType(filename: string): string {
    const ext = filename.toLowerCase().split('.').pop();
    const mimeMap: Record<string, string> = {
      txt: 'text/plain',
      html: 'text/html',
      htm: 'text/html',
      css: 'text/css',
      js: 'application/javascript',
      json: 'application/json',
      xml: 'application/xml',
      pdf: 'application/pdf',
      zip: 'application/zip',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
      gif: 'image/gif',
      webp: 'image/webp',
      svg: 'image/svg+xml',
      mp4: 'video/mp4',
      webm: 'video/webm',
      mp3: 'audio/mpeg',
      wav: 'audio/wav',
    };
    return ext ? mimeMap[ext] || 'application/octet-stream' : 'application/octet-stream';
  }

  private async request<T>(method: HttpMethod, path: string, body?: unknown): Promise<T> {
    const url = joinUrl(this.config.endpoint, path);
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this.config.token}`,
    };
    const debug = String(process.env.PROOFY_DEBUG || '').toLowerCase();
    const isDebug = debug === '1' || debug === 'true' || debug === 'yes';

    let lastError: unknown;
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      if (isDebug) {
        // eslint-disable-next-line no-console
        console.log(
          '[ProofyClient]',
          'request',
          `attempt ${attempt + 1}/${this.maxRetries + 1}`,
          method,
          url,
          body
        );
      }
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
        const data = isJson
          ? await res.json().catch(() => undefined)
          : await res.text().catch(() => undefined);

        if (!res.ok) {
          if (isRetriableStatus(res.status) && attempt < this.maxRetries) {
            const retryAfter = Number(res.headers.get('retry-after'));
            const baseDelay = Math.min(1000 * 2 ** attempt, 4000);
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
          await sleep(Math.min(1000 * 2 ** attempt, 4000));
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

    if (
      payload.project !== undefined &&
      (!Number.isFinite(projectId) || !Number.isInteger(projectId))
    ) {
      throw new Error('Invalid project: expected integer ID (number or numeric string)');
    }

    const body: Record<string, unknown> = {
      project_id: projectId,
      name: payload.name ?? 'Unnamed Run',
      started_at: payload.startedAt,
    };

    if (payload.runAttributes !== undefined) {
      body.attributes = payload.runAttributes;
    }

    const res = await this.request<{ id: number; started_at: string }>('POST', '/v1/runs', body);
    return { runId: String(res.id) };
  }

  /**
   * Create a test result (POST). Can be used for both complete results and initial IN_PROGRESS results.
   *
   * @param runId - The run ID
   * @param result - Complete or partial test result
   */
  async createTestResult(
    runId: string,
    result: ProofyTestResult | Partial<ProofyTestResult>
  ): Promise<{ resultId: string }> {
    const isTerminal = result.outcome
      ? ['passed', 'failed', 'timedOut', 'interrupted', 'skipped'].includes(result.outcome)
      : false;

    // Determine timestamps
    const computedStartedAt = (() => {
      if (result.startedAt) return result.startedAt;
      if (
        result.endedAt &&
        typeof result.durationMs === 'number' &&
        Number.isFinite(result.durationMs)
      ) {
        const end = Date.parse(result.endedAt);
        if (Number.isFinite(end)) return new Date(end - result.durationMs).toISOString();
      }
      const now = Date.now();
      const startMs =
        typeof result.durationMs === 'number' && Number.isFinite(result.durationMs)
          ? now - result.durationMs
          : now;
      return new Date(startMs).toISOString();
    })();

    const computedEndedAt = (() => {
      // Don't set ended_at if status is IN_PROGRESS or if not terminal
      if (result.status === ProofyResultStatus.IN_PROGRESS || !isTerminal) return undefined;
      if (result.endedAt) return result.endedAt;
      const startMs = Date.parse(computedStartedAt);
      if (
        Number.isFinite(startMs) &&
        typeof result.durationMs === 'number' &&
        Number.isFinite(result.durationMs)
      ) {
        return new Date(startMs + result.durationMs).toISOString();
      }
      return new Date().toISOString();
    })();

    const body: Record<string, unknown> = {
      name: result.title,
      path: result.path,
      test_identifier: result.testIdentifier,
      status: result.status,
      started_at: computedStartedAt,
      ended_at: computedEndedAt,
    };

    // Add attributes object if any metadata is present
    // API expects all values to be strings or JSON strings
    const attributes: Record<string, string> = {};
    if (result.file !== undefined) attributes.file = String(result.file);
    if (result.line !== undefined) attributes.line = String(result.line);
    if (result.column !== undefined) attributes.column = String(result.column);
    if (result.retry !== undefined) attributes.retry = String(result.retry);
    if (result.stdout !== undefined && result.stdout.length > 0) {
      attributes.stdout = JSON.stringify(result.stdout);
    }
    if (result.stderr !== undefined && result.stderr.length > 0) {
      attributes.stderr = JSON.stringify(result.stderr);
    }

    // Process annotations to extract Proofy metadata
    if (result.annotations !== undefined) {
      const annotations = result.annotations;

      // Extract proofyAttributes and flatten them into attributes
      if (Array.isArray(annotations.proofyAttributes)) {
        for (const attr of annotations.proofyAttributes as Array<{ name: string; value: string }>) {
          if (attr.name && attr.value !== undefined) {
            attributes[attr.name] = String(attr.value);
          }
        }
      }

      // Extract severity
      if (annotations.proofySeverity !== undefined) {
        attributes.severity = String(annotations.proofySeverity);
      }

      // Extract description with special prefix
      if (annotations.proofyDescription !== undefined) {
        attributes.__proofy_description = String(annotations.proofyDescription);
      }

      // Extract links as JSON string
      if (annotations.proofyLinks !== undefined) {
        attributes.__proofy_links = JSON.stringify(annotations.proofyLinks);
      }

      // Store remaining annotations (excluding proofy-specific ones)
      const remainingAnnotations: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(annotations)) {
        if (!key.startsWith('proofy')) {
          remainingAnnotations[key] = value;
        }
      }

      if (Object.keys(remainingAnnotations).length > 0) {
        attributes.annotations = JSON.stringify(remainingAnnotations);
      }
    }

    if (result.parameters !== undefined) {
      attributes.parameters = JSON.stringify(result.parameters);
    }

    // Only include attributes if not empty
    if (Object.keys(attributes).length > 0) {
      body.attributes = attributes;
    }

    // Only include duration_ms if we have ended_at (API requirement: duration_ms requires ended_at)
    if (computedEndedAt && typeof result.durationMs === 'number') {
      body.duration_ms = result.durationMs;
    }
    if (result.error?.message !== undefined) {
      body.message = result.error.message;
    }

    const res = await this.request<{ id: number; started_at: string }>(
      'POST',
      `/v1/runs/${encodeURIComponent(runId)}/results`,
      body
    );
    return { resultId: String(res.id) };
  }

  async updateTestResult(
    runId: string,
    resultId: string,
    patch: Partial<ProofyTestResult>
  ): Promise<void> {
    const body: Record<string, unknown> = {};

    if (patch.status !== undefined) {
      body.status = patch.status;
    }

    if (patch.endedAt !== undefined) {
      body.ended_at = patch.endedAt;
    }

    if (typeof patch.durationMs === 'number') {
      body.duration_ms = patch.durationMs;
    }

    if (patch.error?.message !== undefined) {
      body.message = patch.error.message;
    }

    // Add attributes object if any metadata is present
    // API expects all values to be strings or JSON strings
    const attributes: Record<string, string> = {};
    if (patch.file !== undefined) attributes.file = String(patch.file);
    if (patch.line !== undefined) attributes.line = String(patch.line);
    if (patch.column !== undefined) attributes.column = String(patch.column);
    if (patch.retry !== undefined) attributes.retry = String(patch.retry);
    if (patch.stdout !== undefined && patch.stdout.length > 0) {
      attributes.stdout = JSON.stringify(patch.stdout);
    }
    if (patch.stderr !== undefined && patch.stderr.length > 0) {
      attributes.stderr = JSON.stringify(patch.stderr);
    }

    // Process annotations to extract Proofy metadata
    if (patch.annotations !== undefined) {
      const annotations = patch.annotations;

      // Extract proofyAttributes and flatten them into attributes
      if (Array.isArray(annotations.proofyAttributes)) {
        for (const attr of annotations.proofyAttributes as Array<{ name: string; value: string }>) {
          if (attr.name && attr.value !== undefined) {
            attributes[attr.name] = String(attr.value);
          }
        }
      }

      // Extract severity
      if (annotations.proofySeverity !== undefined) {
        attributes.severity = String(annotations.proofySeverity);
      }

      // Extract description with special prefix
      if (annotations.proofyDescription !== undefined) {
        attributes.__proofy_description = String(annotations.proofyDescription);
      }

      // Extract links as JSON string
      if (annotations.proofyLinks !== undefined) {
        attributes.__proofy_links = JSON.stringify(annotations.proofyLinks);
      }

      // Store remaining annotations (excluding proofy-specific ones)
      const remainingAnnotations: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(annotations)) {
        if (!key.startsWith('proofy')) {
          remainingAnnotations[key] = value;
        }
      }

      if (Object.keys(remainingAnnotations).length > 0) {
        attributes.annotations = JSON.stringify(remainingAnnotations);
      }
    }

    if (patch.parameters !== undefined) {
      attributes.parameters = JSON.stringify(patch.parameters);
    }

    // Only include attributes if not empty
    if (Object.keys(attributes).length > 0) {
      body.attributes = attributes;
    }

    await this.request(
      'PATCH',
      `/v1/runs/${encodeURIComponent(runId)}/results/${encodeURIComponent(resultId)}`,
      body
    );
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
    req: {
      filename: string;
      mimeType: string;
      sizeBytes: number;
      hashSha256: string;
      type?: number;
    }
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
    }>(
      'POST',
      `/v1/runs/${encodeURIComponent(runId)}/results/${encodeURIComponent(resultId)}/artifacts/presign`,
      body
    );
    return {
      artifactId: String(res.artifact_id),
      upload: res.upload,
      reservation_expires_at: res.reservation_expires_at,
    };
  }

  async finalizeArtifact(
    runId: string,
    resultId: string,
    artifactId: string
  ): Promise<{ statusCode: number; body: Record<string, unknown> }> {
    try {
      const body = await this.request<Record<string, unknown>>(
        'POST',
        `/v1/runs/${encodeURIComponent(runId)}/results/${encodeURIComponent(resultId)}/artifacts/${encodeURIComponent(artifactId)}/finalize`,
        {}
      );
      return { statusCode: 200, body: body || {} };
    } catch (err) {
      if (err instanceof HttpError) {
        return { statusCode: err.status, body: {} };
      }
      throw err;
    }
  }

  /**
   * Upload data to a presigned URL (typically PUT).
   *
   * For S3 presigned URLs, we MUST NOT include default client headers
   * (Authorization, User-Agent, Accept) as they weren't part of the signature.
   * We create a standalone request without the client's default headers.
   */
  async uploadToPresignedUrl(
    url: string,
    data: Buffer | Uint8Array,
    headers?: Record<string, string>
  ): Promise<void> {
    const debug = String(process.env.PROOFY_DEBUG || '').toLowerCase();
    const isDebug = debug === '1' || debug === 'true' || debug === 'yes';

    if (isDebug) {
      // eslint-disable-next-line no-console
      console.log('[ProofyClient]', 'uploadToPresignedUrl', 'PUT', url, `(${data.length} bytes)`);
    }

    // Use a clean fetch call without any default headers
    const uploadRes = await fetch(url, {
      method: 'PUT',
      headers: headers || {},
      body: data as unknown as BodyInit,
    });

    if (!uploadRes.ok) {
      throw new Error(
        `Failed to upload to presigned URL: ${uploadRes.status} ${uploadRes.statusText}`
      );
    }
  }

  /**
   * Upload an artifact with known metadata: presign, upload, finalize.
   *
   * @param runId - Run ID
   * @param resultId - Result ID
   * @param file - Buffer or file path
   * @param filename - Filename
   * @param mimeType - MIME type
   * @param sizeBytes - File size in bytes
   * @param hashSha256 - SHA-256 hex digest
   * @param type - Artifact type (default: OTHER)
   * @returns Object with artifactId, statusCode, and finalize response
   */
  async uploadArtifactFile(
    runId: string,
    resultId: string,
    options: {
      file: Buffer | string;
      filename: string;
      mimeType: string;
      sizeBytes: number;
      hashSha256: string;
      type?: ProofyArtifactType | number;
    }
  ): Promise<{ artifactId: string; statusCode: number; finalize: Record<string, unknown> }> {
    // Step 1: Presign
    const presignResponse = await this.presignArtifact(runId, resultId, {
      filename: options.filename,
      mimeType: options.mimeType,
      sizeBytes: options.sizeBytes,
      hashSha256: options.hashSha256,
      type: options.type ?? ProofyArtifactType.OTHER,
    });

    const { method, url, headers } = presignResponse.upload;

    if (method !== 'PUT' || !url) {
      throw new Error('Invalid presign response: missing PUT upload URL.');
    }

    // Step 2: Load file data if path provided
    let buffer: Buffer;
    if (typeof options.file === 'string') {
      const fs = await import('fs/promises');
      buffer = await fs.readFile(options.file);
    } else {
      buffer = options.file;
    }

    // Step 3: Upload to presigned URL
    await this.uploadToPresignedUrl(url, buffer, headers);

    // Step 4: Finalize
    const { statusCode, body } = await this.finalizeArtifact(
      runId,
      resultId,
      presignResponse.artifactId
    );

    return {
      artifactId: presignResponse.artifactId,
      statusCode,
      finalize: body,
    };
  }

  /**
   * Upload an artifact by auto-computing size, MIME type, and SHA-256.
   *
   * @param runId - Run ID
   * @param resultId - Result ID
   * @param file - File path, Buffer, or base64 string
   * @param filename - Optional filename (required if file is not a path)
   * @param mimeType - Optional MIME type (auto-detected if omitted)
   * @param type - Artifact type (default: OTHER)
   * @returns Object with artifactId, statusCode, and finalize response
   */
  async uploadArtifact(
    runId: string,
    resultId: string,
    options: {
      file: string | Buffer;
      filename?: string;
      mimeType?: string;
      type?: ProofyArtifactType | number;
    }
  ): Promise<{ artifactId: string; statusCode: number; finalize: Record<string, unknown> }> {
    const crypto = await import('crypto');

    // Determine filename
    let finalFilename: string;
    if (typeof options.file === 'string') {
      const path = await import('path');
      finalFilename = options.filename || path.basename(options.file);
    } else {
      if (!options.filename) {
        throw new Error("'filename' is required when 'file' is not a path");
      }
      finalFilename = options.filename;
    }

    // Guess MIME type if not provided
    const finalMimeType = options.mimeType || this.guessMimeType(finalFilename);

    // Compute size and sha256
    let buffer: Buffer;
    if (typeof options.file === 'string') {
      const fs = await import('fs/promises');
      buffer = await fs.readFile(options.file);
    } else {
      buffer = options.file;
    }

    const hash = crypto
      .createHash('sha256')
      .update(buffer as any)
      .digest('hex');
    const sizeBytes = buffer.length;

    return await this.uploadArtifactFile(runId, resultId, {
      file: buffer,
      filename: finalFilename,
      mimeType: finalMimeType,
      sizeBytes,
      hashSha256: hash,
      type: options.type ?? ProofyArtifactType.OTHER,
    });
  }
}
