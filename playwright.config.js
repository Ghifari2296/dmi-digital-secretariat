import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  timeout: 30_000,
  expect: { timeout: 7_000 },
  use: {
    baseURL: 'http://127.0.0.1:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run dev:all',
    url: ['http://127.0.0.1:5173', 'http://127.0.0.1:4000/api/health'],
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      API_HOST: '127.0.0.1',
      API_PORT: '4000',
      DB_PATH: process.env.DB_PATH || './server/data/e2e.sqlite',
      FRONTEND_ORIGINS: 'http://127.0.0.1:5173,http://localhost:5173',
    },
  },
});
