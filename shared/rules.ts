// The rules of the app: grades, dates, money, what needs attention, looking ahead. Plain functions, used by the server and the screens.

// ---- Grades ----
export type Grade = 1 | 2 | 3 | 4 | 5
/** 1 is the best, as in the IPWEA practice notes. See docs/how-it-works.md. */
export const GRADES: { grade: Grade; word: string; means: string }[] = [
  { grade: 1, word: 'Very good', means: 'As new. Only normal cleaning and care.' },
  { grade: 2, word: 'Good', means: 'Small marks or wear. Everything works. A small repair at most.' },
  { grade: 3, word: 'Fair', means: 'Clearly worn, or something works badly. It needs a real repair to be good again.' },
  { grade: 4, word: 'Poor', means: 'Large damage or frequent faults. Plan to renew a large part.' },
  { grade: 5, word: 'Very poor', means: 'It failed, or it is not safe or fit for use. Replace it.' },
]
export const gradeWord = (g: number | null | undefined) => GRADES.find(x => x.grade === g)?.word ?? 'Not graded'
/** 1 is the best, so a higher number is worse. */
export function change(before: number | null | undefined, now: number | null | undefined): 'worse' | 'better' | 'same' | 'first' | 'none' {
  if (!now) return 'none'
  if (!before) return 'first'
  return now > before ? 'worse' : now < before ? 'better' : 'same'
}

// ---- Dates: always YYYY-MM-DD, without a time, so that a time zone cannot move them ----
export type Unit = 'day' | 'week' | 'month' | 'year'
export function isDate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(+d) && d.toISOString().slice(0, 10) === s
}
export const todayIn = (zone?: string, at = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: zone || undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
export const addDays = (s: string, n: number) => new Date(Date.parse(`${s}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10)
/** A date in a sentence: 5 Jan 2027. */
export const dayText = (s: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${s.slice(0, 10)}T00:00:00Z`))
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5)
/** 31 January and one month is the last day of February. */
export function addMonths(s: string, n: number) {
  const [y, m, d] = s.split('-').map(Number), k = y * 12 + (m - 1) + n, yy = Math.floor(k / 12), mm = k - yy * 12
  const last = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate()
  return `${String(yy).padStart(4, '0')}-${String(mm + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`
}
export const addInterval = (s: string, n: number, unit: Unit) => unit === 'day' ? addDays(s, n) : unit === 'week' ? addDays(s, 7 * n) : addMonths(s, unit === 'year' ? 12 * n : n)
export type Repeat = { every: number; unit: Unit; first_due: string; next_due: string; count_from: 'due' | 'done' }
/** The next date after the work was done. From the plan: the first planned date after both. It counts from the first date, so 31 January does not become the 28th for ever. */
export function nextDue(r: Repeat, doneOn: string) {
  if (r.count_from === 'done') return addInterval(doneOn, r.every, r.unit)
  const after = doneOn > r.next_due ? doneOn : r.next_due
  for (let k = 1; k < 20000; k++) { const d = addInterval(r.first_due, k * r.every, r.unit); if (d > after) return d }
  return addInterval(after, r.every, r.unit)
}
export type When = 'late' | 'soon' | 'ok'
/** On the day itself it is not late yet. */
export const when = (date: string, today: string, soonDays = 30): When => date < today ? 'late' : daysBetween(today, date) <= soonDays ? 'soon' : 'ok'
export function inWords(date: string, today: string) {
  const n = daysBetween(today, date), a = Math.abs(n), t = a < 60 ? `${a} day${a === 1 ? '' : 's'}` : a < 730 ? `${Math.round(a / 30.4)} months` : `${Math.round(a / 365)} years`
  return n === 0 ? 'today' : n < 0 ? `${t} ago` : `in ${t}`
}

// ---- Money: whole numbers in the smallest unit. Some Gulf currencies have three decimals ----
export const digits = (currency: string) => new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2
/** The number as a computer writes it. "1,250.50" and "1,25,000" lose their commas. "450,50" is 450.50: some phones and countries have a comma and no dot. Undefined when the commas make no sense, so that nobody pays 100 times too much. */
export function noCommas(text: string): string | undefined {
  const s = text.replace(/\s/g, '')
  if (!s.includes(',')) return s
  if (/^-?[1-9]\d{0,2}(,\d{2,3})*,\d{3}(\.\d*)?$/.test(s)) return s.replace(/,/g, '')
  return /^-?\d+,\d{1,2}$/.test(s) ? s.replace(',', '.') : undefined
}
/** A number that a person wrote, or NaN. */
export const readNumber = (text: string) => Number(noCommas(text) ?? NaN)
/** "1,250.50" becomes 125050. Null when it is empty, undefined when it is not money. */
export function readMoney(text: string | number | null | undefined, currency: string): number | null | undefined {
  const s = noCommas(String(text ?? ''))
  if (s === '') return null
  if (s === undefined) return undefined
  const n = digits(currency), m = /^(\d{1,12})(?:\.(\d+))?$/.exec(s)
  if (!m || (m[2] ?? '').replace(/0+$/, '').length > n) return undefined
  return Number(m[1]) * 10 ** n + Number((m[2] ?? '').slice(0, n).padEnd(n, '0') || 0)
}
export const plainMoney = (v: number | null | undefined, currency: string) => v == null ? '' : (v / 10 ** digits(currency)).toFixed(digits(currency))
export function money(v: number | null | undefined, currency: string, locale = 'en') {
  if (v == null) return 'No amount'
  const n = digits(currency), whole = v % 10 ** n === 0
  return new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'code', minimumFractionDigits: whole ? 0 : n, maximumFractionDigits: n }).format(v / 10 ** n)
}

// ---- Looking ahead ----
export type Assumptions = { years: number; inflation: number; useGrades: boolean; lifeLeft: Record<Grade, number> }
/** Percent of the expected life that is left, by grade. Starting values; a manager changes them. */
export const STANDARD: Assumptions = { years: 10, inflation: 3, useGrades: true, lifeLeft: { 1: 75, 2: 45, 3: 27, 4: 15, 5: 0 } }
export type AheadItem = { id: string; name: string; install_date: string | null; life_years: number | null; cost: number | null; quantity?: number; grade?: number | null; graded_on?: string | null }
export type AheadRow = { item: AheadItem; year: number; cost: number; basis: 'grade' | 'age'; again: boolean; overdue: boolean }
/** `unit` is one whole dirham or dollar in the smallest unit. A guess about the future does not need cents. */
export function lookAhead(items: AheadItem[], a: Assumptions, today: string, unit = 1) {
  const now = Number(today.slice(0, 4)), rows: AheadRow[] = [], missing: { item: AheadItem; what: string[] }[] = []
  for (const item of items) {
    const graded = a.useGrades && item.grade && item.graded_on ? item : null
    const what = [!item.life_years && 'expected life', item.cost == null && 'replacement cost', !item.install_date && !graded && 'install date'].filter(Boolean) as string[]
    if (what.length) { missing.push({ item, what }); continue }
    const life = item.life_years!
    const due = graded ? Number(graded.graded_on!.slice(0, 4)) + Math.round(life * a.lifeLeft[item.grade as Grade] / 100) : Number(item.install_date!.slice(0, 4)) + life
    for (let y = Math.max(due, now), first = true; y < now + a.years; y += Math.max(1, life), first = false)
      rows.push({ item, year: y, cost: Math.round(item.cost! * (item.quantity ?? 1) * (1 + a.inflation / 100) ** (y - now) / unit) * unit, basis: graded ? 'grade' : 'age', again: !first, overdue: first && due < now })
  }
  rows.sort((x, y) => x.year - y.year || y.cost - x.cost)
  const years = Array.from({ length: a.years }, (_, i) => ({ year: now + i, cost: rows.filter(r => r.year === now + i).reduce((s, r) => s + r.cost, 0) }))
  return { rows, missing, years, total: years.reduce((s, y) => s + y.cost, 0) }
}

// ---- Words for the kinds of things ----
export const PROPERTY_TYPES = { house: 'House', villas: 'Villas or several houses', apartments: 'Apartment building', boarding: 'Boarding house', office: 'Offices', shop: 'Shops', mixed: 'Mixed use', warehouse: 'Warehouse', school: 'School', hotel: 'Hotel', other: 'Other' } as const
export const ROOM_KINDS = { room: 'Room', living: 'Living room', bedroom: 'Bedroom', dining: 'Dining room', kitchen: 'Kitchen', laundry: 'Laundry', garage: 'Garage', bathroom: 'Bathroom', corridor: 'Corridor or lobby', stairs: 'Stairs', office: 'Office', shop: 'Shop', plant: 'Plant room', store: 'Store', parking: 'Parking', roof: 'Roof', outside: 'Outside area', other: 'Other' } as const
export const ITEM_KINDS = { hvac: 'Heating and cooling', electrical: 'Electrical', plumbing: 'Water and drains', fire: 'Fire safety', lift: 'Lift', security: 'Security', building: 'Part of the building', appliance: 'Appliance', furniture: 'Furniture', other: 'Other' } as const
export const ACTIONS = { watch: 'Watch', repair: 'Repair', change: 'Change' } as const
export const JOB_STATES = { open: 'To do', doing: 'In progress', done: 'Done', cancelled: 'Cancelled' } as const
export const CERT_KINDS = { certificate: 'Certificate', contract: 'Service contract', insurance: 'Insurance', permit: 'Permit', other: 'Other' } as const
export const INSPECTION_KINDS = { routine: 'Routine', in: 'Start of tenancy', out: 'End of tenancy', followup: 'Check of agreed work', handover: 'Handover', condition: 'Condition survey', other: 'Other' } as const
export type Action = keyof typeof ACTIONS

// ---- Backup ----
export const BACKUP_DAYS = [7, 30, 0] as const
/** What to say when the last backup is too old, or null. `first` is the day the app was first used; `every` 0 means: do not remind. */
export function backupDue(last: string | null, first: string, every: number, today: string): string | null {
  const n = daysBetween(last ?? first, today); if (!every || n < every) return null
  return last ? `The last backup was ${inWords(last, today)}` : 'Nobody has made a backup yet'
}

// ---- What needs attention ----
export type Alert = { key: string; tone: 'late' | 'soon'; property_id: string; title: string; text: string; to: string; rank: number }
type Dated = { id: string; property_id: string }
export type AlertInput = {
  jobs: (Dated & { title: string; status: string; due_date: string | null; room_id?: string | null; done_date?: string | null })[]
  problems: (Dated & { title: string; status: string; action: string })[]
  schedules: (Dated & { title: string; next_due: string; active: number })[]
  certificates: (Dated & { name: string; expires: string | null; remind_days: number })[]
  inspections: (Dated & { name: string; status: string; due_date: string | null })[]
  items: (Dated & { name: string; warranty_until: string | null; expires?: string | null; archived: number })[]
  rentals?: { property_id: string; name: string; inspect_months: number | null; since: string | null; tenanted: boolean; booked?: boolean; not_met: string[]; open: number }[]
  rooms: { id: string; property_id: string; name: string; grade: number | null; graded_at?: string | null }[]
}
export function attention(d: AlertInput, today: string): Alert[] {
  const out: Alert[] = [], add = (rank: number, tone: 'late' | 'soon', key: string, property_id: string, title: string, text: string, to: string) => out.push({ rank, tone, key, property_id, title, text, to })
  for (const r of d.rooms) if (r.grade && r.grade >= 4) {
    // The grade is from the last inspection. When a job was done after it, somebody must look again.
    if (d.jobs.some(j => j.room_id === r.id && j.status === 'done' && r.graded_at && j.done_date && j.done_date >= r.graded_at.slice(0, 10))) add(9, 'soon', `r${r.id}`, r.property_id, r.name, `Was grade ${r.grade}. Work is done since then: inspect again`, `/p/${r.property_id}/room/${r.id}`)
    else add(r.grade === 5 ? 1 : 5, r.grade === 5 ? 'late' : 'soon', `r${r.id}`, r.property_id, r.name, `Grade ${r.grade}, ${gradeWord(r.grade).toLowerCase()}`, `/p/${r.property_id}/room/${r.id}`)
  }
  for (const c of d.certificates) if (c.expires) { const w = when(c.expires, today, c.remind_days); if (w !== 'ok') add(w === 'late' ? 2 : 6, w, `c${c.id}`, c.property_id, c.name, `${w === 'late' ? 'Ended' : 'Ends'} ${inWords(c.expires, today)}`, `/p/${c.property_id}/maintenance`) }
  for (const j of d.jobs) if (j.due_date && (j.status === 'open' || j.status === 'doing')) { const w = when(j.due_date, today, 7); if (w !== 'ok') add(w === 'late' ? 3 : 7, w, `j${j.id}`, j.property_id, j.title, `Job due ${inWords(j.due_date, today)}`, `/job/${j.id}`) }
  for (const s of d.schedules) if (s.active) { const w = when(s.next_due, today, 14); if (w !== 'ok') add(w === 'late' ? 4 : 8, w, `s${s.id}`, s.property_id, s.title, `Repeating work due ${inWords(s.next_due, today)}`, `/p/${s.property_id}/maintenance`) }
  for (const i of d.inspections) if (i.status === 'open' && i.due_date) { const w = when(i.due_date, today, 7); if (w !== 'ok') add(w === 'late' ? 4 : 8, w, `i${i.id}`, i.property_id, i.name, `Inspection due ${inWords(i.due_date, today)}`, `/inspection/${i.id}`) }
  for (const p of d.problems) if (p.status === 'open' && p.action !== 'watch') add(9, 'soon', `p${p.id}`, p.property_id, p.title, `${ACTIONS[p.action as Action]}: no job yet`, `/p/${p.property_id}/maintenance`)
  for (const i of d.items) if (!i.archived && i.warranty_until && when(i.warranty_until, today, 60) === 'soon') add(10, 'soon', `w${i.id}`, i.property_id, i.name, `Warranty ends ${inWords(i.warranty_until, today)}`, `/p/${i.property_id}/item/${i.id}`)
  for (const i of d.items) if (!i.archived && i.expires) { const w = when(i.expires, today, 60); if (w !== 'ok') add(w === 'late' ? 2 : 6, w, `e${i.id}`, i.property_id, i.name, `${w === 'late' ? 'Out of date' : 'Date on it ends'} ${inWords(i.expires, today)}`, `/p/${i.property_id}/item/${i.id}`) }
  for (const r of d.rentals ?? []) {
    if (r.not_met.length) add(1, 'late', `h${r.property_id}`, r.property_id, 'Healthy Homes', `Does not meet: ${r.not_met.join(', ')}`, `/p/${r.property_id}/rental`)
    else if (r.open) add(8, 'soon', `h${r.property_id}`, r.property_id, 'Healthy Homes', `${r.open} of 5 standards not complete`, `/p/${r.property_id}/rental`)
    if (r.inspect_months && r.since && r.tenanted && !r.booked) { const due = addMonths(r.since, r.inspect_months), w = when(due, today, 14); if (w !== 'ok') add(w === 'late' ? 4 : 8, w, `v${r.property_id}`, r.property_id, 'Next inspection', `Due ${inWords(due, today)}`, `/p/${r.property_id}/rental`) }
  }
  return out.sort((a, b) => a.rank - b.rank)
}
