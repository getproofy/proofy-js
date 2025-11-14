import type { Attribute, Link, Severity, Attachment as AttachmentModel } from './model.js';
import { getGlobalProofyTestContext } from './context/context.js';
import type { ProofyTestContext } from './context/types.js';

const callProofyMethod = <
  T extends keyof ProofyTestContext,
  S extends Parameters<ProofyTestContext[T]>,
  R extends ReturnType<ProofyTestContext[T]>,
>(
  method: T,
  ...args: S
): R => {
  const context = getGlobalProofyTestContext();
  // @ts-expect-error - context is a ProofyTestContext
  return context[method](...args);
};

/**
 * Helper type for attachment options
 */
export interface AttachmentOptions {
  path?: string;
  content?: Buffer | string;
  contentType?: string;
  encoding?: BufferEncoding;
}

/**
 * Main proofy API object with all test context methods
 */
export const proofy = {
  /**
   * Add a single attribute to the test
   */
  attribute(name: string, value: string): PromiseLike<void> {
    return callProofyMethod('attribute', name, value);
  },

  /**
   * Add multiple attributes to the test
   * Supports two formats:
   * 1. Object notation: attributes({ key1: 'value1', key2: 'value2' })
   * 2. Multiple arguments: attributes('key', 'value') or attributes({ name: 'key', value: 'value' }, ...)
   */
  attributes(
    nameOrAttributesOrObject: string | Attribute | Record<string, string>,
    value?: string
  ): PromiseLike<void> {
    // If first arg is string and second is string, treat as single attribute
    if (typeof nameOrAttributesOrObject === 'string' && typeof value === 'string') {
      return callProofyMethod('attribute', nameOrAttributesOrObject, value);
    }

    // If first arg is a plain object (not an Attribute), convert to attributes
    if (
      typeof nameOrAttributesOrObject === 'object' &&
      nameOrAttributesOrObject !== null &&
      !('name' in nameOrAttributesOrObject && 'value' in nameOrAttributesOrObject)
    ) {
      const attrs: Attribute[] = Object.entries(nameOrAttributesOrObject).map(([name, value]) => ({
        name,
        value: String(value),
      }));
      return callProofyMethod('attributes', ...attrs);
    }

    // Otherwise treat as Attribute object(s)
    return callProofyMethod('attributes', nameOrAttributesOrObject as Attribute);
  },

  /**
   * Add a single link to the test
   */
  link(url: string, name?: string, type?: string): PromiseLike<void> {
    return callProofyMethod('link', url, name, type);
  },

  /**
   * Add multiple links to the test
   */
  links(...linksList: Link[]): PromiseLike<void> {
    return callProofyMethod('links', ...linksList);
  },

  /**
   * Set test severity level
   */
  severity(level: Severity | string): PromiseLike<void> {
    return callProofyMethod('severity', level as Severity);
  },

  /**
   * Set test description
   */
  description(text: string): PromiseLike<void> {
    return callProofyMethod('description', text);
  },

  /**
   * Add a custom field to the test
   */
  customField(name: string, value: any): PromiseLike<void> {
    return callProofyMethod('customField', name, value);
  },

  /**
   * Add an attachment to the test
   * Supports two formats:
   * 1. attachment('name', { path: '...' })
   * 2. attachment('name', buffer, 'contentType')
   */
  attachment(
    name: string,
    contentOrOptions: Buffer | string | AttachmentOptions,
    contentType?: string,
    encoding?: BufferEncoding
  ): PromiseLike<void> {
    // If second arg is an object with path or content properties, treat as options
    if (
      typeof contentOrOptions === 'object' &&
      contentOrOptions !== null &&
      !Buffer.isBuffer(contentOrOptions) &&
      ('path' in contentOrOptions || 'content' in contentOrOptions)
    ) {
      const options = contentOrOptions;

      if (options.path) {
        return callProofyMethod(
          'attachmentFromPath',
          name,
          options.path,
          options.contentType || 'application/octet-stream'
        );
      }

      if (options.content) {
        return callProofyMethod(
          'attachment',
          name,
          options.content,
          options.contentType || 'application/octet-stream',
          options.encoding
        );
      }

      throw new Error('Attachment options must include either path or content');
    }

    // Otherwise treat as direct content
    return callProofyMethod(
      'attachment',
      name,
      contentOrOptions as Buffer | string,
      contentType || 'application/octet-stream',
      encoding
    );
  },

  /**
   * Add an attachment from a file path
   */
  attachmentPath(name: string, path: string, contentType?: string): PromiseLike<void> {
    return callProofyMethod(
      'attachmentFromPath',
      name,
      path,
      contentType || 'application/octet-stream'
    );
  },
} as const;

export { Severity } from './model.js';
