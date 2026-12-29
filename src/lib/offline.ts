// Work without signal. Everything that an inspector does is first saved on this device, together with a line in a queue. The queue is sent when there is a connection.
// The idea (save first, send later, the same id twice is safe) comes from Barrow, a sister app.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { useEffect, useState } from 'react'
import { canLock, forgetKey, lock, NeedsCode, open, setCode, type Locked } from './vault'
import { ApiError, get, http, upload } from './api'
import type { Entry, FileRow, Pack, Problem } from './types'

type Base = { seq?: number; key: string; user: string; inspection: string; stamp: string; status: 'waiting' | 'failed'; error?: string }
type Photo = { id: string; owner_type: 'entry' | 'problem'; owner_id: string; name: string; type: string; data: ArrayBuffer }
export type NewInspection = { id: string; property_id: string; name: string; kind: string; template_id: string | null; rooms: string[]; assigned_to: string | null; due_date: string | null }
type What = { type: 'entry'; entry: Entry } | { type: 'problem'; problem: Problem } | { type: 'remove'; id: string; what: 'problems' | 'files' } | { type: 'photo'; photo: Photo } | { type: 'start'; start: NewInspection }
export type Op = Base & What
// Only what is needed to find a line is readable; the content is locked (see vault.ts)
type OpRow = Base & { box: Locked }
interface Schema extends DBSchema { packs: { key: string; value: { id: string; user: string; box: Locked } }; ops: { key: number; value: OpRow; indexes: { key: string; inspection: string } }; pages: { key: string; value: { url: string; user: string; at: string; box: Locked } } }
let opening: Promise<IDBPDatabase<Schema>> | undefined
const db = () => opening ??= openDB<Schema>('property-offline', 2, {
  // The first version kept everything readable. Work that was not sent yet is kept and locked at the first start; the copies come again from the server.
  upgrade(d, from, _new, t) { if (from < 1) { d.createObjectStore('packs', { keyPath: 'id' }); const o = d.createObjectStore('ops', { keyPath: 'seq', autoIncrement: true }); o.createIndex('key', 'key'); o.createIndex('inspection', 'inspection') } else void t.objectStore('packs').clear(); if (from < 2) d.createObjectStore('pages', { keyPath: 'url' }) },
  blocking: (_a, _b, e) => { (e.target as IDBDatabase).close(); opening = undefined },
})
const uuid = () => crypto.randomUUID(), now = () => new Date().toISOString()
export const entryKey = (i: string, room: string, item?: string | null) => `${i}.${room}.${item ?? ''}`
/** One change of the saved work at a time, also between tabs. The locking of data takes time, so a transaction alone is not enough. */
const alone = <T,>(work: () => Promise<T>): Promise<T> => navigator.locks ? navigator.locks.request('property-store', work) as Promise<T> : chain = chain.then(work, work) as Promise<T>
let chain: Promise<unknown> = Promise.resolve()
const shutOp = async (o: Op): Promise<OpRow> => { const { seq, key, user, inspection, stamp, status, error, ...what } = o; return { ...(seq === undefined ? {} : { seq }), key, user, inspection, stamp, status, error, box: await lock(what) } }
const readOp = async (r: OpRow): Promise<Op> => { const { box, ...base } = r; return box ? { ...base, ...await open<What>(box) } as Op : r as unknown as Op } // without box: from the first version
const getPack = async (user: string, id: string) => { const s = await (await db()).get('packs', id); return s?.user === user && s.box ? open<Pack>(s.box) : undefined }, putPack = async (user: string, id: string, pack: Pack) => void await (await db()).put('packs', { id, user, box: await lock(pack) })

const ears = new Set<() => void>(), tell = () => ears.forEach(f => f())
const wire = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('property-offline'); if (wire) wire.onmessage = tell
const changed = () => { tell(); wire?.postMessage(1) }

let writing = 0, later: ReturnType<typeof setTimeout> | undefined
/** Put one line in the queue at once, also for each letter that somebody types: a phone can close a page at any time. A newer change of the same thing takes the place of the old line. Sending waits a moment. */
async function add(op: Op) {
  writing++; tell()
  try { await alone(async () => { const d = await db(), old = op.type === 'photo' ? undefined : (await d.getAllFromIndex('ops', 'key', op.key)).find(o => o.user === op.user); await d.put('ops', await shutOp(old ? { ...op, seq: old.seq } : op)) }) } finally { writing--; changed() }
  clearTimeout(later); later = setTimeout(() => void send(op.user), 600)
}
export class Desk {
  user: string; id: string
  constructor(user: string, id: string) { this.user = user; this.id = id }
  private base = (key: string): Base => ({ key, user: this.user, inspection: this.id, stamp: uuid(), status: 'waiting' })
  saveEntry(e: Omit<Entry, 'id' | 'inspection_id' | 'changed_at'>) { const id = entryKey(this.id, e.room_id, e.item_id); return add({ ...this.base(`entry ${id}`), type: 'entry', entry: { ...e, id, inspection_id: this.id, changed_at: now() } }) }
  saveProblem(p: Problem) { return add({ ...this.base(`problem ${p.id}`), type: 'problem', problem: p }) }
  async addPhoto(owner_type: 'entry' | 'problem', owner_id: string, f: File) { const s = await shrink(f), id = uuid(); await add({ ...this.base(`photo ${id}`), type: 'photo', photo: { id, owner_type, owner_id, name: s.name, type: s.type, data: await s.arrayBuffer() } }) }
  /** Something that never left this device just disappears. Otherwise the server is asked. */
  async remove(what: 'problems' | 'files', id: string) {
    const d = await db(), ops = await Promise.all((await d.getAllFromIndex('ops', 'inspection', this.id)).filter(o => o.user === this.user).map(readOp))
    for (const o of ops) if ((o.type === 'photo' && (o.photo.id === id || o.photo.owner_id === id)) || (o.type === 'problem' && o.problem.id === id)) await d.delete('ops', o.seq!)
    await add({ ...this.base(`remove ${id}`), type: 'remove', id, what })
  }
}

/** What the server said, with the waiting changes on top. */
export function apply(pack: Pack, ops: Op[], pictures?: Map<string, string>): Pack {
  const p: Pack = { ...pack, entries: [...pack.entries], problems: [...pack.problems], files: [...pack.files] }, put = <T extends { id: string }>(a: T[], x: T) => { const i = a.findIndex(y => y.id === x.id); if (i < 0) a.push(x); else a[i] = x }
  for (const o of ops) {
    if (o.type === 'start') continue
    if (o.type === 'entry') { const old = p.entries.find(e => e.id === o.entry.id); if (!old || old.changed_at <= o.entry.changed_at || o.status === 'waiting') put(p.entries, o.entry) }
    else if (o.type === 'problem') put(p.problems, o.problem)
    else if (o.type === 'photo') { const f = o.photo; if (pictures && !pictures.has(f.id)) pictures.set(f.id, URL.createObjectURL(new Blob([f.data], { type: f.type }))); put(p.files, { id: f.id, property_id: pack.property.id, owner_type: f.owner_type, owner_id: f.owner_id, kind: 'photo', name: f.name, type: f.type, ext: 'jpg', size: f.data.byteLength, width: null, height: null, caption: '', phase: '', created_by: o.user, created_at: o.stamp, local: pictures?.get(f.id) } satisfies FileRow) }
    else { p.problems = p.problems.filter(x => x.id !== o.id); p.files = p.files.filter(x => x.id !== o.id && x.owner_id !== o.id) }
  }
  return p
}

let sending: Promise<void> | null = null, wanted = false
export function send(user: string): Promise<void> {
  if (sending) { wanted = true; return sending }
  const work = async () => {
    const d = await db(), done = new Set<string>()
    for (;;) {
      const row = (await d.getAll('ops')).find(x => x.user === user && x.status === 'waiting'); if (!row) break; let o: Op; try { o = await readOp(row) } catch (e) { if (e instanceof NeedsCode) return; throw e }
      try {
        if (o.type === 'start') await http('POST', '/api/inspections', o.start)
        else if (o.type === 'entry') await http('PUT', `/api/inspections/${o.inspection}/entry`, (({ room_id, item_id, grade, not_seen, checks, note, changed_at }) => ({ room_id, item_id, grade, not_seen, checks, note, changed_at }))(o.entry))
        else if (o.type === 'problem') await http('PUT', `/api/problems/${o.problem.id}`, (({ property_id, room_id, item_id, inspection_id, title, note, action }) => ({ property_id, room_id, item_id, inspection_id, title, note, action }))(o.problem))
        else if (o.type === 'photo') await upload({ id: o.photo.id, owner_type: o.photo.owner_type, owner_id: o.photo.owner_id, kind: 'photo' }, new Blob([o.photo.data], { type: o.photo.type }), o.photo.name)
        else await http('DELETE', `/api/${o.what}/${o.id}`).catch(e => { if (e.status !== 404) throw e })
        done.add(o.inspection)
        // The saved copy takes the change before the line goes, so that it never disappears from the screen. Somebody may have changed it while it was on its way: then the newer one stays and goes next.
        await alone(async () => { const saved = await getPack(user, o.inspection); if (saved) await putPack(user, o.inspection, apply(saved, [o])); if ((await d.get('ops', o.seq!))?.stamp === o.stamp) await d.delete('ops', o.seq!) })
      } catch (e) {
        const s = e instanceof ApiError ? e.status : 0
        if (s === 0 || s === 401 || s === 408 || s === 429 || s >= 500) break
        await alone(async () => { const last = await d.get('ops', o.seq!); if (last) await d.put('ops', { ...last, status: 'failed', error: (e as Error).message }) })
      }
      changed()
    }
    for (const i of done) await fetchPack(user, i).catch(() => undefined)
    changed()
  }
  const p = (navigator.locks ? navigator.locks.request('property-send', work) : work()) as Promise<void>
  sending = p.finally(() => { sending = null; if (wanted) { wanted = false; void send(user) } }); return sending
}
/** Refused lines: try them again, or let them go. */
export async function decide(user: string, keep: boolean) { await alone(async () => { const d = await db(); for (const o of await d.getAll('ops')) if (o.user === user && o.status === 'failed') { if (keep) await d.put('ops', { ...o, status: 'waiting', error: undefined }); else await d.delete('ops', o.seq!) } }); changed(); if (keep) await send(user) }

export async function fetchPack(user: string, id: string) { const pack = await get<Pack>(`/api/inspections/${id}`); if (canLock()) { await alone(async () => { const ending = pack.inspection.status === 'open' ? (await getPack(user, id))?.ending : undefined; await putPack(user, id, ending ? { ...pack, ending } : pack) }); changed() } return pack }
/** The words for the report, before somebody presses Finish. They stay on this device when the question is closed, and go when the inspection is finished. */
export async function keepEnding(user: string, id: string, ending: NonNullable<Pack['ending']>) { if (!canLock()) return; await alone(async () => { const p = await getPack(user, id); if (p?.inspection.status === 'open') await putPack(user, id, { ...p, ending }) }); changed() }
/** Begin without signal: the copy is made here, and the server gets it later with the same id. */
export async function startHere(user: string, start: NewInspection, pack: Pack) { await putPack(user, start.id, pack); await add({ key: `start ${start.id}`, user, inspection: start.id, stamp: uuid(), status: 'waiting', type: 'start', start }) }
export type Waiting = { saving: boolean; waiting: number; failed: { error: string }[] }
export function useWaiting(user: string | undefined): Waiting {
  const [w, set] = useState<Waiting>({ saving: false, waiting: 0, failed: [] })
  useEffect(() => { if (!user) return; let live = true; const look = async () => { if (writing) { set(o => ({ ...o, saving: true })); return } const all = (await (await db()).getAll('ops')).filter(o => o.user === user); if (live && !writing) set({ saving: false, waiting: all.filter(o => o.status === 'waiting').length, failed: all.filter(o => o.status === 'failed').map(o => ({ error: o.error ?? '' })) }) }; void look(); ears.add(look); return () => { live = false; ears.delete(look) } }, [user])
  return w
}
export function usePack(user: string, id: string) {
  const [state, set] = useState<{ pack?: Pack; error?: ApiError; saved: boolean }>({ saved: false })
  useEffect(() => {
    let live = true; const pictures = new Map<string, string>()
    let turn = 0; const look = async () => { const me = ++turn, s = await getPack(user, id); if (!s) return; const ops = await Promise.all((await (await db()).getAllFromIndex('ops', 'inspection', id)).filter(o => o.user === user).sort((a, b) => a.seq! - b.seq!).map(readOp)); if (live && me === turn) set(o => ({ ...o, saved: true, pack: apply(s, ops, pictures) })) }
    const fresh = () => fetchPack(user, id).then(p => { if (live) set(o => ({ ...o, error: undefined, pack: canLock() ? o.pack : p })); return look() }, (error: ApiError) => { if (live) set(o => ({ ...o, error })) })
    void look().then(fresh); ears.add(look); void navigator.storage?.persist?.().catch(() => undefined)
    return () => { live = false; ears.delete(look); for (const u of pictures.values()) URL.revokeObjectURL(u) }
  }, [user, id])
  return state
}
export async function savedPacks(user: string) { const r = (await (await db()).getAll('packs')).filter(p => p.user === user && p.box); return Promise.all(r.map(p => open<Pack>(p.box))) }

// ---- Pages to read without signal ----
/** Rent, owners, letting and messages are not kept on a device. */
const KEEP = /^\/api\/(today|portfolio|maintenance|inspections|templates|people|contractors|properties\/[\w-]+|jobs\/[\w-]+)$/
export async function keepPage(user: string, url: string, data: unknown) { if (KEEP.test(url) && canLock()) try { await (await db()).put('pages', { url, user, at: now(), box: await lock(data) }) } catch { /* the device is full, or its code is not written yet */ } }
export async function keptPage(user: string, url: string): Promise<{ data: unknown; at: string } | null> { if (!KEEP.test(url) || !canLock()) return null; const p = await (await db()).get('pages', url); try { return p?.user === user ? { data: await open(p.box), at: p.at } : null } catch { return null } }
/** After the start, quietly: every house that this person may see, so that it is there when the signal is gone. */
export async function keepAll(user: string) {
  if (!canLock() || !navigator.onLine) return; const last = Number(localStorage.getItem('kept-at') ?? 0); if (Date.now() - last < 30 * 60_000) return
  for (const u of ['/api/today', '/api/portfolio', '/api/maintenance', '/api/inspections', '/api/templates', '/api/people', '/api/contractors']) await keepPage(user, u, await get(u))
  const p = await get<{ properties: { id: string; archived: number }[] }>('/api/portfolio'), live = p.properties.filter(x => !x.archived).slice(0, 150); for (const x of live) { await keepPage(user, `/api/properties/${x.id}`, await get(`/api/properties/${x.id}`)); await new Promise(r => setTimeout(r, 60)) }
  const jobs = await get<{ jobs: { id: string; status: string }[] }>('/api/maintenance'); for (const j of jobs.jobs.filter(x => x.status === 'open' || x.status === 'doing').slice(0, 100)) await keepPage(user, `/api/jobs/${j.id}`, await get(`/api/jobs/${j.id}`))
  // What this person may not see any more goes
  const d = await db(), ids = new Set(live.map(x => x.id)); for (const k of await d.getAll('pages')) { const m = /^\/api\/properties\/(.+)$/.exec(k.url); if (k.user === user && m && !ids.has(m[1])) await d.delete('pages', k.url) } try { localStorage.setItem('kept-at', String(Date.now())) } catch { /* private window */ }
}
/** A new code: read everything with the old key, then lock it with the new one. */
export const changeCode = (code: string | null) => setCode(code, async renew => alone(async () => { const d = await db(), ops = await Promise.all((await d.getAll('ops')).map(readOp)); await d.clear('packs'); await d.clear('pages'); await renew(); for (const o of ops) await d.put('ops', await shutOp(o)); try { localStorage.removeItem('kept-at') } catch { /* private window */ } }))
/** The code is lost: everything on this device goes, also what is not sent. */
export async function wipe() { const d = await db(); for (const s of ['packs', 'ops', 'pages'] as const) await d.clear(s); await forgetKey(); try { localStorage.clear() } catch { /* private window */ } if ('caches' in window) await caches.delete('pictures') }
/** Lines from the first version were readable. */
export async function lockOld() { if (!canLock()) return; await alone(async () => { const d = await db(); for (const r of await d.getAll('ops')) if (!r.box) await d.put('ops', await shutOp(r as unknown as Op)) }) }
/** After signing out: nothing stays that another person could read, only work that is not sent yet. */
export async function clean(user: string) { const d = await db(); for (const p of await d.getAll('packs')) if (p.user === user && !(await d.getAllFromIndex('ops', 'inspection', p.id)).length) await d.delete('packs', p.id); await d.clear('pages'); try { localStorage.removeItem('kept-at') } catch { /* private window */ } if ('caches' in window) await caches.delete('pictures') }

export function useOnline() { const [on, set] = useState(navigator.onLine); useEffect(() => { const f = () => set(navigator.onLine); addEventListener('online', f); addEventListener('offline', f); return () => { removeEventListener('online', f); removeEventListener('offline', f) } }, []); return on }

/** A phone photo has 3 to 12 MB. This is enough for a report, and goes through a weak signal. */
export async function shrink(file: File, side = 2000): Promise<File> {
  if (file.size < 600_000 && /jpe?g|png|webp/.test(file.type)) return file
  try {
    const img = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, side / Math.max(img.width, img.height)), c = document.createElement('canvas')
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); img.close()
    const b = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', .85)); return b ? new File([b], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }) : file
  } catch { return file }
}
