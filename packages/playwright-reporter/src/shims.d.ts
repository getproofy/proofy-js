declare module '@playwright/test/reporter' {
  export type FullConfig = unknown;
  export type Suite = {
    title: string;
    parent?: Suite;
    location?: { file: string; line: number; column: number };
  };
  export type TestError = { 
    message?: string; 
    stack?: string; 
    snippet?: string;
    location?: { file: string; column: number; line: number };
  };
  export type TestAttachment = { 
    name: string; 
    contentType?: string; 
    path?: string; 
    body?: Buffer;
  };
  export type TestStep = {
    title: string;
    titlePath?: () => string[];
    parent?: unknown;
    category: string;
    startTime: Date;
    duration: number;
    steps: TestStep[];
    attachments: TestAttachment[];
    annotations: unknown[];
    location?: { file: string; column: number; line: number };
    error?: TestError;
  };
  export type TestResult = {
    status: 'passed' | 'failed' | 'timedOut' | 'skipped' | 'interrupted';
    duration: number;
    retry: number;
    parallelIndex: number;
    workerIndex: number;
    error?: TestError;
    errors: TestError[];
    stdout?: Array<string | Buffer>;
    stderr?: Array<string | Buffer>;
    attachments?: TestAttachment[];
    steps: TestStep[];
    annotations: unknown[];
    // Some runners provide startTime; not always available, so we compute if missing
    startTime?: Date;
  };
  export type TestCase = {
    id: string;
    title: string;
    location?: { file: string; line: number; column: number };
    project?: { metadata?: Record<string, unknown> };
    parent?: Suite;
    results: TestResult[];
    type: 'test';
    expectedStatus: 'passed' | 'failed' | 'timedOut' | 'skipped' | 'interrupted';
    timeout: number;
    annotations: unknown[];
    retries: number;
    repeatEachIndex: number;
  };
  export interface Reporter {
    onBegin?(config: FullConfig, suite: Suite): void | Promise<void>;
    onTestBegin?(test: TestCase, result: TestResult): void | Promise<void>;
    onTestEnd?(test: TestCase, result: TestResult): void | Promise<void>;
    onError?(error: TestError): void | Promise<void>;
    onEnd?(): void | Promise<void>;
  }
}


