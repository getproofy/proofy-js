import type { ProofyConfig, ProofyTestResult } from '../types';
import type { ProofyClient } from '../httpClient';

export interface ProofyPublisher {
  onTestBegin(result: ProofyTestResult): Promise<void>;
  onTestEnd(result: ProofyTestResult): Promise<void>;
  flush(): Promise<void>;
}

export type PublisherContext = {
  client: ProofyClient;
  config: ProofyConfig;
  schedule<T>(task: () => Promise<T>): Promise<T>;
  getRunId(): string | undefined;
  waitForRunStart(): Promise<string>;
  uploadArtifactsForResult(
    runId: string,
    resultId: string,
    result: ProofyTestResult
  ): Promise<void>;
  logError(operation: string, err: unknown): void;
};
