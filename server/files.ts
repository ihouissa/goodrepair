import { createReadStream, createWriteStream, existsSync, mkdirSync } from 'node:fs'
import { open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { randomUUID } from 'node:crypto'
import type { Readable } from 'node:stream'
import sharp from 'sharp'
import { Fault } from './auth.ts'
import { cleanDocument, inTurn, virusCheck } from './clean.ts'

export type Kind = 'photo' | 'document' | 'plan' | 'model'
const MB = 1024 * 1024
export const LIMITS: Record<Kind, number> = { photo: 20 * MB, document: 50 * MB, plan: 50 * MB, model: 200 * MB }
const PIXELS = { limitInputPixels: 80_000_000 }
sharp.concurrency(2)
/** Two large pictures at one time at most: each can need 300 MB of memory. */
const two = inTurn(2)

/** What the file really is. The name and the type that the browser sends are not trusted. */
export async function sniff(path: string): Promise<string | null> {
  const f = await open(path), b = Buffer.alloc(4096); let n = 0
  try { n = (await f.read(b, 0, 4096, 0)).bytesRead } finally { await f.close() }
  const h = b.subarray(0, n), s = h.toString('latin1')
  if (h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff) return 'jpg'
  if (s.startsWith('\x89PNG\r\n\x1a\n')) return 'png'
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP') return 'webp'
  if (s.startsWith('%PDF-')) return 'pdf'
  if (s.startsWith('glTF')) return 'glb'
  if (/^\s*ISO-10303-21;/.test(s)) return 'ifc'
  if (s.startsWith('PK\x03\x04')) return 'zip'
  if (/^(\xef\xbb\xbf)?\s*\{/.test(s)) return 'json'
  return null
}
export const TYPES: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf', glb: 'model/gltf-binary', gltf: 'model/gltf+json', ifc: 'application/x-step', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }
const ALLOWED: Record<Kind, string[]> = { photo: ['jpg', 'png', 'webp'], plan: ['jpg', 'png', 'webp'], document: ['pdf', 'jpg', 'png', 'webp', 'docx', 'xlsx'], model: ['glb', 'gltf', 'ifc'] }
const SAY: Record<Kind, string> = { photo: 'Use a JPEG, PNG or WebP photo.', plan: 'Use a PDF, JPEG, PNG or WebP plan.', document: 'Use a PDF, a picture, or a Word or Excel file.', model: 'Use a .glb, .gltf or .ifc model.' }

export type Saved = { type: string; ext: string; size: number; width: number | null; height: number | null; note?: string }
export function makeStore(dir: string) {
  const root = join(dir, 'files'), small = join(dir, 'small'), tmp = join(dir, 'tmp')
  for (const d of [root, small, tmp]) mkdirSync(d, { recursive: true, mode: 0o700 })
  const path = (id: string, ext: string) => { if (!/^[0-9a-f-]{36}$/i.test(id) || !(ext in TYPES)) throw new Fault(404, 'Not found.'); return join(root, `${id}.${ext}`) }
  return {
    path,
    /** Stream to a temporary file, look at it, clean pictures, then move it to its place. */
    async save(id: string, kind: Kind, name: string, from: Readable & { truncated?: boolean }): Promise<Saved> {
      const t = join(tmp, randomUUID())
      try {
        await pipeline(from, createWriteStream(t, { mode: 0o600 }))
        const size = (await stat(t)).size
        if (from.truncated || size > LIMITS[kind]) throw new Fault(413, `This file is too large. The limit is ${LIMITS[kind] / MB} MB.`)
        if (!size) throw new Fault(400, 'This file is empty.')
        let ext = await sniff(t); const last = /\.(\w+)$/.exec(name)?.[1].toLowerCase()
        if (ext === 'zip') ext = last === 'docx' || last === 'xlsx' ? await isOffice(t, last) ? last : null : null
        if (ext === 'json') ext = last === 'gltf' ? 'gltf' : null
        if (!ext || !ALLOWED[kind].includes(ext)) throw new Fault(415, SAY[kind])
        await virusCheck(t)
        if (ext === 'gltf') checkGltf(await readFile(t, 'utf8'))
        if (['jpg', 'png', 'webp'].includes(ext)) {
          // Made again as a new picture, turned the right way. This removes the place, the phone and everything hidden in it.
          const img = sharp(t, PIXELS).rotate()
          const out = await two(() => (ext === 'png' ? img.png() : ext === 'webp' ? img.webp({ quality: 86 }) : img.jpeg({ quality: 86 })).toBuffer({ resolveWithObject: true })).catch(() => { throw new Fault(415, 'This picture cannot be read. It may be damaged or too large.') })
          await writeFile(path(id, ext), out.data, { mode: 0o600 })
          return { ext, type: TYPES[ext], size: out.info.size, width: out.info.width, height: out.info.height }
        }
        const note = kind === 'document' ? await cleanDocument(t, ext) : ''; await rename(t, path(id, ext))
        return { ext, type: TYPES[ext], size: (await stat(path(id, ext))).size, width: null, height: null, note }
      } finally { await rm(t, { force: true }) }
    },
    stream: (id: string, ext: string) => createReadStream(path(id, ext)),
    async thumb(id: string, ext: string, w: number) {
      const to = join(small, `${id}-${w}.jpg`)
      if (!existsSync(to)) { const t = join(tmp, randomUUID()); await sharp(path(id, ext), PIXELS).resize({ width: w, withoutEnlargement: true }).flatten({ background: '#fff' }).jpeg({ quality: 78 }).toFile(t); await rename(t, to) }
      return createReadStream(to)
    },
    async remove(id: string, ext: string) { await rm(path(id, ext), { force: true }); for (const w of WIDTHS) await rm(join(small, `${id}-${w}.jpg`), { force: true }) },
  }
}
export const WIDTHS = [240, 800]
export type Store = ReturnType<typeof makeStore>
async function isOffice(path: string, ext: string) { const b = await readFile(path); return b.includes('[Content_Types].xml') && b.includes(ext === 'docx' ? 'word/' : 'xl/') && !b.includes('vbaProject.bin') }
function checkGltf(text: string) {
  let g: { asset?: unknown; buffers?: { uri?: string }[]; images?: { uri?: string }[] }
  try { g = JSON.parse(text) } catch { throw new Fault(415, 'This .gltf file is damaged.') }
  if (!g.asset) throw new Fault(415, 'This is not a glTF model.')
  if ([...(g.buffers ?? []), ...(g.images ?? [])].some(x => x.uri && !x.uri.startsWith('data:'))) throw new Fault(415, 'This .gltf needs other files. Save it as one .glb file and add that.')
}
