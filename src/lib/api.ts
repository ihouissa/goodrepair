import { createContext, useEffect, useSyncExternalStore } from 'react'

export class ApiError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status } }
/** A restore ends every session. Until the person has read where the old data is, an answer "sign in first" must not close that message. */
export const restoring = { on: false }
export const NO_SIGNAL = 'No connection to the server.'
/** Status 0 means: no connection. */
export async function http<T = any>(method: string, path: string, body?: unknown, wait?: number): Promise<T> {
  let r: Response
  try { r = await fetch(path, { method, headers: body === undefined || body instanceof FormData ? undefined : { 'content-type': 'application/json' }, body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body), signal: wait ? AbortSignal.timeout(wait) : undefined }) } catch { throw new ApiError(0, NO_SIGNAL) }
  const json = r.headers.get('content-type')?.includes('json') ? await r.json().catch(() => null) : null
  if (!r.ok) { if (r.status === 401 && !path.startsWith('/api/signin') && !restoring.on) window.dispatchEvent(new Event('signed-out')); throw new ApiError(r.status, json?.error ?? (r.status >= 502 ? NO_SIGNAL : 'Something went wrong. Try again.')) }
  return json
}
export const get = <T,>(p: string, wait?: number) => http<T>('GET', p, undefined, wait), post = <T = { id: string }>(p: string, b: unknown = {}) => http<T>('POST', p, b), patch = (p: string, b: unknown) => http('PATCH', p, b), del = <T = { ok: true; kept?: boolean }>(p: string) => http<T>('DELETE', p)

export async function upload(q: { owner_type: string; owner_id: string; kind: string; caption?: string; phase?: string; id?: string }, file: Blob, name: string) {
  const f = new FormData(); f.append('file', file, name)
  return http<import('./types').FileRow>('POST', `/api/files?${new URLSearchParams({ ...Object.fromEntries(Object.entries(q).filter(([, v]) => v)), name })}`, f)
}
/** The pages with a private link read files from another address. */
export const FileBase = createContext<(id: string, w?: 240 | 800) => string>((id, w) => fileUrl(id, w))
export const fileUrl = (id: string, w?: 240 | 800) => `/api/files/${id}${w ? `?w=${w}` : ''}`

// ---- A small store: one answer for each address, shared by all parts of the screen ----
/** Set by the session: keeps some answers on this device, and gives them back when there is no connection. */
export const store: { keep?: (url: string, data: unknown) => Promise<void>; kept?: (url: string) => Promise<{ data: unknown; at: string } | null> } = {}
type Slot = { data?: unknown; at?: string; error?: ApiError; busy?: Promise<void>; again?: boolean }
const slots = new Map<string, Slot>(), ears = new Set<() => void>(), used = new Map<string, number>()
const tell = () => ears.forEach(f => f())
const load = (url: string): Promise<void> => {
  const s = slots.get(url) ?? {}; if (s.busy) { s.again = true; return s.busy }
  const busy = get(url).then(data => { void store.keep?.(url, data); return { data } as Slot }, async (error: ApiError): Promise<Slot> => { if (error.status === 0 || error.status >= 502) { const k = s.data === undefined ? await store.kept?.(url) : null; if (k) return k; if (s.data !== undefined) return { data: s.data, at: s.at ?? new Date().toISOString(), error } } return { data: s.data, error } }).then(n => { const again = s.again; slots.set(url, n); tell(); if (again) return load(url) })
  slots.set(url, s); s.busy = busy; return busy
}
export function useData<T>(url: string | null) {
  const s = useSyncExternalStore(f => (ears.add(f), () => void ears.delete(f)), () => url ? slots.get(url) : undefined)
  useEffect(() => { if (!url) return; used.set(url, (used.get(url) ?? 0) + 1); void load(url); return () => void used.set(url, used.get(url)! - 1) }, [url])
  return { data: s?.data as T | undefined, error: s?.error, retry: () => url && load(url) }
}
/** The oldest page on the screen that came from this device, or null when everything is fresh. */
export const useOld = () => useSyncExternalStore(f => (ears.add(f), () => void ears.delete(f)), () => [...slots].filter(([u, s]) => used.get(u) && s.at).map(([, s]) => s.at!).sort()[0] ?? null)
/** After a change: load again what is on the screen, and forget the rest. */
export async function refresh() { const now: Promise<void>[] = []; for (const u of [...slots.keys()]) if (used.get(u)) now.push(load(u)); else slots.delete(u); await Promise.all(now) }
export const forget = () => { slots.clear(); tell() }
