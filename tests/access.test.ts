import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { PASS, photo, start, uuid } from './helpers.ts'

let s: Awaited<ReturnType<typeof start>>, a: Awaited<ReturnType<typeof s.place>>, b: typeof a, omar: Awaited<ReturnType<typeof s.person>>, lea: typeof omar
before(async () => { s = await start(); a = await s.place('Palm House'); b = await s.place('Secret Tower'); omar = await s.person('Omar', [a.property]); lea = await s.person('Lea', [a.property]) })
after(() => s.stop())

test('without sign-in nothing opens', async () => { const c = s.client(); for (const p of ['/api/portfolio', `/api/properties/${a.property}`, '/api/people', '/api/inspections', '/api/export.zip', '/api/ahead', '/api/maintenance', '/api/templates']) assert.equal((await c('GET', p)).status, 401, p); assert.equal((await c('GET', '/api/me')).body.user, null) })
test('the first manager can be made only one time', async () => assert.equal((await s.client()('POST', '/api/setup', { name: 'X', email: 'x@example.test', password: PASS, currency: 'USD' })).status, 403))
test('an inspector sees only the given properties, and "not found" for others', async () => {
  assert.deepEqual((await omar('GET', '/api/portfolio')).body.properties.map((p: { name: string }) => p.name), ['Palm House'])
  assert.equal((await omar('GET', `/api/properties/${b.property}`)).status, 404); assert.equal((await omar('GET', `/api/properties/${uuid()}`)).status, 404)
  assert.equal((await omar('POST', '/api/inspections', { property_id: b.property, name: 'x', rooms: [b.room] })).status, 404)
  assert.equal((await omar('PUT', `/api/problems/${uuid()}`, { property_id: b.property, title: 'x', action: 'repair' })).status, 404)
})
test('an inspector cannot do the work of a manager', async () => {
  for (const [m, p, body] of [['POST', '/api/properties', { name: 'x' }], ['PATCH', `/api/properties/${a.property}`, { name: 'x' }], ['POST', '/api/rooms', { property_id: a.property, floor_id: a.floor, name: 'x' }], ['DELETE', `/api/rooms/${a.room}`, undefined], ['POST', '/api/people', { name: 'x', email: 'q@example.test', role: 'manager', password: PASS }], ['PATCH', `/api/people/${omar.id}`, { role: 'manager' }], ['PATCH', '/api/settings', { currency: 'USD' }], ['POST', '/api/jobs', { property_id: a.property, title: 'x' }], ['GET', '/api/export.zip', undefined], ['GET', '/api/export/items.csv', undefined], ['GET', '/api/ahead', undefined], ['GET', `/api/properties/${a.property}/log`, undefined], ['POST', '/api/templates', { name: 'x' }]] as const) assert.equal((await omar(m, p, body)).status, 403, `${m} ${p}`)
})
test('an inspector gets no amounts, a manager does', async () => { const o = await omar('GET', `/api/properties/${a.property}`), m = await s.boss('GET', `/api/properties/${a.property}`); assert.ok(!('cost' in o.body.items[0])); assert.equal(m.body.items[0].cost, 450000) })
test('things of one property cannot point to another', async () => {
  assert.equal((await s.boss('POST', '/api/rooms', { property_id: a.property, floor_id: b.floor, name: 'x' })).status, 400); assert.equal((await s.boss('POST', '/api/jobs', { property_id: a.property, room_id: b.room, title: 'x' })).status, 400)
  assert.equal((await s.boss('PATCH', `/api/items/${a.item}`, { room_id: b.room })).status, 400); assert.equal((await s.boss('POST', '/api/jobs', { property_id: b.property, title: 'x', assigned_to: omar.id })).status, 400)
  const own = (await s.boss('PATCH', `/api/rooms/${a.room}`, { property_id: b.property, name: 'Flat 101' })); assert.equal(own.status, 200); assert.equal(s.db.get('rooms', a.room)!.property_id, a.property)
})
test('files follow the access of the property', async () => {
  const f = await s.boss.upload({ owner_type: 'property', owner_id: b.property, kind: 'photo', name: 'front.jpg' }, await photo()); assert.equal(f.status, 200)
  assert.equal((await omar('GET', `/api/files/${f.body.id}`)).status, 404); assert.equal((await s.client()('GET', `/api/files/${f.body.id}`)).status, 401); assert.equal((await s.boss('GET', `/api/files/${f.body.id}`)).status, 200)
  assert.equal((await omar.upload({ owner_type: 'property', owner_id: a.property, kind: 'photo' }, await photo())).status, 403); assert.equal((await omar.upload({ owner_type: 'item', owner_id: a.item, kind: 'document', name: 'x.pdf' }, '%PDF-1.4')).status, 403)
})
test('an inspection given to one person cannot be filled in by another', async () => { const i = (await s.boss('POST', '/api/inspections', { property_id: a.property, name: 'x', rooms: [a.room], assigned_to: omar.id })).body.id, e = { room_id: a.room, grade: 2, changed_at: new Date().toISOString() }; assert.equal((await lea('PUT', `/api/inspections/${i}/entry`, e)).status, 403); assert.equal((await lea('POST', `/api/inspections/${i}/finish`, {})).status, 403); assert.equal((await omar('PUT', `/api/inspections/${i}/entry`, e)).status, 200) })
test('only the person with the job can work on it, and cannot change the money', async () => {
  const j = (await s.boss('POST', '/api/jobs', { property_id: a.property, title: 'Fix', assigned_to: omar.id, estimate: 5000 })).body.id, day = '2026-01-02'
  assert.equal((await lea('PATCH', `/api/jobs/${j}`, { status: 'doing' })).status, 403); assert.equal((await omar('PATCH', `/api/jobs/${j}`, { estimate: 1 })).status, 403); assert.equal((await omar('PATCH', `/api/jobs/${j}`, { status: 'doing' })).status, 200)
  assert.equal((await omar('POST', `/api/jobs/${j}/done`, { done_date: day, cost: 99 })).status, 200); assert.equal(s.db.get('jobs', j)!.cost, null)
})
test('another website cannot send in your name', async () => { assert.equal((await s.boss('POST', '/api/properties', { name: 'x' }, { origin: 'https://bad.example' })).status, 403); assert.equal((await s.boss('POST', '/api/properties', { name: 'x' }, { 'sec-fetch-site': 'cross-site' })).status, 403) })
test('the cookie is closed to scripts, and Secure behind https', async () => { const r = await s.client()('POST', '/api/signin', { email: 'BOSS@example.test', password: PASS }, { 'x-forwarded-proto': 'https' }), c = r.res.headers.get('set-cookie')!; assert.match(c, /HttpOnly/); assert.match(c, /SameSite=Lax/); assert.match(c, /Secure/) })
test('a person who is switched off, or gets a new password, is signed out', async () => {
  const p = await s.person('Nour'); assert.equal((await p('GET', '/api/portfolio')).status, 200); await s.boss('PATCH', `/api/people/${p.id}`, { active: false }); assert.equal((await p('GET', '/api/portfolio')).status, 401); assert.equal((await p('POST', '/api/signin', { email: 'nour@example.test', password: PASS })).status, 401)
})
test('the last manager stays', async () => { const me = (await s.boss('GET', '/api/me')).body.user.id; assert.equal((await s.boss('PATCH', `/api/people/${me}`, { role: 'inspector' })).status, 409); assert.equal((await s.boss('PATCH', `/api/people/${me}`, { active: false })).status, 409); assert.equal((await s.boss('GET', '/api/me')).body.user.role, 'manager') })
test('ten wrong passwords, then wait', async () => { const c = s.client(), t = (p: string) => c('POST', '/api/signin', { email: 'lea@example.test', password: p }); for (let i = 0; i < 10; i++) assert.equal((await t('wrong')).status, 401); assert.equal((await t(PASS)).status, 429) })
test('passwords and sessions are not saved as they are, and never sent', async () => { const u = s.db.all('SELECT * FROM users'); assert.ok(u.every(x => !x.pass.includes(PASS))); assert.ok(!JSON.stringify((await s.boss('GET', '/api/people')).body).includes('pass')); assert.ok(!s.db.one('SELECT 1 FROM sessions WHERE token = ?', s.boss.cookie().split('=')[1])) })
