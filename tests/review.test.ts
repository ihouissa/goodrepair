// What the independent review of 27 December 2026 found. Each test did the harm before the fix.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { buffer } from 'node:stream/consumers'
import type { Readable } from 'node:stream'
import { deflateSync } from 'node:zlib'
import { PDFDocument } from 'pdf-lib'
import yazl from 'yazl'
import { cleanDocument } from '../server/clean.ts'
import { SCHEMA } from '../server/db.ts'
import { addDays, todayIn } from '../shared/rules.ts'
import { PASS, photo, start, uuid, type Client } from './helpers.ts'

let s: Awaited<ReturnType<typeof start>>, a: Awaited<ReturnType<typeof s.place>>, b: typeof a, some: Client, blind: Client, omar: Client & { id: string }, ten: string, job: string, quote: string, doc: Buffer
const today = todayIn('Asia/Dubai'), id = async (p: string, x: object) => { const r = await s.boss('POST', p, x); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.id as string }, link = async (kind: string, ref_id: string) => (await s.boss('POST', '/api/links', { kind, ref_id })).body.path.split('/')[2] as string
const boss2 = async (name: string, o: object) => { const email = `${name}@example.test`; await id('/api/people', { name, email, role: 'manager', password: PASS, properties: [a.property], ...o }); const c = s.client(); await c('POST', '/api/signin', { email, password: PASS }); return c }
const zipOf = async (files: Record<string, string>) => { const z = new yazl.ZipFile(); for (const [n, d] of Object.entries(files)) z.addBuffer(Buffer.from(d), n); z.end(); return buffer(z.outputStream as Readable) }
before(async () => {
  s = await start(); a = await s.place('Open House'); b = await s.place('Hidden House'); some = await boss2('some', { every: false }); blind = await boss2('blind', { money: false }); omar = await s.person('Omar', [a.property])
  ten = await id('/api/tenancies', { property_id: a.property, names: 'Tia', start_date: addDays(today, -30) }); job = await id('/api/jobs', { property_id: a.property, title: 'Fix' }); quote = await id(`/api/jobs/${job}/quotes`, { contractor_id: await id('/api/contractors', { name: 'Con' }) }); const p = await PDFDocument.create(); p.addPage(); doc = Buffer.from(await p.save())
})
after(() => s.stop())

test('agreements and papers with prices are only for people who see amounts', async () => {
  const f = (await s.boss.upload({ owner_type: 'tenancy', owner_id: ten, kind: 'document', name: 'Agreement 615.pdf' }, doc)).body.id, k = await link('contractor', quote), form = new FormData(); form.append('file', new Blob([doc as BlobPart]), 'x'); const q = uuid(); assert.equal((await fetch(`${s.base}/api/open/c/${k}/file?${new URLSearchParams({ id: q, kind: 'document', phase: 'price', name: 'price.pdf' })}`, { method: 'POST', body: form })).status, 200)
  for (const c of [omar, blind]) { for (const x of [f, q]) { assert.equal((await c('GET', `/api/files/${x}`)).status, 404); assert.equal((await c('DELETE', `/api/files/${x}`)).status, 404) } assert.ok(!JSON.stringify((await c('GET', `/api/properties/${a.property}`)).body.files).includes('.pdf')) } assert.equal((await s.boss('GET', `/api/files/${f}`)).status, 200)
})
test('a manager without amounts finds none in the log or behind a private link', async () => {
  await id(`/api/tenancies/${ten}/rent`, { amount: 61500, from_date: addDays(today, -30) }); await id('/api/money', { tenancy_id: ten, kind: 'rent', amount: 12345, date: today }); assert.ok(JSON.stringify((await s.boss('GET', `/api/properties/${a.property}/log`)).body).includes('123.45')); assert.ok(!JSON.stringify((await blind('GET', `/api/properties/${a.property}/log`)).body).includes('123.45'))
  for (const [kind, ref_id] of [['tenant', ten], ['contractor', quote]]) assert.equal((await blind('POST', '/api/links', { kind, ref_id })).status, 403)
})
test('a manager with some properties: no tasks, names, photos, emails or counts of the others', async () => {
  const t = await id('/api/tasks', { title: 'Secret task', property_id: b.property }), free = await id('/api/tasks', { title: 'For the team' }), day = (await some('GET', '/api/today')).body; assert.deepEqual(day.tasks, []); for (const x of [t, free]) assert.equal((await some('PATCH', `/api/tasks/${x}`, { done: true })).status, 404)
  const f = (await s.boss.upload({ owner_type: 'property', owner_id: b.property, kind: 'photo' }, await photo())).body.id; assert.equal((await some('POST', '/api/properties', { name: 'Mine', photo_id: f })).status, 400); assert.equal((await some('PATCH', `/api/properties/${a.property}`, { photo_id: f })).status, 400)
  assert.deepEqual((await some('POST', '/api/properties/import', { csv: 'name\nHidden House' })).body.lines[0].faults, []); await id('/api/listings', { property_id: b.property, rent: 5 }); assert.equal((await some('GET', '/api/today')).body.numbers.to_let, 0); const people = JSON.stringify((await some('GET', '/api/people')).body); assert.ok(!people.includes('@') && !people.includes(b.property))
})
test('a file from a stranger does not stop the server', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pa-hang-')), word = join(dir, 'a'), pdf = join(dir, 'b'); writeFileSync(word, await zipOf({ '[Content_Types].xml': '', 'word/document.xml': '', 'docProps/core.xml': '<dc:creator>'.repeat(200_000) })); const big = deflateSync(Buffer.alloc(150e6)); writeFileSync(pdf, Buffer.concat([Buffer.from(`%PDF-1.7\n1 0 obj\n<</Type /ObjStm /N 1 /First 4 /Filter /FlateDecode /Length ${big.length}>>\nstream\n`), big, Buffer.from('\nendstream\nendobj\n')]))
  let slow = 0, last = performance.now(); const beat = setInterval(() => { slow = Math.max(slow, performance.now() - last); last = performance.now() }, 20), t = performance.now(); for (const [p, ext] of [[word, 'docx'], [pdf, 'pdf']]) assert.match(await cleanDocument(p, ext), /could not be cleaned/); clearInterval(beat); assert.ok(slow < 1000, `${slow} ms`); assert.ok(performance.now() - t < 12_000); rmSync(dir, { recursive: true })
})
test('one very long word: the PDF for the Tribunal is still quick; long cells in a list too', async () => {
  await id('/api/jobs', { property_id: a.property, title: 'x' }); const k = await link('tenant', ten); await s.client()('POST', `/api/open/t/${k}/problem`, { id: uuid(), title: 'x', note: 'W'.repeat(3000) }); const t = performance.now(); assert.equal((await s.boss('GET', `/api/tenancies/${ten}/folder.pdf?parts=repairs`)).status, 200); assert.ok(performance.now() - t < 8000)
  const t2 = performance.now(), r = await s.boss('POST', '/api/import', { kind: 'items', rows: Array.from({ length: 300 }, () => ['x', `1${' '.repeat(9000)}x`]), cols: { name: 0, quantity: 1 }, property_id: a.property }); assert.match(r.body.lines[0].faults[0], /too long/); assert.ok(performance.now() - t2 < 3000)
})
test('ten photos stay ten when they come at the same time; an applicant is not changed by a stranger', async () => {
  const k = await link('tenant', ten), p = uuid(); await s.client()('POST', `/api/open/t/${k}/problem`, { id: p, title: 'x' }); const d = await photo(); await Promise.all(Array.from({ length: 24 }, () => { const f = new FormData(); f.append('file', new Blob([d as BlobPart]), 'x'); return fetch(`${s.base}/api/open/t/${k}/photo?id=${uuid()}&problem=${p}`, { method: 'POST', body: f }) })); assert.equal(s.db.one('SELECT count(*) n FROM files WHERE owner_id = ?', p)!.n, 10)
  const l = await id('/api/listings', { property_id: a.property, rent: 5 }), v = await id(`/api/listings/${l}/viewings`, { at: `${addDays(today, 3)}T10:00`, places: 50 }), at = `/api/open/l/${await link('listing', l)}`, c = s.client(); await c('POST', `${at}/view`, { viewing_id: v, name: 'Victim', phone: '1', email: 'v@example.test' }); await c('POST', `${at}/apply`, { name: 'Other', phone: '666', email: 'V@example.test', people: 2, over18: true, consent: true }); assert.equal(s.db.one("SELECT phone FROM applicants WHERE name = 'Victim'")!.phone, '1'); let last = 0; for (let i = 0; i < 12; i++) last = (await c('POST', `${at}/view`, { viewing_id: v, name: `n${i}`, phone: '1' })).status; assert.equal(last, 429)
})
test('a backup that somebody changed is refused; after a restore, what was stopped stays stopped', async () => {
  const look = async (d: Buffer) => { const f = new FormData(); f.append('file', new Blob([d as BlobPart]), 'b'); const r = await fetch(`${s.base}/api/restore/look`, { method: 'POST', headers: { cookie: s.boss.cookie() }, body: f }); return { status: r.status, body: await r.json() as { id: string } } }, dir = mkdtempSync(join(tmpdir(), 'pa-evil-'))
  const evil = async (n: string, sql: string) => { const file = join(dir, n); s.db.run('VACUUM INTO ?', file); const d = new DatabaseSync(file); d.exec(sql); d.close(); const z = new yazl.ZipFile(); z.addBuffer(Buffer.from(JSON.stringify({ format: 1, schema: SCHEMA, made: 'x', app: 'x', counts: {}, files: {} })), 'backup.json'); z.addFile(file, 'data.sqlite'); z.end(); return buffer(z.outputStream as Readable) }, row = (i: string, type: string, ext: string) => `INSERT INTO files (id, property_id, owner_type, owner_id, kind, name, type, ext, size, created_by, created_at) VALUES ('${i}', '${a.property}', 'property', '${a.property}', 'document', 'x', '${type}', '${ext}', 1, 'x', 'x')`
  assert.equal((await look(await evil('1', row('../secret', 'application/pdf', 'pdf')))).status, 415); assert.equal((await look(await evil('2', row(uuid(), 'text/plain', 'x/../../y')))).status, 415); assert.equal((await look(await evil('3', row(uuid(), 'text/html', 'pdf')))).status, 415); assert.equal((await look(await evil('4', "CREATE TRIGGER evil AFTER INSERT ON sessions BEGIN UPDATE users SET role = 'manager'; END"))).status, 415)
  const k = await link('tenant', ten), k2 = await link('owner', await id('/api/owners', { name: 'O' })), token = 'A'.repeat(43), good = await evil('5', `INSERT INTO sessions SELECT '${createHash('sha256').update(token).digest('hex')}', id, 9e15 FROM users LIMIT 1`); await s.boss('POST', '/api/links', { kind: 'tenant', ref_id: ten, off: true }); await s.boss('PATCH', `/api/people/${omar.id}`, { active: false })
  const l = await look(good); assert.equal(l.status, 200); assert.equal((await s.boss('POST', '/api/restore/go', { id: l.body.id, yes: 'RESTORE' })).status, 200); assert.equal((await (await fetch(`${s.base}/api/me`, { headers: { cookie: `pa_session=${token}` } })).json() as { user: unknown }).user, null); const c = s.client(); assert.equal((await c('GET', `/api/open/t/${k}`)).status, 404); assert.equal((await c('GET', `/api/open/o/${k2}`)).status, 200); assert.equal((await c('POST', '/api/signin', { email: 'omar@example.test', password: PASS })).status, 401); rmSync(dir, { recursive: true })
})
test('forty wrong passwords at the same time: ten are looked at. A new password ends the calendar link', async () => {
  const got = await Promise.all(Array.from({ length: 40 }, () => s.client()('POST', '/api/signin', { email: 'nobody@example.test', password: 'x' }))); assert.equal(got.filter(r => r.status === 401).length, 10)
  const c = s.client(); await c('POST', '/api/signin', { email: 'some@example.test', password: PASS }); const me = (await c('GET', '/api/me')).body.user.id, k = (await c('POST', '/api/links', { kind: 'calendar', ref_id: me })).body.path.split('/')[2]; assert.equal((await fetch(`${s.base}/api/open/cal/${k}`)).status, 200); await c('POST', '/api/me/password', { old: PASS, password: 'another-long-1' }); assert.equal((await fetch(`${s.base}/api/open/cal/${k}`)).status, 404)
})
test('an encoded path has the same limits', async () => { const c = s.client(), got: number[] = []; for (let i = 0; i < 70; i++) got.push((await c('POST', '/%61pi/second', { ticket: 'x', code: '1' })).status); assert.ok(got.includes(429)); assert.equal((await fetch(`${s.base}/%61pi/me`)).headers.get('cache-control'), 'no-store') })
