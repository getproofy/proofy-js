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
  reporter: [ [ ProofyPlaywrightReporter, { endpoint: 'https://api.proofy.io', apiKey: process.env.PROOFY_API_KEY } ] ],
};

export default config;
```

## Options

- `endpoint`: Proofy API endpoint
- `apiKey`: authentication key
- `project`: project identifier
- `runAttributes`: arbitrary run metadata

