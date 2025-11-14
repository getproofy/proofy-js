# Proofy Test Context API - Usage Examples

## Configuration

### 1. Playwright Configuration

In the `playwright.config.ts` file:

```typescript
import { defineConfig } from '@playwright/test';

export default defineConfig({
  reporter: [
    [
      'proofy-playwright-reporter',
      {
        endpoint: 'https://api.proofy.io',
        token: process.env.PROOFY_TOKEN,
        project: 'my-project',
      },
    ],
  ],
});
```

### 2. Usage in Tests

Import the available functions:

```typescript
import { test } from '@playwright/test';
import {
  attribute,
  attributes,
  severity,
  Severity,
  description,
  link,
  links,
  customField,
  attachment,
  attachmentPath,
} from 'proofy-js';
```

## Examples

### Basic Metadata

#### Attributes

```typescript
test('login test', async ({ page }) => {
  // Single attribute
  await attribute('environment', 'staging');
  await attribute('browser', 'chromium');
  
  // Multiple attributes at once
  await attributes(
    { name: 'feature', value: 'login' },
    { name: 'priority', value: 'high' },
    { name: 'team', value: 'frontend' }
  );

  // ... test logic
});
```

#### Severity

```typescript
test('critical security test', async ({ page }) => {
  await severity(Severity.CRITICAL);
  
  // Available levels:
  // - Severity.CRITICAL
  // - Severity.HIGH
  // - Severity.MEDIUM
  // - Severity.LOW
  
  // ... test logic
});
```

#### Description

```typescript
test('user registration', async ({ page }) => {
  await description(
    'This test verifies the complete user registration flow including ' +
    'email validation, password requirements, and confirmation email sending.'
  );
  
  // ... test logic
});
```

### Links

```typescript
test('feature test', async ({ page }) => {
  // Single link
  await link('https://jira.example.com/TICKET-123', 'Related Ticket', 'issue');
  
  // Multiple links at once
  await links(
    { url: 'https://github.com/example/repo/pull/42', name: 'PR #42', type: 'pull-request' },
    { url: 'https://confluence.example.com/page/123', name: 'Documentation' }
  );
  
  // ... test logic
});
```

### Custom Fields

```typescript
test('advanced test', async ({ page }) => {
  // Custom fields can take any JSON-serializable values
  await customField('testType', 'smoke');
  await customField('retryCount', 0);
  await customField('tags', ['regression', 'critical', 'automated']);
  await customField('metadata', {
    executionTime: new Date().toISOString(),
    buildNumber: process.env.BUILD_NUMBER,
    commitHash: process.env.GIT_COMMIT,
  });
  
  // ... test logic
});
```

### Attachments

#### Screenshot as Attachment

```typescript
test('visual test with screenshot', async ({ page }) => {
  await page.goto('https://example.com');
  
  // Capture screenshot
  const screenshot = await page.screenshot();
  await attachment('homepage', screenshot, 'image/png');
  
  // ... test logic
});
```

#### Text/JSON as Attachment

```typescript
test('API response validation', async ({ page }) => {
  // Simulated API response
  const apiResponse = {
    status: 'success',
    data: { userId: 123, name: 'Test User' },
  };
  
  const responseJson = JSON.stringify(apiResponse, null, 2);
  await attachment('api-response', responseJson, 'application/json');
  
  // Text log
  const testLog = `
    Test Steps:
    1. Called /api/users endpoint
    2. Validated response structure
    3. Checked user data
  `;
  await attachment('test-log', testLog, 'text/plain');
  
  // ... test logic
});
```

#### File Path as Attachment

```typescript
test('attach existing file', async ({ page }) => {
  // Attach an existing file
  await attachmentPath('test-data', './fixtures/test-data.json', 'application/json');
  await attachmentPath('report', './reports/test-report.html', 'text/html');
  
  // ... test logic
});
```

### Comprehensive Example

```typescript
test('comprehensive test with all metadata', async ({ page }) => {
  // Description and Severity
  await description('Comprehensive e2e test for checkout flow');
  await severity(Severity.CRITICAL);
  
  // Attributes
  await attributes(
    { name: 'feature', value: 'checkout' },
    { name: 'environment', value: 'staging' },
    { name: 'testType', value: 'e2e' }
  );
  
  // Links
  await links(
    { url: 'https://jira.example.com/TICKET-456', name: 'User Story', type: 'story' },
    { url: 'https://github.com/example/repo/issues/789', name: 'Bug Report', type: 'issue' }
  );
  
  // Custom Fields
  await customField('checkoutVersion', '2.3.0');
  await customField('paymentMethod', 'credit-card');
  await customField('tags', ['checkout', 'payment', 'critical-path']);
  
  // Test execution
  await page.goto('https://example.com/checkout');
  
  // Screenshot at the start
  const initialScreen = await page.screenshot();
  await attachment('checkout-initial', initialScreen, 'image/png');
  
  // ... perform checkout steps ...
  
  // Screenshot after completion
  const finalScreen = await page.screenshot();
  await attachment('checkout-complete', finalScreen, 'image/png');
  
  // Execution log
  const executionLog = {
    startTime: new Date().toISOString(),
    steps: ['navigate', 'add-to-cart', 'enter-details', 'confirm'],
    duration: 5000,
  };
  await attachment('execution-log', JSON.stringify(executionLog, null, 2), 'application/json');
});
```

## Auto-configuration

The API configures itself automatically when you use the Proofy reporter. You don't need to do anything besides importing the functions in your tests.

If you want to configure the context manually (e.g., for a custom framework):

```typescript
import { setGlobalProofyTestContext, ProofyTestContext } from 'proofy-js';

class MyCustomTestContext implements ProofyTestContext {
  // ... implementation
}

setGlobalProofyTestContext(new MyCustomTestContext());
```

## TypeScript Support

All functions are fully typed:

```typescript
import type { 
  Attribute, 
  Link, 
  Attachment, 
  ProofyTestContext 
} from 'proofy-js';

// Types are automatically checked
await attribute('key', 'value'); // ✓
await attribute('key', 123); // ✗ TypeScript error

await severity(Severity.CRITICAL); // ✓
await severity('invalid'); // ✗ TypeScript error
```

## Best Practices

1. **Add metadata at the start of the test** - makes identification and organization easier
2. **Use severity** - helps prioritize issues
3. **Add description** - especially for complex tests
4. **Link to external resources** - tickets, documentation, PRs
5. **Attachments for debugging** - screenshots, logs, API responses
6. **Custom fields for metrics** - execution time, environment, versions
7. **Attributes for categorization** - feature, team, test type

## Troubleshooting

### API not working / metadata not being sent

1. Check that the reporter is configured correctly in `playwright.config.ts`
2. Check that `proofy-js` and `proofy-playwright-reporter` are installed
3. Ensure you are using `await` before API calls

### TypeScript errors

```bash
# Make sure you have type definitions installed
npm install --save-dev @types/node
```

### Attachments are not being sent

- Verify that the content type is correct
- For Buffers: use `image/png`, `image/jpeg`, etc.
- For text: use `text/plain`, `application/json`, etc.

