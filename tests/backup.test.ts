import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { get as httpGet } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { buffer } from 'node:stream/consumers'
import { Readable } from 'node:stream'
import yazl from 'yazl'
import { codeAt, stepOf } from '../server/second.ts'
import { lookAt, shut, unshut } from '../server/backup.ts'
import { SCHEMA } from '../server/db.ts'
import { PASS, photo, start } from './helpers.ts'

let s: Awaited<ReturnType<typeof start>>, a: Awaited<ReturnType<typeof s.place>>, pic: Buffer, pid: string; const KEY = 'a good long password'
before(async () => { s = await start(); a = await s.place('Before'); pid = (await s.boss.upload({ owner_type: 'item', owner_id: a.item, kind: 'photo' }, await photo())).body.id; pic = readFileSync(join(s.dir, 'files', `${pid}.jpg`)) }); after(() => s.stop())
const take = async (password: string | null, x = s) => { const { path } = (await x.boss('POST', '/api/backup', { password })).body, r = await fetch(x.base + path, { headers: { cookie: x.boss.cookie() } }); assert.equal((await x.boss('GET', path)).status, 404, 'one time'); assert.equal(r.status, 200); return Buffer.from(await r.arrayBuffer()) }
const look = async (d: Uint8Array, password = '', x = s, cookie = s.boss.cookie()) => { const f = new FormData(); f.append('password', password); f.append('file', new Blob([d as BlobPart]), 'b'); const r = await fetch(`${x.base}/api/restore/look`, { method: 'POST', headers: { cookie }, body: f }); return { status: r.status, body: await r.json() } }

test('round trip: with a password, after changes, with every file; the old data stays', async () => {
  const b = await take(KEY); assert.ok(!b.includes(Buffer.from('SQLite format')) && !b.includes(Buffer.from('Before'))); await s.boss('PATCH', `/api/properties/${a.property}`, { name: 'After' }); await s.boss('DELETE', `/api/files/${pid}`); assert.ok(!existsSync(join(s.dir, 'files', `${pid}.jpg`)))
  assert.match((await look(b)).body.error, /has a password/); assert.match((await look(b, 'wrong password 1')).body.error, /password is wrong/); const l = (await look(b, KEY)).body; assert.deepEqual([l.counts.properties, l.counts.files, l.missing, l.locked, l.managers], [1, 1, 0, true, ['boss@example.test']]); assert.equal(s.db.get('properties', a.property)!.name, 'After', 'looking changes nothing')
  assert.equal((await s.boss('POST', '/api/restore/go', { id: l.id, yes: 'yes' })).status, 400); assert.equal(s.db.get('properties', a.property)!.name, 'After'); const r = await s.boss('POST', '/api/restore/go', { id: l.id, yes: 'RESTORE' }); assert.equal(r.status, 200); assert.equal(s.db.get('properties', a.property)!.name, 'Before'); assert.deepEqual(readFileSync(join(s.dir, 'files', `${pid}.jpg`)), pic); assert.equal(new DatabaseSync(join(r.body.kept, 'data.sqlite')).prepare('SELECT name FROM properties').get()!.name, 'After')
  assert.equal((await s.boss('GET', '/api/portfolio')).status, 401, 'everybody signs in again'); await s.boss('POST', '/api/signin', { email: 'boss@example.test', password: PASS }); const f = await fetch(`${s.base}/api/files/${pid}`, { headers: { cookie: s.boss.cookie() } }); assert.equal(f.status, 200); assert.equal((await s.boss('PATCH', `/api/properties/${a.property}`, { name: 'Works' })).status, 200)
})
test('a backup goes to a new, empty copy, and the second step still works there', async () => {
  const { secret } = (await s.boss('POST', '/api/me/second', { password: PASS })).body; await s.boss('POST', '/api/me/second/on', { code: codeAt(secret, stepOf() - 1) }); const b = await take(KEY), dir = mkdtempSync(join(tmpdir(), 'pa-new-')), { makeApp } = await import('../server/app.ts'), n = await makeApp(dir); await n.app.listen({ port: 0, host: '127.0.0.1' }); const base = `http://127.0.0.1:${(n.app.server.address() as { port: number }).port}`, post = (p: string, x: object) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(x) })
  try { const l = (await look(b, KEY, { base } as typeof s, '')).body; assert.equal((await post('/api/restore/go', { id: l.id, yes: 'RESTORE' })).status, 200); const t = await (await post('/api/signin', { email: 'boss@example.test', password: PASS })).json() as { second: string }; assert.ok(t.second); assert.equal((await post('/api/second', { ticket: t.second, code: codeAt(secret, stepOf()) })).status, 200); assert.equal((await look(b, KEY, { base } as typeof s, '')).status, 401, 'now it needs a sign-in') } finally { await n.app.close(); rmSync(dir, { recursive: true, force: true }) }
  await s.boss('POST', '/api/me/second/off', { password: PASS })
})
test('without a password: no sessions, no mail password, no key inside', async () => { s.db.setSetting('mail', { pass: 'HIDDENPASS' }); const b = await take(null); assert.equal(b.subarray(0, 2).toString(), 'PK'); assert.ok(!b.includes('secret.key')); const d = mkdtempSync(join(tmpdir(), 'pa-x-')); for (const x of ['files', 'tmp']) cpSync(join(s.dir, x), join(d, x), { recursive: true }); const l = await lookAt(d, Readable.from([b]), null, s.db), db = new DatabaseSync(join(d, 'restore', l.id, 'data.sqlite')); assert.equal(db.prepare('SELECT count(*) n FROM sessions').get()!.n, 0); assert.equal(db.prepare("SELECT count(*) n FROM settings WHERE key = 'mail'").get()!.n, 0); db.close(); rmSync(d, { recursive: true, force: true }); s.db.run("DELETE FROM settings WHERE key = 'mail'") })
test('damaged, cut, changed, newer, and foreign files are refused, and nothing changes or stays behind', async () => {
  const open = await take(null), locked = await take(KEY), flip = (b: Buffer, i: number) => { const c = Buffer.from(b); c[i] ^= 1; return c }, name = () => s.db.get('properties', a.property)!.name, was = name()
  const at = open.indexOf(pic.subarray(20, 60)); assert.ok(at > 0); for (const [d, p, re] of [[flip(open, at + 5), '', /damaged/], [open.subarray(0, open.length - 400), '', /damaged/], [flip(locked, 200), KEY, /wrong|damaged/], [flip(locked, locked.length - 3), KEY, /damaged|wrong/], [locked.subarray(0, locked.length - 100), KEY, /damaged|wrong/], [Buffer.from('hello world, this is text'), '', /not a backup/]] as const) { const r = await look(d, p); assert.ok(r.status >= 400 && r.status < 500, String(r.status)); assert.match(r.body.error, re) }
  const zip = async (e: Record<string, string | Buffer>) => { const z = new yazl.ZipFile(); for (const [k, v] of Object.entries(e)) z.addBuffer(Buffer.from(v as string), k); z.end(); return buffer(z.outputStream as Readable) }; assert.match((await look(await zip({ 'backup.json': JSON.stringify({ format: 1, schema: SCHEMA + 1, files: {} }) }))).body.error, /newer version/); assert.match((await look(await zip({ 'evil.sh': 'x' }))).body.error, /not a backup/); assert.match((await look(await zip({ 'backup.json': '{"format":1,"schema":1,"files":{"data.sqlite":"00"}}', 'data.sqlite': 'x' }))).body.error, /damaged/)
  assert.equal(name(), was); assert.deepEqual(readdirSync(join(s.dir, 'restore')), []); assert.deepEqual(readdirSync(join(s.dir, 'tmp')), [])
})
test('only full rights: not an inspector, not a stranger', async () => { const o = await s.person('Omar', [a.property]), c = s.client(); for (const x of [o, c]) { assert.ok([401, 403].includes((await x('POST', '/api/backup', {})).status)); assert.ok([401, 403].includes((await x('POST', '/api/restore/go', { id: 'x', yes: 'RESTORE' })).status)); assert.ok([401, 403].includes((await look(Buffer.from('x'), '', s, x.cookie())).status)) } })
test('the reminder: only a complete backup counts, only full rights see it, and a restore brings its own date', async () => {
  const x = await start(); try {
    const p = await x.place('Reminded'), f = (await x.boss.upload({ owner_type: 'item', owner_id: p.item, kind: 'photo' }, await photo())).body.id, omar = await x.person('Omar', [p.property])
    const ago = (n: number) => new Date(Date.now() - n * 864e5).toISOString(), state = async () => (await x.boss('GET', '/api/backup')).body, said = async (c = x.boss) => (await c('GET', '/api/today')).body.alerts.find((a: { key: string }) => a.key === 'backup')
    assert.deepEqual(await state(), { last: null, remind: 7 }); assert.equal(await said(), undefined, 'not on the first day')
    x.db.run('UPDATE users SET created_at = ?', ago(9)); assert.match((await said()).text, /Nobody has made a backup yet/); assert.equal((await said()).to, '/settings/export'); assert.ok((await said()).rank <= 3, 'not hidden behind "Show all" on a busy day'); assert.equal(await said(omar), undefined)
    await x.boss('POST', '/api/people', { name: 'Nora', email: 'nora@example.test', role: 'manager', password: PASS, money: false }); const nora = x.client(); await nora('POST', '/api/signin', { email: 'nora@example.test', password: PASS }); assert.equal(await said(nora), undefined, 'a manager without amounts cannot make a backup')
    for (const c of [omar, nora]) { assert.equal((await c('GET', '/api/backup')).status, 403); assert.equal((await c('POST', '/api/backup/remind', { days: 0 })).status, 403) }

    // A download that stops half way. The file is larger than what the network keeps on the way
    const place = join(x.dir, 'files', `${f}.jpg`), small = readFileSync(place); writeFileSync(place, Buffer.alloc(60e6, 'half')); const { path } = (await x.boss('POST', '/api/backup', { password: null })).body
    await new Promise<void>(ok => { httpGet(x.base + path, { headers: { cookie: x.boss.cookie() } }, r => r.once('data', () => { r.destroy(); ok() })) }); await new Promise(r => setTimeout(r, 500)); assert.equal((await state()).last, null); writeFileSync(place, small)

    const b = await take(null, x), made = (await state()).last; assert.ok(Date.now() - Date.parse(made) < 60_000); assert.equal(await said(), undefined)
    x.db.setSetting('backup_at', ago(40)); assert.match((await said()).text, /The last backup was 40 days ago/); assert.equal((await x.boss('POST', '/api/backup/remind', { days: 3 })).status, 400); await x.boss('POST', '/api/backup/remind', { days: 0 }); assert.equal(await said(), undefined); await x.boss('POST', '/api/backup/remind', { days: 30 }); assert.ok(await said())
    const l = (await look(b, '', x, x.boss.cookie())).body; assert.equal((await x.boss('POST', '/api/restore/go', { id: l.id, yes: 'RESTORE' })).status, 200); await x.boss('POST', '/api/signin', { email: 'boss@example.test', password: PASS }); assert.equal((await state()).last, l.made)
  } finally { await x.stop() }
})
test('the lock: parts cannot be cut off, also at the edge of a part', async () => { const d = Buffer.alloc(200_000, 7), x = await buffer(Readable.from([d]).pipe(shut('p'))); assert.deepEqual(await buffer(Readable.from([x]).pipe(unshut('p'))), d); await assert.rejects(buffer(Readable.from([x.subarray(0, 24 + 65552)]).pipe(unshut('p')))); await assert.rejects(buffer(Readable.from([x.subarray(0, 24)]).pipe(unshut('p')))) })
test('data of a newer app does not open', () => { const d = mkdtempSync(join(tmpdir(), 'pa-n-')), x = new DatabaseSync(join(d, 'data.sqlite')); x.exec(`PRAGMA user_version = ${SCHEMA + 1}`); x.close(); return import('../server/db.ts').then(({ openDb }) => { assert.throws(() => openDb(d), /newer version/); rmSync(d, { recursive: true, force: true }) }) })
void writeFileSync
