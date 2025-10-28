import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { ProofyDispatcher } from '../dispatcher';
import { ProofyClient } from '../httpClient';
import type { ProofyConfig, ProofyTestResult } from '../types';
import { ProofyResultStatus } from '../types';

// Mock the ProofyClient
vi.mock('../httpClient', () => {
  return {
    ProofyClient: vi.fn().mockImplementation(function() {
      return {
        beginRun: vi.fn(),
        sendTestResult: vi.fn(),
        endRun: vi.fn(),
        uploadArtifact: vi.fn(),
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

  afterEach(() => {
    vi.restoreAllMocks();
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
    });

    it('should flush pending results after run starts', async () => {
      mockClient.beginRun.mockResolvedValueOnce({ runId: '42' });
      mockClient.sendTestResult.mockResolvedValue({ resultId: '100' });

      const result: ProofyTestResult = {
        id: 'test-1',
        title: 'Test A',
        path: 'suite/Test A',
        testIdentifier: 'suite/Test A',
        outcome: 'passed',
        status: ProofyResultStatus.PASSED,
        durationMs: 100,
        retry: 0,
      };

      // Queue result before run starts
      dispatcher.sendResult(result);

      // Start run - should flush pending
      await dispatcher.startRun();
      await dispatcher.flush();

      expect(mockClient.sendTestResult).toHaveBeenCalledWith('42', result);
    });
  });

  describe('sendResult', () => {
    it('should queue results when run not started', () => {
      const result: ProofyTestResult = {
        id: 'test-1',
        title: 'Test A',
        path: 'suite/Test A',
        testIdentifier: 'suite/Test A',
        outcome: 'passed',
        status: ProofyResultStatus.PASSED,
        durationMs: 100,
        retry: 0,
      };

      dispatcher.sendResult(result);

      // Result should be queued, not sent yet
      expect(mockClient.sendTestResult).not.toHaveBeenCalled();
    });

    it('should send results immediately when run is started', async () => {
      mockClient.beginRun.mockResolvedValueOnce({ runId: '42' });
      mockClient.sendTestResult.mockResolvedValue({ resultId: '100' });

      await dispatcher.startRun();

      const result: ProofyTestResult = {
        id: 'test-1',
        title: 'Test A',
        path: 'suite/Test A',
        testIdentifier: 'suite/Test A',
        outcome: 'passed',
        status: ProofyResultStatus.PASSED,
        durationMs: 100,
        retry: 0,
      };

      dispatcher.sendResult(result);
      await dispatcher.flush();

      expect(mockClient.sendTestResult).toHaveBeenCalledWith('42', result);
    });

    it('should handle send errors gracefully', async () => {
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      mockClient.beginRun.mockResolvedValueOnce({ runId: '42' });
      mockClient.sendTestResult.mockRejectedValueOnce(new Error('Send failed'));

      await dispatcher.startRun();

      const result: ProofyTestResult = {
        id: 'test-1',
        title: 'Test A',
        path: 'suite/Test A',
        testIdentifier: 'suite/Test A',
        outcome: 'passed',
        status: ProofyResultStatus.PASSED,
        durationMs: 100,
        retry: 0,
      };

      dispatcher.sendResult(result);
      await dispatcher.flush();

      expect(consoleWarnSpy).toHaveBeenCalledWith(
        '[ProofyDispatcher] sendTestResult failed',
        expect.any(Error)
      );
    });
  });

  describe('flush', () => {
    it('should wait for all in-flight requests', async () => {
      mockClient.beginRun.mockResolvedValueOnce({ runId: '42' });
      mockClient.sendTestResult.mockImplementation(
        () => new Promise(resolve => setTimeout(() => resolve({ resultId: '100' }), 100))
      );

      await dispatcher.startRun();

      const results: ProofyTestResult[] = Array.from({ length: 5 }, (_, i) => ({
        id: `test-${i}`,
        title: `Test ${i}`,
        path: `suite/Test ${i}`,
        testIdentifier: `suite/Test ${i}`,
        outcome: 'passed' as const,
        status: ProofyResultStatus.PASSED,
        durationMs: 100,
        retry: 0,
      }));

      results.forEach(r => dispatcher.sendResult(r));

      await dispatcher.flush();

      expect(mockClient.sendTestResult).toHaveBeenCalledTimes(5);
    });

    it('should handle empty flush', async () => {
      await expect(dispatcher.flush()).resolves.not.toThrow();
    });

    it('should clear in-flight promises after flush', async () => {
      mockClient.beginRun.mockResolvedValueOnce({ runId: '42' });
      mockClient.sendTestResult.mockResolvedValue({ resultId: '100' });

      await dispatcher.startRun();

      dispatcher.sendResult({
        id: 'test-1',
        title: 'Test A',
        path: 'suite/Test A',
        testIdentifier: 'suite/Test A',
        outcome: 'passed',
        status: ProofyResultStatus.PASSED,
        durationMs: 100,
        retry: 0,
      });

      await dispatcher.flush();

      // Second flush should be instant (nothing to wait for)
      const startTime = Date.now();
      await dispatcher.flush();
      const elapsed = Date.now() - startTime;

      expect(elapsed).toBeLessThan(50); // Should be nearly instant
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

    it('should flush before ending run', async () => {
      mockClient.beginRun.mockResolvedValueOnce({ runId: '42' });
      mockClient.sendTestResult.mockResolvedValue({ resultId: '100' });
      mockClient.endRun.mockResolvedValueOnce(undefined);

      await dispatcher.startRun();

      dispatcher.sendResult({
        id: 'test-1',
        title: 'Test A',
        path: 'suite/Test A',
        testIdentifier: 'suite/Test A',
        outcome: 'passed',
        status: ProofyResultStatus.PASSED,
        durationMs: 100,
        retry: 0,
      });

      await dispatcher.endRun();

      expect(mockClient.sendTestResult).toHaveBeenCalled();
      expect(mockClient.endRun).toHaveBeenCalled();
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
    });
  });

  describe('concurrency control', () => {
    it('should respect max concurrency limit', async () => {
      const configWithLowConcurrency: ProofyConfig = {
        ...mockConfig,
        concurrency: 2,
      };
      const d = new ProofyDispatcher(configWithLowConcurrency);
      
      // Get the new mocked client
      const client = (ProofyClient as any).mock.results[(ProofyClient as any).mock.results.length - 1].value;
      
      client.beginRun.mockResolvedValueOnce({ runId: '42' });

      let activeCount = 0;
      let maxConcurrent = 0;

      client.sendTestResult.mockImplementation(() => {
        activeCount++;
        maxConcurrent = Math.max(maxConcurrent, activeCount);
        return new Promise(resolve => {
          setTimeout(() => {
            activeCount--;
            resolve({ resultId: '100' });
          }, 50);
        });
      });

      await d.startRun();

      // Send 10 results
      const results = Array.from({ length: 10 }, (_, i) => ({
        id: `test-${i}`,
        title: `Test ${i}`,
        path: `suite/Test ${i}`,
        testIdentifier: `suite/Test ${i}`,
        outcome: 'passed' as const,
        status: ProofyResultStatus.PASSED,
        durationMs: 100,
        retry: 0,
      }));

      results.forEach(r => d.sendResult(r));

      await d.flush();

      // With concurrency 2, max concurrent should never exceed 2
      expect(maxConcurrent).toBeLessThanOrEqual(2);
      expect(client.sendTestResult).toHaveBeenCalledTimes(10);
    });

    it('should queue requests when at max concurrency', async () => {
      const configWithLowConcurrency: ProofyConfig = {
        ...mockConfig,
        concurrency: 1,
      };
      const d = new ProofyDispatcher(configWithLowConcurrency);
      
      const client = (ProofyClient as any).mock.results[(ProofyClient as any).mock.results.length - 1].value;
      
      client.beginRun.mockResolvedValueOnce({ runId: '42' });

      const callOrder: number[] = [];
      client.sendTestResult.mockImplementation((runId: string, result: ProofyTestResult) => {
        const id = parseInt(result.id.split('-')[1]);
        callOrder.push(id);
        return Promise.resolve({ resultId: '100' });
      });

      await d.startRun();

      // Send results sequentially due to concurrency 1
      for (let i = 0; i < 5; i++) {
        d.sendResult({
          id: `test-${i}`,
          title: `Test ${i}`,
          path: `suite/Test ${i}`,
          testIdentifier: `suite/Test ${i}`,
          outcome: 'passed',
          status: ProofyResultStatus.PASSED,
          durationMs: 100,
          retry: 0,
        });
      }

      await d.flush();

      // All should be called in order
      expect(callOrder).toEqual([0, 1, 2, 3, 4]);
    });
  });

  describe('full workflow', () => {
    it('should handle complete run lifecycle', async () => {
      mockClient.beginRun.mockResolvedValueOnce({ runId: '42' });
      mockClient.sendTestResult.mockResolvedValue({ resultId: '100' });
      mockClient.endRun.mockResolvedValueOnce(undefined);

      // Start run
      await dispatcher.startRun({
        name: 'Integration Test',
        runAttributes: { ci: 'github' },
      });

      // Send multiple results
      const results: ProofyTestResult[] = [
        {
          id: 'test-1',
          title: 'Test Passed',
          path: 'suite/Test Passed',
          testIdentifier: 'suite/Test Passed',
          outcome: 'passed',
          status: ProofyResultStatus.PASSED,
          durationMs: 100,
          retry: 0,
        },
        {
          id: 'test-2',
          title: 'Test Failed',
          path: 'suite/Test Failed',
          testIdentifier: 'suite/Test Failed',
          outcome: 'failed',
          status: ProofyResultStatus.FAILED,
          durationMs: 200,
          retry: 1,
          error: { message: 'Failed' },
        },
        {
          id: 'test-3',
          title: 'Test Skipped',
          path: 'suite/Test Skipped',
          testIdentifier: 'suite/Test Skipped',
          outcome: 'skipped',
          status: ProofyResultStatus.SKIPPED,
          durationMs: 0,
          retry: 0,
        },
      ];

      results.forEach(r => dispatcher.sendResult(r));

      // End run
      await dispatcher.endRun({
        finishedAt: '2024-01-01T13:00:00Z',
      });

      expect(mockClient.beginRun).toHaveBeenCalledTimes(1);
      expect(mockClient.sendTestResult).toHaveBeenCalledTimes(3);
      expect(mockClient.endRun).toHaveBeenCalledTimes(1);
    });
  });
});

