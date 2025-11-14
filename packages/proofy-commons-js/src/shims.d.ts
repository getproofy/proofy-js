declare const process: { env: Record<string, string | undefined> };

// Buffer and BufferEncoding types for Node.js compatibility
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

// Global require function
declare const require: (id: string) => any;
declare const global: typeof globalThis;

// Node.js modules
declare module 'fs/promises' {
  export function readFile(path: string): Promise<Buffer>;
}

declare module 'crypto' {
  export function randomBytes(size: number): Buffer;
  export function createHash(algorithm: string): {
    update(data: string | Buffer): any;
    digest(encoding: BufferEncoding): string;
  };
}

declare module 'path' {
  export function extname(path: string): string;
  export function basename(path: string, ext?: string): string;
}
