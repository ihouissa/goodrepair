// The names of rooms from the words on a plan. Only words that we know become a name; everything else is noise.
import { inside, type Point } from './geometry.ts'
import type { ROOM_KINDS } from './rules.ts'
export type Word = { text: string; x: number; y: number; h: number }
type Kind = keyof typeof ROOM_KINDS
const KNOWN: [RegExp, string, Kind][] = [
  [/\bmaster\s*bed|\bbed\s*r(oo)?m|\bbed\b|\bbedrm\b/, 'Bedroom', 'bedroom'], [/\ben\s?-?suite\b/, 'Ensuite', 'bathroom'], [/\bbath\s*room|\bbath\b|\bshower\b/, 'Bathroom', 'bathroom'], [/\btoilet\b|\bw\s?[.,]?\s?c\b|\blavatory\b/, 'Toilet', 'bathroom'],
  [/\bkitchen(ette)?\b/, 'Kitchen', 'kitchen'], [/\bliving\b/, 'Living room', 'living'], [/\blounge\b/, 'Lounge', 'living'], [/\bfamily\b/, 'Family room', 'living'], [/\bdining\b|\bmeals\b/, 'Dining room', 'dining'],
  [/\blaundry\b|^ldry\b/, 'Laundry', 'laundry'], [/\bgarage\b|\bcar\s?port\b/, 'Garage', 'garage'], [/\bentrance\b|\bentry\b|\bhall(way)?\b|\blobby\b|\bcorridor\b|\bfoyer\b|\bpassage\b|\blanding\b/, 'Hall', 'corridor'], [/\bstairs?\b/, 'Stairs', 'stairs'],
  [/\bstudy\b/, 'Study', 'office'], [/\boffice\b/, 'Office', 'office'], [/\bmeeting\b/, 'Meeting room', 'office'], [/\bshop\b/, 'Shop', 'shop'], [/\bplant\b/, 'Plant room', 'plant'], [/\bstor(e|age)\b|\bpantry\b|\bwardrobe\b|\bw\.?i\.?[rc]\b|\bcupboard\b/, 'Store', 'store'], [/\butility\b/, 'Utility room', 'laundry'], [/\bparking\b/, 'Parking', 'parking'],
  [/\bporch\b/, 'Porch', 'outside'], [/\bdeck\b/, 'Deck', 'outside'], [/\bbalcony\b/, 'Balcony', 'outside'], [/\bterrace\b/, 'Terrace', 'outside'], [/\bpatio\b/, 'Patio', 'outside'], [/\bgallery\b/, 'Gallery', 'room'], [/\battic\b/, 'Attic', 'room'], [/\bcellar\b|\bbasement\b/, 'Basement', 'store'],
]
/** One suggestion for each shape: a name, or null when no known word is inside. Two rooms never get the same name. */
export function nameRooms(shapes: Point[][], words: Word[]): ({ name: string; kind: Kind } | null)[] {
  const got = shapes.map(p => {
    const mine = words.filter(w => inside([w.x, w.y], p)).sort((a, b) => Math.abs(a.y - b.y) < Math.max(a.h, b.h) * .6 ? a.x - b.x : a.y - b.y), raw = mine.map(w => w.text).join(' ').toLowerCase(), all = raw.replace(/[^\p{L}\p{N}.,\s-]/gu, ' ').replace(/\s+/g, ' ')
    const hit = KNOWN.map(([re, name, kind]) => ({ at: all.search(re), name, kind })).filter(x => x.at >= 0).sort((a, b) => a.at - b.at)[0]; if (!hit) return null
    const n = hit.name === 'Bedroom' ? /\bbed\s*(?:r(?:oo)?m)?\s*([1-9])(?!['’.,x\d])/.exec(raw)?.[1] : undefined; return { name: hit.name, kind: hit.kind, n }
  })
  const used = new Set<string>(), many = (n: string) => got.filter(g => g?.name === n).length
  const fixed = got.map(g => { if (!g?.n) return null; const s = `${g.name} ${g.n}`; if (used.has(s)) return null; used.add(s); return s })
  return got.map((g, i) => { if (!g) return null; if (fixed[i]) return { name: fixed[i]!, kind: g.kind }; let s = g.name; if (many(g.name) > 1) for (let k = 1; used.has(s = `${g.name} ${k}`); k++); used.add(s); return { name: s, kind: g.kind } })
}
