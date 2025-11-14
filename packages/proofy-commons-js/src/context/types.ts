import type { Attribute, Attachment, Link, Severity } from '../model.js';

export interface ProofyTestContext {
  // Attributes
  attribute(name: string, value: string): PromiseLike<void>;
  attributes(...attributes: Attribute[]): PromiseLike<void>;

  // Links
  link(url: string, name?: string, type?: string): PromiseLike<void>;
  links(...links: Link[]): PromiseLike<void>;

  // Severity
  severity(level: Severity): PromiseLike<void>;

  // Description
  description(text: string): PromiseLike<void>;

  // Custom fields
  customField(name: string, value: any): PromiseLike<void>;

  // Attachments
  attachment(
    name: string,
    content: Buffer | string,
    contentType: string,
    encoding?: BufferEncoding
  ): PromiseLike<void>;
  attachmentFromPath(name: string, path: string, contentType: string): PromiseLike<void>;
}


