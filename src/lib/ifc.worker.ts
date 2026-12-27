import * as W from 'web-ifc'
import type { Group, Model } from './ifc'
type Making = { colour: number[]; space: boolean; at: number; to: number; pos: Float32Array; nor: Float32Array; idx: Uint32Array; parts: Group['parts'] }
const grow = <A extends Float32Array | Uint32Array>(a: A, need: number): A => { if (need <= a.length) return a; const b = new (a.constructor as new (n: number) => A)(Math.max(need, Math.ceil(a.length * 1.6))); b.set(a); return b }
async function read(data: ArrayBuffer, wasm: string): Promise<Model> {
  const ifc = new W.IfcAPI(); await ifc.Init(() => wasm, true); ifc.SetLogLevel(W.LogLevel.LOG_LEVEL_OFF)
  const m = ifc.OpenModel(new Uint8Array(data), { COORDINATE_TO_ORIGIN: true }); if (m < 0) throw new Error('This IFC file cannot be read.')
  const groups = new Map<string, Making>(), names: [string, string][] = [], spaces: [string, string][] = [], seen = new Set<string>()
  const take = (mesh: W.FlatMesh) => {
    const type = ifc.GetLineType(m, mesh.expressID), space = type === W.IFCSPACE; if (type === W.IFCOPENINGELEMENT) return; const id = `ifc${mesh.expressID}`; if (seen.has(id)) return; seen.add(id)
    const kind = ifc.GetNameFromTypeCode(type).replace(/^Ifc/i, ''), line = ifc.GetLine(m, mesh.expressID) as { Name?: { value?: string }; LongName?: { value?: string } } | null
    if (space) spaces.push([id, [line?.LongName?.value, line?.Name?.value].filter(Boolean).join(', ') || 'Space']); else names.push([id, [line?.Name?.value, kind].filter(Boolean).join(', ')])
    for (let i = 0; i < mesh.geometries.size(); i++) {
      const p = mesh.geometries.get(i), g = ifc.GetGeometry(m, p.geometryExpressID), v = ifc.GetVertexArray(g.GetVertexData(), g.GetVertexDataSize()), ix = ifc.GetIndexArray(g.GetIndexData(), g.GetIndexDataSize()), t = p.flatTransformation, { x, y, z, w } = p.color, colour = [x, y, z, w], k = space ? 'space' : colour.join()
      let o = groups.get(k); if (!o) groups.set(k, o = { colour, space, at: 0, to: 0, pos: new Float32Array(3000), nor: new Float32Array(3000), idx: new Uint32Array(3000), parts: [] })
      const n = v.length / 6; o.pos = grow(o.pos, (o.at + n) * 3); o.nor = grow(o.nor, (o.at + n) * 3); o.idx = grow(o.idx, o.to + ix.length)
      for (let j = 0; j < n; j++) { const [a, b, c, d, e, f] = [v[6 * j], v[6 * j + 1], v[6 * j + 2], v[6 * j + 3], v[6 * j + 4], v[6 * j + 5]], q = (o.at + j) * 3; for (let r = 0; r < 3; r++) { o.pos[q + r] = t[r] * a + t[4 + r] * b + t[8 + r] * c + t[12 + r]; o.nor[q + r] = t[r] * d + t[4 + r] * e + t[8 + r] * f } }
      for (let j = 0; j < ix.length; j++) o.idx[o.to + j] = ix[j] + o.at
      const last = o.parts.at(-1); if (last?.id === id) last.count += ix.length; else o.parts.push({ id, start: o.to, count: ix.length }); o.at += n; o.to += ix.length; g.delete()
    }
  }
  ifc.StreamAllMeshes(m, take); if (!spaces.length) ifc.StreamAllMeshesWithTypes(m, [W.IFCSPACE], take)
  ifc.CloseModel(m); ifc.Dispose(); if (!names.length && !spaces.length) throw new Error('This IFC file has no shapes to show.')
  return { groups: [...groups.values()].map(o => ({ colour: o.colour, space: o.space, position: o.pos.slice(0, o.at * 3), normal: o.nor.slice(0, o.at * 3), index: o.idx.slice(0, o.to), parts: o.parts })), names, spaces }
}
self.onmessage = async (e: MessageEvent<{ data: ArrayBuffer; wasm: string }>) => { try { const r = await read(e.data.data, e.data.wasm); (self as unknown as Worker).postMessage(r, r.groups.flatMap(g => [g.position.buffer, g.normal.buffer, g.index.buffer])) } catch (x) { self.postMessage({ error: (x as Error).message }) } }
