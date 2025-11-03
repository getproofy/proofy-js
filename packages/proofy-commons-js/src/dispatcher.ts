import type { ProofyConfig, ProofyRunBegin, ProofyRunEnd, ProofyTestResult } from './types';
import { ProofyClient } from './httpClient';
import { ProofyArtifactType } from './types';
import type { ProofyPublisher, PublisherContext } from './publishers/types';
import { createPublisher } from './publishers';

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
  private readonly maxConcurrency: number;
  private activeCount = 0;
  private queue: Array<() => void> = [];
  private publisher?: ProofyPublisher;
  private runStartedResolve?: (runId: string) => void;
  private runStartedReject?: (error: unknown) => void;
  private runStartedPromise: Promise<string>;
  private testResultsContext: Map<string, ProofyTestResult> = new Map();

  constructor(config: ProofyConfig, options: ProofyDispatcherOptions = {}) {
    this.config = config;
    this.client = new ProofyClient(config);
    this.options = options;
    const fromConfig =
      typeof this.config.concurrency === 'number' && this.config.concurrency > 0
        ? Math.max(1, Math.floor(this.config.concurrency))
        : undefined;
    this.maxConcurrency = fromConfig ?? 8;
    this.runStartedPromise = new Promise<string>((resolve, reject) => {
      this.runStartedResolve = resolve;
      this.runStartedReject = reject;
    });
    // Initialize default publisher based on config.mode
    try {
      this.publisher = createPublisher(
        (this.config.mode ?? 'live') as NonNullable<ProofyConfig['mode']>,
        this.createPublisherContext(),
        this.config
      );
    } catch (err) {
      // keep resilient; publisher can be provided later via setPublisher
      this.logError('createPublisher', err);
    }
  }

  async startRun(
    partial?: Partial<Omit<ProofyRunBegin, 'startedAt'>> & { startedAt?: string }
  ): Promise<void> {
    const payload: ProofyRunBegin = {
      project: partial?.project ?? this.config.project,
      name: partial?.name ?? this.options.runName ?? `${this.options.framework ?? 'test'} Run`,
      runAttributes: partial?.runAttributes ?? this.config.runAttributes,
      startedAt: partial?.startedAt ?? new Date().toISOString(),
    };
    try {
      const { runId } = await this.client.beginRun(payload);
      this.runId = runId;
      try {
        this.runStartedResolve?.(runId);
      } catch (_) {
        /* noop */
      }
    } catch (err) {
      this.logError('beginRun', err);
      try {
        this.runStartedReject?.(err);
      } catch (_) {
        /* noop */
      }
    }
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

  // Event-style API: dispatcher delegates to a configured publisher
  async onRunBegin(
    partial?: Partial<Omit<ProofyRunBegin, 'startedAt'>> & { startedAt?: string }
  ): Promise<void> {
    this.testResultsContext.clear();
    await this.startRun(partial);
  }

  async onTestBegin(result: ProofyTestResult): Promise<void> {
    // Store initial result in context
    this.testResultsContext.set(result.id, result);

    // Notify publisher
    if (this.publisher) {
      await this.publisher.onTestBegin(result);
    }
  }

  async onTestEnd(result: ProofyTestResult): Promise<void> {
    // Get initial result from context and merge with final data
    const initialResult = this.testResultsContext.get(result.id);
    this.testResultsContext.delete(result.id);

    // Merge: start with initial result (if exists), then override with final result
    const finalResult: ProofyTestResult = initialResult ? { ...initialResult, ...result } : result;

    // Notify publisher with merged result
    if (this.publisher) {
      await this.publisher.onTestEnd(finalResult);
    }
  }

  async onRunEnd(end?: Partial<ProofyRunEnd>): Promise<void> {
    if (this.publisher) {
      try {
        await this.publisher.flush();
      } catch (err) {
        this.logError('publisher.flush', err);
      }
    }
    await this.endRun(end);
    this.testResultsContext.clear();
  }

  setPublisher(publisher: ProofyPublisher): void {
    this.publisher = publisher;
  }

  createPublisherContext(): PublisherContext {
    return {
      client: this.client,
      config: this.config,
      schedule: <T>(task: () => Promise<T>): Promise<T> => {
        const scheduled = this.schedule(task);
        // Track promise for cleanup - intentionally not awaited
        const tracked = scheduled.finally(() => {
          const idx = this.inflight.indexOf(tracked);
          // eslint-disable-next-line @typescript-eslint/no-floating-promises
          if (idx !== -1) this.inflight.splice(idx, 1);
        });
        this.inflight.push(tracked);
        return scheduled;
      },
      getRunId: () => this.runId,
      waitForRunStart: () => this.runStartedPromise,
      uploadArtifactsForResult: async (
        runId: string,
        resultId: string,
        result: ProofyTestResult
      ): Promise<void> => {
        await this.uploadArtifactsForResultInternal(runId, resultId, result);
      },
      logError: (op: string, err: unknown) => this.logError(op, err),
    };
  }

  private async uploadArtifactsForResultInternal(
    runId: string,
    resultId: string,
    result: ProofyTestResult
  ): Promise<void> {
    // Upload error stack trace as tracing artifact if present
    if (result.error?.trace) {
      try {
        const traceBuffer = Buffer.from(result.error.trace, 'utf-8');
        await this.client.uploadArtifact(runId, resultId, {
          file: traceBuffer,
          filename: 'trace.txt',
          mimeType: 'text/plain',
          type: ProofyArtifactType.TRACE,
        });
      } catch (err) {
        this.logError('uploadArtifact(trace.txt)', err);
      }
    }

    // Upload attachments if present
    if (result.attachments && result.attachments.length > 0) {
      for (const attachment of result.attachments) {
        try {
          let file: string | Buffer;
          if (attachment.path) {
            file = attachment.path;
          } else if (attachment.bodyBase64) {
            file = Buffer.from(attachment.bodyBase64, 'base64');
          } else {
            throw new Error('Attachment must have either path or bodyBase64');
          }

          await this.client.uploadArtifact(runId, resultId, {
            file,
            filename: attachment.name,
            mimeType: attachment.contentType,
            type: ProofyArtifactType.ATTACHMENT,
          });
        } catch (err) {
          this.logError(`uploadArtifact(${attachment.name})`, err);
        }
      }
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
