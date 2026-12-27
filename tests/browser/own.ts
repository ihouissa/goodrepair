import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const free = () => new Promise<number>(ok => { const s = createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as { port: number }).port; s.close(() => ok(p)) }) })
/** A server only for this test: for restore, and for email. */
export async function ownServer(sample = false) {
  const dir = mkdtempSync(join(tmpdir(), 'pa-own-')), port = await free(), p = spawn(process.execPath, ['tools/start.mjs', ...(sample ? ['--sample'] : [])], { env: { ...process.env, PORT: String(port), DATA: dir, RATE: '1000000' }, stdio: 'ignore' }), base = `http://localhost:${port}`
  for (let i = 0; i < 150; i++) { try { if ((await fetch(`${base}/api/me`)).ok) break } catch { /* not yet */ } await new Promise(r => setTimeout(r, 200)) }
  return { base, dir, stop: async () => { const end = new Promise(r => p.on('exit', r)); p.kill('SIGTERM'); await end; rmSync(dir, { recursive: true, force: true }) } }
}
