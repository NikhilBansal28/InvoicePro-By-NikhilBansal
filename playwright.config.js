import { defineConfig, devices } from '@playwright/test';

// Set PW_CHANNEL=msedge or PW_CHANNEL=chrome to use a browser already installed on this machine.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], channel: process.env.PW_CHANNEL || undefined } }],
  webServer: { command: 'node tools/serve.mjs', url: 'http://localhost:5173', reuseExistingServer: !process.env.CI },
});
