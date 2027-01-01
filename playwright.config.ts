import { defineConfig } from '@playwright/test'
const target = process.env.BASE_URL
export default defineConfig({
  testDir: './tests',
  testMatch: /.*\.spec\.ts/,
  workers: 2,
  timeout: 30_000,
  reporter: 'list',
  use: {
    baseURL: target || 'http://127.0.0.1:4372/',
    viewport: { width: 1440, height: 960 },
    screenshot: 'only-on-failure',
  },
  webServer: target
    ? undefined
    : {
        command: 'PORT=4372 node dist/server/index.js',
        url: 'http://127.0.0.1:4372/api/health',
        reuseExistingServer: false,
        env: { GEMINI_API_KEY: '' },
      },
})
