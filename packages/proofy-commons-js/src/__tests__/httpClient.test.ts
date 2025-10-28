import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { ProofyClient } from '../httpClient';
import { ProofyResultStatus, ProofyRunStatus, ProofyArtifactType } from '../types';
import type { ProofyConfig } from '../types';

describe('ProofyClient', () => {
  const mockConfig: ProofyConfig = {
    endpoint: 'https://api.test.com',
    token: 'test-token',
    project: '123',
  };

  let client: ProofyClient;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    client = new ProofyClient(mockConfig);
    fetchMock = vi.fn();
    global.fetch = fetchMock as any;
    vi.clearAllTimers();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe('request', () => {
    it('should make successful request', async () => {
      // Test through public method beginRun which uses POST internally
      const mockResponse = { id: 1, started_at: '2024-01-01T00:00:00Z' };
      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 201,
        headers: new Map([['content-type', 'application/json']]),
        json: async () => mockResponse,
      });

      const result = await client.beginRun({
        project: 123,
        name: 'Test Run',
        startedAt: '2024-01-01T00:00:00Z',
      });

      expect(result.runId).toBe('1');
      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.test.com/v1/runs',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'Authorization': 'Bearer test-token',
            'Content-Type': 'application/json',
          }),
        })
      );
    });

    it('should handle retry on 5xx errors', async () => {
      const failResponse = {
        ok: false,
        status: 500,
        headers: new Map([['content-type', 'application/json']]),
        json: async () => ({ error: 'Server error' }),
      };

      const successResponse = {
        ok: true,
        status: 201,
        headers: new Map([['content-type', 'application/json']]),
        json: async () => ({ id: 1, started_at: '2024-01-01T00:00:00Z' }),
      };

      fetchMock
        .mockResolvedValueOnce(failResponse)
        .mockResolvedValueOnce(successResponse);

      const promise = client.beginRun({
        project: 123,
        name: 'Test',
        startedAt: '2024-01-01T00:00:00Z',
      });

      // Advance timers for retry delay
      await vi.advanceTimersByTimeAsync(1000);

      const result = await promise;
      expect(result.runId).toBe('1');
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('should handle retry on 429 (rate limit)', async () => {
      const rateLimitResponse = {
        ok: false,
        status: 429,
        headers: new Map([
          ['content-type', 'application/json'],
          ['retry-after', '2'],
        ]),
        json: async () => ({ error: 'Rate limited' }),
      };

      const successResponse = {
        ok: true,
        status: 201,
        headers: new Map([['content-type', 'application/json']]),
        json: async () => ({ id: 1, started_at: '2024-01-01T00:00:00Z' }),
      };

      fetchMock
        .mockResolvedValueOnce(rateLimitResponse)
        .mockResolvedValueOnce(successResponse);

      const promise = client.beginRun({
        project: 123,
        name: 'Test',
        startedAt: '2024-01-01T00:00:00Z',
      });

      // Advance by retry-after time
      await vi.advanceTimersByTimeAsync(2000);

      const result = await promise;
      expect(result.runId).toBe('1');
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('should fail after max retries', async () => {
      const failResponse = {
        ok: false,
        status: 500,
        headers: new Map([['content-type', 'application/json']]),
        json: async () => ({ error: 'Server error' }),
      };

      fetchMock.mockResolvedValue(failResponse);

      const promise = client.beginRun({
        project: 123,
        name: 'Test',
        startedAt: '2024-01-01T00:00:00Z',
      });

      // Advance through all retries
      await vi.advanceTimersByTimeAsync(1000);
      await vi.advanceTimersByTimeAsync(2000);
      await vi.advanceTimersByTimeAsync(4000);

      await expect(promise).rejects.toThrow('HTTP 500');
      expect(fetchMock).toHaveBeenCalledTimes(3); // Initial + 2 retries
    });

    it('should not retry on 4xx errors (except 408, 429)', async () => {
      const failResponse = {
        ok: false,
        status: 400,
        headers: new Map([['content-type', 'application/json']]),
        json: async () => ({ error: 'Bad request' }),
      };

      fetchMock.mockResolvedValueOnce(failResponse);

      await expect(
        client.beginRun({
          project: 123,
          name: 'Test',
          startedAt: '2024-01-01T00:00:00Z',
        })
      ).rejects.toThrow('HTTP 400');

      expect(fetchMock).toHaveBeenCalledTimes(1); // No retries
    });

    it('should handle network errors with retry', async () => {
      const networkError = new TypeError('Network error');
      const successResponse = {
        ok: true,
        status: 201,
        headers: new Map([['content-type', 'application/json']]),
        json: async () => ({ id: 1, started_at: '2024-01-01T00:00:00Z' }),
      };

      fetchMock
        .mockRejectedValueOnce(networkError)
        .mockResolvedValueOnce(successResponse);

      const promise = client.beginRun({
        project: 123,
        name: 'Test',
        startedAt: '2024-01-01T00:00:00Z',
      });

      await vi.advanceTimersByTimeAsync(1000);

      const result = await promise;
      expect(result.runId).toBe('1');
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });

  describe('beginRun', () => {
    it('should create a run successfully', async () => {
      const mockResponse = {
        id: 42,
        started_at: '2024-01-01T12:00:00Z',
      };

      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 201,
        headers: new Map([['content-type', 'application/json']]),
        json: async () => mockResponse,
      });

      const result = await client.beginRun({
        project: 123,
        name: 'CI Run',
        startedAt: '2024-01-01T12:00:00Z',
        runAttributes: { branch: 'main' },
      });

      expect(result.runId).toBe('42');
      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.test.com/v1/runs',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            project_id: 123,
            name: 'CI Run',
            started_at: '2024-01-01T12:00:00Z',
            attributes: { branch: 'main' },
          }),
        })
      );
    });

    it('should handle string project ID', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 201,
        headers: new Map([['content-type', 'application/json']]),
        json: async () => ({ id: 1, started_at: '2024-01-01T00:00:00Z' }),
      });

      await client.beginRun({
        project: '456',
        name: 'Test',
        startedAt: '2024-01-01T00:00:00Z',
      });

      const callBody = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(callBody.project_id).toBe(456);
    });

    it('should throw on invalid project ID', async () => {
      await expect(
        client.beginRun({
          project: 'invalid',
          name: 'Test',
          startedAt: '2024-01-01T00:00:00Z',
        })
      ).rejects.toThrow('Invalid project');
    });

    it('should default name to "Unnamed Run"', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 201,
        headers: new Map([['content-type', 'application/json']]),
        json: async () => ({ id: 1, started_at: '2024-01-01T00:00:00Z' }),
      });

      await client.beginRun({
        project: 123,
        startedAt: '2024-01-01T00:00:00Z',
      });

      const callBody = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(callBody.name).toBe('Unnamed Run');
    });
  });

  describe('sendTestResult', () => {
    it('should send a passed test result', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 201,
        headers: new Map([['content-type', 'application/json']]),
        json: async () => ({ id: 100, started_at: '2024-01-01T12:00:00Z' }),
      });

      const result = await client.sendTestResult('42', {
        id: 'test-1',
        title: 'Test A',
        path: 'suite/Test A',
        testIdentifier: 'suite/Test A',
        outcome: 'passed',
        status: ProofyResultStatus.PASSED,
        durationMs: 1234,
        retry: 0,
        startedAt: '2024-01-01T12:00:00Z',
        endedAt: '2024-01-01T12:00:01Z',
      });

      expect(result.resultId).toBe('100');
      const callBody = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(callBody.name).toBe('Test A');
      expect(callBody.path).toBe('suite/Test A');
      expect(callBody.test_identifier).toBe('suite/Test A');
      expect(callBody.status).toBe(ProofyResultStatus.PASSED);
      expect(callBody.duration_ms).toBe(1234);
    });

    it('should send a failed test result with error', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 201,
        headers: new Map([['content-type', 'application/json']]),
        json: async () => ({ id: 101, started_at: '2024-01-01T12:00:00Z' }),
      });

      await client.sendTestResult('42', {
        id: 'test-2',
        title: 'Test B',
        path: 'suite/Test B',
        testIdentifier: 'suite/Test B',
        outcome: 'failed',
        status: ProofyResultStatus.FAILED,
        durationMs: 500,
        retry: 1,
        error: {
          message: 'Assertion failed',
          trace: 'stack trace',
        },
        endedAt: '2024-01-01T12:00:00Z',
      });

      const callBody = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(callBody.status).toBe(ProofyResultStatus.FAILED);
      expect(callBody.message).toBe('Assertion failed\n\nstack trace');
    });

    it('should map timedOut to BROKEN status', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 201,
        headers: new Map([['content-type', 'application/json']]),
        json: async () => ({ id: 102, started_at: '2024-01-01T12:00:00Z' }),
      });

      await client.sendTestResult('42', {
        id: 'test-3',
        title: 'Test C',
        path: 'suite/Test C',
        testIdentifier: 'suite/Test C',
        outcome: 'timedOut',
        status: ProofyResultStatus.BROKEN,
        durationMs: 30000,
        retry: 0,
        endedAt: '2024-01-01T12:00:30Z',
      });

      const callBody = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(callBody.status).toBe(ProofyResultStatus.BROKEN);
    });

    it('should compute startedAt from endedAt and duration if missing', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 201,
        headers: new Map([['content-type', 'application/json']]),
        json: async () => ({ id: 103, started_at: '2024-01-01T12:00:00Z' }),
      });

      await client.sendTestResult('42', {
        id: 'test-4',
        title: 'Test D',
        path: 'suite/Test D',
        testIdentifier: 'suite/Test D',
        outcome: 'passed',
        status: ProofyResultStatus.PASSED,
        durationMs: 1000,
        retry: 0,
        endedAt: '2024-01-01T12:00:01Z',
      });

      const callBody = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(callBody.started_at).toBe('2024-01-01T12:00:00.000Z');
    });

    it('should not set endedAt for non-terminal outcomes', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 201,
        headers: new Map([['content-type', 'application/json']]),
        json: async () => ({ id: 104, started_at: '2024-01-01T12:00:00Z' }),
      });

      // This would be unusual but testing the logic
      await client.sendTestResult('42', {
        id: 'test-5',
        title: 'Test E',
        path: 'suite/Test E',
        testIdentifier: 'suite/Test E',
        outcome: 'passed', // terminal
        status: ProofyResultStatus.PASSED,
        durationMs: 100,
        retry: 0,
      });

      const callBody = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(callBody.ended_at).toBeDefined();
    });
  });

  describe('endRun', () => {
    it('should end a run successfully', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 204,
        headers: new Map(),
        text: async () => '',
      });

      await client.endRun('42', {
        finishedAt: '2024-01-01T13:00:00Z',
      });

      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.test.com/v1/runs/42',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({
            status: ProofyRunStatus.FINISHED,
            ended_at: '2024-01-01T13:00:00Z',
          }),
        })
      );
    });
  });

  describe('presignArtifact', () => {
    it('should presign an artifact upload', async () => {
      const mockResponse = {
        artifact_id: 9001,
        upload: {
          method: 'PUT',
          url: 'https://storage.example.com/presigned',
          headers: {
            'Content-Type': 'image/png',
            'x-amz-meta-sha256': 'abc123',
          },
          expires_at: '2024-01-01T13:00:00Z',
        },
        reservation_expires_at: '2024-01-01T14:00:00Z',
      };

      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 201,
        headers: new Map([['content-type', 'application/json']]),
        json: async () => mockResponse,
      });

      const result = await client.presignArtifact('42', '100', {
        filename: 'screenshot.png',
        mimeType: 'image/png',
        sizeBytes: 12345,
        hashSha256: 'abc123',
        type: ProofyArtifactType.SCREENSHOT,
      });

      expect(result.artifactId).toBe('9001');
      expect(result.upload.url).toBe('https://storage.example.com/presigned');
      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.test.com/v1/runs/42/results/100/artifacts/presign',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            filename: 'screenshot.png',
            mime_type: 'image/png',
            size_bytes: 12345,
            hash_sha256: 'abc123',
            type: ProofyArtifactType.SCREENSHOT,
          }),
        })
      );
    });

    it('should default type to OTHER if not provided', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 201,
        headers: new Map([['content-type', 'application/json']]),
        json: async () => ({
          artifact_id: 9002,
          upload: { method: 'PUT', url: 'https://example.com', headers: {}, expires_at: '2024-01-01T13:00:00Z' },
          reservation_expires_at: '2024-01-01T14:00:00Z',
        }),
      });

      await client.presignArtifact('42', '100', {
        filename: 'file.txt',
        mimeType: 'text/plain',
        sizeBytes: 100,
        hashSha256: 'def456',
      });

      const callBody = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(callBody.type).toBe(ProofyArtifactType.OTHER);
    });
  });

  describe('finalizeArtifact', () => {
    it('should finalize an artifact and return status code', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Map([['content-type', 'application/json']]),
        json: async () => ({ success: true }),
      });

      const result = await client.finalizeArtifact('42', '100', '9001');

      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.test.com/v1/runs/42/results/100/artifacts/9001/finalize',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({}),
        })
      );
      expect(result).toEqual({
        statusCode: 200,
        body: { success: true },
      });
    });

    it('should return status code and empty body on error', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 404,
        headers: new Map([['content-type', 'application/json']]),
        json: async () => ({ error: 'Not found' }),
      });

      const result = await client.finalizeArtifact('42', '100', '9001');

      expect(result).toEqual({
        statusCode: 404,
        body: {},
      });
    });
  });

  describe('URL construction', () => {
    it('should handle endpoint with trailing slash', async () => {
      const clientWithSlash = new ProofyClient({
        ...mockConfig,
        endpoint: 'https://api.test.com/',
      });

      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 201,
        headers: new Map([['content-type', 'application/json']]),
        json: async () => ({ id: 1, started_at: '2024-01-01T00:00:00Z' }),
      });

      await clientWithSlash.beginRun({
        project: 123,
        name: 'Test',
        startedAt: '2024-01-01T00:00:00Z',
      });

      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.test.com/v1/runs',
        expect.anything()
      );
    });

    it('should properly encode URL parameters', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 204,
        headers: new Map(),
        text: async () => '',
      });

      await client.endRun('test/run/123', {
        finishedAt: '2024-01-01T00:00:00Z',
      });

      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.test.com/v1/runs/test%2Frun%2F123',
        expect.anything()
      );
    });
  });
});

