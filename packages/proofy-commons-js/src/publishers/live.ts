import type { ProofyConfig, ProofyTestResult } from '../types';
import { ProofyResultStatus } from '../types';
import type { ProofyPublisher, PublisherContext } from './types';
import { BasePublisher } from './base';

export class LivePublisher extends BasePublisher implements ProofyPublisher {
  private readonly keyToInitPromise: Map<string, Promise<{ runId: string; resultId: string }>> =
    new Map();

  constructor(ctx: PublisherContext, config: ProofyConfig) {
    super(ctx, config);
  }

  async onTestBegin(result: ProofyTestResult): Promise<void> {
    const key = result.id;
    try {
      const initial: ProofyTestResult = {
        ...result,
        status: ProofyResultStatus.IN_PROGRESS,
        attachments: [],
        error: undefined,
        endedAt: undefined,
        durationMs: result.durationMs ?? 0,
      };
      const promise = this.schedule(async () => {
        try {
          return await this.createInitialResult(initial);
        } catch (err) {
          // propagate to allow fallback on end
          throw err;
        }
      });
      this.keyToInitPromise.set(key, promise);
    } catch (_) {
      // swallow to keep reporter resilient; fallback will happen on end
    }
  }

  async onTestEnd(result: ProofyTestResult): Promise<void> {
    const key = result.id;
    const initPromise = this.keyToInitPromise.get(key);
    if (initPromise) {
      this.keyToInitPromise.delete(key);
      try {
        const { runId, resultId } = await initPromise;
        await this.schedule(async () => {
          try {
            await this.updateResult(runId, resultId, result);
            await this.uploadArtifacts(runId, resultId, result);
          } catch (err) {
            this.logError('live.finalizeResult', err);
            // await this.sendFinalResult(result);
          }
        });
        return;
      } catch (_) {
        // fall through to single-shot finalize
      }
    }
    // await this.sendFinalResult(result);
  }

  async flush(): Promise<void> {
    const pending = Array.from(this.keyToInitPromise.values());
    this.keyToInitPromise.clear();
    if (pending.length > 0) {
      await Promise.allSettled(pending);
    }
  }
}
