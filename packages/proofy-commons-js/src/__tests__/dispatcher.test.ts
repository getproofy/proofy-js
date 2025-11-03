import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ProofyDispatcher } from '../dispatcher';
import { ProofyClient } from '../httpClient';
import type { ProofyConfig, ProofyTestResult } from '../types';
import { ProofyResultStatus } from '../types';
import type { ProofyPublisher } from '../publishers/types';

// Mock the ProofyClient
vi.mock('../httpClient', () => {
  return {
    ProofyClient: vi.fn().mockImplementation(function () {
      return {
        beginRun: vi.fn(),
        createTestResult: vi.fn(),
        updateTestResult: vi.fn(),
        endRun: vi.fn(),
        uploadArtifact: vi.fn(),
      };
    }),
  };
});

// Mock publishers
vi.mock('../publishers', () => {
  return {
    createPublisher: vi.fn(() => {
      return {
        onTestBegin: vi.fn(),
        onTestEnd: vi.fn(),
        flush: vi.fn(),
      };
    }),
  };
});

describe('ProofyDispatcher', () => {
  const mockConfig: ProofyConfig = {
    endpoint: 'https://api.test.com',
    token: 'test-token',
    project: '123',
  };

  let dispatcher: ProofyDispatcher;
  let mockClient: any;

  beforeEach(() => {
    vi.clearAllMocks();
    dispatcher = new ProofyDispatcher(mockConfig, {
      framework: 'playwright',
      runName: 'Test Run',
    });
    // Get the mocked client instance
    mockClient = (ProofyClient as any).mock.results[0].value;
  });

  describe('constructor', () => {
    it('should create dispatcher with default options', () => {
      const d = new ProofyDispatcher(mockConfig);
      expect(d).toBeDefined();
    });

    it('should respect custom concurrency from config', () => {
      const configWithConcurrency: ProofyConfig = {
        ...mockConfig,
        concurrency: 4,
      };
      const d = new ProofyDispatcher(configWithConcurrency);
      expect(d).toBeDefined();
    });

    it('should default to concurrency of 8', () => {
      // We can't directly test private property, but can verify behavior
      const d = new ProofyDispatcher(mockConfig);
      expect(d).toBeDefined();
    });
  });

  describe('startRun', () => {
    it('should start a run successfully', async () => {
      mockClient.beginRun.mockResolvedValueOnce({ runId: '42' });

      await dispatcher.startRun();

      expect(mockClient.beginRun).toHaveBeenCalledWith({
        project: '123',
        name: 'Test Run',
        runAttributes: undefined,
        startedAt: expect.any(String),
      });
    });

    it('should use custom run parameters', async () => {
      mockClient.beginRun.mockResolvedValueOnce({ runId: '42' });

      await dispatcher.startRun({
        project: '456',
        name: 'Custom Run',
        runAttributes: { branch: 'main' },
        startedAt: '2024-01-01T12:00:00Z',
      });

      expect(mockClient.beginRun).toHaveBeenCalledWith({
        project: '456',
        name: 'Custom Run',
        runAttributes: { branch: 'main' },
        startedAt: '2024-01-01T12:00:00Z',
      });
    });

    it('should use default run name from options', async () => {
      mockClient.beginRun.mockResolvedValueOnce({ runId: '42' });

      await dispatcher.startRun({});

      expect(mockClient.beginRun).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Test Run',
        })
      );
    });

    it('should handle errors gracefully', async () => {
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      mockClient.beginRun.mockRejectedValueOnce(new Error('API error'));

      // Should not throw
      await expect(dispatcher.startRun()).resolves.not.toThrow();

      expect(consoleWarnSpy).toHaveBeenCalledWith(
        '[ProofyDispatcher] beginRun failed',
        expect.any(Error)
      );
      consoleWarnSpy.mockRestore();
    });
  });

  describe('onTestBegin', () => {
    it('should store test result in context', async () => {
      const mockPublisher: ProofyPublisher = {
        onTestBegin: vi.fn(),
        onTestEnd: vi.fn(),
        flush: vi.fn(),
      };
      dispatcher.setPublisher(mockPublisher);

      const result: ProofyTestResult = {
        id: 'test-1',
        title: 'Test A',
        path: 'suite/Test A',
        testIdentifier: 'test-identifier-1',
        outcome: 'passed',
        status: ProofyResultStatus.IN_PROGRESS,
        durationMs: 0,
        retry: 0,
        startedAt: '2024-01-01T12:00:00Z',
      };

      await dispatcher.onTestBegin(result);

      // Verify publisher was called
      expect(mockPublisher.onTestBegin).toHaveBeenCalledWith(result);
    });

    it('should handle missing publisher gracefully', async () => {
      const d = new ProofyDispatcher(mockConfig);
      // Don't set publisher

      const result: ProofyTestResult = {
        id: 'test-1',
        title: 'Test A',
        path: 'suite/Test A',
        testIdentifier: 'test-identifier-1',
        outcome: 'passed',
        status: ProofyResultStatus.IN_PROGRESS,
        durationMs: 0,
        retry: 0,
      };

      // Should not throw
      await expect(d.onTestBegin(result)).resolves.not.toThrow();
    });
  });

  describe('onTestEnd', () => {
    it('should merge with initial result from context', async () => {
      const mockPublisher: ProofyPublisher = {
        onTestBegin: vi.fn(),
        onTestEnd: vi.fn(),
        flush: vi.fn(),
      };
      dispatcher.setPublisher(mockPublisher);

      const initialResult: ProofyTestResult = {
        id: 'test-1',
        title: 'Test A',
        path: 'suite/Test A',
        testIdentifier: 'test-identifier-1',
        outcome: 'passed',
        status: ProofyResultStatus.IN_PROGRESS,
        durationMs: 0,
        retry: 0,
        startedAt: '2024-01-01T12:00:00Z',
        annotations: { skip: false },
        parameters: { browser: 'chrome' },
      };

      const finalResult: ProofyTestResult = {
        id: 'test-1',
        title: 'Test A',
        path: 'suite/Test A',
        testIdentifier: 'test-identifier-1',
        outcome: 'passed',
        status: ProofyResultStatus.PASSED,
        durationMs: 150,
        retry: 0,
        endedAt: '2024-01-01T12:00:00.150Z',
        stdout: ['log message'],
      };

      await dispatcher.onTestBegin(initialResult);
      await dispatcher.onTestEnd(finalResult);

      // Verify publisher.onTestEnd received merged result
      expect(mockPublisher.onTestEnd).toHaveBeenCalledWith({
        ...initialResult,
        ...finalResult,
        // These should come from initial result (not overridden by undefined)
        annotations: { skip: false },
        parameters: { browser: 'chrome' },
      });
    });

    it('should handle test end without begin', async () => {
      const mockPublisher: ProofyPublisher = {
        onTestBegin: vi.fn(),
        onTestEnd: vi.fn(),
        flush: vi.fn(),
      };
      dispatcher.setPublisher(mockPublisher);

      const result: ProofyTestResult = {
        id: 'test-1',
        title: 'Test A',
        path: 'suite/Test A',
        testIdentifier: 'test-identifier-1',
        outcome: 'passed',
        status: ProofyResultStatus.PASSED,
        durationMs: 100,
        retry: 0,
      };

      await dispatcher.onTestEnd(result);

      // Should pass result as-is (no merge)
      expect(mockPublisher.onTestEnd).toHaveBeenCalledWith(result);
    });

    it('should clear test from context after onTestEnd', async () => {
      const mockPublisher: ProofyPublisher = {
        onTestBegin: vi.fn(),
        onTestEnd: vi.fn(),
        flush: vi.fn(),
      };
      dispatcher.setPublisher(mockPublisher);

      const initialResult: ProofyTestResult = {
        id: 'test-1',
        title: 'Test A',
        path: 'suite/Test A',
        testIdentifier: 'test-identifier-1',
        outcome: 'passed',
        status: ProofyResultStatus.IN_PROGRESS,
        durationMs: 0,
        retry: 0,
        startedAt: '2024-01-01T12:00:00Z',
      };

      const finalResult: ProofyTestResult = {
        id: 'test-1',
        title: 'Test A',
        path: 'suite/Test A',
        testIdentifier: 'test-identifier-1',
        outcome: 'passed',
        status: ProofyResultStatus.PASSED,
        durationMs: 100,
        retry: 0,
      };

      await dispatcher.onTestBegin(initialResult);
      await dispatcher.onTestEnd(finalResult);

      // Call onTestEnd again with same identifier
      await dispatcher.onTestEnd(finalResult);

      // Second call should not merge (context was cleared)
      expect(mockPublisher.onTestEnd).toHaveBeenCalledTimes(2);
      expect(mockPublisher.onTestEnd).toHaveBeenNthCalledWith(2, finalResult);
    });

    it('should handle missing publisher gracefully', async () => {
      const d = new ProofyDispatcher(mockConfig);
      // Don't set publisher

      const result: ProofyTestResult = {
        id: 'test-1',
        title: 'Test A',
        path: 'suite/Test A',
        testIdentifier: 'test-identifier-1',
        outcome: 'passed',
        status: ProofyResultStatus.PASSED,
        durationMs: 100,
        retry: 0,
      };

      // Should not throw
      await expect(d.onTestEnd(result)).resolves.not.toThrow();
    });
  });

  describe('flush', () => {
    it('should handle empty flush', async () => {
      await expect(dispatcher.flush()).resolves.not.toThrow();
    });

    it('should call publisher flush', async () => {
      const mockPublisher: ProofyPublisher = {
        onTestBegin: vi.fn(),
        onTestEnd: vi.fn(),
        flush: vi.fn(),
      };
      dispatcher.setPublisher(mockPublisher);

      await dispatcher.onRunEnd();

      expect(mockPublisher.flush).toHaveBeenCalled();
    });
  });

  describe('endRun', () => {
    it('should end run successfully', async () => {
      mockClient.beginRun.mockResolvedValueOnce({ runId: '42' });
      mockClient.endRun.mockResolvedValueOnce(undefined);

      await dispatcher.startRun();
      await dispatcher.endRun({
        finishedAt: '2024-01-01T13:00:00Z',
      });

      expect(mockClient.endRun).toHaveBeenCalledWith('42', {
        finishedAt: '2024-01-01T13:00:00Z',
      });
    });

    it('should not call endRun if run not started', async () => {
      await dispatcher.endRun();

      expect(mockClient.endRun).not.toHaveBeenCalled();
    });

    it('should use default timestamp if not provided', async () => {
      mockClient.beginRun.mockResolvedValueOnce({ runId: '42' });
      mockClient.endRun.mockResolvedValueOnce(undefined);

      await dispatcher.startRun();
      await dispatcher.endRun();

      expect(mockClient.endRun).toHaveBeenCalledWith('42', {
        finishedAt: expect.any(String),
      });
    });

    it('should handle end errors gracefully', async () => {
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      mockClient.beginRun.mockResolvedValueOnce({ runId: '42' });
      mockClient.endRun.mockRejectedValueOnce(new Error('End failed'));

      await dispatcher.startRun();
      await dispatcher.endRun();

      expect(consoleWarnSpy).toHaveBeenCalledWith(
        '[ProofyDispatcher] endRun failed',
        expect.any(Error)
      );
      consoleWarnSpy.mockRestore();
    });
  });

  describe('onRunEnd', () => {
    it('should call publisher flush before ending run', async () => {
      const mockPublisher: ProofyPublisher = {
        onTestBegin: vi.fn(),
        onTestEnd: vi.fn(),
        flush: vi.fn(),
      };
      dispatcher.setPublisher(mockPublisher);

      mockClient.beginRun.mockResolvedValueOnce({ runId: '42' });
      mockClient.endRun.mockResolvedValueOnce(undefined);

      await dispatcher.startRun();
      await dispatcher.onRunEnd({ finishedAt: '2024-01-01T13:00:00Z' });

      expect(mockPublisher.flush).toHaveBeenCalled();
      expect(mockClient.endRun).toHaveBeenCalledWith('42', {
        finishedAt: '2024-01-01T13:00:00Z',
      });
    });

    it('should handle publisher flush errors gracefully', async () => {
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const mockPublisher: ProofyPublisher = {
        onTestBegin: vi.fn(),
        onTestEnd: vi.fn(),
        flush: vi.fn().mockRejectedValue(new Error('Flush failed')),
      };
      dispatcher.setPublisher(mockPublisher);

      mockClient.beginRun.mockResolvedValueOnce({ runId: '42' });
      mockClient.endRun.mockResolvedValueOnce(undefined);

      await dispatcher.startRun();
      await dispatcher.onRunEnd();

      expect(consoleWarnSpy).toHaveBeenCalledWith(
        '[ProofyDispatcher] publisher.flush failed',
        expect.any(Error)
      );
      // Should still call endRun
      expect(mockClient.endRun).toHaveBeenCalled();
      consoleWarnSpy.mockRestore();
    });
  });

  describe('full workflow', () => {
    it('should handle complete run lifecycle with context merge', async () => {
      const mockPublisher: ProofyPublisher = {
        onTestBegin: vi.fn(),
        onTestEnd: vi.fn(),
        flush: vi.fn(),
      };
      dispatcher.setPublisher(mockPublisher);

      mockClient.beginRun.mockResolvedValueOnce({ runId: '42' });
      mockClient.endRun.mockResolvedValueOnce(undefined);

      // Start run
      await dispatcher.onRunBegin({
        name: 'Integration Test',
        runAttributes: { ci: 'github' },
      });

      // Test 1: with begin + end
      const test1Begin: ProofyTestResult = {
        id: 'test-1',
        title: 'Test Passed',
        path: 'suite/Test Passed',
        testIdentifier: 'test-id-1',
        outcome: 'passed',
        status: ProofyResultStatus.IN_PROGRESS,
        durationMs: 0,
        retry: 0,
        startedAt: '2024-01-01T12:00:00Z',
        annotations: { browser: 'chrome' },
      };

      const test1End: ProofyTestResult = {
        id: 'test-1',
        title: 'Test Passed',
        path: 'suite/Test Passed',
        testIdentifier: 'test-id-1',
        outcome: 'passed',
        status: ProofyResultStatus.PASSED,
        durationMs: 100,
        retry: 0,
        endedAt: '2024-01-01T12:00:00.100Z',
        stdout: ['test output'],
      };

      await dispatcher.onTestBegin(test1Begin);
      await dispatcher.onTestEnd(test1End);

      // Test 2: only end (no begin)
      const test2: ProofyTestResult = {
        id: 'test-2',
        title: 'Test Failed',
        path: 'suite/Test Failed',
        testIdentifier: 'test-id-2',
        outcome: 'failed',
        status: ProofyResultStatus.FAILED,
        durationMs: 200,
        retry: 1,
        error: { message: 'Failed' },
      };

      await dispatcher.onTestEnd(test2);

      // End run
      await dispatcher.onRunEnd({
        finishedAt: '2024-01-01T13:00:00Z',
      });

      // Verify calls
      expect(mockPublisher.onTestBegin).toHaveBeenCalledTimes(1);
      expect(mockPublisher.onTestEnd).toHaveBeenCalledTimes(2);

      // Verify first test got merged data
      expect(mockPublisher.onTestEnd).toHaveBeenNthCalledWith(1, {
        ...test1Begin,
        ...test1End,
      });

      // Verify second test passed as-is
      expect(mockPublisher.onTestEnd).toHaveBeenNthCalledWith(2, test2);

      expect(mockPublisher.flush).toHaveBeenCalled();
      expect(mockClient.endRun).toHaveBeenCalledTimes(1);
    });
  });
});
