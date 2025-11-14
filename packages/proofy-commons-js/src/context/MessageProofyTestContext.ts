import type { Attribute, Link, Severity } from '../model.js';
import type { ContextMessage } from '../sdk/types.js';
import type { ProofyTestContext } from './types.js';

export abstract class MessageProofyTestContext implements ProofyTestContext {
  async attribute(name: string, value: string) {
    await this.sendMessage({
      type: 'metadata',
      data: {
        attributes: [{ name, value }],
      },
    });
  }

  async attributes(...attributes: Attribute[]) {
    await this.sendMessage({
      type: 'metadata',
      data: {
        attributes,
      },
    });
  }

  async link(url: string, name?: string, type?: string) {
    await this.sendMessage({
      type: 'metadata',
      data: {
        links: [{ url, name, type }],
      },
    });
  }

  async links(...links: Link[]) {
    await this.sendMessage({
      type: 'metadata',
      data: {
        links,
      },
    });
  }

  async severity(level: Severity) {
    await this.sendMessage({
      type: 'metadata',
      data: {
        severity: level,
      },
    });
  }

  async description(text: string) {
    await this.sendMessage({
      type: 'metadata',
      data: {
        description: text,
      },
    });
  }

  async attachment(
    name: string,
    content: Buffer | string,
    contentType: string,
    encoding: BufferEncoding = 'utf8'
  ) {
    const bufferContent = typeof content === 'string' ? Buffer.from(content, encoding) : content;

    await this.sendMessage({
      type: 'attachment_content',
      data: {
        name,
        content: bufferContent.toString('base64'),
        encoding: 'base64',
        contentType,
        timestamp: Date.now(),
      },
    });
  }

  async attachmentFromPath(name: string, path: string, contentType: string) {
    await this.sendMessage({
      type: 'attachment_path',
      data: {
        name,
        path,
        contentType,
        timestamp: Date.now(),
      },
    });
  }

  abstract sendMessage(message: ContextMessage): Promise<void>;
}


