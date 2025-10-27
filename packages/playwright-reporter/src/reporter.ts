import type { FullConfig, Reporter, Suite, TestCase, TestError, TestResult } from '@playwright/test/reporter';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { resolveProofyConfig, assertValidConfig, ProofyDispatcher } from 'proofy-commons-js';
import type { ProofyConfig, ProofyTestResult } from 'proofy-commons-js';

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

  // Brief summary: first 5 lines of the error message
  const message = cleanMessage
    ? cleanMessage.split('\n').slice(0, 5).join('\n')
    : undefined;

  // Detailed trace: stack + location info + code snippet
  const traceParts: string[] = [];
  
  if (cleanStack) {
    traceParts.push(cleanStack.trim());
  }
  
  if (location) {
    traceParts.push('');
    traceParts.push(`Location: ${location.file}:${location.line}:${location.column}`);
  }
  
  if (cleanSnippet) {
    traceParts.push('');
    traceParts.push('Code snippet:');
    traceParts.push(cleanSnippet.trim());
  }

  const trace = traceParts.filter(Boolean).join('\n') || undefined;

  return { message, trace };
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
function buildTestPath(test: TestCase, baseDir: string): { relativeFile?: string; pathComponents: string[] } {
  const components: string[] = [];
  let relativeFile: string | undefined;
  
  // Traverse up the parent chain
  let suite = test.parent;
  while (suite) {
    // The file-level suite typically has _type === 'file' and title contains the file path
    // or _requireFile points to the actual file
    if (suite.title) {
      const hasPathSeparators = suite.title.includes('/') || suite.title.includes('\\');
      
      if (hasPathSeparators && !relativeFile) {
        // This is likely the file-level suite - use its title as the file path
        relativeFile = suite.title;
      } else if (suite.parent && !hasPathSeparators) {
        // This is a describe block - add to components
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

  onBegin(config: FullConfig, suite: Suite) {
    const cfgAny = config as unknown as Record<string, unknown> | undefined;
    const discoveredRoot = (cfgAny && (cfgAny as any).config && (cfgAny as any).config.rootDir)
      || (cfgAny && (cfgAny as any).rootDir)
      || (cfgAny && (cfgAny as any).configDir)
      || process.cwd();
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
    this.dispatcher = new ProofyDispatcher(resolved, { framework: 'playwright', runName: 'Playwright Test Run' });
    const p = this.dispatcher.startRun().catch(() => undefined);
    this.inflight.push(p);
  }

  onTestBegin(test: TestCase, result: TestResult) {
    void test;
    void result;
  }

  onTestEnd(test: TestCase, result: TestResult) {
    if (!this.dispatcher) return;
    const outcome = result.status === 'skipped' ? 'skipped' : (result.status === 'timedOut' ? 'timedOut' : (result.status === 'interrupted' ? 'interrupted' : (result.status === 'passed' ? 'passed' : 'failed')));
    const loc = test.location;
    
    // Build the test path by traversing the parent chain
    const { relativeFile, pathComponents } = buildTestPath(test, this.baseDir);
    const pathString = [relativeFile, ...pathComponents].filter(Boolean).join('::');
    const hash = crypto.createHash('sha256').update(pathString).digest('hex');
    const testIdentifier = hash.substring(0, 16);

    console.log('test', test);
    console.log('result', result);
    
    // Playwright provides duration (ms). We may not have exact timestamps; approximate startedAt using duration.
    const endedAt = new Date().toISOString();
    const startedAt = new Date(Date.now() - result.duration).toISOString();
    const payload: ProofyTestResult = {
      id: test.id,
      title: test.title,
      path: pathString,
      testIdentifier: testIdentifier,
      file: relativeFile,
      line: loc?.line,
      column: loc?.column,
      outcome,
      durationMs: result.duration,
      retry: result.retry,
      startedAt,
      endedAt: ['passed', 'failed', 'timedOut', 'interrupted', 'skipped'].includes(outcome) ? endedAt : undefined,
      error: result.error ? formatErrorForServer(result.error, loc) : undefined,
      stdout: (result.stdout || []).map(String),
      stderr: (result.stderr || []).map(String),
      annotations: test.annotations as unknown as Record<string, unknown>,
      parameters: test.project?.metadata as Record<string, unknown>,
      attachments: (result.attachments || [])
        .filter(a => a.name !== 'error-context')
        .map(a => ({ name: a.name, contentType: a.contentType, path: a.path })),
    };
    // sendResult is fire-and-forget; dispatcher handles queuing and errors
    this.dispatcher.sendResult(payload);
  }

  onError(error: TestError) {
    void error;
  }

  onEnd() {
    const timeoutMsEnv = Number(process.env.PROOFY_END_TIMEOUT_MS);
    const timeoutMs = Number.isFinite(timeoutMsEnv) && timeoutMsEnv > 0 ? Math.floor(timeoutMsEnv) : 30000;
    const done = Promise.allSettled(this.inflight).then(async () => {
      if (this.dispatcher) {
        const endPromise = this.dispatcher.endRun({ finishedAt: new Date().toISOString() }).catch(() => undefined);
        const timeoutPromise = new Promise<void>(resolve => setTimeout(resolve, timeoutMs));
        await Promise.race([endPromise, timeoutPromise]);
      }
    });
    this.inflight = [];
    return done;
  }
}

