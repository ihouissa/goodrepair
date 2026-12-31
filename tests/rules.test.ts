import test from 'node:test'
import assert from 'node:assert/strict'
import { addMonths, attention, backupDue, change, daysBetween, inWords, isDate, lookAhead, money, nextDue, plainMoney, readMoney, readNumber, STANDARD, todayIn, when, type Repeat } from '../shared/rules.ts'
import { readCsv, readProperties, writeCsv } from '../shared/csv.ts'
import { nameRooms } from '../shared/roomnames.ts'
import { area, crosses, findRooms, findRoomsAnyScale, inside, middle, holes, nearWall, onWall, scaleFrom, shapeFault, type Point } from '../shared/geometry.ts'

test('backup: a reminder after the chosen days, not one day before, and never when it is off', () => {
  const due = (last: string | null, every: number) => backupDue(last, '2026-12-01', every, '2026-12-27')
  assert.equal(due('2026-12-21', 7), null); assert.equal(due('2026-12-20', 7), 'The last backup was 7 days ago'); assert.equal(due('2026-12-20', 30), null); assert.equal(due('2026-01-01', 0), null)
  assert.equal(due(null, 7), 'Nobody has made a backup yet'); assert.equal(due(null, 30), null, 'a new copy gets time first')
})
test('dates: real days only', () => { assert.ok(isDate('2028-02-29')); for (const x of ['2027-02-29', '2026-13-01', '26-1-1', '', null, '2026-04-31']) assert.ok(!isDate(x)) })
test('dates: a month from the 31st stays inside the month', () => { assert.equal(addMonths('2027-01-31', 1), '2027-02-28'); assert.equal(addMonths('2028-01-31', 1), '2028-02-29'); assert.equal(addMonths('2026-12-31', 2), '2027-02-28'); assert.equal(addMonths('2028-02-29', 12), '2029-02-28') })
test('dates: today depends on the time zone', () => { const at = new Date('2026-12-26T21:00:00Z'); assert.equal(todayIn('Asia/Dubai', at), '2026-12-27'); assert.equal(todayIn('Europe/London', at), '2026-12-26') })
test('dates: daylight saving does not move a day', () => assert.equal(daysBetween('2026-03-01', '2026-04-30'), 60))
test('late, soon, ok: the day itself is not late', () => { assert.equal(when('2026-12-26', '2026-12-26'), 'soon'); assert.equal(when('2026-12-25', '2026-12-26'), 'late'); assert.equal(when('2027-01-25', '2026-12-26', 30), 'soon'); assert.equal(when('2027-01-26', '2026-12-26', 30), 'ok'); assert.equal(inWords('2026-12-25', '2026-12-26'), '1 day ago') })
const month: Repeat = { every: 1, unit: 'month', first_due: '2027-01-31', next_due: '2027-01-31', count_from: 'due' }
test('repeating work: the 31st does not become the 28th for ever', () => { const feb = nextDue(month, '2027-01-30'); assert.equal(feb, '2027-02-28'); assert.equal(nextDue({ ...month, next_due: feb }, '2027-02-28'), '2027-03-31') })
test('repeating work: early, late, and from the day it was done', () => { assert.equal(nextDue(month, '2027-01-02'), '2027-02-28'); assert.equal(nextDue(month, '2027-05-10'), '2027-05-31'); assert.equal(nextDue({ ...month, count_from: 'done' }, '2027-05-10'), '2027-06-10'); assert.equal(nextDue({ ...month, every: 2, unit: 'week' }, '2027-01-31'), '2027-02-14') })
test('grades: 1 is the best', () => { assert.equal(change(2, 4), 'worse'); assert.equal(change(4, 2), 'better'); assert.equal(change(3, 3), 'same'); assert.equal(change(null, 3), 'first'); assert.equal(change(3, null), 'none') })
test('money: no rounding, three decimals in Kuwait, none in Japan', () => {
  assert.equal(readMoney('1,250.50', 'AED'), 125050); assert.equal(readMoney('1.005', 'KWD'), 1005); assert.equal(readMoney('1.005', 'AED'), undefined); assert.equal(readMoney('500', 'JPY'), 500); assert.equal(readMoney('', 'AED'), null)
  for (const x of ['-5', 'abc', '1e9', '12.']) assert.equal(readMoney(x, 'AED'), undefined)
  assert.equal(readMoney('0.29', 'USD'), 29); assert.equal(plainMoney(1005, 'KWD'), '1.005'); assert.match(money(125050, 'AED'), /1,250\.50/); assert.match(money(125000, 'AED'), /1,250$/)
})
test('money: a comma for cents never makes the amount 100 times larger', () => {
  for (const [x, is] of [['450,50', 45050], ['450,5', 45050], ['0,50', 50], ['1,250', 125000], ['12,345,678.90', 1234567890], ['1,25,000', 12500000], ['1 250,50', 125050]] as const) assert.equal(readMoney(x, 'NZD'), is, x)
  for (const x of ['1,2,3', '1.250,50', '0,500', '12,3456', ',50', '5,', ',']) assert.equal(readMoney(x, 'NZD'), undefined, x)
  assert.equal(readMoney('1,005', 'KWD'), 1005000); assert.equal(readMoney('450,50', 'JPY'), undefined); assert.equal(readMoney(' ', 'NZD'), null)
  assert.equal(readNumber('8,5'), 8.5); assert.equal(readNumber('1,200'), 1200); assert.equal(readNumber('-1,5'), -1.5); assert.ok(Number.isNaN(readNumber('1,2,3')))
})
test('looking ahead: age, grade, repeats, and what is not in the sum', () => {
  const it = (o: object) => ({ id: 'a', name: 'Pump', install_date: '2017-03-01', life_years: 12, cost: 100000, ...o }), a = { ...STANDARD, inflation: 10 }, t = '2026-12-26'
  let r = lookAhead([it({})], a, t); assert.deepEqual([r.rows[0].year, r.rows[0].cost, r.rows[0].basis], [2029, 133100, 'age'])
  r = lookAhead([it({ grade: 5, graded_on: '2026-12-01' })], a, t); assert.deepEqual([r.rows[0].year, r.rows[0].cost, r.rows[0].basis], [2026, 100000, 'grade'])
  assert.equal(lookAhead([it({ grade: 5, graded_on: '2026-12-01' })], { ...a, useGrades: false }, t).rows[0].year, 2029)
  r = lookAhead([it({ life_years: 4, quantity: 3 })], { ...a, inflation: 0 }, t); assert.deepEqual(r.rows.map(x => [x.year, x.cost, x.again, x.overdue]), [[2026, 300000, false, true], [2030, 300000, true, false], [2034, 300000, true, false]]); assert.equal(r.total, 900000)
  assert.deepEqual(lookAhead([it({ cost: null, install_date: null })], a, t).missing[0].what, ['replacement cost', 'install date'])
})
test('attention: the worst is first, and done things are quiet', () => {
  const e = { jobs: [], problems: [], schedules: [], certificates: [], inspections: [], items: [], rooms: [] }, p = 'p'
  const a = attention({ ...e, rooms: [{ id: 'r', property_id: p, name: 'Plant', grade: 5 }, { id: 'q', property_id: p, name: 'Hall', grade: 2 }], jobs: [{ id: 'j', property_id: p, title: 'Late', status: 'open', due_date: '2026-12-01' }, { id: 'k', property_id: p, title: 'Done', status: 'done', due_date: '2026-12-01' }], certificates: [{ id: 'c', property_id: p, name: 'Lift', expires: '2026-12-01', remind_days: 30 }] }, '2026-12-26')
  assert.deepEqual(a.map(x => x.title), ['Plant', 'Lift', 'Late'])
})
test('attention: work done after a bad grade says "inspect again"', () => { const base = { problems: [], schedules: [], certificates: [], inspections: [], items: [], rooms: [{ id: 'r', property_id: 'p', name: 'Flat', grade: 5, graded_at: '2026-05-02T09:00:00Z' }] }, job = (done_date: string) => [{ id: 'j', property_id: 'p', room_id: 'r', title: 'x', status: 'done', due_date: null, done_date }]; assert.match(attention({ ...base, jobs: job('2026-06-01') }, '2026-12-26')[0].text, /inspect again/); assert.match(attention({ ...base, jobs: job('2026-04-01') }, '2026-12-26')[0].text, /^Grade 5/) })
test('csv: quotes, lines in a cell, semicolons, and a mark from Excel', () => { assert.deepEqual(readCsv('\uFEFFa,b\r\n"x, ""y""","1\n2"\r\n\r\n'), [['a', 'b'], ['x, "y"', '1\n2']]); assert.deepEqual(readCsv('a;b\n1,5;2'), [['a', 'b'], ['1,5', '2']]); assert.throws(() => readCsv('a\n"x')) })
test('csv: a formula cannot run in Excel, a number stays a number', () => { const t = writeCsv(['a'], [['=1+1'], [-5], ['@x']]); assert.match(t, /'=1\+1/); assert.match(t, /\r\n-5\r\n/); assert.match(t, /'@x/) })
test('csv: properties with their faults', () => {
  const r = readProperties('Property name,Type,Size m2,Year built,Colour\nPalm,Offices,"1,200",1999,red\nPalm,castle,x,99,\n,office,,,', ['Old']); assert.deepEqual(r.unknown, ['Colour']); assert.deepEqual([r.lines[0].faults, r.lines[0].value.type, r.lines[0].value.size_m2], [[], 'office', 1200]); assert.equal(r.lines[1].faults.length, 4); assert.deepEqual(r.lines[2].faults, ['No name']); assert.throws(() => readProperties('a,b\n1,2'))
})
const L: Point[] = [[0, 0], [100, 0], [100, 20], [20, 20], [20, 100], [0, 100]]
test('shapes: area, scale, middle inside an L, crossed sides', () => { assert.equal(area(L, .1), 36); assert.ok(inside(middle(L), L)); assert.ok(crosses([[0, 0], [10, 10], [10, 0], [0, 10]])); assert.ok(shapeFault([[0, 0], [10, 10], [10, 0], [0, 10]])); assert.equal(shapeFault(L), null); assert.equal(scaleFrom([0, 0], [300, 400], 10), .02); assert.equal(scaleFrom([1, 1], [1, 1], 5), null) })
test('suggested rooms: two rooms with a door between them, and a word on the plan', () => {
  const w = 400, h = 300, g = new Uint8Array(w * h).fill(255), box = (x0: number, y0: number, x1: number, y1: number) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) g[y * w + x] = 0 }
  box(40, 40, 360, 46); box(40, 254, 360, 260); box(40, 40, 46, 260); box(354, 40, 360, 260); box(197, 40, 203, 130); box(197, 150, 203, 260); box(100, 140, 112, 150)
  const r = findRooms(g, w, h, { gap: 26 }); assert.equal(r.length, 2)
  for (const x of r) { assert.equal(x.points.length, 4); assert.ok(Math.abs(x.area - 151 * 208) / (151 * 208) < .03, String(x.area)) }
  assert.equal(findRooms(new Uint8Array(w * h).fill(255), w, h).length, 0)
})
test('suggested rooms on the sample plans, with and without a scale', async () => {
  const { default: sharp } = await import('sharp'), { readFileSync } = await import('node:fs'), plans = JSON.parse(readFileSync('sample/plans.json', 'utf8')) as Record<string, { rooms: [string, string, number, number, number, number][] }>
  for (const key of ['villa-ground', 'office-ground', 'tower-typical']) {
    const { data, info } = await sharp(`sample/plans/${key}.png`).flatten({ background: '#fff' }).resize({ width: 1100 }).greyscale().raw().toBuffer({ resolveWithObject: true }), full = (await sharp(`sample/plans/${key}.png`).metadata()).width!, m = 60 * 1100 / full, g = new Uint8Array(data), size = plans[key].rooms.map(r => r[4] * r[5]).sort((a, b) => a - b)
    for (const [how, found] of [['scale', findRooms(g, info.width, info.height, { gap: Math.round(1.15 * m) })], ['no scale', findRoomsAnyScale(g, info.width, info.height)]] as const) {
      assert.equal(found.length, size.length, `${key}, ${how}`); found.map(f => f.area / m / m).sort((a, b) => a - b).forEach((a, i) => assert.ok(Math.abs(a - size[i]) / size[i] < .12, `${key}, ${how}: ${a.toFixed(1)} m², drawn ${size[i]}`))
    }
  }
})
test('doors and windows: the nearest wall, the usual width, and both rooms find the same door', () => {
  const a: Point[] = [[0, 0], [100, 0], [100, 80], [0, 80]], b: Point[] = [[104, 0], [200, 0], [200, 80], [104, 80]], w = nearWall([97, 40], [a, b], 10)!; assert.deepEqual(w.at, [100, 40]); assert.equal(nearWall([50, 40], [a, b], 10), null)
  const [p, q] = onWall(w, 20); assert.deepEqual([p, q], [[100, 30], [100, 50]]); assert.deepEqual(onWall({ ...w, at: [100, 2] }, 20), [[100, 0], [100, 20]]); assert.equal(onWall(w, 500)[1][1], 80)
  const o = [{ kind: 'door' as const, a: p, b: q }, { kind: 'window' as const, a: [10, 0] as Point, b: [40, 0] as Point }]; assert.deepEqual(holes(a[1], a[2], o, 6), [{ kind: 'door', from: 30, to: 50 }]); assert.deepEqual(holes(b[3], b[0], o, 6), [{ kind: 'door', from: 30, to: 50 }]); assert.deepEqual(holes(a[0], a[1], o, 6), [{ kind: 'window', from: 10, to: 40 }]); assert.deepEqual(holes(a[2], a[3], o, 6), [])
})
test('names of rooms from words on a plan: known words, numbers, no name two times', () => {
  const box = (x: number): Point[] => [[x, 0], [x + 100, 0], [x + 100, 100], [x, 100]], w = (text: string, x: number, y = 50) => ({ text, x, y, h: 10 })
  assert.deepEqual(nameRooms([box(0), box(100), box(200), box(300), box(400)], [w('BED', 30, 30), w('ROOM', 60, 31), w('2', 50, 50), w("9'6", 50, 70), w('Bedroom', 150), w('KITCHEN', 250), w('|_~', 350), w('W.C.', 450)]).map(x => x && [x.name, x.kind]), [['Bedroom 2', 'bedroom'], ['Bedroom 1', 'bedroom'], ['Kitchen', 'kitchen'], null, ['Toilet', 'bathroom']])
})
