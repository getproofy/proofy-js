import type { ProofyTestContext } from './types.js';

class NoopProofyTestContext implements ProofyTestContext {
  async attribute(name: string, value: string): Promise<void> {}
  async attributes(...attributes: any[]): Promise<void> {}
  async link(url: string, name?: string, type?: string): Promise<void> {}
  async links(...links: any[]): Promise<void> {}
  async severity(level: any): Promise<void> {}
  async description(text: string): Promise<void> {}
  async customField(name: string, value: any): Promise<void> {}
  async attachment(
    name: string,
    content: any,
    contentType: string,
    encoding?: any
  ): Promise<void> {}
  async attachmentFromPath(name: string, path: string, contentType: string): Promise<void> {}
}

export const noopTestContext = new NoopProofyTestContext();


