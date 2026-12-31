import test from 'node:test'
import assert from 'node:assert/strict'
import { addWorkingDays, bondFaults, charges, easter, feeOf, isWorkingDay, lateSteps, ledger, matchLine, monthOf, readBank, received, remedyDate, rentFaults, statement, type MoneyRow, sameMoney } from '../shared/rent.ts'

test('working days: the list in the Act', () => {
  assert.equal(easter(2026), '2026-04-05'); assert.equal(easter(2027), '2027-03-28')
  for (const d of ['2026-02-06', '2026-04-03', '2026-04-06', '2026-04-07', '2026-04-27', '2026-06-01', '2026-07-10', '2026-10-26', '2026-12-24', '2027-01-01', '2027-02-08', '2026-08-08']) assert.ok(!isWorkingDay(d), d)
  for (const d of ['2026-02-05', '2026-04-02', '2026-04-08', '2026-04-24', '2026-12-23', '2027-01-04', '2026-10-27']) assert.ok(isWorkingDay(d), d)
  assert.equal(addWorkingDays('2026-12-21', 5), '2027-01-06'); assert.equal(received('2026-04-02', 'letterbox'), '2026-04-09'); assert.equal(received('2026-08-07', 'hand'), '2026-08-07'); assert.equal(remedyDate('2026-08-03', 'hand'), '2026-08-18')
})
const t = { start_date: '2026-06-01', end_date: null, every: 'week' as const }, r = [{ amount: 60000, from_date: '2026-06-01' }]
test('rent: in advance, two weeks, a change in the middle, and a short last week', () => {
  assert.deepEqual(charges(t, r, '2026-06-14').map(c => [c.due, c.to, c.amount]), [['2026-06-01', '2026-06-07', 60000], ['2026-06-08', '2026-06-14', 60000]]); assert.deepEqual(charges({ ...t, every: 'fortnight' }, r, '2026-06-14').map(c => c.amount), [120000])
  assert.equal(charges(t, [...r, { amount: 67000, from_date: '2026-06-04' }], '2026-06-01')[0].amount, 64000); assert.deepEqual(charges({ ...t, end_date: '2026-06-10' }, r, '2026-07-01').map(c => c.amount), [60000, 25714])
})
test('ledger: owed, paid to, and money before its time', () => {
  let l = ledger(t, r, 60000, '2026-06-10'); assert.deepEqual([l.balance, l.paid_to, l.behind_since, l.days], [60000, '2026-06-07', '2026-06-08', 2]); l = ledger(t, r, 90000, '2026-06-10'); assert.deepEqual([l.balance, l.paid_to, l.missed[0].left], [30000, '2026-06-10', 30000])
  l = ledger(t, r, 180000, '2026-06-10'); assert.deepEqual([l.balance, l.paid_to, l.behind_since], [-60000, '2026-06-21', null]); l = ledger(t, r, 0, '2026-06-01'); assert.deepEqual([l.balance, l.days, l.paid_to], [60000, 0, '2026-05-31']); l = ledger(t, r, 60000, '2026-06-01', 10000); assert.equal(l.balance, 10000)
  assert.equal(ledger({ ...t, end_date: '2026-06-07' }, r, 90000, '2026-07-30').balance, -30000)
})
test('late rent: never a notice too early, one for each due date, then the Tribunal', () => {
  // Due Monday 8 June. Five working days later is Monday 15 June, so from the 16th.
  const at = (d: string, given: Parameters<typeof lateSteps>[1] = [], fixed = false, paid = 60000) => lateSteps(ledger(t, r, paid, d), given, d, fixed); assert.equal(at('2026-06-15').can, 'talk'); assert.deepEqual([at('2026-06-16').can, at('2026-06-16').for_due], ['notice5', '2026-06-08'])
  const n = (received_on: string, covers: string) => ({ kind: 'overdue', received_on, covers }); assert.equal(at('2026-06-16', [n('2026-06-16', '2026-06-08')]).can, 'talk'); assert.equal(at('2026-06-16', [], true).can, 'talk', 'three notices are only for a periodic tenancy'); assert.equal(at('2026-06-29').can, 'tribunal21')
  const three = [n('2026-06-16', 'a'), n('2026-07-01', 'b'), n('2026-08-01', 'c')]; assert.equal(at('2026-08-29', three, false, 9e6).can, 'tribunal3'); assert.equal(at('2026-08-30', three, false, 9e6).can, 'nothing'); assert.equal(at('2026-10-01', [n('2026-06-16', 'a')], false, 9e6).notices, 0)
})
test('rent increase: 12 months and 60 days', () => {
  const f = (o: object) => rentFaults({ start_date: '2025-01-10', rates: [{ amount: 100, from_date: '2025-01-10' }], from_date: '2026-03-10', amount: 110, notice_on: '2026-01-09', how: 'hand', ...o }); assert.deepEqual(f({}), []); assert.equal(f({ notice_on: '2026-01-10' }).length, 1); assert.equal(f({ notice_on: '2026-01-09', how: 'letterbox' }).length, 1); assert.match(f({ from_date: '2026-01-09', notice_on: '2025-10-01' })[0], /10 Jan 2026/); assert.deepEqual(f({ amount: 90, notice_on: null }), []); assert.match(f({ rates: [{ amount: 100, from_date: '2025-01-10' }, { amount: 105, from_date: '2025-06-01' }] })[0], /1 Jun 2026/)
})
test('bond: 4 weeks, lodged in 23 working days', () => { const b = { bond: 240000, week: 60000, paid_on: '2026-08-03', lodged_on: null, today: '2026-08-10' }; assert.match(bondFaults(b)[0], /Lodge it .* 3 Sept 2026/); assert.match(bondFaults({ ...b, today: '2026-09-04' })[0], /had to be/); assert.deepEqual(bondFaults({ ...b, lodged_on: '2026-09-03', today: '2027-01-01' }), []); assert.equal(bondFaults({ ...b, bond: 240001, lodged_on: '2026-08-04' }).length, 1) })
test('bank: other shapes of files, two equal payments, money going out', () => {
  const a = readBank('Type,Details,Particulars,Code,Reference,Amount,Date\nBP,J SMITH,Rent,,RIMU12,600.00,03/08/2026\nBP,J SMITH,Rent,,RIMU12,600.00,03/08/2026\nEP,SHOP,,,,-20.50,04/08/2026\n', 'NZD').lines; assert.deepEqual(a.map(l => [l.date, l.amount]), [['2026-08-03', 60000], ['2026-08-03', 60000], ['2026-08-04', -2050]]); assert.notEqual(a[0].key, a[1].key)
  const b = readBank('Created: today\nBank 12\n\nDate,Unique Id,Tran Type,Payee,Memo,Amount\n2026/08/03,1,D/C,SMITH J,rent,600\nx,,,,,\n', 'NZD'); assert.equal(b.lines[0].amount, 60000); assert.equal(b.skipped, 1); assert.throws(() => readBank('a,b\n1,2', 'NZD'))
})
test('bank: a file with a comma for the cents', () => {
  assert.deepEqual(readBank('Date;Payee;Amount\n03/08/2026;SMITH;600,00\n04/08/2026;SHOP;-20,50\n', 'NZD').lines.map(l => l.amount), [60000, -2050])
  assert.deepEqual(readBank('Date;Payee;Credit;Debit\n03/08/2026;SMITH;1 600,00;0,00\n04/08/2026;SHOP;0,00;20,50\n', 'NZD').lines.map(l => l.amount), [160000, -2050])
})
test('bank: a suggestion says how sure it is', () => { const c = [{ id: 'a', names: 'Jo Smith', bank_ref: 'RIMU12', amounts: [60000] }, { id: 'b', names: 'Māia Tūī', bank_ref: '', amounts: [55000] }], m = (text: string, amount: number) => { const x = matchLine({ line: 1, date: '', key: '', text, amount }, c); return [x.id, x.sure] }; assert.deepEqual(m('X RIMU12', 1), ['a', 'yes']); assert.deepEqual(m('MAIA T', 55000), ['b', 'yes']); assert.deepEqual(m('J SMITH', 100), ['a', 'maybe']); assert.deepEqual(m('nothing', 55000), ['b', 'maybe']); assert.deepEqual(m('nothing', 1), [null, 'no']) })
test('bank: a payment by hand and its bank line are the same money, one time', () => {
  const l = (key: string, date: string, amount = 50000, tenancy_id = 'a') => ({ key, date, amount, tenancy_id }), h = (id: string, date: string) => ({ id, date, amount: 50000, tenancy_id: 'a' }), is = (lines: ReturnType<typeof l>[], hand: ReturnType<typeof h>[]) => [...sameMoney(lines, hand)].map(([k, x]) => `${k}=${x.id}`).sort()
  assert.deepEqual(is([l('1', '2026-08-31')], [h('x', '2026-08-28')]), ['1=x'], 'paid on Friday, in the bank on Monday'); assert.deepEqual(is([l('1', '2026-09-01')], [h('x', '2026-08-28')]), [], 'too far')
  assert.deepEqual(is([l('1', '2026-08-28', 50001), l('2', '2026-08-28', 50000, 'b')], [h('x', '2026-08-28')]), [], 'another amount, another tenancy')
  assert.deepEqual(is([l('1', '2026-08-26'), l('2', '2026-08-28')], [h('x', '2026-08-28')]), ['2=x'], 'the nearest day, and only one time'); assert.deepEqual(is([l('1', '2026-08-28'), l('2', '2026-08-28')], [h('x', '2026-08-28'), h('y', '2026-08-27')]), ['1=x', '2=y'])
})
test('owner: fee with tax, and a statement that adds up', () => {
  const row = (kind: MoneyRow['kind'], amount: number, date: string): MoneyRow => ({ kind, amount, date, text: '', property_id: null }), rows = [row('rent', 240000, '2026-07-10'), row('payout', 200000, '2026-07-31'), row('rent', 240001, '2026-08-10'), row('bill', 31050, '2026-08-12'), row('rent', 5, '2026-09-01')], m = monthOf('2026-08-15'); assert.deepEqual(m, { from: '2026-08-01', to: '2026-08-31' })
  const f = feeOf(rows, m.from, m.to, 8.5, 15); assert.deepEqual([f.net, f.tax, f.total], [20400, 3060, 23460]); const s = statement([...rows, row('fee', f.total, m.to)], m.from, m.to); assert.deepEqual([s.before, s.income, s.costs, s.paid, s.after], [40000, 240001, 54510, 0, 225491])
})
