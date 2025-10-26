declare module '@playwright/test/reporter' {
  export type FullConfig = unknown;
  export type Suite = unknown;
  export type TestError = { message?: string; stack?: string };
  export type TestAttachment = { name: string; contentType?: string; path?: string };
  export type TestResult = {
    status: 'passed' | 'failed' | 'timedOut' | 'skipped' | 'interrupted';
    duration: number;
    retry: number;
    error?: TestError;
    stdout?: Array<string | Buffer>;
    stderr?: Array<string | Buffer>;
    attachments?: TestAttachment[];
    // Some runners provide startTime; not always available, so we compute if missing
    startTime?: Date;
  };
  export type TestCase = {
    id: string;
    title: string;
    location?: { file: string; line: number; column: number };
    project?: { metadata?: Record<string, unknown> };
  };
  export interface Reporter {
    onBegin?(config: FullConfig, suite: Suite): void | Promise<void>;
    onTestBegin?(test: TestCase, result: TestResult): void | Promise<void>;
    onTestEnd?(test: TestCase, result: TestResult): void | Promise<void>;
    onError?(error: TestError): void | Promise<void>;
    onEnd?(): void | Promise<void>;
  }
}


