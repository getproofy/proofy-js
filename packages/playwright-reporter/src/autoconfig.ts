/**
 * Auto-configuration for Proofy Playwright integration.
 *
 * This file automatically registers the Proofy test context class in the global scope,
 * allowing the proofy-js context manager to auto-initialize it when needed.
 *
 * This approach works correctly with Playwright's multi-process architecture where
 * tests run in separate worker processes.
 */
import { setGlobalProofyTestContext } from 'proofy-js';
import { ProofyPlaywrightTestContext } from './testContext.js';

// Try to auto-initialize the context if we're in a Playwright environment
// This ensures the context is ready when tests start running
try {
  // Check if @playwright/test is available (we're in a Playwright worker)
  const playwrightTest = require('@playwright/test');
  const hasTest = !!(playwrightTest.test || playwrightTest.default?.test);

  if (hasTest) {
    setGlobalProofyTestContext(new ProofyPlaywrightTestContext());
  }
} catch (e) {
  // @playwright/test not available, skip initialization
  // The context will be initialized lazily when first accessed
}
