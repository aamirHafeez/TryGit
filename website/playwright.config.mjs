import { fileURLToPath } from 'node:url'
import config from '../playwright.config.mjs'

export default {
  ...config,
  testDir: '.',
  testMatch: '**/start.spec.mjs',
  webServer: { ...config.webServer, cwd: fileURLToPath(new URL('../', import.meta.url)) },
}
