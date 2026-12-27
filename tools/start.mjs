// Builds the screens when the code changed, then starts the server.
import { spawn } from 'node:child_process'
import { join } from 'node:path'
const root = join(import.meta.dirname, '..'), gulf = process.argv.includes('--gulf'), sample = gulf || process.argv.includes('--sample'), [a, b] = process.versions.node.split('.').map(Number)
if (a < 22 || (a === 22 && b < 18)) { console.error(`You need Node 22.18 or newer. This is ${process.versions.node}. Get it from https://nodejs.org`); process.exit(1) }
const { build } = await import('./build.mjs'), screens = build()
const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', join(root, 'server/index.ts')], { cwd: root, stdio: 'inherit', env: { ...process.env, SCREENS: screens, ...(process.argv.includes('--open') ? { TEST_SIGN_IN: 'on' } : {}), ...(sample ? { SAMPLE: gulf ? 'gulf' : 'nz', DATA: process.env.DATA ?? join(root, gulf ? 'data-sample-gulf' : 'data-sample') } : {}) } })
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => p.kill(s))
p.on('exit', c => process.exit(c ?? 0))
