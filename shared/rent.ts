// Rent, notices, bond, bank lines and owner statements. Plain functions. Amounts are whole numbers in the smallest unit.
// Rules for New Zealand: tenancy.govt.nz and the Residential Tenancies Act 1986, read on 26 December 2026. See docs/new-zealand.md.
import { readCsv } from './csv.ts'
import { addDays, addMonths, dayText, daysBetween, isDate, readMoney, readNumber } from './rules.ts'

// ---- Working days, as in section 2 of the Act. The anniversary day of the province is not in it: count one more day if it falls inside ----
const MATARIKI = '2024-06-28 2025-06-20 2026-07-10 2027-06-25 2028-07-14 2029-07-06 2030-06-21 2031-07-11 2032-07-02 2033-06-24 2034-07-07 2035-06-29 2036-07-18 2037-07-10 2038-06-25 2039-07-15 2040-07-06'.split(' ')
const dow = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay()
export function easter(y: number) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = b >> 2, e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = c >> 2, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114; return `${y}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String(n % 31 + 1).padStart(2, '0')}` }
const monday = (y: number, month: string, nth: number) => { let d = `${y}-${month}-01`; while (dow(d) !== 1) d = addDays(d, 1); return addDays(d, 7 * (nth - 1)) }
export function isWorkingDay(d: string) {
  const y = Number(d.slice(0, 4)), md = d.slice(5), w = dow(d), e = easter(y)
  if (w === 0 || w === 6 || md >= '12-24' || md <= '01-03') return false
  if (d >= addDays(e, -2) && d <= addDays(e, 2)) return false
  for (const h of ['02-06', '04-25']) { const day = `${y}-${h}`, k = dow(day); if (d === (k === 6 ? addDays(day, 2) : k === 0 ? addDays(day, 1) : day)) return false }
  return d !== monday(y, '06', 1) && d !== monday(y, '10', 4) && !MATARIKI.includes(d)
}
const nearestMonday = (d: string) => { const k = dow(d); return addDays(d, k === 0 ? 1 : k <= 4 ? 1 - k : 8 - k) }
/** The day on which each province keeps its anniversary: employment.govt.nz, read on 27 December 2026. Otago and Westland have no single day by law; the most common one is used. */
export const PROVINCES = { auckland: 'Auckland, Northland, Waikato, Bay of Plenty', taranaki: 'Taranaki', hawkes: "Hawke's Bay", wellington: 'Wellington, Manawatū, Whanganui', marlborough: 'Marlborough', nelson: 'Nelson', canterbury: 'Canterbury', south: 'South Canterbury', westland: 'Westland', otago: 'Otago', southland: 'Southland', chatham: 'Chatham Islands' } as const
export type Province = keyof typeof PROVINCES
export function anniversary(p: Province, y: number): string {
  const labour = monday(y, '10', 4), at = (md: string) => nearestMonday(`${y}-${md}`)
  if (p === 'canterbury') { let d = `${y}-11-01`; while (dow(d) !== 2) d = addDays(d, 1); let f = addDays(d, 1); while (dow(f) !== 5) f = addDays(f, 1); return addDays(f, 7) } // the second Friday after the first Tuesday of November
  return p === 'taranaki' ? monday(y, '03', 2) : p === 'hawkes' ? addDays(labour, -3) : p === 'marlborough' ? addDays(labour, 7) : p === 'south' ? monday(y, '09', 4) : p === 'southland' ? addDays(easter(y), 2) : at({ auckland: '01-29', wellington: '01-22', nelson: '02-01', westland: '12-01', otago: '03-23', chatham: '11-30' }[p])
}
let home: Province | '' = ''
/** The province of the user, from the settings. It is the same for the whole app. */
export const setProvince = (p: string) => { home = p in PROVINCES ? p as Province : '' }
/** The nth working day after a day. The day itself does not count. */
export function addWorkingDays(d: string, n: number) { while (n > 0) { d = addDays(d, 1); if (isWorkingDay(d) && !(home && anniversary(home, Number(d.slice(0, 4))) === d)) n-- } return d }
export const SERVED = { hand: 'By hand, or email before 5 pm', late: 'Email after 5 pm', letterbox: 'In the letterbox or on the door', mail: 'By post' } as const
export type Served = keyof typeof SERVED
/** The day on which the law says that the tenant has it. */
export const received = (on: string, how: Served) => addWorkingDays(on, { hand: 0, late: 1, letterbox: 2, mail: 4 }[how])

// ---- Rent: due in advance, for each week or two weeks, by the day when the rent changes or the tenancy ends ----
export type Rate = { amount: number; from_date: string } // for one week
export type Term = { start_date: string; end_date: string | null; every: 'week' | 'fortnight' }
export type Charge = { due: string; to: string; amount: number }
export const rateOn = (rates: Rate[], d: string) => [...rates].sort((a, b) => a.from_date.localeCompare(b.from_date)).filter(r => r.from_date <= d).at(-1)?.amount ?? 0
export function charges(t: Term, rates: Rate[], until: string): Charge[] {
  const out: Charge[] = [], step = t.every === 'week' ? 7 : 14
  for (let due = t.start_date; due <= until && (!t.end_date || due <= t.end_date); due = addDays(due, step)) {
    let to = addDays(due, step - 1), sum = 0; if (t.end_date && to > t.end_date) to = t.end_date
    for (let d = due; d <= to; d = addDays(d, 1)) sum += rateOn(rates, d)
    out.push({ due, to, amount: Math.round(sum / 7) }); if (out.length > 3000) break
  }
  return out
}
export type Ledger = { charged: number; paid: number; balance: number; paid_to: string; behind_since: string | null; days: number; missed: (Charge & { left: number })[] }
/** `balance` above zero: the tenant owes. The oldest rent is paid first. `open` is what was owed before the app was used. */
export function ledger(t: Term, rates: Rate[], paid: number, today: string, open = 0): Ledger {
  const due = charges(t, rates, today), charged = due.reduce((s, c) => s + c.amount, open); let left = paid - open
  const missed: Ledger['missed'] = [], end = t.end_date
  for (const c of due) { const now = Math.min(Math.max(left, 0), c.amount); left -= c.amount; if (now < c.amount) missed.push({ ...c, left: c.amount - now }) }
  // Up to which day the money reaches, also in the future
  let money = paid - open, day = addDays(t.start_date, -1)
  if (money > 0) for (const c of charges(t, rates, addDays(today, 800))) { if (money >= c.amount) { money -= c.amount; day = c.to; if (c.to === end) break; continue } const n = daysBetween(c.due, c.to) + 1; day = addDays(c.due, Math.floor(money / c.amount * n + 1e-9) - 1); break }
  const since = missed[0]?.due ?? null
  return { charged, paid, balance: charged - paid, paid_to: day, behind_since: since, days: since ? daysBetween(since, today) : 0, missed }
}

// ---- Late rent: the steps that the government describes ----
export type Given = { kind: string; received_on: string; covers?: string | null }
export type Step = { can: 'nothing' | 'talk' | 'notice5' | 'tribunal3' | 'tribunal21'; text: string; notices: number; for_due: string | null; first: string | null }
export function lateSteps(l: Ledger, given: Given[], today: string, fixed: boolean): Step {
  const recent = given.filter(g => g.kind === 'overdue' && g.received_on <= today && daysBetween(g.received_on, today) <= 90).sort((a, b) => a.received_on.localeCompare(b.received_on)), done = new Set(recent.map(g => g.covers)), n = recent.length, base = { notices: n, for_due: null, first: recent[0]?.covers ?? null }
  if (n >= 3 && daysBetween(recent[2].received_on, today) <= 28 && !fixed) return { ...base, can: 'tribunal3', text: `Three notices in 90 days. You can apply to the Tenancy Tribunal until ${dayText(addDays(recent[2].received_on, 28))}.` }
  if (l.balance <= 0) return { ...base, can: 'nothing', text: 'The rent is paid.' }
  if (l.days >= 21) return { ...base, can: 'tribunal21', text: 'The rent is 21 days late or more. You can apply to the Tenancy Tribunal.' }
  // One day more than the law asks, so that a notice is never too early
  const five = fixed ? undefined : l.missed.find(m => addWorkingDays(m.due, 5) < today && !done.has(m.due))
  if (five) return { ...base, for_due: five.due, first: base.first ?? five.due, can: 'notice5', text: `The rent of ${five.due} is unpaid for 5 working days. You can give notice number ${n + 1} of 3 in 90 days.` }
  return { ...base, can: 'talk', text: 'Talk to the tenant first. You can also give a 14-day notice.' }
}

// ---- Changing the rent, and the bond ----
/** 12 months after the start and after the last increase. The first rent in the app is not an increase when somebody wrote down the real one. */
export function nextIncrease(o: { start_date: string; rates: Rate[]; last_increase?: string | null; rent_from?: string | null }) { const r = [...o.rates].sort((a, b) => a.from_date.localeCompare(b.from_date)), last = r.length > 1 ? r.at(-1)!.from_date : o.last_increase ?? (o.rent_from ? r[0]?.from_date : null) ?? o.start_date; return [addMonths(o.start_date, 12), addMonths(last, 12)].sort()[1] }
export function rentFaults(o: { start_date: string; rates: Rate[]; from_date: string; amount: number; notice_on: string | null; how: Served; last_increase?: string | null; rent_from?: string | null }): string[] {
  const last = [...o.rates].sort((a, b) => a.from_date.localeCompare(b.from_date)).at(-1); if (!last || o.amount <= last.amount) return []
  const out: string[] = [], first = nextIncrease(o)
  if (o.from_date < first) out.push(`Less than 12 months since the start or the last change. The first possible day is ${dayText(first)}.`)
  if (!o.notice_on) out.push('No date for the written notice.'); else if (daysBetween(received(o.notice_on, o.how), o.from_date) < 60) out.push(`The notice must be there 60 days before. With this notice the first possible day is ${dayText(addDays(received(o.notice_on, o.how), 60))}.`)
  return out
}
export function bondFaults(o: { bond: number | null; week: number; paid_on: string | null; lodged_on: string | null; today: string }): string[] {
  const out: string[] = []; if (!o.bond) return out
  if (o.week && o.bond > 4 * o.week) out.push('The bond is more than 4 weeks of rent.')
  if (o.paid_on) { const last = addWorkingDays(o.paid_on, 23); if (o.lodged_on ? o.lodged_on > last : o.today > last) out.push(`It had to be lodged before the end of ${dayText(last)}.`); else if (!o.lodged_on) out.push(`Lodge it with Tenancy Services before the end of ${dayText(last)}.`) }
  return out
}

// ---- Bank lines ----
export type BankLine = { line: number; date: string; amount: number; text: string; key: string }
const anyDate = (s: string): string | null => { const t = s.trim(); let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(t), p: string[] | null = m && [m[1], m[2], m[3]]; if (!p) { m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/.exec(t); p = m && [m[3].length === 2 ? `20${m[3]}` : m[3], m[2], m[1]] } if (!p && /^\d{8}$/.test(t)) p = [t.slice(0, 4), t.slice(4, 6), t.slice(6)]; const d = p && `${p[0]}-${p[1].padStart(2, '0')}-${p[2].padStart(2, '0')}`; return d && isDate(d) ? d : null }
/** A CSV from a bank. The day comes before the month. Lines before the titles are skipped. */
export type BankCols = { top: number; date: number; amount: number; credit: number; debit: number; words: number[] }
/** The rows of the file and a guess of its columns. The guess can be changed by hand. */
export function bankColumns(rows: string[][]): BankCols | null {
  const at = rows.findIndex(r => r.some(c => /date/i.test(c)) && r.some(c => /amount|credit/i.test(c))); if (at < 0) return null
  const head = rows[at].map(h => h.trim().toLowerCase()), col = (...n: RegExp[]) => { for (const r of n) { const i = head.findIndex(h => r.test(h)); if (i >= 0) return i } return -1 }, date = col(/^date$/, /transaction date/, /date/), credit = col(/credit/), debit = col(/debit/), amount = col(/^amount$/, /^amount(?!.*(credit|debit))/, /amount(?!.*(credit|debit))/)
  return { top: at, date, amount, credit: amount < 0 ? credit : -1, debit: amount < 0 ? debit : -1, words: head.map((h, i) => /payee|party|name|detail|description|particular|reference|\bref\b|\bpart\b|\bcode\b|memo|narrative|serial/.test(h) && !/account number|tran type|source code/.test(h) && ![date, amount, credit, debit].includes(i) ? i : -1).filter(i => i >= 0) }
}
export function readBank(csv: string, currency: string, own?: BankCols): { lines: BankLine[]; skipped: number; rows: string[][]; cols: BankCols } {
  const rows = readCsv(csv), cols = own ?? bankColumns(rows); if (!cols || cols.date < 0 || (cols.amount < 0 && cols.credit < 0)) throw new Error('There must be a line with the titles "Date" and "Amount".')
  const at = cols.top, d = cols.date, words = cols.words
  const seen = new Map<string, number>(), lines: BankLine[] = []; let skipped = 0
  rows.slice(at + 1).forEach((r, i) => {
    const date = anyDate(r[d] ?? ''), both = cols.amount < 0, inn = both ? (r[cols.credit] ?? '').replace(/[$\s]/g, '') : '', isIn = both && !!inn && readNumber(inn) !== 0, raw = both ? isIn ? inn : (r[cols.debit] ?? '').replace(/[$\s]/g, '') : (r[cols.amount] ?? '').replace(/[$\s]/g, ''), out = both ? !isIn : /^-|^\(/.test(raw), amount = readMoney(raw.replace(/^[+-]|[()]/g, ''), currency); if (!date || amount == null) { skipped++; return }
    const text = words.map(w => (r[w] ?? '').trim()).filter(Boolean).join(' '), k = `${date}|${out ? '-' : ''}${amount}|${text.toLowerCase()}`, n = (seen.get(k) ?? 0) + 1; seen.set(k, n); lines.push({ line: at + 2 + i, date, amount: out ? -amount : amount, text, key: `${k}|${n}` }) // two equal lines on one day are two payments
  }); return { lines, skipped, rows: rows.slice(0, 12), cols }
}
export type Candidate = { id: string; names: string; bank_ref: string; amounts: number[] }
export type Match = { id: string | null; sure: 'yes' | 'maybe' | 'no'; why: string }
const plain = (s: string) => ` ${s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `
/** Only a suggestion. A person accepts each line. */
export function matchLine(l: BankLine, all: Candidate[]): Match {
  const t = plain(l.text), ref = all.filter(c => plain(c.bank_ref).trim() && t.includes(plain(c.bank_ref))); if (ref.length === 1) return { id: ref[0].id, sure: 'yes', why: 'The reference is the same' }
  const name = all.filter(c => plain(c.names).split(' ').filter(w => w.length > 3 && !['example', 'family', 'and'].includes(w)).some(w => t.includes(` ${w} `))), exact = name.filter(c => c.amounts.includes(l.amount))
  if (exact.length === 1) return { id: exact[0].id, sure: 'yes', why: 'The name and the amount are the same' }; if (name.length === 1) return { id: name[0].id, sure: 'maybe', why: 'The name is the same, the amount is not' }
  const same = all.filter(c => c.amounts.includes(l.amount)); return same.length === 1 ? { id: same[0].id, sure: 'maybe', why: 'Only the amount is the same' } : { id: null, sure: 'no', why: 'Nobody fits' }
}
/** A payment that a person wrote down by hand, before the bank file came. */
export type ByHand = { id: string; tenancy_id: string; amount: number; date: string }
/** The bank lines that are the same money as a payment by hand: same tenancy, same amount, at most 3 days apart, so that the rent of one week is never taken for the next. Each payment is used one time, the nearest day first. */
export function sameMoney(lines: { key: string; tenancy_id: string; amount: number; date: string }[], hand: ByHand[]): Map<string, ByHand> {
  const out = new Map<string, ByHand>(), used = new Set<string>(), pairs = lines.flatMap(l => hand.filter(h => h.tenancy_id === l.tenancy_id && h.amount === l.amount).map(h => ({ l, h, far: Math.abs(daysBetween(h.date, l.date)) }))).filter(p => p.far <= 3).sort((a, b) => a.far - b.far)
  for (const { l, h } of pairs) if (!out.has(l.key) && !used.has(h.id)) { out.set(l.key, h); used.add(h.id) } return out
}

// ---- Money of an owner ----
export const MONEY_KINDS = { rent: 'Rent', other_in: 'Other income', owner_in: 'Paid in by the owner', bill: 'Bill', fee: 'Management fee', payout: 'Paid to the owner' } as const
export type MoneyKind = keyof typeof MONEY_KINDS
export const isIn = (k: string) => k === 'rent' || k === 'other_in' || k === 'owner_in'
export type MoneyRow = { id?: string; property_id: string | null; kind: MoneyKind; amount: number; date: string; text: string }
export const signed = (r: { kind: string; amount: number }) => isIn(r.kind) ? r.amount : -r.amount
/** The fee is a part of the rent that came in, plus tax on the fee. */
export function feeOf(rows: MoneyRow[], from: string, to: string, percent: number, tax: number) { const rent = rows.filter(r => r.kind === 'rent' && r.date >= from && r.date <= to).reduce((s, r) => s + r.amount, 0), net = Math.round(rent * percent / 100), gst = Math.round(net * tax / 100); return { percent, rent, net, tax: gst, total: net + gst } }
export function statement(rows: MoneyRow[], from: string, to: string) {
  const before = rows.filter(r => r.date < from).reduce((s, r) => s + signed(r), 0), inside = rows.filter(r => r.date >= from && r.date <= to).sort((a, b) => a.date.localeCompare(b.date)), sum = (f: (r: MoneyRow) => boolean) => inside.filter(f).reduce((s, r) => s + r.amount, 0)
  const income = sum(r => isIn(r.kind)), costs = sum(r => r.kind === 'bill' || r.kind === 'fee'), paid = sum(r => r.kind === 'payout'); return { from, to, before, income, costs, paid, after: before + income - costs - paid, rows: inside }
}
export const monthOf = (d: string) => ({ from: `${d.slice(0, 7)}-01`, to: addDays(addMonths(`${d.slice(0, 7)}-01`, 1), -1) })

// ---- Letters. Our own words, with everything that the government form asks for ----
type L = { names: string; address: string; organisation: string; person: string; contact: string }
const end = (l: L) => `\n\nPlease contact me if you have questions${l.contact ? `: ${l.contact}` : ''}.\nFree advice about renting: tenancy.govt.nz or 0800 836 262.\n\n${[l.person, l.organisation].filter(Boolean).join('\n')}`
export const LETTERS = { reminder: 'Friendly reminder', overdue: 'Notice of overdue rent (5 working days)', remedy: '14-day notice to remedy late rent', increase: 'Rent increase', other: 'Other letter' } as const
export type LetterKind = keyof typeof LETTERS
export const reminderText = (l: L & { owed: string; since: string }) => `Hello ${l.names},\n\nOur records show that ${l.owed} of the rent for ${l.address} is not paid. It was due from ${l.since}. If you paid it already, please send me the date and the reference.\n\nIf it is difficult to pay at the moment, please call me, so that we can make a plan.${end(l)}`
export const overdueText = (l: L & { owed: string; due: string; number: number; first: string; before: string[] }) => `NOTICE OF OVERDUE RENT\n\nDear ${l.names},\nTenancy at: ${l.address}\n\nThe rent that was due on ${l.due} is not paid in full. ${l.owed} of it has been unpaid for at least 5 working days.\n\nThis is notice number ${l.number} about rent that was at least 5 working days late, within a period of 90 days. The period began with the rent due on ${l.first}.${l.before.length ? ` Earlier notices: ${l.before.join(', ')}. Copies are with this letter.` : ''}\n\nWhen rent is unpaid for at least 5 working days on three separate occasions within 90 days, and the tenant gets a notice each time, the landlord can ask the Tenancy Tribunal to end a periodic tenancy: section 55(1)(aa) of the Residential Tenancies Act 1986.\n\nYou have the right to challenge this notice at the Tenancy Tribunal.${end(l)}`
export const remedyText = (l: L & { owed: string; pay_by: string; last: string }) => `14-DAY NOTICE TO REMEDY: LATE RENT\nThis is not an eviction notice.\n\nDear ${l.names},\nTenancy at: ${l.address}\n\nThe rent is ${l.owed} behind. This is a breach of the Residential Tenancies Act 1986 and of our agreement. ${l.last}\n\nPlease pay ${l.owed} on or before ${l.pay_by}. Please also pay the normal rent that becomes due in this time.\n\nIf you do not pay by then, or agree on a plan with me, I can ask the Tenancy Tribunal to end the tenancy and to order that the rent is paid. The rent record is with this letter.${end(l)}`
export const increaseText = (l: L & { old: string; now: string; from: string }) => `NOTICE OF RENT INCREASE\n\nDear ${l.names},\nTenancy at: ${l.address}\n\nThe rent changes from ${l.old} to ${l.now} for each week. The new rent is due from ${l.from}.${end(l)}`
/** 14 full days after the tenant has it. */
export const remedyDate = (on: string, how: Served) => addDays(received(on, how), 15)

// ---- Pets, water, payment plans ----
/** An answer in 21 days; the bond is two weeks of rent at most, and lodged in 23 working days. Not for a disability assist dog. */
export function petFaults(p: { asked_on: string; answer: string; answered_on: string | null; assist: number | boolean; bond: number | null; bond_paid_on: string | null; bond_lodged_on: string | null }, week: number, today: string): string[] {
  const out: string[] = [], last = addDays(p.asked_on, 21)
  if (p.assist) { if (p.bond) out.push('No pet bond is allowed for a disability assist dog.'); return out }
  if (!p.answer) out.push(today > last ? `The answer had to be there on ${dayText(last)}.` : `Answer in writing on or before ${dayText(last)}.`); else if (p.answered_on && p.answered_on > last) out.push(`The answer came after ${dayText(last)}.`)
  if (p.bond && week && p.bond > 2 * week) out.push('The pet bond is more than 2 weeks of rent.')
  if (p.bond && p.bond_paid_on) { const l = addWorkingDays(p.bond_paid_on, 23); if (p.bond_lodged_on ? p.bond_lodged_on > l : today > l) out.push(`The pet bond had to be lodged before the end of ${dayText(l)}.`); else if (!p.bond_lodged_on) out.push(`Lodge the pet bond before the end of ${dayText(l)}.`) } return out
}
export type PayPlan = { owed: number; amount: number; every: string; from_date: string }
/** What may still be open today when the plan is kept. The normal rent is on top. */
export function planState(p: PayPlan, balance: number, today: string) { const step = p.every === 'week' ? 7 : 14, n = today < p.from_date ? 0 : Math.floor(daysBetween(p.from_date, today) / step) + 1, allowed = Math.max(0, p.owed - n * p.amount), ends = addDays(p.from_date, step * (Math.ceil(p.owed / p.amount) - 1)); return { allowed, behind: Math.max(0, balance - allowed), done: balance <= 0, ends } }
export const useOf = (a: { value: number }, b: { value: number }) => Math.round((b.value - a.value) * 1000) / 1000

// ---- The year for the accountant ----
export const CATEGORIES = { repairs: 'Repairs and maintenance', rates: 'Rates', water: 'Water', insurance: 'Insurance', body: 'Body corporate', letting: 'Letting costs', garden: 'Garden and cleaning', legal: 'Legal and accounting', improve: 'Improvement, not a repair', other: 'Other' } as const
/** In New Zealand the tax year is from 1 April to 31 March. */
export const taxYear = (end: number) => ({ from: `${end - 1}-04-01`, to: `${end}-03-31` })
