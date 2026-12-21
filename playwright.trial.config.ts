import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/trial',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:8789', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], channel: 'msedge' } }],
  webServer: [
    { command: 'node tests/peer-server.mjs', url: 'http://127.0.0.1:9001', reuseExistingServer: false },
    {
      command: 'npm run dev:trial -- --port 8789 --bypass-lock',
      url: 'http://127.0.0.1:8789',
      reuseExistingServer: false,
      env: { VITE_PEER_HOST: '127.0.0.1', VITE_PEER_PORT: '9001', VITE_PEER_SECURE: 'false' },
    },
  ],
});
