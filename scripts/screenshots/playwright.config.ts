// Screenshots for the report (not part of `npm run check`):
//   npx playwright test -c scripts/screenshots/playwright.config.ts
// Same server and settings as the e2e tests (test database, mock market, mock LLM). Images go to docs/screenshots/.
import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const PORT = 3100;

export default defineConfig({
  testDir: '.',
  timeout: 300_000,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  outputDir: '../../e2e/test-results/screenshots',
  use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${PORT}`, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', timezoneId: 'Asia/Ho_Chi_Minh' },
  webServer: {
    command: 'node start-server.mjs',
    cwd: resolve(__dirname, '../../e2e'),
    url: `http://localhost:${PORT}/api/v1/health`,
    timeout: 180_000,
    reuseExistingServer: false,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
