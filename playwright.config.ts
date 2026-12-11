import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: 'browser.spec.ts',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:4179/chore-loom/',
    browserName: 'chromium',
    viewport: { width: 1440, height: 1000 },
    launchOptions: { args: ['--disable-gpu'], executablePath: process.env.CHORE_CHROMIUM },
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4179 --strictPort --base /chore-loom/',
    url: 'http://127.0.0.1:4179/chore-loom/',
    reuseExistingServer: !process.env.CI,
  },
});
