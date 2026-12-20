import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:8788', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], channel: 'msedge' } }],
  webServer: {
    command: 'node server/index.mjs',
    url: 'http://127.0.0.1:8788/api/info',
    reuseExistingServer: false,
    env: { PORT: '8788', DATA_DIR: '.test-data/e2e', SHOP_NAME: 'The print counter' },
  },
});
