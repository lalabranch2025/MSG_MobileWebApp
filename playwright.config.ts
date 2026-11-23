import { defineConfig } from '@playwright/test'

// Exercise the compiled app and Socket.IO together on an isolated local port.
// E2E_PORT lets a second worktree run its suite at the same time.
const port = Number(process.env.E2E_PORT) || 4317
const baseURL = 'http://127.0.0.1:' + port
export default defineConfig({
  testDir: './tests',
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL,
    viewport: { width: 1440, height: 900 },
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
      // Prefer native graphics for joint video + WebGL; allow software fallback in headless CI.
      args: ['--enable-unsafe-swiftshader'],
    },
  },
  webServer: {
    command: 'npm run start',
    url: baseURL + '/health',
    env: { HOST: '127.0.0.1', PORT: String(port), CLIENT_ORIGIN: '' },
    reuseExistingServer: false,
    timeout: 30_000,
  },
})
