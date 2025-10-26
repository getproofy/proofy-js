import type { FullConfig, Reporter, Suite, TestCase, TestError, TestResult } from '@playwright/test/reporter';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { resolveProofyConfig, assertValidConfig, ProofyDispatcher } from 'proofy-commons-js';
import type { ProofyConfig, ProofyTestResult } from 'proofy-commons-js';

function stripAnsi(input?: string): string | undefined {
  if (typeof input !== 'string') return input;
  return input.replace(/\x1B\[[0-9;]*m/g, '');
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
    const absoluteFile = loc?.file;
    const relativeFile = absoluteFile ? path.relative(this.baseDir, absoluteFile).split(path.sep).join('/') : undefined;
    
    // Create path string from file and title (used for both path and test identifier)
    const pathString = [relativeFile, test.title].filter(Boolean).join('::');
    
    // Create a stable test identifier that won't change between runs
    // Format: SHA256 hash of {relative_file_path}::{test_title}, truncated to 16 characters
    // Note: Playwright's test.id changes if file name, test title, or project name changes
    // We use file path + test title, hash it with SHA256, and truncate to match Python implementation
    const hash = crypto.createHash('sha256').update(pathString).digest('hex');
    const testIdentifier = hash.substring(0, 16);
    
    // Playwright provides duration (ms). We may not have exact timestamps; approximate startedAt using duration.
    const endedAt = new Date().toISOString();
    const startedAt = new Date(Date.now() - result.duration).toISOString();
    const payload: ProofyTestResult = {
      id: test.id,
      title: test.title,
      path: pathString,
      testIdentifier,
      file: relativeFile,
      line: loc?.line,
      column: loc?.column,
      outcome,
      durationMs: result.duration,
      retry: result.retry,
      startedAt,
      endedAt: ['passed', 'failed', 'timedOut', 'interrupted', 'skipped'].includes(outcome) ? endedAt : undefined,
      error: result.error ? { message: stripAnsi(result.error.message), stack: result.error.stack } : undefined,
      stdout: (result.stdout || []).map(String),
      stderr: (result.stderr || []).map(String),
      annotations: undefined,
      parameters: test.project?.metadata as Record<string, unknown> | undefined,
      attachments: (result.attachments || []).map(a => ({ name: a.name, contentType: a.contentType, path: a.path })),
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

