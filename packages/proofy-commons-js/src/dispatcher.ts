import type { ProofyConfig, ProofyRunBegin, ProofyRunEnd, ProofyTestResult } from './types';
import { ProofyClient } from './httpClient';

export type ProofyDispatcherOptions = {
  framework?: string;
  runName?: string;
};

export class ProofyDispatcher {
  private readonly client: ProofyClient;
  private readonly config: ProofyConfig;
  private readonly options: ProofyDispatcherOptions;
  private runId?: string;
  private inflight: Promise<unknown>[] = [];
  private pendingResults: ProofyTestResult[] = [];
  private readonly maxConcurrency: number;
  private activeCount = 0;
  private queue: Array<() => void> = [];

  constructor(config: ProofyConfig, options: ProofyDispatcherOptions = {}) {
    this.config = config;
    this.client = new ProofyClient(config);
    this.options = options;
    const fromConfig = typeof this.config.concurrency === 'number' && this.config.concurrency > 0
      ? Math.max(1, Math.floor(this.config.concurrency))
      : undefined;
    this.maxConcurrency = fromConfig ?? 8;
  }

  async startRun(partial?: Partial<Omit<ProofyRunBegin, 'startedAt'>> & { startedAt?: string }): Promise<void> {
    const payload: ProofyRunBegin = {
      project: partial?.project ?? this.config.project,
      name: partial?.name ?? this.options.runName ?? `${this.options.framework ?? 'test'} Run`,
      runAttributes: partial?.runAttributes ?? this.config.runAttributes,
      startedAt: partial?.startedAt ?? new Date().toISOString(),
    };
    try {
      const { runId } = await this.client.beginRun(payload);
      this.runId = runId;
      // flush any queued results
      if (this.pendingResults.length > 0) {
        for (const r of this.pendingResults) {
          const p = this.schedule(() =>
            this.client
              .sendTestResult(runId, r)
              .catch(err => this.logError('sendTestResult', err))
          );
          this.inflight.push(p);
        }
        this.pendingResults = [];
      }
    } catch (err) {
      this.logError('beginRun', err);
    }
  }

  sendResult(result: ProofyTestResult): void {
    if (!this.runId) {
      this.pendingResults.push(result);
      return;
    }
    const p = this.schedule(() =>
      this.client
        .sendTestResult(this.runId!, result)
        .catch(err => this.logError('sendTestResult', err))
    );
    this.inflight.push(p);
  }

  async flush(): Promise<void> {
    const pending = this.inflight;
    this.inflight = [];
    if (pending.length === 0) return;
    await Promise.allSettled(pending);
  }

  async endRun(end?: Partial<ProofyRunEnd>): Promise<void> {
    await this.flush();
    if (!this.runId) return;
    const payload: ProofyRunEnd = {
      finishedAt: end?.finishedAt ?? new Date().toISOString(),
    };
    try {
      await this.client.endRun(this.runId, payload);
    } catch (err) {
      this.logError('endRun', err);
    }
  }

  private schedule<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const run = () => {
        this.activeCount++;
        task()
          .then(resolve, reject)
          .finally(() => {
            this.activeCount--;
            const next = this.queue.shift();
            if (next) next();
          });
      };
      if (this.activeCount < this.maxConcurrency) {
        run();
      } else {
        this.queue.push(run);
      }
    });
  }

  private logError(operation: string, err: unknown): void {
    // Intentionally non-throwing to keep reporters bulletproof
    try {
      // eslint-disable-next-line no-console
      console.warn(`[ProofyDispatcher] ${operation} failed`, err);
    } catch (_) {
      // noop
    }
  }
}


