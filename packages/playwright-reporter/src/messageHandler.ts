import type { ContextMessage } from 'proofy-js';
import { PROOFY_CONTEXT_MESSAGE_CONTENT_TYPE } from 'proofy-js';

export function isProofyContextMessage(attachment: { name: string; contentType: string }): boolean {
  return (
    attachment.name === 'proofy-metadata' &&
    attachment.contentType === PROOFY_CONTEXT_MESSAGE_CONTENT_TYPE
  );
}

export function parseProofyContextMessage(body: Buffer | string): ContextMessage {
  const content = typeof body === 'string' ? body : body.toString('utf8');
  return JSON.parse(content) as ContextMessage;
}

export interface TestData {
  attributes?: Array<{ name: string; value: string }>;
  links?: Array<{ url: string; name?: string; type?: string }>;
  severity?: string;
  description?: string;
  attachments?: Array<{
    name: string;
    content?: Buffer;
    path?: string;
    contentType: string;
    timestamp?: number;
  }>;
}

export function processContextMessage(message: ContextMessage, testData: TestData): void {
  switch (message.type) {
    case 'metadata':
      if (message.data.attributes) {
        testData.attributes = testData.attributes || [];
        testData.attributes.push(...message.data.attributes);
      }
      if (message.data.links) {
        testData.links = testData.links || [];
        testData.links.push(...message.data.links);
      }
      if (message.data.severity) {
        testData.severity = message.data.severity;
      }
      if (message.data.description) {
        testData.description = message.data.description;
      }
      break;

    case 'attachment_content':
      testData.attachments = testData.attachments || [];
      testData.attachments.push({
        name: message.data.name,
        content: Buffer.from(message.data.content, message.data.encoding),
        contentType: message.data.contentType,
        timestamp: message.data.timestamp,
      });
      break;

    case 'attachment_path':
      testData.attachments = testData.attachments || [];
      testData.attachments.push({
        name: message.data.name,
        path: message.data.path,
        contentType: message.data.contentType,
        timestamp: message.data.timestamp,
      });
      break;
  }
}
