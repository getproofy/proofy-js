import type { ProofyConfig, ProofyTestResult } from '../types';
import type { ProofyPublisher, PublisherContext } from './types';
import { BasePublisher } from './base';

export class BatchPublisher extends BasePublisher implements ProofyPublisher {
  private readonly buffer: ProofyTestResult[] = [];

  constructor(ctx: PublisherContext, config: ProofyConfig) {
    super(ctx, config);
  }

  async onTestBegin(_result: ProofyTestResult): Promise<void> {
    // no-op in batch mode
  }

  async onTestEnd(result: ProofyTestResult): Promise<void> {
    this.buffer.push(result);
    const batchSize = this.getBatchSize();
    if (this.buffer.length >= batchSize) {
      await this.flushChunk();
    }
  }

  async flush(): Promise<void> {
    await this.flushChunk();
  }

  private getBatchSize(): number {
    const envDefault = 10;
    const fromConfig =
      typeof this.config.batchSize === 'number' && this.config.batchSize > 0
        ? Math.max(1, Math.floor(this.config.batchSize))
        : undefined;
    return fromConfig ?? envDefault;
  }

  private async flushChunk(): Promise<void> {
    if (this.buffer.length === 0) return;
    const chunk = this.buffer.splice(0, this.buffer.length);
    await Promise.allSettled(chunk.map((r) => this.sendFinalResult(r)));
  }
}
