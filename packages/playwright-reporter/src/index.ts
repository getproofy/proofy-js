/**
 * Proofy Playwright Reporter
 *
 * The reporter automatically configures itself when used in Playwright tests.
 * Just add it to your playwright.config.ts and use the Proofy API directly.
 */

// Auto-configure when imported
import './autoconfig.js';

export { ProofyPlaywrightReporter as default } from './reporter.js';
export { ProofyPlaywrightReporter } from './reporter.js';
export { ProofyPlaywrightTestContext } from './testContext.js';
export type { ProofyPlaywrightReporterOptions } from './reporter';
