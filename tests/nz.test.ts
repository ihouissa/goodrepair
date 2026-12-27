import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { check, checkAll, houseRooms, isNzRental, isTime, visitFaults, type Answers, type Standard } from '../shared/nz.ts'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { addDays, todayIn } from '../shared/rules.ts'
import { makeApp } from '../server/app.ts'
import { fill } from '../server/sample-nz.ts'
import { photo, start } from './helpers.ts'

const v = (o: object) => visitFaults({ kind: 'routine', visit_at: '2026-06-10T10:00', notice_at: '2026-06-08T10:00', last_visit: null, ...o })
test('visit: exactly 48 hours is enough, one minute less is not', () => { assert.deepEqual(v({}), []); assert.match(v({ notice_at: '2026-06-08T10:01' })[0], /less than 48/); assert.match(v({ notice_at: null })[0], /No notice/) })
test('visit: 14 days at most, 8 am to 7 pm', () => { assert.deepEqual(v({ notice_at: '2026-05-27T10:00' }), []); assert.match(v({ notice_at: '2026-05-27T09:59' })[0], /14 days/); for (const [t, n] of [['08:00', 0], ['07:59', 1], ['19:00', 0], ['19:01', 1]] as const) assert.equal(v({ visit_at: `2026-06-10T${t}`, notice_at: '2026-06-01T10:00' }).length, n, t) })
test('visit: 4 weeks between inspections, but not for a check of agreed work', () => { assert.deepEqual(v({ last_visit: '2026-05-13' }), []); assert.match(v({ last_visit: '2026-05-14' })[0], /first possible day is 11 Jun 2026/); assert.deepEqual(v({ last_visit: '2026-06-01', kind: 'followup' }), []); assert.equal(v({ kind: 'followup', notice_at: null }).length, 1); assert.deepEqual(v({ kind: 'out', notice_at: null }), []) })
test('visit: real times only', () => { assert.ok(isTime('2026-02-28T23:59')); for (const x of ['2026-02-30T10:00', '2026-02-28T24:00', '2026-02-28', null]) assert.ok(!isTime(x)) })
const is = (s: Standard, a: Answers, state: string) => assert.equal(check(s, a).state, state, JSON.stringify(a) + check(s, a).why)
test('heating', () => {
  const hp = { type: 'heatpump', thermostat: true }; is('heating', {}, 'unknown'); is('heating', { ...hp, required: 5, kw: 5 }, 'meets'); is('heating', { ...hp, required: 5, kw: 4.9 }, 'not'); is('heating', { type: 'heatpump', required: 5, kw: 6 }, 'not'); is('heating', { ...hp, required: 1, kw: 1.2 }, 'not'); is('heating', { ...hp, kw: 5 }, 'unknown')
  is('heating', { type: 'electric', thermostat: true, required: 2.4, kw: 2.4 }, 'meets'); is('heating', { type: 'electric', thermostat: true, required: 2.5, kw: 4 }, 'not'); is('heating', { type: 'not', required: 2, kw: 9 }, 'not')
  // The two examples in the government statement
  is('heating', { ...hp, old: true, required: 5.7, kw: 3.3, topup: 2.4 }, 'meets'); is('heating', { type: 'wood', old: true, required: 14.5, kw: 11.9 }, 'meets'); is('heating', { ...hp, required: 5.7, kw: 3.3, topup: 2.4 }, 'not'); is('heating', { ...hp, old: true, required: 6.2, kw: 3.3, topup: 2.4 }, 'not'); is('heating', { exempt: 'Passive house' }, 'exempt')
})
test('insulation', () => {
  const ok = { zone: '3', ceiling: 'insulated', ceiling_r: 3.3, ceiling_ok: 'yes', floor: 'insulated', floor_r: 1.3, floor_ok: 'yes' }; is('insulation', ok, 'meets'); is('insulation', { ...ok, ceiling_r: 3.2 }, 'not'); is('insulation', { ...ok, zone: '1', ceiling_r: 2.9 }, 'meets'); is('insulation', { ...ok, floor_r: 1.2 }, 'not'); is('insulation', { ...ok, ceiling_ok: 'no' }, 'not'); is('insulation', { ...ok, floor: 'other', floor_r: null }, 'meets')
  is('insulation', { ...ok, ceiling_old: true, ceiling_r: null, ceiling_mm: 120 }, 'meets'); is('insulation', { ...ok, ceiling_old: true, ceiling_mm: 119 }, 'unknown'); is('insulation', { ...ok, floor: 'none' }, 'not')
})
test('ventilation, moisture, draughts', () => {
  const ok = { windows: 'yes', kitchen: 'new', kitchen_mm: 150, bath: 'new', bath_ls: 25 }; is('ventilation', ok, 'meets'); is('ventilation', { ...ok, kitchen_mm: 149 }, 'not'); is('ventilation', { ...ok, kitchen_mm: 120, kitchen_ls: 50 }, 'meets'); is('ventilation', { ...ok, kitchen: 'inside' }, 'not'); is('ventilation', { ...ok, bath: 'old' }, 'meets'); is('ventilation', { ...ok, bath_ls: null }, 'unknown'); is('ventilation', { ...ok, windows: 'no' }, 'not')
  is('moisture', { drains: 'yes', subfloor: 'no' }, 'meets'); is('moisture', { drains: 'yes', subfloor: 'yes', barrier: 'no' }, 'not'); is('moisture', { drains: 'yes', subfloor: 'yes' }, 'unknown'); is('draught', { gaps: 'yes', fire: 'asked' }, 'meets'); is('draught', { gaps: 'yes', fire: 'open' }, 'not'); assert.ok(checkAll().every(x => x.state === 'unknown'))
})
test('which properties, and the rooms of a house', () => { assert.ok(isNzRental({ country: ' new zealand', type: 'house' })); assert.ok(!isNzRental({ country: 'New Zealand', type: 'office' })); assert.ok(!isNzRental({ country: 'Fiji', type: 'house' })); const r = houseRooms({ bedrooms: 3, bathrooms: 2, storeys: 2, dining: false, laundry: true, garage: true, toilet: false }); assert.equal(r.filter(x => x.kind === 'bedroom' && x.level === 1).length, 3); assert.equal(r.filter(x => x.kind === 'bathroom').length, 2) })

let s: Awaited<ReturnType<typeof start>>, omar: Awaited<ReturnType<typeof s.person>>, home: string, rooms: { id: string }[], today: string
before(async () => { s = await start(); today = todayIn('Asia/Dubai'); home = (await s.boss('POST', '/api/houses', { property: { name: '1 Test Road', country: 'New Zealand', type: 'house', inspect_months: 3 }, shape: { bedrooms: 2, bathrooms: 1, storeys: 1, dining: false, laundry: false, garage: false, toilet: false } })).body.id; omar = await s.person('Omar', [home]); rooms = (await s.boss('GET', `/api/properties/${home}`)).body.rooms })
after(() => s.stop())
const inspect = async (kind: string, grades: number[], more = {}) => { const i = (await s.boss('POST', '/api/inspections', { property_id: home, name: kind, kind, rooms: rooms.slice(0, grades.length).map(r => r.id), ...more })).body.id; for (const [n, grade] of grades.entries()) await s.boss('PUT', `/api/inspections/${i}/entry`, { room_id: rooms[n].id, grade, changed_at: new Date().toISOString() }); return i as string }
test('a house in one step has its rooms', () => assert.equal(rooms.length, 7))
test('the end of a tenancy is compared with its start, not with the last visit', async () => {
  await s.boss('POST', `/api/inspections/${await inspect('in', [1, 2])}/finish`, {}); await s.boss('POST', `/api/inspections/${await inspect('routine', [3, 3])}/finish`, {}); const i = await inspect('out', [4, 2]); await s.boss('POST', `/api/inspections/${i}/finish`, { meter: '99' }); const r = (await s.boss('GET', `/api/inspections/${i}`)).body.inspection.report
  assert.deepEqual(r.rooms.map((x: { before: { grade: number } }) => x.before.grade).sort(), [1, 2]); assert.equal(r.compared.name, 'in'); assert.equal(r.meter, '99')
})
test('Healthy Homes: a manager writes it, the older answers stay, the list warns', async () => {
  const put = (a: object, c = s.boss) => c('POST', `/api/properties/${home}/healthy`, { standard: 'moisture', checked_on: today, answers: a }); assert.equal((await put({ drains: 'yes' }, omar)).status, 403); assert.equal((await put({ drains: 'no', subfloor: 'no' })).body.state, 'not')
  const alert = async () => (await s.boss('GET', '/api/portfolio')).body.alerts.find((a: { title: string }) => a.title === 'Healthy Homes').text; assert.match(await alert(), /Does not meet: moisture/); assert.equal((await put({ drains: 'yes', subfloor: 'no' })).body.state, 'meets'); assert.match(await alert(), /4 of 5/); assert.equal(s.db.all('SELECT * FROM healthy WHERE property_id = ?', home).length, 2)
  assert.equal((await s.boss('POST', `/api/properties/${home}/healthy`, { standard: 'moisture', checked_on: '2999-01-01', answers: {} })).status, 400); assert.equal((await s.boss.upload({ owner_type: 'healthy', owner_id: `${home}.moisture`, kind: 'document', name: 'a.jpg' }, await photo())).status, 200); assert.equal((await omar.upload({ owner_type: 'healthy', owner_id: `${home}.moisture`, kind: 'photo' }, await photo())).status, 403)
})
test('a tenancy stays for 12 months after its end, and its name is not in the log', async () => {
  const t = (await s.boss('POST', '/api/tenancies', { property_id: home, names: 'Quentin Private', start_date: '2020-01-01' })).body.id; assert.equal((await omar('POST', '/api/tenancies', { property_id: home, names: 'x', start_date: today })).status, 403); assert.equal((await s.boss('DELETE', `/api/tenancies/${t}`)).status, 409); await s.boss('PATCH', `/api/tenancies/${t}`, { end_date: addDays(today, -300) }); assert.equal((await s.boss('DELETE', `/api/tenancies/${t}`)).status, 409); await s.boss('PATCH', `/api/tenancies/${t}`, { end_date: '2021-01-01' }); assert.equal((await s.boss('DELETE', `/api/tenancies/${t}`)).status, 200); assert.ok(!JSON.stringify(s.db.all('SELECT * FROM log')).includes('Quentin'))
})
test('the person who inspects can set the visit, and nothing else', async () => { const i = (await s.boss('POST', '/api/inspections', { property_id: home, name: 'x', rooms: [rooms[0].id], assigned_to: omar.id })).body.id; assert.equal((await omar('PATCH', `/api/inspections/${i}`, { visit_at: '2026-06-10T10:00' })).status, 200); assert.equal((await omar('PATCH', `/api/inspections/${i}`, { name: 'y' })).status, 403); assert.equal((await omar('PATCH', `/api/inspections/${i}`, { visit_at: '2026-06-31T10:00' })).status, 400) })
test('the New Zealand sample can be made', async () => { const dir = mkdtempSync(join(tmpdir(), 'pa-nz-')), { app, db } = await makeApp(dir); try { await fill(app, db); assert.equal(db.one('SELECT count(*) n FROM properties')!.n, 5); assert.equal(db.one("SELECT count(*) n FROM templates")!.n, 3) } finally { await app.close(); rmSync(dir, { recursive: true, force: true }) } })
