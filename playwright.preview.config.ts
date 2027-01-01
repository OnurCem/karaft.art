import { defineConfig, devices } from '@playwright/test';

const previewUrl = 'http://127.0.0.1:4322';

export default defineConfig({
  testDir: './tests/preview-e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: previewUrl,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command:
      'npm run build:preview && python3 -m http.server 4322 --bind 127.0.0.1 --directory dist',
    url: `${previewUrl}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
