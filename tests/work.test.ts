import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { photo, start, uuid } from './helpers.ts'

let s: Awaited<ReturnType<typeof start>>, a: Awaited<ReturnType<typeof s.place>>, omar: Awaited<ReturnType<typeof s.person>>
before(async () => { s = await start(); a = await s.place(); omar = await s.person('Omar', [a.property]) })
after(() => s.stop())
const at = (ms = 0) => new Date(Date.now() + ms).toISOString()
const newInspection = async () => (await s.boss('POST', '/api/inspections', { property_id: a.property, name: 'Check', rooms: [a.room], assigned_to: omar.id })).body.id as string

test('the whole path: inspection, photo, grade, problem, job, record', async () => {
  const i = await newInspection(), key = `${i}.${a.room}.`, p = uuid()
  assert.equal((await omar('POST', `/api/inspections/${i}/finish`, {})).status, 409, 'nothing is graded yet')
  await omar('PUT', `/api/inspections/${i}/entry`, { room_id: a.room, grade: 4, note: 'Water on the ceiling', checks: { Floor: 'ok' }, changed_at: at() })
  assert.equal((await omar.upload({ owner_type: 'entry', owner_id: key, kind: 'photo', name: 'a.jpg' }, await photo())).status, 200)
  await omar('PUT', `/api/problems/${p}`, { property_id: a.property, room_id: a.room, inspection_id: i, title: 'Leak', action: 'repair' })
  assert.equal((await omar.upload({ owner_type: 'problem', owner_id: p, kind: 'photo' }, await photo())).status, 200)
  assert.equal((await omar('POST', `/api/inspections/${i}/finish`, { summary: 'One leak' })).status, 200)
  const r = (await omar('GET', `/api/inspections/${i}`)).body.inspection.report; assert.equal(r.rooms[0].grade, 4); assert.equal(r.rooms[0].photos.length, 1); assert.equal(r.problems[0].photos.length, 1); assert.equal(r.person, 'Omar')
  const j = (await s.boss('POST', '/api/jobs', { property_id: a.property, problem_id: p, title: 'Fix the leak', due_date: '2026-02-01', estimate: 80000 })).body.id
  assert.equal((await s.boss('POST', '/api/jobs', { property_id: a.property, problem_id: p, title: 'Again' })).status, 409)
  assert.equal(s.db.get('jobs', j)!.room_id, a.room); assert.equal(s.db.get('problems', p)!.status, 'job')
  assert.equal((await s.boss('POST', `/api/jobs/${j}/done`, { done_date: '2999-01-01' })).status, 400)
  assert.equal((await s.boss('POST', `/api/jobs/${j}/done`, { done_date: '2026-01-20', cost: 75050, done_note: 'New pipe' })).status, 200); assert.equal(s.db.get('problems', p)!.status, 'closed')
  const b = (await s.boss('GET', `/api/properties/${a.property}`)).body; assert.equal(b.grades[0].grade, 4); assert.equal(b.jobs[0].cost, 75050)
  await s.boss('PATCH', `/api/rooms/${a.room}`, { name: 'Flat 1A' }); assert.equal((await s.boss('GET', `/api/inspections/${i}`)).body.inspection.report.rooms[0].name, 'Flat 101', 'a finished report does not change')
  const ph = b.files.find((f: { owner_type: string }) => f.owner_type === 'entry').id; assert.equal((await s.boss('DELETE', `/api/files/${ph}`)).status, 409)
  assert.equal((await omar('PUT', `/api/inspections/${i}/entry`, { room_id: a.room, grade: 1, changed_at: at() })).status, 409); assert.equal((await omar('POST', `/api/inspections/${i}/reopen`)).status, 403)
  await s.boss('PATCH', `/api/rooms/${a.room}`, { name: 'Flat 101' })
})
test('sending again is safe, and the newest change wins', async () => {
  const i = await newInspection(), put = (grade: number, ms: number) => omar('PUT', `/api/inspections/${i}/entry`, { room_id: a.room, grade, changed_at: at(ms) })
  await put(3, -5000); await put(3, -5000); assert.equal((await put(5, -9000)).body.older, true); assert.equal((await put(2, -1000)).body.entry.grade, 2)
  assert.equal(s.db.all('SELECT * FROM entries WHERE inspection_id = ?', i).length, 1)
  await put(4, 1e9); await new Promise(r => setTimeout(r, 5)); assert.equal((await put(1, 0)).body.entry.grade, 1, 'a phone with a wrong clock does not win for ever')
  const p = uuid(), body = { property_id: a.property, room_id: a.room, inspection_id: i, title: 'Crack', action: 'watch' }; await omar('PUT', `/api/problems/${p}`, body); await omar('PUT', `/api/problems/${p}`, body); assert.equal(s.db.all('SELECT * FROM problems WHERE inspection_id = ?', i).length, 1)
  const f = uuid(), q = { id: f, owner_type: 'problem', owner_id: p, kind: 'photo' }; await omar.upload(q, await photo()); assert.equal((await omar.upload(q, await photo())).status, 200); assert.equal(s.db.all('SELECT * FROM files WHERE owner_id = ?', p).length, 1)
})
test('the grade before is the last finished one', async () => { const i = await newInspection(), g = (await omar('GET', `/api/inspections/${i}`)).body.before; assert.equal(g.find((x: { room_id: string; item_id: null }) => x.room_id === a.room && !x.item_id).grade, 4) })
test('not seen has no grade, and a wrong grade is refused', async () => { const i = await newInspection(); assert.equal((await omar('PUT', `/api/inspections/${i}/entry`, { room_id: a.room, grade: 3, not_seen: true, changed_at: at() })).body.entry.grade, null); for (const grade of [0, 6, 2.5]) assert.equal((await omar('PUT', `/api/inspections/${i}/entry`, { room_id: a.room, grade, changed_at: at() })).status, 400) })
test('a started inspection keeps its own template', async () => { const t = (await s.boss('POST', '/api/templates', { name: 'T', kind: 'routine', body: [{ label: 'Doors', kinds: [] }] })).body.id, i = (await s.boss('POST', '/api/inspections', { property_id: a.property, name: 'x', rooms: [a.room], template_id: t })).body.id; await s.boss('PATCH', `/api/templates/${t}`, { body: [] }); assert.equal((await s.boss('GET', `/api/inspections/${i}`)).body.inspection.template[0].label, 'Doors') })
test('uploads: the content decides, not the name', async () => {
  const up = (kind: string, name: string, data: Uint8Array | string, owner = 'item', id = a.item) => s.boss.upload({ owner_type: owner, owner_id: id, kind, name }, data)
  for (const [k, n, d] of [['photo', 'a.jpg', '<script>alert(1)</script>'], ['photo', 'a.jpg', '<svg xmlns="http://www.w3.org/2000/svg"/>'], ['photo', 'a.jpg', new Uint8Array([0xff, 0xd8, 0xff, 1, 2])], ['photo', 'a.pdf', '%PDF-1.4'], ['document', 'a.docx', 'PK\x03\x04nothing'], ['document', 'a.exe', 'MZ'], ['model', 'a.ifc', 'hello'], ['model', 'a.gltf', '{"asset":{},"buffers":[{"uri":"http://x/a.bin"}]}']] as const) assert.equal((await up(k, n, d)).status, 415, `${k} ${n}`)
  assert.equal((await up('photo', 'a.jpg', '')).status, 400); assert.equal((await up('document', 'manual.pdf', '%PDF-1.4 x')).status, 200); assert.equal((await up('model', 'a.ifc', 'ISO-10303-21;\nHEADER;', 'building', a.building)).status, 200)
  const d = (await up('document', '../../etc/x"\n.pdf', '%PDF-1.4 x')).body; assert.ok(!/[/\\\n]/.test(d.name)); const r = await s.boss('GET', `/api/files/${d.id}`); assert.match(r.res.headers.get('content-disposition')!, /^attachment/); assert.match(r.res.headers.get('content-security-policy')!, /sandbox/)
})
test('uploads: too large is refused, and nothing stays behind', async () => { const big = new Uint8Array(20 * 1024 * 1024 + 10); big.set([0xff, 0xd8, 0xff]); assert.equal((await s.boss.upload({ owner_type: 'item', owner_id: a.item, kind: 'photo' }, big)).status, 413); assert.deepEqual(readdirSync(join(s.dir, 'tmp')), []) })
test('uploads: the place where a photo was taken is removed, and it is turned the right way', async () => {
  const j = await sharp({ create: { width: 80, height: 40, channels: 3, background: '#123456' } }).withMetadata({ orientation: 6 }).withExif({ IFD0: { Copyright: 'SECRETPLACE' }, IFD3: { GPSLatitude: '25/1 12/1 0/1' } }).jpeg().toBuffer(); assert.ok((await sharp(j).metadata()).exif)
  const f = (await s.boss.upload({ owner_type: 'item', owner_id: a.item, kind: 'photo' }, j)).body, out = Buffer.from(await (await fetch(`${s.base}/api/files/${f.id}`, { headers: { cookie: s.boss.cookie() } })).arrayBuffer()); assert.equal((await sharp(out).metadata()).exif, undefined); assert.ok(!out.includes('SECRETPLACE')); assert.deepEqual([f.width, f.height], [80, 40].reverse())
})
test('repeating work: a job, done, and the next date', async () => {
  const c = (await s.boss('POST', '/api/schedules', { property_id: a.property, item_id: a.item, title: 'Clean filter', every: 3, unit: 'month', first_due: '2026-01-31' })).body.id, j = (await s.boss('POST', `/api/schedules/${c}/job`)).body.id; assert.equal((await s.boss('POST', `/api/schedules/${c}/job`)).body.id, j)
  assert.equal((await s.boss('POST', `/api/jobs/${j}/done`, { done_date: '2026-02-03' })).body.next, '2026-04-30'); assert.equal((await s.boss('POST', `/api/jobs/${j}/done`, { done_date: '2026-02-03' })).body.already, true); assert.equal(s.db.get('schedules', c)!.next_due, '2026-04-30')
})
test('a cancelled job gives the problem back', async () => { const p = uuid(); await s.boss('PUT', `/api/problems/${p}`, { property_id: a.property, title: 'Door', action: 'change' }); const j = (await s.boss('POST', '/api/jobs', { property_id: a.property, problem_id: p, title: 'Door' })).body.id; await s.boss('PATCH', `/api/jobs/${j}`, { status: 'cancelled' }); assert.equal(s.db.get('problems', p)!.status, 'open'); assert.equal((await s.boss('PATCH', `/api/jobs/${j}`, { status: 'done' })).status, 400) })
test('a room with a history stays in the record', async () => { const e = (await s.boss('POST', '/api/rooms', { property_id: a.property, floor_id: a.floor, name: 'Empty' })).body.id; assert.equal((await s.boss('DELETE', `/api/rooms/${e}`)).body.kept, undefined); assert.equal(s.db.get('rooms', e), undefined); assert.equal((await s.boss('DELETE', `/api/rooms/${a.room}`)).body.kept, true); assert.equal(s.db.get('rooms', a.room)!.archived, 1); await s.boss('PATCH', `/api/rooms/${a.room}`, { archived: false }); assert.equal((await s.boss('DELETE', `/api/floors/${a.floor}`)).status, 409) })
test('copy a floor: rooms, items and new numbers', async () => { const r = await s.boss('POST', `/api/floors/${a.floor}/copy`, { count: 2, items: true }); assert.equal(r.body.ids.length, 2); assert.deepEqual(s.db.all('SELECT name FROM rooms WHERE floor_id IN (?, ?) ORDER BY name', ...r.body.ids).map(x => x.name), ['Flat 201', 'Flat 301']); const x = s.db.one('SELECT * FROM items WHERE floor_id = ?', r.body.ids[1])!; assert.equal(s.db.get('rooms', x.room_id)!.name, 'Flat 301') })
test('a crossed room is refused', async () => assert.equal((await s.boss('PATCH', `/api/rooms/${a.room}`, { points: [[0, 0], [10, 10], [10, 0], [0, 10]] })).status, 400))
test('import: look first, then save only the good lines', async () => { const csv = 'name,type\nNew One,villas\nPalm House,office\nBad,castle'; let r = (await s.boss('POST', '/api/properties/import', { csv })).body; assert.equal(r.saved, 0); assert.deepEqual(r.lines.map((l: { faults: string[] }) => l.faults.length), [0, 1, 1]); r = (await s.boss('POST', '/api/properties/import', { csv, save: true })).body; assert.equal(r.saved, 1); assert.equal(s.db.all("SELECT * FROM properties WHERE name IN ('New One','Bad')").length, 1) })
test('the currency cannot change its decimals when there are amounts', async () => { assert.equal((await s.boss('PATCH', '/api/settings', { currency: 'KWD' })).status, 409); assert.equal((await s.boss('PATCH', '/api/settings', { currency: 'SAR' })).status, 200); assert.equal((await s.boss('PATCH', '/api/settings', { currency: 'ZZZ' })).status, 400) })
test('export: every table and file, no password', async () => { const r = await fetch(`${s.base}/api/export.zip`, { headers: { cookie: s.boss.cookie() } }), z = Buffer.from(await r.arrayBuffer()), t = z.toString('latin1'); assert.equal(t.slice(0, 2), 'PK'); for (const n of ['everything.json', 'csv/properties.csv', 'csv/people.csv', 'csv/entries.csv', 'files/']) assert.ok(t.includes(n), n); assert.ok(!t.includes('sessions.csv') && !t.includes('users.csv')); const c = await fetch(`${s.base}/api/export/items.csv`, { headers: { cookie: s.boss.cookie() } }); assert.match(await c.text(), /Air conditioner/) })
test('the log cannot be changed', () => { assert.throws(() => s.db.run("UPDATE log SET what = 'x'")); assert.throws(() => s.db.run('DELETE FROM log')) })
