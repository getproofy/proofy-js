# proofy-playwright-reporter

Playwright Test reporter that forwards results to Proofy backend.

## Install

```bash
npm i -D proofy-playwright-reporter
```

## Usage

In your `playwright.config.ts`:

```ts
import type { PlaywrightTestConfig } from '@playwright/test';
import { ProofyPlaywrightReporter } from 'proofy-playwright-reporter';

const config: PlaywrightTestConfig = {
  reporter: [
    [
      ProofyPlaywrightReporter,
      { endpoint: 'https://api.proofy.io', token: process.env.PROOFY_TOKEN },
    ],
  ],
};

export default config;
```

The reporter uses `proofy-commons-js` under the hood for config resolution and async API calls. You can also configure via environment variables:

- `PROOFY_ENDPOINT`
- `PROOFY_TOKEN`
- `PROOFY_PROJECT`
- `PROOFY_MODE` (one of `live`, `lazy`, `batch`)

## Options

- `endpoint`: Proofy API endpoint
- `token`: authentication token
- `project`: project identifier
- `runAttributes`: arbitrary run metadata
