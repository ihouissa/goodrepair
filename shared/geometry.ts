// Shapes on a plan, in the pixels of the plan. The scale (metres for one pixel) belongs to the floor, so a new scale corrects every room.
export type Point = [number, number]
export const shoelace = (p: Point[]) => p.reduce((s, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]; return s + x * b - a * y }, 0) / 2
export const area = (p: Point[], scale = 1) => Math.abs(shoelace(p)) * scale * scale
/** The middle of the shape. For a shape like an L it can be outside; then a point inside is taken. */
export function middle(p: Point[]): Point {
  const a = shoelace(p)
  if (Math.abs(a) < 1e-9) return p[0] ?? [0, 0]
  let x = 0, y = 0
  p.forEach(([px, py], i) => { const [qx, qy] = p[(i + 1) % p.length], c = px * qy - qx * py; x += (px + qx) * c; y += (py + qy) * c })
  const m: Point = [x / (6 * a), y / (6 * a)]
  if (inside(m, p)) return m
  const xs = p.flatMap((q, i) => { const r = p[(i + 1) % p.length]; return (q[1] > m[1]) !== (r[1] > m[1]) ? [q[0] + (m[1] - q[1]) / (r[1] - q[1]) * (r[0] - q[0])] : [] }).sort((u, v) => u - v)
  let best: Point = m, w = -1
  for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > w) { w = xs[i + 1] - xs[i]; best = [(xs[i] + xs[i + 1]) / 2, m[1]] }
  return best
}
export function inside([x, y]: Point, p: Point[]) {
  let r = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) r = !r
  return r
}
const cross = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
/** True when two sides cross. Such a shape has no honest area. */
export function crosses(p: Point[]) {
  const n = p.length
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue
    const [a, b, c, d] = [p[i], p[(i + 1) % n], p[j], p[(j + 1) % n]]
    if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return true
  }
  return false
}
export function shapeFault(p: Point[]): string | null {
  if (p.length < 3) return 'A room needs three corners or more.'
  if (p.length > 200) return 'A room can have 200 corners at most.'
  if (area(p) < 4) return 'This room has no size.'
  return crosses(p) ? 'Two sides of this room cross. Move a corner.' : null
}
/** Metres for one pixel, from two points and the real distance between them. */
export const scaleFrom = (a: Point, b: Point, metres: number) => { const d = Math.hypot(a[0] - b[0], a[1] - b[1]); return d > 0 && metres > 0 ? metres / d : null }

// ---- Doors and windows: a line on a wall ----
export type Opening = { kind: 'door' | 'window'; a: Point; b: Point }
/** The nearest wall of these rooms, not further away than `far`. `at` is the place on it. */
export function nearWall(p: Point, rooms: Point[][], far: number): { a: Point; b: Point; at: Point } | null {
  let best: { a: Point; b: Point; at: Point } | null = null, d = far
  for (const r of rooms) r.forEach((a, i) => { const b = r[(i + 1) % r.length], at = along(p, a, b), x = Math.hypot(at[0] - p[0], at[1] - p[1]); if (x < d) { d = x; best = { a, b, at } } }); return best
}
/** The nearest point of the side a-b. */
export function along(p: Point, a: Point, b: Point): Point { const [x, y] = [b[0] - a[0], b[1] - a[1]], l = x * x + y * y, t = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / l)) : 0; return [a[0] + x * t, a[1] + y * t] }
/** An opening of this width with its middle at `at`, kept inside the wall. */
export function onWall(w: { a: Point; b: Point; at: Point }, width: number): [Point, Point] { const [x, y] = [w.b[0] - w.a[0], w.b[1] - w.a[1]], l = Math.hypot(x, y) || 1, n = Math.min(width, l), m = Math.min(l - n / 2, Math.max(n / 2, Math.hypot(w.at[0] - w.a[0], w.at[1] - w.a[1]))), q = (d: number): Point => [w.a[0] + x / l * d, w.a[1] + y / l * d]; return [q(m - n / 2), q(m + n / 2)] }
/** The openings that lie on the wall a-b, as distances from a. Both rooms next to a wall find the same door. */
export function holes(a: Point, b: Point, all: Opening[], near: number): { kind: Opening['kind']; from: number; to: number }[] {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], out: { kind: Opening['kind']; from: number; to: number }[] = []; if (!l) return out
  for (const o of all) { const s = [o.a, o.b].map(p => { const x = p[0] - a[0], y = p[1] - a[1]; return { t: x * u[0] + y * u[1], d: Math.abs(x * u[1] - y * u[0]) } }); if (s.some(x => x.d > near)) continue; const from = Math.max(0, Math.min(s[0].t, s[1].t)), to = Math.min(l, Math.max(s[0].t, s[1].t)); if (to - from > near / 4) out.push({ kind: o.kind, from, to }) }
  let end = -1; return out.sort((x, y) => x.from - y.from).filter(x => x.from >= end && (end = x.to) >= 0)
}

// ---- Suggest rooms: white areas closed in by dark lines. Only a suggestion; a person accepts each one ----
export type Suggested = { points: Point[]; area: number }
export function findRooms(grey: Uint8Array | Uint8ClampedArray, w: number, h: number, o: { gap?: number; dark?: number; min?: number } = {}): Suggested[] {
  const gap = o.gap ?? Math.round(Math.max(w, h) / 28), r = Math.max(1, Math.round(gap / 2)), min = o.min ?? w * h / 900, N = w * h
  const wall = new Uint8Array(N); for (let i = 0; i < N; i++) wall[i] = grey[i] < (o.dark ?? 130) ? 1 : 0
  const label = new Int32Array(N), stack = new Int32Array(N)
  const flood = (start: number, id: number, open: (i: number) => boolean, diag: boolean) => {
    let top = 0, count = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; stack[top++] = start; label[start] = id
    while (top) {
      const i = stack[--top], x = i % w, y = (i - x) / w; count++
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dy) || (!diag && dx && dy)) continue
        const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue
        const j = Y * w + X; if (!label[j] && open(j)) { label[j] = id; stack[top++] = j }
      }
    }
    return { count, x0, x1, y0, y1 }
  }
  // Letters, door swings and furniture are small and stand alone. Walls are long.
  const small = new Set<number>()
  for (let i = 0, id = 1; i < N; i++) if (wall[i] && !label[i]) { const b = flood(i, id, j => wall[j] === 1, true); if (Math.max(b.x1 - b.x0, b.y1 - b.y0) < gap * 2.2) small.add(id); id++ }
  for (let i = 0; i < N; i++) if (wall[i] && small.has(label[i])) wall[i] = 0
  const near = (m: Uint8Array) => { // any pixel of m inside a square of r
    const a = new Uint8Array(N), b = new Uint8Array(N)
    for (let y = 0; y < h; y++) { let last = -1e9; for (let x = 0; x < w; x++) { if (m[y * w + x]) last = x; if (x - last <= r) a[y * w + x] = 1 } last = 1e9; for (let x = w - 1; x >= 0; x--) { if (m[y * w + x]) last = x; if (last - x <= r) a[y * w + x] = 1 } }
    for (let x = 0; x < w; x++) { let last = -1e9; for (let y = 0; y < h; y++) { if (a[y * w + x]) last = y; if (y - last <= r) b[y * w + x] = 1 } last = 1e9; for (let y = h - 1; y >= 0; y--) { if (a[y * w + x]) last = y; if (last - y <= r) b[y * w + x] = 1 } }
    return b
  }
  const thick = near(wall); label.fill(0)
  const out: Suggested[] = []
  for (let i = 0, id = 1; i < N; i++) if (!thick[i] && !label[i]) {
    const me = id++, b = flood(i, me, j => !thick[j], false)
    if (b.x0 === 0 || b.y0 === 0 || b.x1 === w - 1 || b.y1 === h - 1 || (b.x1 - b.x0 + 2 * r) * (b.y1 - b.y0 + 2 * r) < min) continue
    const own = new Uint8Array(N); for (let j = 0; j < N; j++) if (label[j] === me) own[j] = 1
    const full = near(own); for (let j = 0; j < N; j++) if (wall[j]) full[j] = 0
    const p = straight(simplify(outline(full, w, h), Math.max(2, r / 2)), Math.max(2, r / 2)); let own2 = 0; for (let j = 0; j < N; j++) own2 += full[j]
    // A ring round the house, made by the lines of the sizes, is not a room
    if (p.length >= 3 && area(p) >= min && own2 > area(p) * .55 && !crosses(p)) out.push({ points: p, area: area(p) })
  }
  return out.sort((a, b) => a.points[0][1] - b.points[0][1] || a.points[0][0] - b.points[0][0])
}
/** Walk round the first shape in a mask, along the edges of its pixels. */
function outline(m: Uint8Array, w: number, h: number): Point[] {
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x] === 1
  const s = m.indexOf(1); if (s < 0) return []
  const sx = s % w, sy = (s - sx) / w, D: Point[] = [[1, 0], [0, 1], [-1, 0], [0, -1]], out: Point[] = []
  let x = sx, y = sy, d = 0
  for (let n = 0; n < 4 * m.length; n++) {
    out.push([x, y]); x += D[d][0]; y += D[d][1]
    if (x === sx && y === sy) break
    // Keep the shape on the right hand
    const ahead = [[0, -1], [0, 0], [-1, 0], [-1, -1]][d], right = [[0, 0], [-1, 0], [-1, -1], [0, -1]][d]
    if (at(x + ahead[0], y + ahead[1])) d = (d + 3) % 4; else if (!at(x + right[0], y + right[1])) d = (d + 1) % 4
  }
  return out
}
function simplify(p: Point[], e: number): Point[] {
  if (p.length < 4) return p
  const dp = (a: number, b: number): Point[] => {
    let far = 0, k = -1; const [A, B] = [p[a], p[b % p.length]], l = Math.hypot(B[0] - A[0], B[1] - A[1])
    for (let i = a + 1; i < b; i++) { const d = l ? Math.abs(cross(A, B, p[i])) / l : Math.hypot(p[i][0] - A[0], p[i][1] - A[1]); if (d > far) { far = d; k = i } }
    return far > e ? [...dp(a, k), ...dp(k, b)] : [A]
  }
  let half = 0, d = 0; p.forEach((q, i) => { const l = Math.hypot(q[0] - p[0][0], q[1] - p[0][1]); if (l > d) { d = l; half = i } })
  return [...dp(0, half), ...dp(half, p.length)]
}
/** Nearly level or upright sides become exactly level or upright. Corners on a straight side go. */
function straight(p: Point[], e: number): Point[] {
  const q = p.map(x => [...x] as Point), n = q.length
  for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n]; if (Math.abs(a[1] - b[1]) <= e) b[1] = a[1]; else if (Math.abs(a[0] - b[0]) <= e) b[0] = a[0] }
  return q.filter((b, i) => { const a = q[(i + n - 1) % n], c = q[(i + 1) % n], l = Math.hypot(c[0] - a[0], c[1] - a[1]); return Math.hypot(b[0] - a[0], b[1] - a[1]) > .5 && l > 0 && Math.abs(cross(a, c, b)) / l > .75 })
}
/** The grey between paper and ink, for this picture: a scan is darker than a drawing (Otsu). */
export function inkOf(grey: Uint8Array): number { const H = new Float64Array(256); for (const v of grey) H[v]++; let sum = 0; H.forEach((n, i) => sum += n * i); let nb = 0, sb = 0, best = 0, at = 130; for (let t = 0; t < 256; t++) { nb += H[t]; sb += t * H[t]; const nf = grey.length - nb; if (!nb || !nf) continue; const d = sb / nb - (sum - sb) / nf, v = nb * nf * d * d; if (v > best) { best = v; at = t } } return Math.min(215, Math.max(90, at + 1)) }
/** Only the lines that are at least 2t+1 thick, as black on white. Null when the plan has hardly any. */
function thickOnly(grey: Uint8Array, w: number, h: number, ink: number, t: number): Uint8Array | null {
  const N = w * h, sum = new Uint32Array((w + 1) * (h + 1)); let all = 0; for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { if (grey[y * w + x] < ink) { row++; all++ } sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row } }
  const box = (x0: number, y0: number, x1: number, y1: number) => sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0], n = (2 * t + 1) ** 2, out = new Uint8Array(N).fill(255); let left = 0
  for (let y = t; y < h - t; y++) for (let x = t; x < w - t; x++) if (box(x - t, y - t, x + t + 1, y + t + 1) >= n * .95) for (let v = y - t; v <= y + t; v++) for (let u = x - t; u <= x + t; u++) if (out[v * w + u]) { out[v * w + u] = 0; left++ }
  return left > all * .15 ? out : null
}
const hull = (p: Point[]): Point[] => { const s = p.toSorted((a, b) => a[0] - b[0] || a[1] - b[1]), half = (l: Point[]) => { const o: Point[] = []; for (const q of l) { while (o.length > 1 && cross(o[o.length - 2], o[o.length - 1], q) <= 0) o.pop(); o.push(q) } o.pop(); return o }; return [...half(s), ...half(s.toReversed())] }
const round = (p: Point[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + Math.hypot(a[0] - b[0], a[1] - b[1]) }, 0)
/** How much it looks like one room: 1 for a rectangle, less for two rooms that hang together through a door. */
const oneRoom = (p: Point[]) => { const h = hull(p); return h.length < 3 ? 0 : area(p) / area(h) * round(h) / round(p) }
/**
 * Without a scale nobody knows how wide a door is, and one width is not right for all rooms. So several widths are tried.
 * From small to large: a larger shape takes the place of the smaller ones inside it only when it looks more like one room than they do.
 */
export function findRoomsAnyScale(grey: Uint8Array, w: number, h: number): Suggested[] {
  const ink = inkOf(grey), S = 160, big = Math.max(w, h), all: { r: Suggested; one: number; worth: number; cells: number[] }[] = []
  // Furniture has thin lines, walls are often thick. So the plan is also read without its thin lines
  const tries: [Uint8Array, number][] = [[grey, ink]]; for (const t of [Math.round(big / 420), Math.round(big / 220)]) { const m = thickOnly(grey, w, h, ink, Math.max(1, t)); if (m) tries.push([m, 128]) }
  for (const [pic, dark] of tries) for (const part of [60, 38, 26, 18, 12]) for (const r of findRooms(pic, w, h, { gap: Math.round(big / part), dark })) {
    const one = oneRoom(r.points), xs = r.points.map(p => p[0]), ys = r.points.map(p => p[1]), cells: number[] = [], k = big / S; if (one < .3 || r.area > w * h * .7) continue
    for (let y = Math.floor(Math.min(...ys) / k); y <= Math.max(...ys) / k; y++) for (let x = Math.floor(Math.min(...xs) / k); x <= Math.max(...xs) / k; x++) if (inside([(x + .5) * k, (y + .5) * k], r.points)) cells.push(y * S * 2 + x)
    all.push({ r, one, worth: r.area * one ** 3.5, cells })
  }
  /** How much of the inside of a shape, away from its edge, is wall. */
  const [best, line] = tries.at(-1)!, walls = (cells: number[]) => { const own = new Set(cells), k = big / S; let n = 0, all = 0; for (const c of cells) { if (![-1, 1, -S * 2, S * 2, -S * 2 - 1, S * 2 + 1, 1 - S * 2, S * 2 - 1].every(d => own.has(c + d))) continue; const x0 = Math.round(c % (S * 2) * k), y0 = Math.round(Math.floor(c / (S * 2)) * k); for (let y = y0; y < Math.min(h, y0 + k); y++) for (let x = x0; x < Math.min(w, x0 + k); x++) { all++; if (best[y * w + x] < line) n++ } } return all ? n / all : 0 }
  all.sort((a, b) => a.r.area - b.r.area); let out: typeof all = []; const at = new Map<number, (typeof all)[number]>()
  for (const c of all) {
    const n = new Map<(typeof all)[number], number>(); for (const i of c.cells) { const o = at.get(i); if (o) n.set(o, (n.get(o) ?? 0) + 1) }
    const under = [...n].filter(([o, k]) => k > Math.min(o.cells.length, c.cells.length) * .2).map(x => x[0]); // Two or more large rooms that fill this shape are rooms with a door between them, not furniture
    const large = under.filter(o => o.one > .8 && o.cells.length > c.cells.length * .12); if (large.length > 1 && walls(c.cells) > .008 && large.reduce((s, o) => s + o.cells.length, 0) > c.cells.length * .75) continue
    if (c.worth < under.reduce((s, o) => s + o.worth, 0) * (under.length > 1 ? .65 : 1)) continue
    out = out.filter(o => !under.includes(o)); for (const o of under) for (const i of o.cells) if (at.get(i) === o) at.delete(i); out.push(c); for (const i of c.cells) at.set(i, c)
  }
  const most = Math.max(0, ...out.map(o => o.r.area)); out = out.filter(o => o.r.area > most / 25)
  // The swing of a door cuts a corner off. Nearly a rectangle becomes one, when nothing else is there
  const kept = out.map(o => { const xs = o.r.points.map(p => p[0]), ys = o.r.points.map(p => p[1]), [a, b, c, d] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], all = (c - a) * (d - b), k = big / S; if (o.r.area < all * .78) return o.r; let other = 0; for (const q of out) if (q !== o) for (const i of q.cells) { const x = (i % (S * 2) + .5) * k, y = (Math.floor(i / (S * 2)) + .5) * k; if (x > a && x < c && y > b && y < d) other++ } return other * k * k > all * .04 ? o.r : { points: [[a, b], [c, b], [c, d], [a, d]] as Point[], area: all } })
  return kept.sort((a, b) => a.points[0][1] - b.points[0][1] || a.points[0][0] - b.points[0][0])
}
