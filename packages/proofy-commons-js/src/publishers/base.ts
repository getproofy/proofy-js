import type { ProofyConfig, ProofyTestResult } from '../types';
import type { PublisherContext, ProofyPublisher } from './types';

export abstract class BasePublisher implements ProofyPublisher {
  protected readonly ctx: PublisherContext;
  protected readonly config: ProofyConfig;

  constructor(ctx: PublisherContext, config: ProofyConfig) {
    this.ctx = ctx;
    this.config = config;
  }

  // Default no-op; subclasses override when needed
  async onTestBegin(_result: ProofyTestResult): Promise<void> {
    // no-op
  }

  // Default no-op; subclasses override when needed
  async onTestEnd(_result: ProofyTestResult): Promise<void> {
    // no-op
  }

  // Default no-op; subclasses override when needed
  async flush(): Promise<void> {
    // no-op
  }

  protected schedule<T>(task: () => Promise<T>): Promise<T> {
    return this.ctx.schedule(task);
  }

  protected async waitForRunStart(): Promise<string> {
    return await this.ctx.waitForRunStart();
  }

  protected logError(operation: string, err: unknown): void {
    this.ctx.logError(operation, err);
  }

  protected async createInitialResult(
    initial: ProofyTestResult
  ): Promise<{ runId: string; resultId: string }> {
    const runId = await this.waitForRunStart();
    const { resultId } = await this.ctx.client.createTestResult(runId, initial);
    return { runId, resultId };
  }

  protected async updateResult(
    runId: string,
    resultId: string,
    patch: ProofyTestResult
  ): Promise<void> {
    await this.ctx.client.updateTestResult(runId, resultId, patch);
  }

  protected async uploadArtifacts(
    runId: string,
    resultId: string,
    result: ProofyTestResult
  ): Promise<void> {
    await this.ctx.uploadArtifactsForResult(runId, resultId, result);
  }

  protected async sendFinalResult(result: ProofyTestResult): Promise<void> {
    await this.schedule(async () => {
      try {
        const { runId, resultId } = await this.createInitialResult(result);
        await this.uploadArtifacts(runId, resultId, result);
      } catch (err) {
        this.logError('BasePublisher.sendFinalResult', err);
      }
    });
  }
}
