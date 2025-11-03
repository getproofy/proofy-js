import type { ProofyConfig } from './types';

export function resolveProofyConfig(partial: Partial<ProofyConfig> = {}): ProofyConfig {
  const endpoint = partial.endpoint ?? process.env.PROOFY_ENDPOINT ?? '';
  const token = partial.token ?? process.env.PROOFY_TOKEN ?? process.env.PROOFY_API_KEY ?? '';
  const project = partial.project ?? process.env.PROOFY_PROJECT;
  const mode = partial.mode ?? (process.env.PROOFY_MODE as ProofyConfig['mode']) ?? 'live';
  const runAttributes = partial.runAttributes;
  const envConcurrency = Number(process.env.PROOFY_CONCURRENCY);
  const concurrency =
    Number.isFinite(envConcurrency) && envConcurrency > 0
      ? Math.max(1, Math.floor(envConcurrency))
      : typeof partial.concurrency === 'number' && partial.concurrency > 0
        ? Math.max(1, Math.floor(partial.concurrency))
        : undefined;

  const envBatchSize = Number(process.env.PROOFY_BATCH_SIZE);
  const batchSize =
    Number.isFinite(envBatchSize) && envBatchSize > 0
      ? Math.max(1, Math.floor(envBatchSize))
      : typeof partial.batchSize === 'number' && partial.batchSize > 0
        ? Math.max(1, Math.floor(partial.batchSize))
        : undefined;

  return { endpoint, token, project, mode, runAttributes, concurrency, batchSize } as ProofyConfig;
}

export function assertValidConfig(config: ProofyConfig): void {
  if (!config.endpoint) throw new Error('Proofy endpoint is required');
  if (!config.token) throw new Error('Proofy token is required');
  if (!config.project) throw new Error('Proofy project is required');
  if (typeof config.project !== 'number' && typeof config.project !== 'string')
    throw new Error('Proofy project must be a number or string');
  if (typeof config.project === 'string' && !Number.isInteger(Number(config.project)))
    throw new Error('Proofy project must be a valid integer');
}
