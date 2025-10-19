import type { FullConfig, Reporter, Suite, TestCase, TestError, TestResult } from '@playwright/test/reporter';

export type ProofyPlaywrightReporterOptions = {
  endpoint?: string;
  apiKey?: string;
  project?: string;
  runAttributes?: Record<string, unknown>;
};

export class ProofyPlaywrightReporter implements Reporter {
  private readonly options: ProofyPlaywrightReporterOptions;

  constructor(options: ProofyPlaywrightReporterOptions = {}) {
    this.options = options;
  }

  onBegin(config: FullConfig, suite: Suite) {
    // Placeholder: initialize run, collect environment, etc.
  }

  onTestBegin(test: TestCase, result: TestResult) {
    // Placeholder: mark test start
  }

  onTestEnd(test: TestCase, result: TestResult) {
    // Placeholder: send result, include attachments if needed
  }

  onError(error: TestError) {
    // Placeholder: global reporter error hook
  }

  onEnd() {
    // Placeholder: finalize
  }
}

