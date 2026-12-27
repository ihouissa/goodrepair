import { attention, type AlertInput } from '../../shared/rules.ts'
import type { Bundle, GradeRow } from './types'
/** The last grade of each room and item, and the one before it. `grades` comes with the newest first. */
export function latest(b: Bundle) {
  const m = new Map<string, { now: GradeRow; before?: GradeRow }>()
  for (const g of b.grades) if (g.grade) { const k = g.item_id ?? g.room_id, x = m.get(k); if (!x) m.set(k, { now: g }); else if (!x.before) x.before = g }
  return m
}
export const whereIs = (b: Bundle, r: { room_id?: string | null; item_id?: string | null; floor_id?: string | null; building_id?: string | null }) => {
  const item = r.item_id && b.items.find(i => i.id === r.item_id), room = b.rooms.find(x => x.id === (r.room_id ?? (item ? item.room_id : null))), floor = b.floors.find(f => f.id === (room?.floor_id ?? r.floor_id)), building = b.buildings.find(x => x.id === (floor?.building_id ?? r.building_id))
  return [item ? item.name : '', room?.name, floor?.name, b.buildings.length > 1 ? building?.name : ''].filter(Boolean).join(', ')
}
export const alertsOf = (b: Bundle) => { const l = latest(b); return attention({ jobs: b.jobs, problems: b.problems, schedules: b.schedules, certificates: b.certificates, inspections: b.inspections, items: b.items, rentals: b.rental ? [b.rental] : [], rooms: b.rooms.filter(r => !r.archived).map(r => ({ ...r, grade: l.get(r.id)?.now.grade ?? null, graded_at: l.get(r.id)?.now.finished_at })) } as AlertInput, b.today) }
export const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'en', { numeric: true })
/** Everything that happened at one place, the newest first. */
export type Event = { at: string; what: string; text?: string; to?: string; grade?: number | null; id: string }
/** For a whole property: one line for each inspection, not one for each room. */
export const lately = (b: Bundle): Event[] => [...history({ ...b, grades: [], items: [] }, () => true), ...b.inspections.filter(i => i.finished_at).map(i => ({ id: i.id, at: i.finished_at!, what: `Inspection: ${i.name}`, to: `/inspection/${i.id}` }))].sort((x, y) => y.at.localeCompare(x.at))
export function history(b: Bundle, is: (x: { room_id: string | null; item_id: string | null }) => boolean): Event[] {
  const out: Event[] = []
  for (const g of b.grades) if (is(g)) out.push({ id: `g${g.id}`, at: g.finished_at, what: g.inspection, text: g.note, grade: g.grade, to: `/inspection/${g.inspection_id}` })
  for (const p of b.problems) if (is(p)) out.push({ id: `p${p.id}`, at: p.created_at, what: `Problem: ${p.title}`, text: p.note })
  for (const j of b.jobs) if (is(j)) out.push({ id: `j${j.id}`, at: j.done_date ?? j.created_at, what: j.status === 'done' ? `Job done: ${j.title}` : j.status === 'cancelled' ? `Job cancelled: ${j.title}` : `Job made: ${j.title}`, text: j.done_note, to: `/job/${j.id}` })
  for (const i of b.items) if (i.install_date && is({ room_id: i.room_id, item_id: i.id })) out.push({ id: `i${i.id}`, at: i.install_date, what: `Installed: ${i.name}`, to: `/p/${i.property_id}/item/${i.id}` })
  return out.sort((x, y) => y.at.localeCompare(x.at))
}
