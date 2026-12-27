import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { makeApp, ROOT } from '../server/app.ts'

const make = () => new Promise<{ code: number | null; out: string }>(ok => { const p = spawn(process.execPath, [join(ROOT, 'tools/build.mjs')]); let out = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d); p.on('exit', code => ok({ code, out })) })
test('three builds at the same moment do not disturb each other, and a running server keeps its files', async () => {
  const all = await Promise.all([make(), make(), make()]); assert.deepEqual(all.map(r => r.code), [0, 0, 0], all.map(r => r.out).join('\n')); const dir = all[0].out.trim().split('\n').at(-1)!; assert.equal(new Set(all.map(r => r.out.trim().split('\n').at(-1))).size, 1)
  const data = mkdtempSync(join(tmpdir(), 'pa-b-')), other = join(ROOT, '.builds', 'test-newer'), { app } = await makeApp(data, { screens: dir })
  try {
    const page = (await app.inject('/')).body; for (const f of page.match(/\/(assets\/)?[\w.-]+\.(js|css)/g)!) assert.equal((await app.inject(f)).statusCode, 200, f)
    // A part of another build, for a page that was open before the update
    cpSync(dir, other, { recursive: true }); writeFileSync(join(other, 'assets', 'old-part.js'), 'export {}'); const r = await app.inject('/assets/old-part.js'); assert.equal(r.statusCode, 200); assert.match(String(r.headers['content-type']), /javascript/); assert.equal((await app.inject('/assets/..%2f..%2fpackage.json')).statusCode, 404); assert.equal((await app.inject('/assets/none.js')).statusCode, 404)
  } finally { await app.close(); rmSync(other, { recursive: true, force: true }); rmSync(data, { recursive: true, force: true }) }
})
