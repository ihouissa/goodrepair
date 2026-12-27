// Read and write CSV. No library: the format is small, and both sides use the same code.
/** `all`: keep the empty lines, so that the numbers are the same as in the file. */
export function readCsv(text: string, all = false): string[][] {
  const t = text.replace(/^\uFEFF/, ''), head = t.slice(0, t.search(/[\r\n]|$/)), sep = (head.match(/;/g)?.length ?? 0) > (head.match(/,/g)?.length ?? 0) ? ';' : head.includes('\t') && !head.includes(',') ? '\t' : ','
  const rows: string[][] = []; let row: string[] = [], cell = '', q = false
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += c }
    else if (c === '"' && !cell) q = true
    else if (c === sep) { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (q) throw new Error('A quote mark is opened but not closed.')
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return all ? rows : rows.filter(r => r.some(x => x.trim()))
}
/** A cell that starts with = + - @ could run as a formula in Excel. A quote mark before it stops that. */
const safe = (v: unknown) => { let s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
export const writeCsv = (head: string[], rows: unknown[][]) => '\uFEFF' + [head, ...rows].map(r => r.map(safe).join(',')).join('\r\n') + '\r\n'

import { PROPERTY_TYPES } from './rules.ts'
export const PROPERTY_COLUMNS = ['name', 'address', 'city', 'country', 'type', 'size_m2', 'year_built', 'owner', 'notes'] as const
const names: Record<string, typeof PROPERTY_COLUMNS[number]> = { property: 'name', 'property name': 'name', street: 'address', size: 'size_m2', area: 'size_m2', 'size m2': 'size_m2', year: 'year_built', 'year built': 'year_built', built: 'year_built', landlord: 'owner', note: 'notes' }
export type NewProperty = { name: string; address: string; city: string; country: string; type: string; size_m2: number | null; year_built: number | null; owner: string; notes: string }
/** Every line with its faults, so that a person can look before anything is saved. */
export function readProperties(text: string, existing: string[] = [], thisYear = new Date().getFullYear()): { columns: string[]; unknown: string[]; lines: { line: number; value: NewProperty; faults: string[] }[] } {
  const [head = [], ...rows] = readCsv(text), seen = new Set(existing.map(x => x.trim().toLowerCase()))
  const cols = head.map(h => { const k = h.trim().toLowerCase().replace(/_/g, ' '); return names[k] ?? PROPERTY_COLUMNS.find(c => c.replace(/_/g, ' ') === k) ?? null })
  if (!cols.includes('name')) throw new Error('The first line must have a column "name".')
  const lines = rows.map((r, i) => {
    const o = Object.fromEntries(PROPERTY_COLUMNS.map(c => [c, (cols.includes(c) ? r[cols.indexOf(c)] ?? '' : '').trim()])) as Record<typeof PROPERTY_COLUMNS[number], string>, faults: string[] = []
    const num = (s: string) => s ? Number(s.replace(/,/g, '')) : null, size = num(o.size_m2), year = num(o.year_built)
    if (!o.name) faults.push('No name'); else if (o.name.length > 200) faults.push('The name is too long'); else if (seen.has(o.name.toLowerCase())) faults.push('This name is already there')
    if (o.name) seen.add(o.name.toLowerCase())
    if (size !== null && !(size > 0 && size < 1e8)) faults.push('The size is not a number')
    if (year !== null && !(Number.isInteger(year) && year >= 1000 && year <= thisYear + 10)) faults.push('The year is not right')
    const type = o.type ? Object.entries(PROPERTY_TYPES).find(([k, v]) => [k, v.toLowerCase()].includes(o.type.toLowerCase()))?.[0] : 'other'
    if (!type) faults.push(`Type "${o.type}" is not known. Use: ${Object.keys(PROPERTY_TYPES).join(', ')}`)
    return { line: i + 2, faults, value: { ...o, type: type ?? 'other', size_m2: size, year_built: year } as NewProperty }
  })
  return { columns: cols.filter(Boolean) as string[], unknown: head.filter((_, i) => !cols[i]), lines }
}
