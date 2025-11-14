// Export main proofy API object
export { proofy } from './facade.js';

// Export facade functions (for backward compatibility and direct usage)
export * from './facade.js';

// Export existing types and functionality
export * from './types';
export * from './config';
export * from './httpClient';
export * from './publishers';

// Export new Test Context API types
export type { ProofyTestContext } from './context/types.js';
export type { ContextMessage } from './sdk/types.js';
export type { Attribute, Link, Attachment } from './model.js';
export { Severity } from './model.js';

// Export context management (for framework implementations)
export { setGlobalProofyTestContext, getGlobalProofyTestContext } from './context/context.js';
export { MessageProofyTestContext } from './context/MessageProofyTestContext.js';
export {
  PROOFY_CONTEXT_MESSAGE_CONTENT_TYPE,
  PROOFY_METADATA_CONTENT_TYPE,
} from './sdk/constants.js';

// Try to auto-import playwright-reporter autoconfig if available
// This ensures the context is registered even if proofy-js is imported before the reporter
try {
  // Try to import playwright-reporter autoconfig
  // This will only work if proofy-playwright-reporter is installed
  require('proofy-playwright-reporter/autoconfig');
} catch (e) {
  // playwright-reporter not available or not installed, that's ok
  // Context will be initialized when reporter is imported or via auto-init
}
