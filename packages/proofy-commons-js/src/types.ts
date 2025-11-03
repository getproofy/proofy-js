export type ProofyConfig = {
  endpoint: string;
  token: string;
  project?: string | number;
  runAttributes?: Record<string, unknown>;
  mode?: 'live' | 'lazy' | 'batch';
  concurrency?: number;
  batchSize?: number;
};

export type ProofyTestAttachment = {
  name: string;
  contentType?: string;
  path?: string;
  bodyBase64?: string;
};

export type ProofyTestResult = {
  id: string;
  title: string;
  path: string;
  testIdentifier: string; // Stable unique identifier for the test (should not change between runs)
  file?: string;
  line?: number;
  column?: number;
  outcome: 'passed' | 'failed' | 'skipped' | 'timedOut' | 'interrupted';
  status: ProofyResultStatus; // Numeric status for Proofy API
  durationMs: number;
  retry: number;
  startedAt?: string;
  endedAt?: string;
  error?: {
    message?: string;
    trace?: string;
  };
  stdout?: string[];
  stderr?: string[];
  annotations?: Record<string, unknown>;
  parameters?: Record<string, unknown>;
  attachments?: ProofyTestAttachment[];
};

export type ProofyRunBegin = {
  project?: string | number;
  name?: string;
  runAttributes?: Record<string, unknown>;
  startedAt: string;
};

export type ProofyRunEnd = {
  finishedAt: string;
};

// Enums for Proofy platform types
export enum ProofyResultStatus {
  PASSED = 1,
  FAILED = 2,
  BROKEN = 3,
  SKIPPED = 4,
  IN_PROGRESS = 5,
}

export enum ProofyRunStatus {
  STARTED = 1,
  FINISHED = 2,
  ABORTED = 3,
  TIMEOUT = 4,
}

export enum ProofyArtifactType {
  TRACE = 1,
  SCREENSHOT = 2,
  LOG = 3,
  VIDEO = 4,
  ATTACHMENT = 5,
  OTHER = 6,
}
