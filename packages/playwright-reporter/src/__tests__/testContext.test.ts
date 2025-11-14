import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { ProofyPlaywrightTestContext } from '../testContext';
import { PROOFY_CONTEXT_MESSAGE_CONTENT_TYPE } from 'proofy-js';
import type { ContextMessage } from 'proofy-js';

// Mock @playwright/test
const mockTestInfo = {
  attach: vi.fn().mockResolvedValue(undefined),
};

vi.mock('@playwright/test', () => ({
  test: {
    info: vi.fn(() => mockTestInfo),
  },
}));

describe('ProofyPlaywrightTestContext', () => {
  let context: ProofyPlaywrightTestContext;

  beforeEach(() => {
    vi.clearAllMocks();
    context = new ProofyPlaywrightTestContext();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('sendMessage', () => {
    it('should attach metadata message to test info', async () => {
      const message: ContextMessage = {
        type: 'metadata',
        data: {
          attributes: [{ name: 'key', value: 'value' }],
        },
      };

      await context.sendMessage(message);

      expect(mockTestInfo.attach).toHaveBeenCalledTimes(1);
      expect(mockTestInfo.attach).toHaveBeenCalledWith('proofy-metadata', {
        contentType: PROOFY_CONTEXT_MESSAGE_CONTENT_TYPE,
        body: Buffer.from(JSON.stringify(message), 'utf8'),
      });
    });

    it('should attach attachment_content message to test info', async () => {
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

      await context.sendMessage(message);

      expect(mockTestInfo.attach).toHaveBeenCalledTimes(1);
      expect(mockTestInfo.attach).toHaveBeenCalledWith('proofy-metadata', {
        contentType: PROOFY_CONTEXT_MESSAGE_CONTENT_TYPE,
        body: Buffer.from(JSON.stringify(message), 'utf8'),
      });
    });

    it('should attach attachment_path message to test info', async () => {
      const message: ContextMessage = {
        type: 'attachment_path',
        data: {
          name: 'trace.zip',
          path: '/tmp/trace.zip',
          contentType: 'application/zip',
          timestamp: 1234567890,
        },
      };

      await context.sendMessage(message);

      expect(mockTestInfo.attach).toHaveBeenCalledTimes(1);
      expect(mockTestInfo.attach).toHaveBeenCalledWith('proofy-metadata', {
        contentType: PROOFY_CONTEXT_MESSAGE_CONTENT_TYPE,
        body: Buffer.from(JSON.stringify(message), 'utf8'),
      });
    });

    it('should serialize message to JSON correctly', async () => {
      const message: ContextMessage = {
        type: 'metadata',
        data: {
          description: 'Test description',
          severity: 'HIGH',
        },
      };

      await context.sendMessage(message);

      const callArgs = mockTestInfo.attach.mock.calls[0];
      const body = callArgs[1].body as Buffer;
      const parsed = JSON.parse(body.toString('utf8'));

      expect(parsed).toEqual(message);
    });

    it('should use correct content type', async () => {
      const message: ContextMessage = {
        type: 'metadata',
        data: {},
      };

      await context.sendMessage(message);

      expect(mockTestInfo.attach).toHaveBeenCalledWith(
        'proofy-metadata',
        expect.objectContaining({
          contentType: PROOFY_CONTEXT_MESSAGE_CONTENT_TYPE,
        })
      );
    });

    it('should use correct attachment name', async () => {
      const message: ContextMessage = {
        type: 'metadata',
        data: {},
      };

      await context.sendMessage(message);

      expect(mockTestInfo.attach).toHaveBeenCalledWith(
        'proofy-metadata',
        expect.any(Object)
      );
    });
  });

  describe('inherited methods from MessageProofyTestContext', () => {
    it('should call sendMessage when attribute is called', async () => {
      const sendMessageSpy = vi.spyOn(context, 'sendMessage');

      await context.attribute('browser', 'chromium');

      expect(sendMessageSpy).toHaveBeenCalledWith({
        type: 'metadata',
        data: {
          attributes: [{ name: 'browser', value: 'chromium' }],
        },
      });
    });

    it('should call sendMessage when attributes is called', async () => {
      const sendMessageSpy = vi.spyOn(context, 'sendMessage');

      await context.attributes(
        { name: 'browser', value: 'chromium' },
        { name: 'os', value: 'linux' }
      );

      expect(sendMessageSpy).toHaveBeenCalledWith({
        type: 'metadata',
        data: {
          attributes: [
            { name: 'browser', value: 'chromium' },
            { name: 'os', value: 'linux' },
          ],
        },
      });
    });

    it('should call sendMessage when link is called', async () => {
      const sendMessageSpy = vi.spyOn(context, 'sendMessage');

      await context.link('https://example.com', 'Example', 'issue');

      expect(sendMessageSpy).toHaveBeenCalledWith({
        type: 'metadata',
        data: {
          links: [
            { url: 'https://example.com', name: 'Example', type: 'issue' },
          ],
        },
      });
    });

    it('should call sendMessage when links is called', async () => {
      const sendMessageSpy = vi.spyOn(context, 'sendMessage');

      await context.links(
        { url: 'https://example.com' },
        { url: 'https://test.com', name: 'Test' }
      );

      expect(sendMessageSpy).toHaveBeenCalledWith({
        type: 'metadata',
        data: {
          links: [
            { url: 'https://example.com' },
            { url: 'https://test.com', name: 'Test' },
          ],
        },
      });
    });

    it('should call sendMessage when severity is called', async () => {
      const sendMessageSpy = vi.spyOn(context, 'sendMessage');

      await context.severity('CRITICAL');

      expect(sendMessageSpy).toHaveBeenCalledWith({
        type: 'metadata',
        data: {
          severity: 'CRITICAL',
        },
      });
    });

    it('should call sendMessage when description is called', async () => {
      const sendMessageSpy = vi.spyOn(context, 'sendMessage');

      await context.description('Test description');

      expect(sendMessageSpy).toHaveBeenCalledWith({
        type: 'metadata',
        data: {
          description: 'Test description',
        },
      });
    });

    it('should call sendMessage when attachment is called with Buffer', async () => {
      const sendMessageSpy = vi.spyOn(context, 'sendMessage');
      const content = Buffer.from('image data');

      await context.attachment('screenshot.png', content, 'image/png');

      expect(sendMessageSpy).toHaveBeenCalledWith({
        type: 'attachment_content',
        data: {
          name: 'screenshot.png',
          content: content.toString('base64'),
          encoding: 'base64',
          contentType: 'image/png',
          timestamp: expect.any(Number),
        },
      });
    });

    it('should call sendMessage when attachment is called with string', async () => {
      const sendMessageSpy = vi.spyOn(context, 'sendMessage');

      await context.attachment('file.txt', 'text content', 'text/plain', 'utf8');

      expect(sendMessageSpy).toHaveBeenCalledWith({
        type: 'attachment_content',
        data: {
          name: 'file.txt',
          content: Buffer.from('text content', 'utf8').toString('base64'),
          encoding: 'base64',
          contentType: 'text/plain',
          timestamp: expect.any(Number),
        },
      });
    });

    it('should call sendMessage when attachmentFromPath is called', async () => {
      const sendMessageSpy = vi.spyOn(context, 'sendMessage');

      await context.attachmentFromPath('trace.zip', '/tmp/trace.zip', 'application/zip');

      expect(sendMessageSpy).toHaveBeenCalledWith({
        type: 'attachment_path',
        data: {
          name: 'trace.zip',
          path: '/tmp/trace.zip',
          contentType: 'application/zip',
          timestamp: expect.any(Number),
        },
      });
    });
  });
});

