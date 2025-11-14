import { noopTestContext } from './NoopProofyTestContext.js';
import type { ProofyTestContext } from './types.js';

const PROOFY_TEST_CONTEXT_KEY = 'proofyTestContext';

export const setGlobalProofyTestContext = (context: ProofyTestContext) => {
  (globalThis as any)[PROOFY_TEST_CONTEXT_KEY] = () => context;
};

const getGlobalProofyTestContextFunction = () => {
  return (globalThis as any)?.[PROOFY_TEST_CONTEXT_KEY] as
    | (() => ProofyTestContext | undefined)
    | undefined;
};

export const getGlobalProofyTestContext = (): ProofyTestContext => {
  const testContextFn = getGlobalProofyTestContextFunction();

  if (testContextFn) {
    const context = testContextFn();
    if (context) {
      return context;
    }
  }

  return noopTestContext;
};
