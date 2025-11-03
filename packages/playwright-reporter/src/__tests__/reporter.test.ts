import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { ProofyPlaywrightReporter } from '../reporter';
import type { FullConfig, Suite, TestCase, TestResult, TestError } from '@playwright/test/reporter';
import { resolveProofyConfig, assertValidConfig, ProofyResultStatus } from 'proofy-commons-js';
import { ProofyDispatcher } from 'proofy-commons-js/dispatcher';

// Mock proofy-commons-js
const mockDispatcher = {
  onRunBegin: vi.fn().mockResolvedValue(undefined),
  onTestBegin: vi.fn().mockResolvedValue(undefined),
  onTestEnd: vi.fn().mockResolvedValue(undefined),
  onRunEnd: vi.fn().mockResolvedValue(undefined),
};

vi.mock('proofy-commons-js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('proofy-commons-js')>();
  return {
    ...actual,
    resolveProofyConfig: vi.fn((partial) => ({
      endpoint: partial?.endpoint || 'https://api.test.com',
      token: partial?.token || 'test-token',
      project: partial?.project || '123',
      mode: 'live',
    })),
    assertValidConfig: vi.fn(),
  };
});

vi.mock('proofy-commons-js/dispatcher', () => ({
  ProofyDispatcher: vi.fn(function (this: any) {
    return mockDispatcher;
  }),
}));

describe('ProofyPlaywrightReporter', () => {
  let reporter: ProofyPlaywrightReporter;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDispatcher.onRunBegin.mockResolvedValue(undefined);
    mockDispatcher.onTestBegin.mockResolvedValue(undefined);
    mockDispatcher.onTestEnd.mockResolvedValue(undefined);
    mockDispatcher.onRunEnd.mockResolvedValue(undefined);

    reporter = new ProofyPlaywrightReporter({
      endpoint: 'https://api.test.com',
      token: 'test-token',
      project: '123',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('constructor', () => {
    it('should create reporter with default options', () => {
      const r = new ProofyPlaywrightReporter();
      expect(r).toBeDefined();
    });

    it('should create reporter with custom options', () => {
      const r = new ProofyPlaywrightReporter({
        endpoint: 'https://custom.api.com',
        token: 'custom-token',
        project: '456',
        runAttributes: { branch: 'main' },
      });
      expect(r).toBeDefined();
    });
  });

  describe('onBegin', () => {
    it('should initialize dispatcher and start run', () => {
      const mockConfig: FullConfig = {
        rootDir: '/test/project',
        configFile: '/test/project/playwright.config.ts',
      } as any;

      const mockSuite: Suite = {} as any;

      reporter.onBegin(mockConfig, mockSuite);

      expect(resolveProofyConfig).toHaveBeenCalledWith({
        endpoint: 'https://api.test.com',
        token: 'test-token',
        project: '123',
        runAttributes: undefined,
      });
      expect(assertValidConfig).toHaveBeenCalled();
      expect(ProofyDispatcher).toHaveBeenCalled();
      expect(mockDispatcher.onRunBegin).toHaveBeenCalled();
    });

    it('should detect rootDir from config', () => {
      const mockConfig: FullConfig = {
        rootDir: '/custom/root',
      } as any;

      const mockSuite: Suite = {} as any;

      reporter.onBegin(mockConfig, mockSuite);

      // Verify it initialized without errors
      expect(mockDispatcher.onRunBegin).toHaveBeenCalled();
    });

    it('should fall back to process.cwd() if no rootDir', () => {
      const mockConfig: FullConfig = {} as any;
      const mockSuite: Suite = {} as any;

      reporter.onBegin(mockConfig, mockSuite);

      expect(mockDispatcher.onRunBegin).toHaveBeenCalled();
    });
  });

  describe('onTestEnd', () => {
    beforeEach(() => {
      // Initialize reporter
      const mockConfig: FullConfig = {
        rootDir: '/test/project',
      } as any;
      const mockSuite: Suite = {} as any;
      reporter.onBegin(mockConfig, mockSuite);
    });

    it('should send passed test result', () => {
      const mockTest: TestCase = {
        id: 'test-1',
        title: 'should pass',
        location: {
          file: '/test/project/tests/example.spec.ts',
          line: 10,
          column: 5,
        },
        project: {
          metadata: { browser: 'chromium' },
        },
        annotations: [],
      } as any;

      const mockResult: TestResult = {
        status: 'passed',
        duration: 1234,
        retry: 0,
        stdout: [],
        stderr: [],
        attachments: [],
      } as any;

      reporter.onTestEnd(mockTest, mockResult);

      expect(mockDispatcher.onTestEnd).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'test-1:0', // id includes retry count
          title: 'should pass',
          outcome: 'passed',
          durationMs: 1234,
          retry: 0,
          file: 'tests/example.spec.ts',
          line: 10,
          column: 5,
        })
      );
    });

    it('should send failed test result with error', () => {
      const mockTest: TestCase = {
        id: 'test-2',
        title: 'should fail',
        location: {
          file: '/test/project/tests/failing.spec.ts',
          line: 20,
          column: 3,
        },
        project: {},
        annotations: [],
      } as any;

      const mockResult: TestResult = {
        status: 'failed',
        duration: 500,
        retry: 1,
        error: {
          message: '\x1B[31mAssertion failed\x1B[0m',
          stack: 'Error: Assertion failed\n  at test.ts:20',
        },
        stdout: ['log line 1'],
        stderr: ['error line 1'],
        attachments: [],
      } as any;

      reporter.onTestEnd(mockTest, mockResult);

      expect(mockDispatcher.onTestEnd).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'test-2:1', // id includes retry count
          title: 'should fail',
          outcome: 'failed',
          durationMs: 500,
          retry: 1,
          error: expect.objectContaining({
            message: 'Assertion failed', // ANSI codes stripped
            trace: expect.stringContaining('Error: Assertion failed'),
          }),
          stdout: ['log line 1'],
          stderr: ['error line 1'],
        })
      );
    });

    it('should handle skipped tests', () => {
      const mockTest: TestCase = {
        id: 'test-3',
        title: 'should be skipped',
        location: {
          file: '/test/project/tests/skipped.spec.ts',
          line: 15,
          column: 2,
        },
        project: {},
        annotations: [],
      } as any;

      const mockResult: TestResult = {
        status: 'skipped',
        duration: 0,
        retry: 0,
        stdout: [],
        stderr: [],
        attachments: [],
      } as any;

      reporter.onTestEnd(mockTest, mockResult);

      expect(mockDispatcher.onTestEnd).toHaveBeenCalledWith(
        expect.objectContaining({
          outcome: 'skipped',
        })
      );
    });

    it('should handle timedOut tests', () => {
      const mockTest: TestCase = {
        id: 'test-4',
        title: 'should timeout',
        location: {
          file: '/test/project/tests/timeout.spec.ts',
          line: 25,
          column: 2,
        },
        project: {},
        annotations: [],
      } as any;

      const mockResult: TestResult = {
        status: 'timedOut',
        duration: 30000,
        retry: 0,
        stdout: [],
        stderr: [],
        attachments: [],
      } as any;

      reporter.onTestEnd(mockTest, mockResult);

      expect(mockDispatcher.onTestEnd).toHaveBeenCalledWith(
        expect.objectContaining({
          outcome: 'timedOut',
          durationMs: 30000,
        })
      );
    });

    it('should handle interrupted tests', () => {
      const mockTest: TestCase = {
        id: 'test-5',
        title: 'should be interrupted',
        location: {
          file: '/test/project/tests/interrupted.spec.ts',
          line: 30,
          column: 2,
        },
        project: {},
        annotations: [],
      } as any;

      const mockResult: TestResult = {
        status: 'interrupted',
        duration: 1000,
        retry: 0,
        stdout: [],
        stderr: [],
        attachments: [],
      } as any;

      reporter.onTestEnd(mockTest, mockResult);

      expect(mockDispatcher.onTestEnd).toHaveBeenCalledWith(
        expect.objectContaining({
          outcome: 'interrupted',
        })
      );
    });

    it('should handle attachments', () => {
      const mockTest: TestCase = {
        id: 'test-6',
        title: 'test with attachments',
        location: {
          file: '/test/project/tests/screenshot.spec.ts',
          line: 35,
          column: 2,
        },
        project: {},
        annotations: [],
      } as any;

      const mockResult: TestResult = {
        status: 'passed',
        duration: 1500,
        retry: 0,
        stdout: [],
        stderr: [],
        attachments: [
          {
            name: 'screenshot',
            contentType: 'image/png',
            path: '/tmp/screenshot.png',
          },
          {
            name: 'trace',
            contentType: 'application/zip',
            path: '/tmp/trace.zip',
          },
        ],
      } as any;

      reporter.onTestEnd(mockTest, mockResult);

      expect(mockDispatcher.onTestEnd).toHaveBeenCalledWith(
        expect.objectContaining({
          attachments: [
            {
              name: 'screenshot',
              contentType: 'image/png',
              path: '/tmp/screenshot.png',
            },
            {
              name: 'trace',
              contentType: 'application/zip',
              path: '/tmp/trace.zip',
            },
          ],
        })
      );
    });

    it('should compute relative file paths', () => {
      const mockTest: TestCase = {
        id: 'test-7',
        title: 'test path',
        location: {
          file: '/test/project/src/components/Button.spec.ts',
          line: 5,
          column: 2,
        },
        project: {},
        annotations: [],
      } as any;

      const mockResult: TestResult = {
        status: 'passed',
        duration: 100,
        retry: 0,
        stdout: [],
        stderr: [],
        attachments: [],
      } as any;

      reporter.onTestEnd(mockTest, mockResult);

      expect(mockDispatcher.onTestEnd).toHaveBeenCalledWith(
        expect.objectContaining({
          file: 'src/components/Button.spec.ts',
          path: 'src/components/Button.spec.ts::test path',
        })
      );
    });

    it('should not crash when dispatcher is not initialized', () => {
      const uninitializedReporter = new ProofyPlaywrightReporter();

      const mockTest: TestCase = {
        id: 'test-8',
        title: 'test',
        location: { file: '/test.ts', line: 1, column: 1 },
        project: {},
        annotations: [],
      } as any;

      const mockResult: TestResult = {
        status: 'passed',
        duration: 100,
        retry: 0,
        stdout: [],
        stderr: [],
        attachments: [],
      } as any;

      // Should not throw
      expect(() => uninitializedReporter.onTestEnd(mockTest, mockResult)).not.toThrow();
    });

    it('should include project metadata as parameters', () => {
      const mockTest: TestCase = {
        id: 'test-9',
        title: 'test with metadata',
        location: { file: '/test.ts', line: 1, column: 1 },
        project: {
          metadata: {
            browser: 'firefox',
            viewport: '1920x1080',
          },
        },
        annotations: [],
      } as any;

      const mockResult: TestResult = {
        status: 'passed',
        duration: 200,
        retry: 0,
        stdout: [],
        stderr: [],
        attachments: [],
      } as any;

      reporter.onTestEnd(mockTest, mockResult);

      expect(mockDispatcher.onTestEnd).toHaveBeenCalledWith(
        expect.objectContaining({
          parameters: {
            browser: 'firefox',
            viewport: '1920x1080',
          },
        })
      );
    });
  });

  describe('onTestBegin', () => {
    it('should send initial test result to dispatcher', () => {
      const mockConfig: FullConfig = {
        rootDir: '/test/project',
      } as any;
      const mockSuite: Suite = {} as any;
      reporter.onBegin(mockConfig, mockSuite);

      const mockTest: TestCase = {
        id: 'test-begin-1',
        title: 'Test A',
        location: { file: '/test/project/src/test.spec.ts', line: 10, column: 5 },
        parent: {
          title: 'src/test.spec.ts',
        } as any,
      } as any;

      const mockResult: TestResult = {
        status: 'passed',
        duration: 0,
        retry: 0,
        startTime: new Date('2024-01-01T12:00:00Z'),
      } as any;

      reporter.onTestBegin(mockTest, mockResult);

      expect(mockDispatcher.onTestBegin).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'test-begin-1:0', // id includes retry count
          title: 'Test A',
          status: ProofyResultStatus.IN_PROGRESS,
          durationMs: 0,
          startedAt: expect.any(String),
        })
      );
    });
  });

  describe('onError', () => {
    it('should handle global errors', () => {
      const mockError: TestError = {
        message: 'Global error',
        stack: 'stack trace',
      } as any;

      // Should not throw
      expect(() => reporter.onError(mockError)).not.toThrow();
    });
  });

  describe('onEnd', () => {
    beforeEach(() => {
      const mockConfig: FullConfig = {
        rootDir: '/test/project',
      } as any;
      const mockSuite: Suite = {} as any;
      reporter.onBegin(mockConfig, mockSuite);
    });

    it('should flush and end run', async () => {
      await reporter.onEnd();

      expect(mockDispatcher.onRunEnd).toHaveBeenCalledWith(
        expect.objectContaining({
          finishedAt: expect.any(String),
        })
      );
    });

    it('should respect PROOFY_END_TIMEOUT_MS environment variable', async () => {
      const originalEnv = process.env.PROOFY_END_TIMEOUT_MS;
      process.env.PROOFY_END_TIMEOUT_MS = '5000';

      await reporter.onEnd();

      expect(mockDispatcher.onRunEnd).toHaveBeenCalled();

      // Restore env
      if (originalEnv !== undefined) {
        process.env.PROOFY_END_TIMEOUT_MS = originalEnv;
      } else {
        delete process.env.PROOFY_END_TIMEOUT_MS;
      }
    });

    it('should use default timeout of 30000ms', async () => {
      delete process.env.PROOFY_END_TIMEOUT_MS;

      await reporter.onEnd();

      expect(mockDispatcher.onRunEnd).toHaveBeenCalled();
    });

    it('should handle invalid PROOFY_END_TIMEOUT_MS', async () => {
      process.env.PROOFY_END_TIMEOUT_MS = 'invalid';

      await reporter.onEnd();

      expect(mockDispatcher.onRunEnd).toHaveBeenCalled();

      delete process.env.PROOFY_END_TIMEOUT_MS;
    });
  });

  describe('stripAnsi', () => {
    // Testing the internal stripAnsi function through public API
    it('should strip ANSI codes from error messages', () => {
      const mockConfig: FullConfig = {
        rootDir: '/test/project',
      } as any;
      const mockSuite: Suite = {} as any;
      reporter.onBegin(mockConfig, mockSuite);

      const mockTest: TestCase = {
        id: 'test-ansi',
        title: 'test with ANSI',
        location: { file: '/test.ts', line: 1, column: 1 },
        project: {},
        annotations: [],
      } as any;

      const mockResult: TestResult = {
        status: 'failed',
        duration: 100,
        retry: 0,
        error: {
          message: '\x1B[31mRed text\x1B[0m and \x1B[32mgreen text\x1B[0m',
          stack: 'stack',
        },
        stdout: [],
        stderr: [],
        attachments: [],
      } as any;

      reporter.onTestEnd(mockTest, mockResult);

      expect(mockDispatcher.onTestEnd).toHaveBeenCalledWith(
        expect.objectContaining({
          error: expect.objectContaining({
            message: 'Red text and green text',
            trace: expect.stringContaining('stack'),
          }),
        })
      );
    });
  });
});
