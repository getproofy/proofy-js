import { test } from '@playwright/test';
import {
  MessageProofyTestContext,
  PROOFY_CONTEXT_MESSAGE_CONTENT_TYPE,
  type ContextMessage,
} from 'proofy-js';

export class ProofyPlaywrightTestContext extends MessageProofyTestContext {
  constructor() {
    super();
  }

  async sendMessage(message: ContextMessage): Promise<void> {
    await test.info().attach('proofy-metadata', {
      contentType: PROOFY_CONTEXT_MESSAGE_CONTENT_TYPE,
      body: Buffer.from(JSON.stringify(message), 'utf8'),
    });
  }
}
