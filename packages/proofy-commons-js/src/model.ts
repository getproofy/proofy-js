// Podstawowe typy dla Proofy Test Context API

export interface Attribute {
  name: string;
  value: string;
}

export interface Attachment {
  name: string;
  content?: Buffer | string;
  path?: string;
  contentType: string;
  encoding?: BufferEncoding;
}

export enum Severity {
  CRITICAL = 'critical',
  HIGH = 'high',
  MEDIUM = 'medium',
  LOW = 'low',
}

export interface Link {
  url: string;
  name?: string;
  type?: string;
}


