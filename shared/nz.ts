// Rental homes in New Zealand. The numbers come from tenancy.govt.nz, read on 26 December 2026; docs/new-zealand.md has the links.
// The app compares what a person typed with these numbers. It is a help to look, not legal advice.
import { addDays, addMonths, dayText, daysBetween } from './rules.ts'

/** A boarding house has other rules for almost everything here: 24 hours for a visit, 28 days for the rent, 6 pm. The app does not know them. */
export const isBoarding = (p: { type: string }) => p.type === 'boarding'
export const NO_BOARDING = 'This is a boarding house. It has other rules for notices, rent and visits, and this app does not know them. Use tenancy.govt.nz.'
export const isNzRental = (p: { country: string; type: string }) => /^(nz|new zealand|aotearoa.*)$/i.test(p.country.trim()) && ['house', 'villas', 'apartments'].includes(p.type)

// ---- Going into the home: notice and time ----
export const VISIT = { hours: 48, days: 14, from: '08:00', to: '19:00', between: 28 }
/** Local time without a zone: YYYY-MM-DDTHH:MM */
export const isTime = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(s) && !Number.isNaN(Date.parse(`${s}:00Z`)) && new Date(`${s}:00Z`).toISOString().slice(0, 16) === s
/** The real moment of a local time, so that 48 hours are right also when the clock changes. */
export function moment(s: string, zone?: string): number { const t = Date.parse(`${s}:00Z`); if (!zone) return t; const off = (ms: number) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(ms).map(x => [x.type, x.value])); return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`) - ms }; const a = t - off(t); return t - off(a) }
const hours = (a: string, b: string, zone?: string) => (moment(b, zone) - moment(a, zone)) / 36e5
export const back = (s: string, h: number) => new Date(Date.parse(`${s}:00Z`) - h * 36e5).toISOString().slice(0, 16)
/** The 4 weeks and the notice are for inspections during a tenancy, not for the walk through at its start or end. */
export function visitFaults(v: { kind: string; visit_at: string | null; notice_at: string | null; last_visit: string | null; zone?: string }): string[] {
  if (v.kind === 'in' || v.kind === 'out' || !v.visit_at) return []
  const out: string[] = [], t = v.visit_at.slice(11)
  if (!v.notice_at) out.push('No notice is written down yet.')
  else { const h = hours(v.notice_at, v.visit_at, v.zone); if (h < VISIT.hours) out.push('The notice is less than 48 hours before the visit.'); if (h > VISIT.days * 24) out.push('The notice is more than 14 days before the visit.') }
  if (t < VISIT.from || t > VISIT.to) out.push('The visit is not between 8 am and 7 pm.')
  if (v.kind !== 'followup' && v.last_visit && daysBetween(v.last_visit, v.visit_at.slice(0, 10)) < VISIT.between) out.push(`The last inspection was less than 4 weeks before. The first possible day is ${dayText(addDays(v.last_visit, VISIT.between))}.`)
  return out
}
export const noticeText = (o: { names: string; address: string; when: string; person: string; organisation: string; kind: string }) =>
  `Hello ${o.names || 'there'},\n\nWe would like to ${o.kind === 'followup' ? 'check the work that we agreed on' : 'inspect the property'} at ${o.address} on ${o.when}.\n\nYou do not have to be there, but you are welcome. We may take photos of the property, and we try not to photograph your belongings. If you know about something that needs repair, please tell us.\n\nIf this time does not suit you, please answer this message.\n\n${[o.person, o.organisation].filter(Boolean).join('\n')}`

// ---- Healthy Homes: five standards ----
export type Result = { state: 'meets' | 'not' | 'unknown' | 'exempt'; why: string[] }
export type Answers = Record<string, string | number | boolean | null | undefined>
export type Healthy = Partial<Record<Standard, Answers>>
export const STANDARDS = { heating: 'Heating', insulation: 'Insulation', ventilation: 'Ventilation', moisture: 'Moisture and drainage', draught: 'Draught stopping' } as const
export type Standard = keyof typeof STANDARDS
export const STATE_WORD = { meets: 'Meets the numbers', not: 'Does not meet', unknown: 'Not complete', exempt: 'Exempt, or another way' } as const
export const HEATERS = { heatpump: 'Heat pump', wood: 'Wood or pellet burner', gas: 'Gas heater with a flue', electric: 'Fixed electric heater', not: 'Open fire, portable heater, or gas without a flue', none: 'No heater' } as const
export const YES = { yes: 'Yes', no: 'No' } as const
export const COVER = { insulated: 'Insulation', other: 'Not needed: a home above or below, or a concrete floor on the ground', none: 'No insulation' } as const
export const FANS = { new: 'Fan to the outside, installed from 1 July 2019', old: 'Fan to the outside, installed before 1 July 2019, works well', inside: 'Fan that blows back into the room', none: 'No fan, or it does not work' } as const
export const FIRE = { none: 'No open fireplace', closed: 'Closed or blocked', asked: 'Open: the tenant asked for it in writing', open: 'Open' } as const
const MIN_CEILING: Record<string, number> = { 1: 2.9, 2: 2.9, 3: 3.3 }, MIN_FLOOR = 1.3

export function check(standard: Standard, a: Answers = {}): Result {
  if (typeof a.exempt === 'string' && a.exempt.trim()) return { state: 'exempt', why: [a.exempt.trim()] }
  const no: string[] = [], ask: string[] = [], n = (k: string) => typeof a[k] === 'number' ? a[k] as number : null, need = (k: string, good: string, words: string) => { if (!a[k]) ask.push(`${words}?`); else if (a[k] !== good) return false; return true }
  if (standard === 'heating') {
    const type = a.type, kw = n('kw'), want = n('required'), top = n('topup')
    if (!type) ask.push('Which heater is in the main living room?')
    else if (type === 'none') no.push('There is no fixed heater in the main living room.')
    else if (type === 'not') no.push('This kind of heater does not count.')
    else {
      if ((type === 'heatpump' || type === 'electric') && !a.thermostat) no.push('A heat pump or electric heater needs a thermostat.')
      if (want === null) ask.push('How many kW does the room need? Use the government tool.'); if (kw === null) ask.push('How many kW does the heater have?')
      if (want !== null && kw !== null) {
        const small = Math.max(1.5, want), old = !!a.old && type !== 'electric', enough = kw >= small || (old && kw > 2.4 && kw >= .8 * want - 1e-9) || (old && want > 2.4 && top !== null && top > 0 && top <= 2.4 && want - kw <= 2.4 + 1e-9 && kw + top >= want - 1e-9)
        if (type === 'electric' && want > 2.4) no.push('An electric heater (not a heat pump) is enough only when the room needs 2.4 kW or less.')
        else if (!enough) no.push(`The heater gives ${kw} kW. The room needs ${small} kW.`)
      }
    }
  }
  if (standard === 'insulation') {
    const zone = String(a.zone ?? ''), min = MIN_CEILING[zone], r = n('ceiling_r'), mm = n('ceiling_mm')
    if (!a.ceiling) ask.push('What is above the ceiling?'); else if (a.ceiling === 'none') no.push('The ceiling has no insulation.')
    else if (a.ceiling === 'insulated') {
      if (a.ceiling_ok === 'no') no.push('The ceiling insulation has mould, damp, damage or gaps.'); else if (!a.ceiling_ok) ask.push('Is the ceiling insulation in good condition?')
      if (a.ceiling_old) { if (mm === null) ask.push('How thick is the ceiling insulation?'); else if (mm < 120) ask.push('It is from before 1 July 2016 and thinner than 120 mm. You need proof of its first R-value, and that it lost 30% or less.') }
      else if (!min) ask.push('Which climate zone is it?'); else if (r === null) ask.push('Which R-value has the ceiling insulation?'); else if (r < min) no.push(`The ceiling has R ${r}. Zone ${zone} needs R ${min}.`)
    }
    if (!a.floor) ask.push('What is under the floor?'); else if (a.floor === 'none') no.push('The floor has no insulation.')
    else if (a.floor === 'insulated') { const f = n('floor_r'); if (a.floor_ok === 'no') no.push('The floor insulation has mould, damp, damage or gaps.'); else if (!a.floor_ok) ask.push('Is the floor insulation in good condition?'); if (f === null) ask.push('Which R-value has the floor insulation?'); else if (f < MIN_FLOOR) no.push(`The floor has R ${f}. It needs R ${MIN_FLOOR}.`) }
  }
  if (standard === 'ventilation') {
    if (!need('windows', 'yes', 'Does every living room, dining room, kitchen and bedroom have windows or doors to the outside that open, and are they 5% of the floor')) no.push('A room has no windows or doors that open enough.')
    for (const [k, word, dia, ls] of [['kitchen', 'kitchen', 150, 50], ['bath', 'bathroom', 120, 25]] as const) {
      const f = a[k], d = n(`${k}_mm`), l = n(`${k}_ls`); if (!f) ask.push(`Which fan has the ${word}?`); else if (f === 'inside' || f === 'none') no.push(`The ${word} needs a working fan to the outside.`)
      else if (f === 'new') { if (d === null && l === null) ask.push(`How wide is the ${word} fan, or how much air does it move?`); else if (!((d ?? 0) >= dia || (l ?? 0) >= ls)) no.push(`The ${word} fan is too small. It needs ${dia} mm or ${ls} litres a second.`) }
    }
  }
  if (standard === 'moisture') {
    if (!need('drains', 'yes', 'Do gutters, downpipes and drains take the water away')) no.push('Gutters, downpipes or drains do not take the water away well.')
    if (!a.subfloor) ask.push('Is there a closed space under the floor?'); else if (a.subfloor === 'yes' && !need('barrier', 'yes', 'Is there a moisture barrier on the ground under the house')) no.push('The closed space under the floor has no moisture barrier.')
  }
  if (standard === 'draught') { if (!need('gaps', 'yes', 'Are all gaps and holes that let in a draught closed')) no.push('There are gaps or holes that let in a draught.'); if (!a.fire) ask.push('Is there an open fireplace?'); else if (a.fire === 'open') no.push('The open fireplace must be closed, or the tenant must ask for it in writing.') }
  return no.length ? { state: 'not', why: [...no, ...ask] } : ask.length ? { state: 'unknown', why: ask } : { state: 'meets', why: [] }
}
export const checkAll = (h: Healthy = {}) => (Object.keys(STANDARDS) as Standard[]).map(s => ({ standard: s, ...check(s, h[s]) }))
/** Records of a tenancy stay for 12 months after it ends. */
export const keepUntil = (end: string) => addMonths(end, 12)

/** The rooms of a house, from a few numbers. A plan can come later, or never. */
export type HouseShape = { bedrooms: number; bathrooms: number; storeys: number; dining: boolean; laundry: boolean; garage: boolean; toilet: boolean }
export function houseRooms(h: HouseShape): { name: string; kind: string; level: number }[] {
  const up = h.storeys > 1 ? 1 : 0, out = [{ name: 'Outside and section', kind: 'outside', level: 0 }, { name: 'Entry and hall', kind: 'corridor', level: 0 }, { name: 'Lounge', kind: 'living', level: 0 }, { name: 'Kitchen', kind: 'kitchen', level: 0 }]
  if (h.dining) out.push({ name: 'Dining room', kind: 'dining', level: 0 }); if (h.laundry) out.push({ name: 'Laundry', kind: 'laundry', level: 0 }); if (h.toilet) out.push({ name: 'Separate toilet', kind: 'bathroom', level: 0 }); if (h.garage) out.push({ name: 'Garage', kind: 'garage', level: 0 }); if (up) out.push({ name: 'Stairs and landing', kind: 'stairs', level: 1 })
  for (let i = 1; i <= h.bedrooms; i++) out.push({ name: `Bedroom ${i}`, kind: 'bedroom', level: up }); for (let i = 1; i <= h.bathrooms; i++) out.push({ name: h.bathrooms > 1 ? `Bathroom ${i}` : 'Bathroom', kind: 'bathroom', level: i === 1 ? up : 0 })
  return out
}
/** What to look at. The items of the start-of-tenancy list follow the inspection report in the standard government agreement. */
const HOME = ['room', 'living', 'dining', 'bedroom', 'kitchen', 'bathroom', 'laundry', 'corridor', 'stairs', 'office'], c = (label: string, kinds: string[]) => ({ label, kinds })
export const NZ_TEMPLATES = [
  { name: 'Rental house, routine', kind: 'routine', body: [c('Clean and tidy enough', HOME), c('Walls, ceiling and doors', HOME), c('Floor', HOME), c('Damp or mould', HOME), c('Windows open and close', HOME), c('Lights and power points', HOME), c('Heater works', ['living']), c('Smoke alarm works and is in date', ['bedroom', 'corridor', 'stairs', 'living']), c('Fan to the outside works', ['kitchen', 'bathroom']), c('Taps, drains and leaks', ['kitchen', 'bathroom', 'laundry']), c('Oven and bench', ['kitchen']), c('Gutters, downpipes and drains', ['outside']), c('Roof, walls and paint from the ground', ['outside']), c('Paths, steps, deck and fences', ['outside']), c('Lawn and garden', ['outside'])] },
  { name: 'Rental house, start or end of tenancy', kind: 'in', body: [c('Walls and doors', HOME), c('Lights and power points', HOME), c('Floors and floor coverings', HOME), c('Windows', HOME), c('Blinds and curtains', HOME), c('Heater', ['living']), c('Cupboards', ['kitchen']), c('Sink and bench', ['kitchen']), c('Oven', ['kitchen']), c('Fridge, if it stays', ['kitchen']), c('Ventilation', ['kitchen', 'bathroom']), c('Mirror and cabinet', ['bathroom']), c('Bath and shower', ['bathroom']), c('Wash basin', ['bathroom']), c('Toilet', ['bathroom']), c('Wash tub', ['laundry']), c('Washing machine, if it stays', ['laundry']), c('Smoke alarm works and is in date', ['bedroom', 'corridor', 'stairs', 'living']), c('Locks and keys', ['corridor', 'garage']), c('Lawn, garden and fences', ['outside']), c('Rubbish is gone', ['outside', 'garage'])] },
]
/** Friday, 1 January 2027, 5:30 pm */
export const inWordsClock = (s: string) => `${new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${s}:00Z`))}, ${new Intl.DateTimeFormat('en-NZ', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(`${s}:00Z`))}`
