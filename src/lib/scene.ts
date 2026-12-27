// A simple model from the drawn rooms: a floor and walls for each room, floors on top of each other, with the doors, windows and the simple roof that a person put there.
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { holes, shoelace, type Point } from '../../shared/geometry.ts'
import type { Model } from './ifc'
import type { Building, Floor, Room } from './types'

export type Shape = { room: Room; floor: Floor; colour: string }
export type Scene = ReturnType<typeof makeScene>
export type Paint = { ids: string[]; colour: string }[]
const HEAD = 2, SILL = .9, TOP = 2.1 // metres: a door, and a window from and to
export const GUESS = .02 // metres for one pixel, when nobody set the scale
export function makeScene(box: HTMLElement, onPick: (id: string | null) => void) {
  const r = new T.WebGLRenderer({ antialias: true, alpha: true }); r.setPixelRatio(Math.min(2, devicePixelRatio)); box.append(r.domElement); r.domElement.setAttribute('aria-hidden', 'true')
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(40, 1, .1, 5000), turn = new OrbitControls(cam, r.domElement), world = new T.Group(); turn.maxPolarAngle = Math.PI * .495; turn.enableDamping = false
  const sun = new T.DirectionalLight('#fff', 1.1); sun.position.set(40, 80, 60); scene.add(new T.HemisphereLight('#ffffff', '#d8d8e0', 2.7), sun, world)
  let asked = false; const draw = () => { if (!asked) { asked = true; requestAnimationFrame(() => { asked = false; r.render(scene, cam) }) } }
  const fit = () => { const { clientWidth: w, clientHeight: h } = box; if (w && h) { r.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); draw() } }, see = new ResizeObserver(fit); see.observe(box); fit(); turn.addEventListener('change', draw)
  const empty = () => { world.traverse(o => { if (o instanceof T.Mesh || o instanceof T.LineSegments) { o.geometry.dispose(); for (const m of [o.material].flat()) m.dispose() } }); world.clear() }
  let ranges = new Map<string, { mesh: T.Mesh; start: number; count: number }[]>(), base: T.Mesh[] = []; const over = new T.Group(), lit = new T.Group(); scene.add(over, lit)
  const wipe = (g: T.Group) => { for (const o of g.children) if (o instanceof T.Mesh) { o.geometry.dispose(); o.material.dispose() } g.clear() }
  /** The same shapes again in another colour, a hair in front. */
  const copy = (g: T.Group, id: string, m: T.Material) => { for (const r of ranges.get(id) ?? []) { const b = new T.BufferGeometry(), s = r.mesh.geometry; b.setAttribute('position', s.getAttribute('position')); if (s.getAttribute('normal')) b.setAttribute('normal', s.getAttribute('normal')); b.setIndex(s.getIndex()); b.setDrawRange(r.start, r.count); const o = new T.Mesh(b, m); o.matrixAutoUpdate = false; o.frustumCulled = false; r.mesh.updateWorldMatrix(true, false); o.matrix.copy(r.mesh.matrixWorld); g.add(o) } }
  let marks: { id: string; edge: T.LineSegments; mats: T.MeshLambertMaterial[] }[] = []
  const look = () => { const b = new T.Box3().setFromObject(world); if (b.isEmpty()) return; const c = b.getCenter(new T.Vector3()), s = b.getBoundingSphere(new T.Sphere()).radius, d = s / Math.sin(T.MathUtils.degToRad(cam.fov / 2)) * Math.max(1, box.clientHeight / (box.clientWidth > 900 ? box.clientWidth - 640 : box.clientWidth || 1)) * 1.12; cam.near = d / 200; cam.far = d * 20; cam.position.set(c.x + d * .5, c.y + d * .52, c.z + d * .7); cam.updateProjectionMatrix(); turn.target.copy(c); turn.update(); draw() }
  let from = { x: 0, y: 0 }; const ray = new T.Raycaster()
  r.domElement.addEventListener('pointerdown', e => { from = { x: e.clientX, y: e.clientY } })
  r.domElement.addEventListener('pointerup', e => { if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > 5) return; const b = r.domElement.getBoundingClientRect(); ray.setFromCamera(new T.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), cam); const hits = ray.intersectObjects(world.children, true).filter(h => h.object.visible), name = (h: T.Intersection): string | undefined => { const parts = h.object.userData.parts as { id: string; start: number; count: number }[] | undefined, at = (h.faceIndex ?? 0) * 3; return parts ? parts.length < 2 ? parts[0]?.id : parts.find(p => at >= p.start && at < p.start + p.count)?.id : h.object.userData.id }
    onPick(hits.filter(h => !hits.some(x => x.object.userData.space) || h.object.userData.space).map(name).find(Boolean) ?? null) })
  return {
    canvas: r.domElement, look, draw,
    /** `spread`: metres of extra space between floors. `wall`: 1 is the full height. */
    rooms(shapes: Shape[], buildings: Building[], floors: Floor[], o: { spread: number; wall: number; roof: boolean }) {
      empty(); wipe(over); wipe(lit); ranges.clear(); base = []; marks = []; let side = 0
      for (const b of buildings) {
        const own = shapes.filter(s => s.floor.building_id === b.id); if (!own.length) continue
        const levels = floors.filter(f => f.building_id === b.id).sort((x, y) => x.level - y.level), base = new Map<string, number>(); let up = 0, down = 0
        for (const f of levels.filter(f => f.level >= 0)) { base.set(f.id, up); up += f.height + o.spread } for (const f of levels.filter(f => f.level < 0).reverse()) { down -= f.height + o.spread; base.set(f.id, down) }
        const at = (s: Shape, [x, y]: Point): Point => { const k = s.floor.scale ?? GUESS; return [x * k + s.floor.move_x, y * k + s.floor.move_y] }, all = own.flatMap(s => s.room.points.map(p => at(s, p))), x0 = Math.min(...all.map(p => p[0])), x1 = Math.max(...all.map(p => p[0])), g = new T.Group()
        for (const s of own) {
          let p = s.room.points.map(q => at(s, q)); if (shoelace(p) < 0) p = p.reverse()
          const y = base.get(s.floor.id)!, h = Math.max(.2, (s.floor.height - .25) * o.wall), c = new T.Color(s.colour), slab = new T.MeshLambertMaterial({ color: c, side: T.DoubleSide }), wall = new T.MeshLambertMaterial({ color: c.clone().lerp(new T.Color('#ffffff'), .12), side: T.DoubleSide })
          const f = new T.ExtrudeGeometry(new T.Shape(p.map(([a, z]) => new T.Vector2(a, z))), { depth: .2, bevelEnabled: false }); f.rotateX(Math.PI / 2); f.translate(0, y + .2, 0)
          const pos: number[] = [], n = p.length, t = .1
          // Each wall is a thin band on the inside of the line, so two rooms next to each other do not fight for the same place
          const inner = p.map((q, i) => { const a = p[(i + n - 1) % n], b = p[(i + 1) % n], u = [q[0] - a[0], q[1] - a[1]], v = [b[0] - q[0], b[1] - q[1]], lu = Math.hypot(...u) || 1, lv = Math.hypot(...v) || 1, m = [-u[1] / lu - v[1] / lv, u[0] / lu + v[0] / lv], d = Math.max(.4, 1 + (u[0] * v[0] + u[1] * v[1]) / lu / lv); return [q[0] + m[0] / d * t, q[1] + m[1] / d * t] as Point })
          const quad = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d), lo = y + .2, hi = lo + h
          const open = s.floor.openings.map(x => ({ ...x, a: at(s, x.a), b: at(s, x.b) })), panes: number[] = []
          for (let i = 0; i < n; i++) { const j = (i + 1) % n, [a, b, c, d] = [p[i], p[j], inner[j], inner[i]], cut = holes(a, b, open, .35).filter(x => x.kind === 'door' || h > SILL + .1)
            if (cut.length) { // a wall with holes: drawn from the front, then bent into its place
              const len = Math.hypot(b[0] - a[0], b[1] - a[1]), e = .005, front = new T.Shape([[0, 0], ...cut.filter(x => x.kind === 'door' && h > HEAD + .05).flatMap(x => [[Math.max(e, x.from), 0], [Math.max(e, x.from), HEAD], [Math.min(len - e, x.to), HEAD], [Math.min(len - e, x.to), 0]]), [len, 0], [len, h], [0, h]].map(([x, y]) => new T.Vector2(x, y))), all = h > HEAD + .05
              if (!all) { let from = 0; const flat = [...cut.filter(x => x.kind === 'door'), { from: len, to: len }]; for (const x of flat) { if (x.from - from > e) bend(new T.Shape([[from, 0], [x.from, 0], [x.from, h], [from, h]].map(([q, y]) => new T.Vector2(q, y)))); from = x.to } }
              else { for (const x of cut) if (x.kind === 'window') { const u = Math.max(e, x.from), v = Math.min(len - e, x.to), y = Math.min(TOP, h - .05); front.holes.push(new T.Path([[u, SILL], [u, y], [v, y], [v, SILL]].map(([q, r]) => new T.Vector2(q, r)))); const mid = (q: number, y: number) => [(a[0] + (b[0] - a[0]) * q / len + d[0] + (c[0] - d[0]) * q / len) / 2, lo + y, (a[1] + (b[1] - a[1]) * q / len + d[1] + (c[1] - d[1]) * q / len) / 2], [A, B, C, D] = [mid(u, SILL), mid(v, SILL), mid(v, y), mid(u, y)]; panes.push(...A, ...B, ...C, ...A, ...C, ...D) } bend(front) }
              function bend(shape: T.Shape) { const g = new T.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false }).toNonIndexed(), v = g.getAttribute('position'); for (let k = 0; k < v.count; k++) { const q = v.getX(k) / len, z = v.getZ(k); pos.push((a[0] + (b[0] - a[0]) * q) * (1 - z) + (d[0] + (c[0] - d[0]) * q) * z, lo + v.getY(k), (a[1] + (b[1] - a[1]) * q) * (1 - z) + (d[1] + (c[1] - d[1]) * q) * z) } g.dispose() }
              continue
            }
            quad([a[0], lo, a[1]], [b[0], lo, b[1]], [b[0], hi, b[1]], [a[0], hi, a[1]]); quad([c[0], lo, c[1]], [d[0], lo, d[1]], [d[0], hi, d[1]], [c[0], hi, c[1]]); quad([a[0], hi, a[1]], [b[0], hi, b[1]], [c[0], hi, c[1]], [d[0], hi, d[1]]) }
          const w = new T.BufferGeometry(); w.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); w.computeVertexNormals()
          const edge = new T.LineSegments(new T.EdgesGeometry(w, 30), new T.LineBasicMaterial({ color: '#18181b', transparent: true, opacity: .35 })); const A = new T.Mesh(f, slab), B = new T.Mesh(w, wall); A.userData.id = B.userData.id = s.room.id; g.add(A, B, edge); if (panes.length) { const w = new T.BufferGeometry(); w.setAttribute('position', new T.Float32BufferAttribute(panes, 3)); w.computeVertexNormals(); g.add(new T.Mesh(w, new T.MeshLambertMaterial({ color: '#8ecae0', transparent: true, opacity: .45, side: T.DoubleSide, depthWrite: false }))) } marks.push({ id: s.room.id, edge, mats: [slab, wall] })
        }
        const top = levels.at(-1), under = top && own.filter(s => s.floor.id === top.id); if (o.roof && top?.roof && under?.length) g.add(roof(under.flatMap(s => s.room.points.map(q => at(s, q))), base.get(top.id)! + top.height, top.roof))
        g.position.x = side - x0; side += x1 - x0 + 8; world.add(g)
      }
      draw()
    },
    mark(id: string | null, ids: string[] = id ? [id] : []) { wipe(lit); if (ranges.size && ids.length) { const m = new T.MeshLambertMaterial({ color: '#0e7490', emissive: '#0e7490', emissiveIntensity: .35, side: T.DoubleSide, transparent: true, opacity: .85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); for (const x of ids) copy(lit, x, m) } for (const m of marks) { const on = m.id === id; (m.edge.material as T.LineBasicMaterial).opacity = on ? 1 : .35; for (const x of m.mats) x.emissive.set(on ? '#0e7490' : '#000000'); if (on) for (const x of m.mats) x.emissiveIntensity = .55 } draw() },
    show(o: T.Object3D) {
      empty(); wipe(over); wipe(lit); marks = []; ranges = new Map(); base = []; world.add(o); o.updateMatrixWorld(true)
      o.traverse(m => { if (!(m instanceof T.Mesh)) return; base.push(m); for (const p of m.userData.parts as { id: string; start: number; count: number }[]) { const l = ranges.get(p.id) ?? []; if (!l.length) ranges.set(p.id, l); l.push({ mesh: m, ...p }) } }); look()
    },
    /** Linked parts in the colour of the grade. `spaces`: the rooms of the file in front, the rest like glass. */
    paint(p: Paint, spaces: boolean) {
      wipe(over); for (const m of base) { const s = !!m.userData.space; m.visible = s ? spaces : true; for (const x of [m.material].flat() as T.MeshLambertMaterial[]) { x.userData.o ??= x.opacity; x.userData.t ??= x.transparent; const thin = spaces && !s; x.opacity = thin ? .1 : x.userData.o; x.transparent = thin || x.userData.t; x.depthWrite = !thin && !s; x.needsUpdate = true } }
      for (const g of p) { const m = new T.MeshLambertMaterial({ color: g.colour, side: T.DoubleSide, transparent: spaces, opacity: spaces ? .8 : 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }); for (const id of g.ids) copy(over, id, m) } draw()
    },
    stop() { see.disconnect(); turn.dispose(); wipe(over); wipe(lit); empty(); r.dispose(); r.domElement.remove() },
  }
}
/** A simple roof over the rooms of the top floor: level, with two sides, or with four. */
function roof(all: Point[], y: number, kind: string) {
  const [xs, zs] = [all.map(p => p[0]), all.map(p => p[1])], o = .4, x0 = Math.min(...xs) - o, x1 = Math.max(...xs) + o, z0 = Math.min(...zs) - o, z1 = Math.max(...zs) + o, wide = x1 - x0 >= z1 - z0, half = (wide ? z1 - z0 : x1 - x0) / 2, up = kind === 'flat' ? .25 : half * Math.tan(T.MathUtils.degToRad(25)), pos: number[] = [], tri = (...p: number[][]) => { for (let i = 1; i + 1 < p.length; i++) pos.push(...p[0], ...p[i], ...p[i + 1]) }
  if (kind === 'flat') { const b = new T.BoxGeometry(x1 - x0, up, z1 - z0); b.translate((x0 + x1) / 2, y + up / 2, (z0 + z1) / 2); return new T.Mesh(b, new T.MeshLambertMaterial({ color: '#a1a1aa' })) }
  const back = kind === 'hip' ? half : 0, [A, B, C, D] = [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [R, S] = wide ? [[x0 + back, y + up, (z0 + z1) / 2], [x1 - back, y + up, (z0 + z1) / 2]] : [[(x0 + x1) / 2, y + up, z0 + back], [(x0 + x1) / 2, y + up, z1 - back]]
  if (wide) { tri(A, B, S, R); tri(C, D, R, S); tri(D, A, R); tri(B, C, S) } else { tri(D, A, R, S); tri(B, C, S, R); tri(A, B, R); tri(C, D, S) } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return new T.Mesh(g, new T.MeshLambertMaterial({ color: '#a1a1aa', side: T.DoubleSide }))
}
/** A model that can be shown: its shapes, and the name of each part. */
export type Opened = { object: T.Object3D; names: Map<string, string>; spaces: Map<string, string> }
export async function openGltf(data: ArrayBuffer): Promise<Opened> {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'), object = (await new GLTFLoader().parseAsync(data, '')).scene as T.Object3D, names = new Map<string, string>(); let n = 0
  object.traverse(m => { if (!(m instanceof T.Mesh)) return; const id = `m${n++}`, g = m.geometry as T.BufferGeometry, name = m.name || m.parent?.name || ''; names.set(id, name ? name.replaceAll('_', ' ') : `Part ${n}`); m.userData.parts = [{ id, start: 0, count: g.getIndex()?.count ?? g.getAttribute('position').count }] }); return { object, names, spaces: new Map() }
}
/** The shapes in an IFC file. A worker reads it, so the page stays quick; the parts of one colour become one shape, so a large file can still be turned. */
export async function openIfc(data: ArrayBuffer, stop: AbortSignal): Promise<Opened> {
  const { readIfc } = await import('./ifc'), m: Model = await readIfc(data, stop), object = new T.Group()
  for (const g of m.groups) { const b = new T.BufferGeometry(); b.setAttribute('position', new T.BufferAttribute(g.position, 3)); b.setAttribute('normal', new T.BufferAttribute(g.normal, 3)); b.setIndex(new T.BufferAttribute(g.index, 1)); const [x, y, z, w] = g.colour, o = new T.Mesh(b, new T.MeshLambertMaterial(g.space ? { color: '#d4d4d8', transparent: true, opacity: .35, side: T.DoubleSide } : { color: new T.Color(x, y, z), transparent: w < 1, opacity: w, side: T.DoubleSide })); o.userData = { parts: g.parts, space: g.space }; object.add(o) }
  return { object, names: new Map(m.names), spaces: new Map(m.spaces) }
}
