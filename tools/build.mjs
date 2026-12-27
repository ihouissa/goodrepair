// Builds the screens into a folder of their own, with a name made from the code: .builds/<code>.
// A server that runs keeps its folder, so a new build, a test and a demo never disturb each other.
import { spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync } from 'node:fs'
import { join } from 'node:path'
const root = join(import.meta.dirname, '..'), home = join(root, '.builds')
export function codeOf() {
  const h = createHash('sha256'), add = f => { h.update(f); h.update(readFileSync(join(root, f))) }
  for (const f of ['index.html', 'vite.config.ts', 'package-lock.json']) add(f)
  for (const d of ['src', 'shared', 'public']) for (const f of readdirSync(join(root, d), { recursive: true }).map(String).sort()) if (statSync(join(root, d, f)).isFile()) add(join(d, f))
  return h.digest('hex').slice(0, 16)
}
export function build() {
  const code = codeOf(), dir = join(home, code), done = join(dir, 'index.html')
  if (existsSync(done)) { utimesSync(dir, new Date(), new Date()); return dir }
  mkdirSync(home, { recursive: true }); const tmp = join(home, `.making-${process.pid}-${randomBytes(4).toString('hex')}`)
  const r = spawnSync(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'warn'], { cwd: root, stdio: 'inherit', env: { ...process.env, OUT: tmp } })
  if (r.status) { rmSync(tmp, { recursive: true, force: true }); console.error('The screens could not be built.'); process.exit(r.status) }
  rmSync(`${tmp}.cache`, { recursive: true, force: true })
  // The last step is one move. If another start was faster, its folder is just as good.
  try { renameSync(tmp, dir) } catch (e) { rmSync(tmp, { recursive: true, force: true }); if (!existsSync(done)) throw e }
  // Old folders stay for two weeks: a page that is still open may ask for a part of them
  for (const d of readdirSync(home)) if (d !== code && Date.now() - statSync(join(home, d)).mtimeMs > 14 * 864e5) rmSync(join(home, d), { recursive: true, force: true })
  return dir
}
if (process.argv[1] === import.meta.filename) console.log(build())
