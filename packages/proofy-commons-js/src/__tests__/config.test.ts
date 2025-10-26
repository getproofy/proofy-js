import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { resolveProofyConfig, assertValidConfig } from '../config';
import type { ProofyConfig } from '../types';

describe('config', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    // Clear relevant env vars before each test
    delete process.env.PROOFY_ENDPOINT;
    delete process.env.PROOFY_TOKEN;
    delete process.env.PROOFY_API_KEY;
    delete process.env.PROOFY_PROJECT;
    delete process.env.PROOFY_MODE;
    delete process.env.PROOFY_CONCURRENCY;
  });

  afterEach(() => {
    // Restore original environment
    process.env = { ...originalEnv };
  });

  describe('resolveProofyConfig', () => {
    it('should resolve config from partial options', () => {
      const config = resolveProofyConfig({
        endpoint: 'https://api.example.com',
        token: 'test-token',
        project: '123',
      });

      expect(config.endpoint).toBe('https://api.example.com');
      expect(config.token).toBe('test-token');
      expect(config.project).toBe('123');
      expect(config.mode).toBe('live');
    });

    it('should resolve config from environment variables', () => {
      process.env.PROOFY_ENDPOINT = 'https://env.example.com';
      process.env.PROOFY_TOKEN = 'env-token';
      process.env.PROOFY_PROJECT = '456';
      process.env.PROOFY_MODE = 'batch';

      const config = resolveProofyConfig();

      expect(config.endpoint).toBe('https://env.example.com');
      expect(config.token).toBe('env-token');
      expect(config.project).toBe('456');
      expect(config.mode).toBe('batch');
    });

    it('should prefer partial options over environment variables', () => {
      process.env.PROOFY_ENDPOINT = 'https://env.example.com';
      process.env.PROOFY_TOKEN = 'env-token';

      const config = resolveProofyConfig({
        endpoint: 'https://partial.example.com',
        token: 'partial-token',
      });

      expect(config.endpoint).toBe('https://partial.example.com');
      expect(config.token).toBe('partial-token');
    });

    it('should support PROOFY_API_KEY as fallback for token', () => {
      process.env.PROOFY_API_KEY = 'api-key-token';

      const config = resolveProofyConfig();

      expect(config.token).toBe('api-key-token');
    });

    it('should prefer PROOFY_TOKEN over PROOFY_API_KEY', () => {
      process.env.PROOFY_TOKEN = 'token-value';
      process.env.PROOFY_API_KEY = 'api-key-value';

      const config = resolveProofyConfig();

      expect(config.token).toBe('token-value');
    });

    it('should default mode to "live"', () => {
      const config = resolveProofyConfig({
        endpoint: 'https://api.example.com',
        token: 'test-token',
      });

      expect(config.mode).toBe('live');
    });

    it('should support all mode values', () => {
      const modes: Array<ProofyConfig['mode']> = ['live', 'lazy', 'batch'];

      modes.forEach((mode) => {
        const config = resolveProofyConfig({ mode });
        expect(config.mode).toBe(mode);
      });
    });

    it('should resolve concurrency from partial', () => {
      const config = resolveProofyConfig({ concurrency: 5 });
      expect(config.concurrency).toBe(5);
    });

    it('should resolve concurrency from environment', () => {
      process.env.PROOFY_CONCURRENCY = '10';
      const config = resolveProofyConfig();
      expect(config.concurrency).toBe(10);
    });

    it('should prefer env concurrency over partial', () => {
      process.env.PROOFY_CONCURRENCY = '15';
      const config = resolveProofyConfig({ concurrency: 5 });
      expect(config.concurrency).toBe(15);
    });

    it('should floor concurrency values', () => {
      const config = resolveProofyConfig({ concurrency: 5.7 });
      expect(config.concurrency).toBe(5);
    });

    it('should enforce minimum concurrency of 1', () => {
      const config = resolveProofyConfig({ concurrency: 0.5 });
      expect(config.concurrency).toBe(1);
    });

    it('should ignore invalid concurrency values', () => {
      process.env.PROOFY_CONCURRENCY = 'invalid';
      const config = resolveProofyConfig();
      expect(config.concurrency).toBeUndefined();
    });

    it('should ignore negative concurrency values', () => {
      const config = resolveProofyConfig({ concurrency: -5 });
      expect(config.concurrency).toBeUndefined();
    });

    it('should preserve runAttributes', () => {
      const attrs = { branch: 'main', commit: 'abc123' };
      const config = resolveProofyConfig({ runAttributes: attrs });
      expect(config.runAttributes).toEqual(attrs);
    });

    it('should return empty strings when no config provided', () => {
      const config = resolveProofyConfig();
      expect(config.endpoint).toBe('');
      expect(config.token).toBe('');
    });

    it('should handle numeric project values', () => {
      const config = resolveProofyConfig({ project: 789 });
      expect(config.project).toBe(789);
    });
  });

  describe('assertValidConfig', () => {
    it('should pass validation for valid config', () => {
      const config: ProofyConfig = {
        endpoint: 'https://api.example.com',
        token: 'test-token',
        project: '123',
      };

      expect(() => assertValidConfig(config)).not.toThrow();
    });

    it('should pass validation for numeric project', () => {
      const config: ProofyConfig = {
        endpoint: 'https://api.example.com',
        token: 'test-token',
        project: 456,
      };

      expect(() => assertValidConfig(config)).not.toThrow();
    });

    it('should throw when endpoint is missing', () => {
      const config: ProofyConfig = {
        endpoint: '',
        token: 'test-token',
        project: '123',
      };

      expect(() => assertValidConfig(config)).toThrow('Proofy endpoint is required');
    });

    it('should throw when token is missing', () => {
      const config: ProofyConfig = {
        endpoint: 'https://api.example.com',
        token: '',
        project: '123',
      };

      expect(() => assertValidConfig(config)).toThrow('Proofy token is required');
    });

    it('should throw when project is missing', () => {
      const config: ProofyConfig = {
        endpoint: 'https://api.example.com',
        token: 'test-token',
      };

      expect(() => assertValidConfig(config)).toThrow('Proofy project is required');
    });

    it('should throw when project is not a number or string', () => {
      const config = {
        endpoint: 'https://api.example.com',
        token: 'test-token',
        project: true,
      } as unknown as ProofyConfig;

      expect(() => assertValidConfig(config)).toThrow('Proofy project must be a number or string');
    });

    it('should throw when project string is not a valid integer', () => {
      const config: ProofyConfig = {
        endpoint: 'https://api.example.com',
        token: 'test-token',
        project: '123.45',
      };

      expect(() => assertValidConfig(config)).toThrow('Proofy project must be a valid integer');
    });

    it('should throw when project string is not numeric', () => {
      const config: ProofyConfig = {
        endpoint: 'https://api.example.com',
        token: 'test-token',
        project: 'abc',
      };

      expect(() => assertValidConfig(config)).toThrow('Proofy project must be a valid integer');
    });

    it('should accept valid integer string project', () => {
      const config: ProofyConfig = {
        endpoint: 'https://api.example.com',
        token: 'test-token',
        project: '123',
      };

      expect(() => assertValidConfig(config)).not.toThrow();
    });
  });
});

