import { defineConfig } from '@playwright/test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
// A new sample database for each run. It never touches your own data.
process.env.PA_TEST_DATA ??= join(tmpdir(), `property-app-test-${Date.now()}`)
// SAFARI=1: the same tests with WebKit, the engine of Safari. It is the nearest check without an iPhone, not the same as one.
const safari = !!process.env.SAFARI, port = Number(process.env.TEST_PORT ?? 4399)
// The test computers of GitHub draw 3D without a graphics card, so they get more time. The checks are the same.
const slow = !!process.env.CI
export default defineConfig({
  testDir: 'tests/browser', workers: slow ? 2 : 3, fullyParallel: true, timeout: slow ? 120_000 : 45_000, expect: { timeout: slow ? 20_000 : 5_000 }, retries: 0, reporter: [['list']], forbidOnly: !!process.env.CI,
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure', actionTimeout: slow ? 30_000 : 12_000, launchOptions: { args: safari ? [] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', ...(process.env.CI ? [] : ['--no-sandbox'])] } },
  projects: [{ name: 'computer', use: { browserName: safari ? 'webkit' : 'chromium', viewport: { width: 1360, height: 860 } } }, { name: 'phone', use: { browserName: safari ? 'webkit' : 'chromium', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } }],
  webServer: { command: 'node tools/start.mjs --gulf', url: `http://localhost:${port}/api/me`, env: { RATE: '1000000', PORT: String(port), DATA: process.env.PA_TEST_DATA }, timeout: 60_000 },
})
