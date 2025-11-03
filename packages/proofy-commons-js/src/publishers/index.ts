import type { ProofyConfig } from '../types';
import type { ProofyPublisher, PublisherContext } from './types';
// Note: avoid static imports here to prevent cycles and spurious resolution errors in some tooling

export * from './types';

type PublisherConstructor = new (ctx: PublisherContext, config: ProofyConfig) => ProofyPublisher;

export function createPublisher(
  mode: NonNullable<ProofyConfig['mode']>,
  ctx: PublisherContext,
  config: ProofyConfig
): ProofyPublisher {
  if (mode === 'live') {
    const { LivePublisher } = require('./live') as {
      LivePublisher: PublisherConstructor;
    };
    return new LivePublisher(ctx, config);
  }
  if (mode === 'batch') {
    const { BatchPublisher } = require('./batch') as {
      BatchPublisher: PublisherConstructor;
    };
    return new BatchPublisher(ctx, config);
  }
  // default to lazy
  const { LazyPublisher } = require('./lazy') as {
    LazyPublisher: PublisherConstructor;
  };
  return new LazyPublisher(ctx, config);
}
