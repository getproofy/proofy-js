import type { Attribute, Link, Severity } from '../model.js';

// Typy wiadomości test context
type ContextMessageBase<T extends string> = {
  type: T;
};

export type ContextMetadataMessage = ContextMessageBase<'metadata'> & {
  data: {
    attributes?: Attribute[];
    links?: Link[];
    severity?: Severity;
    description?: string;
  };
};

export type ContextAttachmentContentMessage = ContextMessageBase<'attachment_content'> & {
  data: {
    name: string;
    content: string;
    encoding: BufferEncoding;
    contentType: string;
    timestamp?: number;
  };
};

export type ContextAttachmentPathMessage = ContextMessageBase<'attachment_path'> & {
  data: {
    name: string;
    path: string;
    contentType: string;
    timestamp?: number;
  };
};

export type ContextMessage =
  | ContextMetadataMessage
  | ContextAttachmentContentMessage
  | ContextAttachmentPathMessage;


