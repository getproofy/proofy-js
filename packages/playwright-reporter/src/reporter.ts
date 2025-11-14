import type {
  FullConfig,
  Reporter,
  Suite,
  TestCase,
  TestError,
  TestResult,
} from '@playwright/test/reporter';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import {
  resolveProofyConfig,
  assertValidConfig,
  ProofyResultStatus,
  type ProofyConfig,
  type ProofyTestResult,
} from 'proofy-js';
import { ProofyDispatcher } from 'proofy-js/dispatcher';
import {
  isProofyContextMessage,
  parseProofyContextMessage,
  processContextMessage,
  type TestData,
} from './messageHandler.js';

function stripAnsi(input?: string): string | undefined {
  if (typeof input !== 'string') return input;
  return input.replace(/\x1B\[[0-9;]*m/g, '');
}

/**
 * Formats error information for server transmission.
 * Cleans ANSI codes and splits error into a brief message and detailed trace.
 */
function formatErrorForServer(
  rawError: TestError,
  location?: { file: string; line: number; column: number }
): { message?: string; trace?: string } {
  const cleanMessage = stripAnsi(rawError.message || '');
  const cleanStack = stripAnsi(rawError.stack || '');
  const cleanSnippet = stripAnsi(rawError.snippet || '');

  // Brief summary
  const message = cleanMessage ? cleanMessage : undefined;

  // Detailed trace: stack + location info + code snippet
  const traceParts: string[] = [];

  if (cleanStack) {
    traceParts.push(cleanStack.trim());
  }

  if (cleanSnippet) {
    traceParts.push('');
    traceParts.push('Code snippet:');
    traceParts.push(cleanSnippet.trim());
  }

  if (location) {
    traceParts.push('\n');
    traceParts.push(`Location: ${location.file}:${location.line}:${location.column}`);
  }

  const trace = traceParts.filter(Boolean).join('\n') || undefined;

  return { message, trace };
}

/**
 * Merges multiple errors into a single error object.
 * Only keeps the first error message, but merges all trace parts.
 */
function mergeErrors(
  errors: TestError[],
  location?: { file: string; line: number; column: number }
): { message?: string; trace?: string } {
  if (errors.length === 0) {
    return {};
  }

  if (errors.length === 1) {
    return formatErrorForServer(errors[0], location);
  }

  const traceParts: string[] = [];
  let firstMessage: string | undefined;

  errors.forEach((error, index) => {
    const formatted = formatErrorForServer(error, index === 0 ? location : undefined);

    // Only save the first error message
    if (index === 0 && formatted.message) {
      firstMessage = formatted.message;
    }

    if (formatted.trace) {
      if (index > 0) {
        traceParts.push('\n' + '='.repeat(80));
        traceParts.push(`Error ${index + 1}:`);
        traceParts.push('='.repeat(80) + '\n');
      }
      traceParts.push(formatted.trace);
    }
  });

  return {
    message: firstMessage,
    trace: traceParts.length > 0 ? traceParts.join('\n') : undefined,
  };
}

/**
 * Maps Playwright-style outcome strings to Proofy status enum values.
 */
function outcomeToStatus(outcome: ProofyTestResult['outcome']): ProofyResultStatus {
  const statusMap: Record<ProofyTestResult['outcome'], ProofyResultStatus> = {
    passed: ProofyResultStatus.PASSED,
    failed: ProofyResultStatus.FAILED,
    skipped: ProofyResultStatus.SKIPPED,
    timedOut: ProofyResultStatus.BROKEN,
    interrupted: ProofyResultStatus.BROKEN,
  };
  return statusMap[outcome];
}

/**
 * Builds a path array from the TestCase by traversing its parent chain.
 * Returns: { relativeFile: string | undefined, pathComponents: string[] }
 *
 * The path components include:
 * - Suite titles (from describe blocks)
 * - Test title
 *
 * The relative file path is extracted from the file-level suite or test location.
 */
function buildTestPath(
  test: TestCase,
  baseDir: string
): { relativeFile?: string; pathComponents: string[] } {
  const components: string[] = [];
  let relativeFile: string | undefined;

  // Traverse up the parent chain
  let suite = test.parent;
  while (suite) {
    if (suite.title) {
      const hasPathSeparators = suite.title.includes('/') || suite.title.includes('\\');

      if (hasPathSeparators && !relativeFile) {
        relativeFile = suite.title;
      } else if (suite.parent && !hasPathSeparators) {
        components.unshift(suite.title);
      }
    }
    suite = suite.parent;
  }

  // If we didn't find a file path from suite titles, try the test location
  if (!relativeFile && test.location?.file) {
    relativeFile = path.relative(baseDir, test.location.file).split(path.sep).join('/');
  }

  // Add the test title
  components.push(test.title);

  return { relativeFile, pathComponents: components };
}

/**
 * Builds test identifier and common metadata from test case.
 * This logic is shared between onTestBegin and onTestEnd to ensure consistency.
 */
function buildTestMetadata(test: TestCase, baseDir: string) {
  const loc = test.location;
  const { relativeFile, pathComponents } = buildTestPath(test, baseDir);
  const pathString = [relativeFile, ...pathComponents].filter(Boolean).join('::');
  const hash = crypto.createHash('sha256').update(pathString).digest('hex');
  const testIdentifier = hash.substring(0, 16);

  return {
    testIdentifier,
    pathString,
    relativeFile,
    loc,
  };
}

export type ProofyPlaywrightReporterOptions = {
  endpoint?: string;
  token?: string;
  project?: string;
  runAttributes?: Record<string, unknown>;
};

export class ProofyPlaywrightReporter implements Reporter {
  private readonly options: ProofyPlaywrightReporterOptions;
  private inflight: Promise<unknown>[] = [];
  private dispatcher?: ProofyDispatcher;
  private baseDir: string;

  constructor(options: ProofyPlaywrightReporterOptions = {}) {
    this.options = options;
    this.baseDir = process.cwd();
  }

  onBegin(config: FullConfig, _suite: Suite) {
    const cfgAny = config as Record<string, unknown> | undefined;
    const discoveredRoot =
      (cfgAny && (cfgAny as any).config && (cfgAny as any).config.rootDir) ||
      (cfgAny && (cfgAny as any).rootDir) ||
      (cfgAny && (cfgAny as any).configDir) ||
      process.cwd();
    if (typeof discoveredRoot === 'string' && discoveredRoot) {
      this.baseDir = discoveredRoot;
    }
    const resolved: ProofyConfig = resolveProofyConfig({
      endpoint: this.options.endpoint,
      token: this.options.token,
      project: this.options.project,
      runAttributes: this.options.runAttributes,
    });
    assertValidConfig(resolved);
    this.dispatcher = new ProofyDispatcher(resolved, {
      framework: 'playwright',
      runName: 'Playwright Test Run',
    });
    const p = this.dispatcher.onRunBegin().catch(() => undefined);
    this.inflight.push(p);
  }

  onTestBegin(test: TestCase, result: TestResult) {
    if (!this.dispatcher) return;

    const { testIdentifier, pathString, relativeFile, loc } = buildTestMetadata(test, this.baseDir);

    // Get start time
    const startWallTime = (result as any).startWallTime;
    const startTimeMs =
      typeof startWallTime === 'number'
        ? startWallTime
        : result.startTime instanceof Date
          ? result.startTime.getTime()
          : undefined;
    const startedAt = Number.isFinite(startTimeMs)
      ? new Date(startTimeMs as number).toISOString()
      : new Date().toISOString();

    // Create initial payload - dispatcher will store this in context
    const payload: ProofyTestResult = {
      id: `${test.id}:${result.retry}`,
      title: test.title,
      path: pathString,
      testIdentifier,
      file: relativeFile,
      line: loc?.line,
      column: loc?.column,
      outcome: 'passed', // temporary, will be updated on end
      status: ProofyResultStatus.IN_PROGRESS,
      durationMs: 0,
      retry: result.retry,
      startedAt,
      endedAt: undefined,
      error: undefined,
      stdout: [],
      stderr: [],
      annotations: test.annotations as unknown as Record<string, unknown>,
      parameters: test.project?.metadata as Record<string, unknown>,
      attachments: [],
    };

    void this.dispatcher.onTestBegin(payload).catch(() => undefined);
  }

  async onTestEnd(test: TestCase, result: TestResult) {
    if (!this.dispatcher) return;
    let outcome: ProofyTestResult['outcome'] = result.status;

    const { testIdentifier, pathString, relativeFile, loc } = buildTestMetadata(test, this.baseDir);

    // Process Proofy context messages from attachments
    const testData: TestData = {
      attributes: [],
      links: [],
      attachments: [],
    };

    const debug = String(process.env.PROOFY_DEBUG || '').toLowerCase();
    const isDebug = debug === '1' || debug === 'true' || debug === 'yes';

    if (isDebug) {
      console.log('[Reporter] Processing test:', test.title);
      console.log('[Reporter] Total attachments:', result.attachments?.length || 0);
      result.attachments?.forEach((att, idx) => {
        console.log(`[Reporter] Attachment ${idx}:`, {
          name: att.name,
          contentType: att.contentType,
          isProofyMessage: isProofyContextMessage(att as any),
        });
      });
    }

    if (result.attachments) {
      for (const attachment of result.attachments) {
        if (attachment.contentType && isProofyContextMessage(attachment as any)) {
          try {
            // attachment.body can be a Promise, so we need to await it
            const body = await Promise.resolve(attachment.body);
            if (body) {
              const message = parseProofyContextMessage(body);
              if (isDebug) {
                console.log('[Reporter] Parsed proofy message:', message);
              }
              processContextMessage(message, testData);
            }
          } catch (error) {
            console.error('Failed to process Proofy context message:', error);
          }
        }
      }
    }

    if (isDebug) {
      console.log('[Reporter] Collected testData:', testData);
    }

    // Check for skip/fail annotations
    type Annotation = { type: string; description?: string };
    const skipAnnotation = (test.annotations as Annotation[]).find((a) => a.type === 'skip');
    const failAnnotation = (test.annotations as Annotation[]).find((a) => a.type === 'fail');

    // Build error object by merging all errors from the result
    // Use result.errors array if available, otherwise fallback to result.error
    const resultErrors = (result as any).errors as TestError[] | undefined;
    const errorsToProcess =
      resultErrors && resultErrors.length > 0 ? resultErrors : result.error ? [result.error] : [];

    let error: { message?: string; trace?: string } | undefined =
      errorsToProcess.length > 0 ? mergeErrors(errorsToProcess, loc) : undefined;

    // Handle skip annotation
    if (skipAnnotation && skipAnnotation.description) {
      if (!error) {
        error = { message: skipAnnotation.description };
      } else {
        error.message = skipAnnotation.description + (error.message ? '\n\n' + error.message : '');
      }
    }

    // Handle fail annotation - override outcome to failed
    if (failAnnotation) {
      const originalStatus = result.status;

      // If test was expected to fail but passed, add appropriate error message
      if (originalStatus === 'passed') {
        outcome = 'failed';
        const expectedToFailMessage = 'Expected to fail, but passed.';
        if (!error) {
          error = { message: expectedToFailMessage };
        } else {
          error.message = expectedToFailMessage + (error.message ? '\n\n' + error.message : '');
        }

        // Add fail annotation description if present
        if (failAnnotation.description) {
          error.message = error.message + '\n\nFail annotation: ' + failAnnotation.description;
        }
      } else {
        // Test actually failed as expected, just add the annotation description
        outcome = 'passed';
        if (failAnnotation.description) {
          if (!error) {
            error = { message: failAnnotation.description };
          } else {
            error.message =
              failAnnotation.description + (error.message ? '\n\n' + error.message : '');
          }
        }
      }
    }
    const startWallTime = (result as any).startWallTime;
    const startTimeMs =
      typeof startWallTime === 'number'
        ? startWallTime
        : result.startTime instanceof Date
          ? result.startTime.getTime()
          : undefined;
    const startedAt = Number.isFinite(startTimeMs)
      ? new Date(startTimeMs as number).toISOString()
      : new Date(Date.now() - result.duration).toISOString();
    const hasFinalOutcome = ['passed', 'failed', 'timedOut', 'interrupted', 'skipped'].includes(
      outcome
    );
    const endedAt = hasFinalOutcome
      ? Number.isFinite(startTimeMs)
        ? new Date((startTimeMs as number) + result.duration).toISOString()
        : new Date().toISOString()
      : undefined;
    const payload: ProofyTestResult = {
      id: `${test.id}:${result.retry}`,
      title: test.title,
      path: pathString,
      testIdentifier: testIdentifier,
      file: relativeFile,
      line: loc?.line,
      column: loc?.column,
      outcome,
      status: outcomeToStatus(outcome),
      durationMs: result.duration,
      retry: result.retry,
      startedAt,
      endedAt,
      error,
      stdout: (result.stdout || []).map(String),
      stderr: (result.stderr || []).map(String),
      annotations: {
        ...(test.annotations as unknown as Record<string, unknown>),
        // Add Proofy metadata to annotations
        ...(testData.attributes && testData.attributes.length > 0
          ? { proofyAttributes: testData.attributes }
          : {}),
        ...(testData.links && testData.links.length > 0 ? { proofyLinks: testData.links } : {}),
        ...(testData.severity ? { proofySeverity: testData.severity } : {}),
        ...(testData.description ? { proofyDescription: testData.description } : {}),
      },
      parameters: test.project?.metadata as Record<string, unknown>,
      attachments: [
        // Regular attachments (excluding proofy-metadata and error-context)
        ...(result.attachments || [])
          .filter(
            (a) =>
              a.name !== 'error-context' && !(a.contentType && isProofyContextMessage(a as any))
          )
          .map((a) => ({ name: a.name, contentType: a.contentType, path: a.path })),
        // Proofy test context attachments
        ...(testData.attachments || []).map((a) => ({
          name: a.name,
          contentType: a.contentType,
          path: a.path,
          bodyBase64: a.content ? a.content.toString('base64') : undefined,
        })),
      ],
    };
    void this.dispatcher.onTestEnd(payload).catch(() => undefined);
  }

  onError(error: TestError) {
    void error;
  }

  onEnd() {
    const timeoutMsEnv = Number(process.env.PROOFY_END_TIMEOUT_MS);
    const timeoutMs =
      Number.isFinite(timeoutMsEnv) && timeoutMsEnv > 0 ? Math.floor(timeoutMsEnv) : 30000;
    const done = Promise.allSettled(this.inflight).then(async () => {
      if (this.dispatcher) {
        const endPromise = this.dispatcher
          .onRunEnd({ finishedAt: new Date().toISOString() })
          .catch(() => undefined);
        const timeoutPromise = new Promise<void>((resolve) => setTimeout(resolve, timeoutMs));
        await Promise.race([endPromise, timeoutPromise]);
      }
    });
    this.inflight = [];
    return done;
  }
}
