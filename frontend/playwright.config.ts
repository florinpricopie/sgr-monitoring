import { defineConfig } from '@playwright/test';

const baseURL = process.env.SGR_E2E_URL;
if (!baseURL) throw new Error('Run npm run test:e2e to start an isolated stack.');

export default defineConfig({
  testDir: './tests/e2e',
  outputDir: process.env.SGR_E2E_MODE === 'realtime' ? 'test-results/realtime' : 'test-results/polling',
  ...(process.env.SGR_E2E_MODE === 'realtime'
    ? { testMatch: ['**/incident.spec.ts', '**/realtime.spec.ts', '**/reconciliation.spec.ts'] }
    : { testIgnore: '**/realtime.spec.ts' }),
  workers: 1,
  expect: { timeout: 15_000 },
  timeout: 60_000,
  use: { baseURL, browserName: 'chromium', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
});
