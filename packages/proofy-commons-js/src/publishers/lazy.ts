import type { ProofyConfig, ProofyTestResult } from '../types';
import type { ProofyPublisher, PublisherContext } from './types';
import { BasePublisher } from './base';

export class LazyPublisher extends BasePublisher implements ProofyPublisher {
  private readonly results: ProofyTestResult[] = [];

  constructor(ctx: PublisherContext, config: ProofyConfig) {
    super(ctx, config);
  }

  async onTestBegin(_result: ProofyTestResult): Promise<void> {
    // no-op in lazy mode
  }

  async onTestEnd(result: ProofyTestResult): Promise<void> {
    this.results.push(result);
  }

  async flush(): Promise<void> {
    if (this.results.length === 0) return;
    const toSend = this.results.splice(0, this.results.length);
    await Promise.allSettled(toSend.map((r) => this.sendFinalResult(r)));
  }
}
