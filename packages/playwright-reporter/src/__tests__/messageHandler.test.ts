import { describe, it, expect, beforeEach } from 'vitest';
import {
  isProofyContextMessage,
  parseProofyContextMessage,
  processContextMessage,
  type TestData,
} from '../messageHandler';
import { PROOFY_CONTEXT_MESSAGE_CONTENT_TYPE } from 'proofy-js';
import type { ContextMessage } from 'proofy-js';

describe('messageHandler', () => {
  describe('isProofyContextMessage', () => {
    it('should return true for valid proofy context message attachment', () => {
      const attachment = {
        name: 'proofy-metadata',
        contentType: PROOFY_CONTEXT_MESSAGE_CONTENT_TYPE,
      };

      expect(isProofyContextMessage(attachment)).toBe(true);
    });

    it('should return false for wrong name', () => {
      const attachment = {
        name: 'other-metadata',
        contentType: PROOFY_CONTEXT_MESSAGE_CONTENT_TYPE,
      };

      expect(isProofyContextMessage(attachment)).toBe(false);
    });

    it('should return false for wrong content type', () => {
      const attachment = {
        name: 'proofy-metadata',
        contentType: 'application/json',
      };

      expect(isProofyContextMessage(attachment)).toBe(false);
    });

    it('should return false when both name and content type are wrong', () => {
      const attachment = {
        name: 'other-metadata',
        contentType: 'application/json',
      };

      expect(isProofyContextMessage(attachment)).toBe(false);
    });
  });

  describe('parseProofyContextMessage', () => {
    it('should parse JSON string to ContextMessage', () => {
      const message: ContextMessage = {
        type: 'metadata',
        data: {
          attributes: [{ name: 'key', value: 'value' }],
        },
      };

      const jsonString = JSON.stringify(message);
      const result = parseProofyContextMessage(jsonString);

      expect(result).toEqual(message);
    });

    it('should parse Buffer to ContextMessage', () => {
      const message: ContextMessage = {
        type: 'metadata',
        data: {
          description: 'Test description',
        },
      };

      const buffer = Buffer.from(JSON.stringify(message), 'utf8');
      const result = parseProofyContextMessage(buffer);

      expect(result).toEqual(message);
    });

    it('should handle attachment_content message type', () => {
      const message: ContextMessage = {
        type: 'attachment_content',
        data: {
          name: 'screenshot.png',
          content: 'base64content',
          encoding: 'base64',
          contentType: 'image/png',
          timestamp: 1234567890,
        },
      };

      const jsonString = JSON.stringify(message);
      const result = parseProofyContextMessage(jsonString);

      expect(result).toEqual(message);
    });

    it('should handle attachment_path message type', () => {
      const message: ContextMessage = {
        type: 'attachment_path',
        data: {
          name: 'trace.zip',
          path: '/tmp/trace.zip',
          contentType: 'application/zip',
          timestamp: 1234567890,
        },
      };

      const jsonString = JSON.stringify(message);
      const result = parseProofyContextMessage(jsonString);

      expect(result).toEqual(message);
    });
  });

  describe('processContextMessage', () => {
    let testData: TestData;

    beforeEach(() => {
      testData = {};
    });

    describe('metadata message type', () => {
      it('should add attributes to testData', () => {
        const message: ContextMessage = {
          type: 'metadata',
          data: {
            attributes: [
              { name: 'browser', value: 'chromium' },
              { name: 'os', value: 'linux' },
            ],
          },
        };

        processContextMessage(message, testData);

        expect(testData.attributes).toEqual([
          { name: 'browser', value: 'chromium' },
          { name: 'os', value: 'linux' },
        ]);
      });

      it('should append attributes to existing ones', () => {
        testData.attributes = [{ name: 'existing', value: 'value' }];

        const message: ContextMessage = {
          type: 'metadata',
          data: {
            attributes: [{ name: 'new', value: 'attr' }],
          },
        };

        processContextMessage(message, testData);

        expect(testData.attributes).toEqual([
          { name: 'existing', value: 'value' },
          { name: 'new', value: 'attr' },
        ]);
      });

      it('should add links to testData', () => {
        const message: ContextMessage = {
          type: 'metadata',
          data: {
            links: [
              { url: 'https://example.com', name: 'Example', type: 'issue' },
            ],
          },
        };

        processContextMessage(message, testData);

        expect(testData.links).toEqual([
          { url: 'https://example.com', name: 'Example', type: 'issue' },
        ]);
      });

      it('should append links to existing ones', () => {
        testData.links = [{ url: 'https://existing.com' }];

        const message: ContextMessage = {
          type: 'metadata',
          data: {
            links: [{ url: 'https://new.com', name: 'New' }],
          },
        };

        processContextMessage(message, testData);

        expect(testData.links).toEqual([
          { url: 'https://existing.com' },
          { url: 'https://new.com', name: 'New' },
        ]);
      });

      it('should set severity', () => {
        const message: ContextMessage = {
          type: 'metadata',
          data: {
            severity: 'HIGH',
          },
        };

        processContextMessage(message, testData);

        expect(testData.severity).toBe('HIGH');
      });

      it('should overwrite existing severity', () => {
        testData.severity = 'LOW';

        const message: ContextMessage = {
          type: 'metadata',
          data: {
            severity: 'CRITICAL',
          },
        };

        processContextMessage(message, testData);

        expect(testData.severity).toBe('CRITICAL');
      });

      it('should set description', () => {
        const message: ContextMessage = {
          type: 'metadata',
          data: {
            description: 'Test description',
          },
        };

        processContextMessage(message, testData);

        expect(testData.description).toBe('Test description');
      });

      it('should overwrite existing description', () => {
        testData.description = 'Old description';

        const message: ContextMessage = {
          type: 'metadata',
          data: {
            description: 'New description',
          },
        };

        processContextMessage(message, testData);

        expect(testData.description).toBe('New description');
      });

      it('should handle message with all metadata fields', () => {
        const message: ContextMessage = {
          type: 'metadata',
          data: {
            attributes: [{ name: 'key', value: 'value' }],
            links: [{ url: 'https://example.com' }],
            severity: 'MEDIUM',
            description: 'Full metadata test',
          },
        };

        processContextMessage(message, testData);

        expect(testData.attributes).toEqual([{ name: 'key', value: 'value' }]);
        expect(testData.links).toEqual([{ url: 'https://example.com' }]);
        expect(testData.severity).toBe('MEDIUM');
        expect(testData.description).toBe('Full metadata test');
      });

      it('should not modify testData when metadata fields are undefined', () => {
        const message: ContextMessage = {
          type: 'metadata',
          data: {},
        };

        processContextMessage(message, testData);

        expect(testData.attributes).toBeUndefined();
        expect(testData.links).toBeUndefined();
        expect(testData.severity).toBeUndefined();
        expect(testData.description).toBeUndefined();
      });
    });

    describe('attachment_content message type', () => {
      it('should add attachment with content to testData', () => {
        const message: ContextMessage = {
          type: 'attachment_content',
          data: {
            name: 'screenshot.png',
            content: Buffer.from('image data').toString('base64'),
            encoding: 'base64',
            contentType: 'image/png',
            timestamp: 1234567890,
          },
        };

        processContextMessage(message, testData);

        expect(testData.attachments).toHaveLength(1);
        expect(testData.attachments![0]).toEqual({
          name: 'screenshot.png',
          content: Buffer.from('image data'),
          contentType: 'image/png',
          timestamp: 1234567890,
        });
      });

      it('should append attachment to existing attachments', () => {
        testData.attachments = [
          {
            name: 'existing.png',
            content: Buffer.from('existing'),
            contentType: 'image/png',
          },
        ];

        const message: ContextMessage = {
          type: 'attachment_content',
          data: {
            name: 'new.png',
            content: Buffer.from('new data').toString('base64'),
            encoding: 'base64',
            contentType: 'image/png',
          },
        };

        processContextMessage(message, testData);

        expect(testData.attachments).toHaveLength(2);
        expect(testData.attachments![1].name).toBe('new.png');
      });

      it('should handle different encodings', () => {
        const message: ContextMessage = {
          type: 'attachment_content',
          data: {
            name: 'file.txt',
            content: Buffer.from('text content', 'utf8').toString('base64'),
            encoding: 'base64',
            contentType: 'text/plain',
          },
        };

        processContextMessage(message, testData);

        expect(testData.attachments![0].content).toEqual(
          Buffer.from('text content', 'utf8')
        );
      });

      it('should handle attachment without timestamp', () => {
        const message: ContextMessage = {
          type: 'attachment_content',
          data: {
            name: 'file.txt',
            content: Buffer.from('content').toString('base64'),
            encoding: 'base64',
            contentType: 'text/plain',
          },
        };

        processContextMessage(message, testData);

        expect(testData.attachments![0].timestamp).toBeUndefined();
      });
    });

    describe('attachment_path message type', () => {
      it('should add attachment with path to testData', () => {
        const message: ContextMessage = {
          type: 'attachment_path',
          data: {
            name: 'trace.zip',
            path: '/tmp/trace.zip',
            contentType: 'application/zip',
            timestamp: 1234567890,
          },
        };

        processContextMessage(message, testData);

        expect(testData.attachments).toHaveLength(1);
        expect(testData.attachments![0]).toEqual({
          name: 'trace.zip',
          path: '/tmp/trace.zip',
          contentType: 'application/zip',
          timestamp: 1234567890,
        });
      });

      it('should append attachment to existing attachments', () => {
        testData.attachments = [
          {
            name: 'existing.zip',
            path: '/tmp/existing.zip',
            contentType: 'application/zip',
          },
        ];

        const message: ContextMessage = {
          type: 'attachment_path',
          data: {
            name: 'new.zip',
            path: '/tmp/new.zip',
            contentType: 'application/zip',
          },
        };

        processContextMessage(message, testData);

        expect(testData.attachments).toHaveLength(2);
        expect(testData.attachments![1].name).toBe('new.zip');
      });

      it('should handle attachment without timestamp', () => {
        const message: ContextMessage = {
          type: 'attachment_path',
          data: {
            name: 'file.txt',
            path: '/tmp/file.txt',
            contentType: 'text/plain',
          },
        };

        processContextMessage(message, testData);

        expect(testData.attachments![0].timestamp).toBeUndefined();
      });
    });
  });
});

