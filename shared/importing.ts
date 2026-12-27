// Lists from a spreadsheet: which column is what, and the faults of each line. Nothing is saved by this code.
import { isDate, ITEM_KINDS, PROPERTY_TYPES, readMoney } from './rules.ts'

export type Cell = string | number | boolean | null
export type Want = { key: string; label: string; names: string; need?: boolean; kind?: 'date' | 'money' | 'number' | 'choice'; items?: Record<string, string>; min?: number; max?: number }
const F = (key: string, label: string, names = '', o: Partial<Want> = {}): Want => ({ key, label, names, ...o })
export const LISTS = {
  properties: { label: 'Properties', fields: [F('name', 'Name', 'property|property name|title', { need: true }), F('address', 'Address', 'street|street address|address 1|property address'), F('city', 'City', 'town|suburb'), F('country', 'Country'), F('type', 'Type', 'property type', { kind: 'choice', items: PROPERTY_TYPES }), F('size_m2', 'Size in m²', 'size|area|floor area|m2', { kind: 'number', max: 1e8 }), F('year_built', 'Year built', 'year|built', { kind: 'number', min: 1000, max: 2200 }), F('owner', 'Owner', 'landlord|owner name'), F('notes', 'Notes', 'note|comments')] },
  items: { label: 'Items', fields: [F('property', 'Property', 'property name|building|address|site|location'), F('name', 'Item', 'name|asset|asset name|description|equipment|chattel', { need: true }), F('room', 'Room', 'area|room name|space'), F('kind', 'Kind', 'type|category|asset type', { kind: 'choice', items: ITEM_KINDS }), F('quantity', 'How many', 'qty|quantity|count|number', { kind: 'number', min: 1, max: 1e5 }), F('make', 'Make', 'manufacturer|brand'), F('model', 'Model', 'model number|model no'), F('serial', 'Serial number', 'serial|serial no|s/n'), F('install_date', 'Installed', 'install date|installed|date installed|purchase date|in service', { kind: 'date' }), F('life_years', 'Life in years', 'life|useful life|expected life|lifespan', { kind: 'number', min: 1, max: 200 }), F('cost', 'Cost to replace', 'cost|price|replacement cost|value|purchase price', { kind: 'money' }), F('warranty_until', 'Warranty until', 'warranty|warranty end|warranty expiry|warranty expiration date', { kind: 'date' }), F('expires', 'Date printed on it', 'expiry|expires|expiry date', { kind: 'date' }), F('supplier', 'Supplier', 'vendor|installer'), F('notes', 'Notes', 'note|comments|additional information')] },
  tenancies: { label: 'Tenancies', fields: [F('property', 'Property', 'property name|address|property address', { need: true }), F('names', 'Tenant', 'name|names|tenants|tenant name|tenant names', { need: true }), F('phone', 'Phone', 'mobile|tel|telephone'), F('email', 'Email', 'e-mail|email address'), F('start_date', 'Start', 'start date|tenancy start|tenancy start date|move in|commencement', { need: true, kind: 'date' }), F('end_date', 'End', 'end date|tenancy end|expiry|fixed term end', { kind: 'date' }), F('rent', 'Rent for one week', 'weekly rent|rent|rent pw|rent per week', { kind: 'money' }), F('every', 'Rent is paid', 'frequency|rent frequency|payment frequency', { kind: 'choice', items: { week: 'Weekly', fortnight: 'Fortnightly' } }), F('rent_from', 'Count the rent from', 'paid to next day|rent from', { kind: 'date' }), F('bond', 'Bond', 'bond amount|bond paid', { kind: 'money' }), F('bond_number', 'Bond number', 'bond no|bond ref'), F('bank_ref', 'Bank reference', 'reference|payment reference|bank ref'), F('notes', 'Notes', 'note|comments')] },
} satisfies Record<string, { label: string; fields: Want[] }>
export type ListKind = keyof typeof LISTS
const plain = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[_\-*:]+/g, ' ').replace(/\s+/g, ' ').trim()
/** For each field the number of the column, or -1. A column is used one time. */
export function guess(kind: ListKind, head: Cell[]): Record<string, number> {
  const h = head.map(plain), used = new Set<number>(), out: Record<string, number> = {}, take = (k: string, i: number) => { if (i >= 0 && !(k in out) && !used.has(i)) { out[k] = i; used.add(i) } }, all = LISTS[kind].fields as Want[]
  for (const f of all) take(f.key, h.findIndex(x => x === plain(f.key) || x === plain(f.label))); for (const f of all) for (const n of f.names.split('|').filter(Boolean)) take(f.key, h.findIndex((x, i) => x === plain(n) && !used.has(i))); for (const f of all) out[f.key] ??= -1; return out
}
/** The line with the titles: the first one that has two known names or more. Lists often begin with a title line. */
export function headLine(kind: ListKind, rows: Cell[][]) { let best = 0, n = 1; rows.slice(0, 15).forEach((r, i) => { const c = Object.values(guess(kind, r)).filter(x => x >= 0).length; if (c > n) { n = c; best = i } }); return best }
const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
/** The day comes before the month: 3/8/2026 is the third of August. */
export function readDay(v: Cell): string | null | undefined {
  if (v === null || v === '') return null; const s = String(v).trim(), make = (y: string, m: number, d: string) => { const r = `${y.length === 2 ? `20${y}` : y}-${String(m).padStart(2, '0')}-${d.padStart(2, '0')}`; return isDate(r) ? r : undefined }
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(s); if (m) return make(m[1], Number(m[2]), m[3]); m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})$/.exec(s); if (m) return make(m[3], Number(m[2]), m[1]); m = /^(\d{1,2})[-/. ]([a-z]{3,9})[-/., ]+(\d{4}|\d{2})$/i.exec(s); if (m) { const k = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()); return k < 0 ? undefined : make(m[3], k + 1, m[1]) } return undefined
}
export type Line = { line: number; value: Record<string, string | number | null>; faults: string[]; notes: string[] }
export function readLines(kind: ListKind, rows: Cell[][], cols: Record<string, number>, first: number, currency: string): Line[] {
  return rows.map((r, i) => ({ r, line: first + i })).filter(x => x.r.some(c => String(c ?? '').trim())).slice(0, 5000).map(({ r, line }) => {
    const value: Line['value'] = {}, faults: string[] = [], notes: string[] = []
    for (const f of LISTS[kind].fields as Want[]) {
      const raw = cols[f.key] >= 0 ? r[cols[f.key]] ?? null : null, s = String(raw ?? '').trim(); if (!s) { value[f.key] = null; if (f.need) faults.push(`${f.label} is empty`); continue }
      if (f.kind && s.length > 60) { value[f.key] = null; faults.push(`${f.label}: "${s.slice(0, 30)}…" is too long`); continue }
      if (f.kind === 'date') { const d = readDay(raw); if (d === undefined) faults.push(`${f.label}: "${s.slice(0, 30)}" is not a date. Write it like 31/12/2026`); value[f.key] = d ?? null }
      else if (f.kind === 'money') { const m = readMoney(typeof raw === 'number' ? Number(raw.toFixed(3)) : s.replace(/^[A-Z]{3}|[^\d.,\-\s]/gi, '').trim(), currency); if (m === undefined || m === null) faults.push(`${f.label}: "${s.slice(0, 30)}" is not an amount`); value[f.key] = m ?? null }
      else if (f.kind === 'number') { const n = Number(s.replace(/,/g, '').replace(/\s*(years?|yrs?|m2|m²|sqm)$/i, '')); if (!Number.isFinite(n) || n < (f.min ?? 0) || n > (f.max ?? 1e9)) faults.push(`${f.label}: "${s.slice(0, 30)}" is not right`); else value[f.key] = f.key === 'size_m2' ? n : Math.round(n) }
      else if (f.kind === 'choice') { const p = plain(s), k = Object.entries(f.items!).find(([a, b]) => plain(a) === p || plain(b) === p || (a === 'fortnight' && /^(fortnight|2 week|two week)/.test(p)) || (a === 'week' && /^week/.test(p)))?.[0]; if (k) value[f.key] = k; else { value[f.key] = 'other' in f.items! ? 'other' : null; if ('other' in f.items!) notes.push(`${f.label} "${s.slice(0, 30)}" is not known: "Other" is used`); else faults.push(`${f.label}: "${s.slice(0, 30)}" is not known. Use ${Object.values(f.items!).join(' or ')}`) } }
      else value[f.key] = s.slice(0, f.key === 'notes' ? 5000 : 200)
    }
    return { line, value, faults, notes }
  })
}
export const same = (a: unknown, b: unknown) => plain(a) !== '' && plain(a) === plain(b)
