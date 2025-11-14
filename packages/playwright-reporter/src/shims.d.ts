// Node.js global types
declare const process: {
  env: Record<string, string | undefined>;
  stdout?: { write: (data: string) => boolean };
  stderr?: { write: (data: string) => boolean };
  cwd(): string;
};

type BufferEncoding =
  | 'ascii'
  | 'utf8'
  | 'utf-8'
  | 'utf16le'
  | 'ucs2'
  | 'ucs-2'
  | 'base64'
  | 'base64url'
  | 'latin1'
  | 'binary'
  | 'hex';

interface BufferConstructor {
  from(data: Uint8Array | ReadonlyArray<number> | string, encoding?: BufferEncoding): Buffer;
  isBuffer(obj: any): obj is Buffer;
  alloc(size: number, fill?: string | Buffer | number, encoding?: BufferEncoding): Buffer;
}

interface Buffer extends Uint8Array {
  toString(encoding?: BufferEncoding, start?: number, end?: number): string;
}

declare const Buffer: BufferConstructor;

// Node.js modules
declare module 'node:path' {
  export const sep: string;
  export function extname(path: string): string;
  export function basename(path: string, ext?: string): string;
  export function join(...paths: string[]): string;
  export function resolve(...paths: string[]): string;
  export function relative(from: string, to: string): string;
}

declare module 'node:crypto' {
  export function randomBytes(size: number): Buffer;
  export function createHash(algorithm: string): {
    update(data: string | Buffer): any;
    digest(encoding: BufferEncoding): string;
  };
}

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

declare module '@playwright/test' {
  export interface TestInfo {
    attach(
      name: string,
      options: {
        path?: string;
        body?: Buffer | string;
        contentType?: string;
      }
    ): Promise<void>;
  }
  
  export const test: {
    info(): TestInfo;
  };
}
