import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.mjs',
  workers: 1,
  timeout: 45000,
  use: {
    baseURL: 'http://127.0.0.1:4182/my-repository/',
    viewport: { width: 1280, height: 720 },
    screenshot: 'only-on-failure',
    reducedMotion: 'reduce',
  },
  projects: ['chromium', 'firefox', 'webkit'].map((browserName) => ({
    name: browserName,
    use: {
      browserName,
      launchOptions: {
        executablePath: process.env[browserName.toUpperCase() + '_PATH'] || undefined,
      },
    },
  })),
  webServer: { command: 'node tests/server.mjs', url: 'http://127.0.0.1:4182/my-repository/' },
})
