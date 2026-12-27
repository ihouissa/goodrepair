// What this device keeps for work without signal is locked with a key.
// The key cannot be read out by a script, but it is in the same browser. So it helps when somebody copies the files of the browser,
// and not against a person who has the unlocked phone. With a code (Settings), the key itself is locked, and the code is needed each time the app opens.
import { openDB, type IDBPDatabase } from 'idb'
export type Locked = { iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer }
type KeyRow = { id: 'key'; key?: CryptoKey; wrapped?: ArrayBuffer; salt?: Uint8Array<ArrayBuffer>; iv?: Uint8Array<ArrayBuffer> }
let opening: Promise<IDBPDatabase> | undefined, memory: CryptoKey | null = null
const db = () => opening ??= openDB('property-key', 1, { upgrade(d) { d.createObjectStore('key', { keyPath: 'id' }) } }), row = async () => await (await db()).get('key', 'key') as KeyRow | undefined
const bytes = (n: number) => crypto.getRandomValues(new Uint8Array(n)), AES = { name: 'AES-GCM', length: 256 }
/** crypto.subtle needs https. On plain http nothing is kept for offline work. */
export const canLock = () => typeof crypto !== 'undefined' && !!crypto.subtle
async function fromCode(code: string, salt: Uint8Array<ArrayBuffer>) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveKey']); return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600_000 }, k, AES, false, ['wrapKey', 'unwrapKey']) }
export const needsCode = async () => canLock() && !memory && !!(await row())?.wrapped
export const hasCode = async () => canLock() && !!(await row())?.wrapped
export class NeedsCode extends Error {}
async function key(): Promise<CryptoKey> {
  if (memory) return memory; const r = await row(); if (r?.wrapped) throw new NeedsCode('Write the code of this device first.'); if (r?.key) return memory = r.key
  // Two tabs at the same moment must not make two keys
  const make = async () => { const again = await row(); if (again?.key) return again.key; const k = await crypto.subtle.generateKey(AES, true, ['encrypt', 'decrypt']), kept = await crypto.subtle.importKey('raw', await crypto.subtle.exportKey('raw', k), AES, false, ['encrypt', 'decrypt']); await (await db()).put('key', { id: 'key', key: kept } satisfies KeyRow); return kept }
  return memory = navigator.locks ? await navigator.locks.request('property-key', make) as CryptoKey : await make()
}
export async function unlock(code: string) { const r = await row(); if (!r?.wrapped) return true; try { memory = await crypto.subtle.unwrapKey('raw', r.wrapped, await fromCode(code, r.salt!), { name: 'AES-GCM', iv: r.iv! }, AES, false, ['encrypt', 'decrypt']); return true } catch { return false } }
// Photos are binary: the parts of a value that are ArrayBuffers go beside the text
function pack(v: unknown): Uint8Array<ArrayBuffer> { const parts: Uint8Array[] = [], text = new TextEncoder().encode(JSON.stringify(v, (_, x) => x instanceof ArrayBuffer ? { $bin: parts.push(new Uint8Array(x)) - 1, n: x.byteLength } : x)), all = new Uint8Array(4 + text.length + parts.reduce((s, p) => s + p.length, 0)); new DataView(all.buffer).setUint32(0, text.length); all.set(text, 4); let at = 4 + text.length; for (const p of parts) { all.set(p, at); at += p.length } return all }
function unpack(b: ArrayBuffer): unknown { const n = new DataView(b).getUint32(0); let at = 4 + n; const at0: number[] = [], text = new TextDecoder().decode(new Uint8Array(b, 4, n)), sizes: number[] = []; JSON.parse(text, (_, x) => { if (x && typeof x === 'object' && '$bin' in x) sizes[x.$bin] = x.n; return x }); for (const s of sizes) { at0.push(at); at += s } return JSON.parse(text, (_, x) => x && typeof x === 'object' && '$bin' in x ? b.slice(at0[x.$bin], at0[x.$bin] + x.n) : x) }
export async function lock(v: unknown): Promise<Locked> { const iv = bytes(12); return { iv, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), pack(v)) } }
export async function open<T>(l: Locked): Promise<T> { return unpack(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: l.iv }, await key(), l.data)) as T }
/** A code for this device. `again` locks everything that is there with a new key, because the old key was readable by the browser. */
export async function setCode(code: string | null, again: (work: () => Promise<void>) => Promise<void>) {
  await again(async () => { const k = await crypto.subtle.generateKey(AES, true, ['encrypt', 'decrypt']), raw = await crypto.subtle.exportKey('raw', k), kept = await crypto.subtle.importKey('raw', raw, AES, false, ['encrypt', 'decrypt'])
    if (code) { const salt = bytes(16), iv = bytes(12); await (await db()).put('key', { id: 'key', wrapped: await crypto.subtle.wrapKey('raw', k, await fromCode(code, salt), { name: 'AES-GCM', iv }), salt, iv } satisfies KeyRow) } else await (await db()).put('key', { id: 'key', key: kept } satisfies KeyRow); memory = kept })
}
/** The code is lost, or everything must go. */
export async function forgetKey() { memory = null; await (await db()).delete('key', 'key') }
