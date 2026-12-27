// The second step at sign-in: a code from an authenticator app (RFC 6238), or one of ten recovery codes.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export const toBase32 = (b: Buffer) => { let bits = '', out = ''; for (const x of b) bits += x.toString(2).padStart(8, '0'); for (let i = 0; i < bits.length; i += 5) out += A[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]; return out }
const fromBase32 = (s: string) => { let bits = ''; for (const c of s) bits += A.indexOf(c).toString(2).padStart(5, '0'); return Buffer.from(bits.match(/.{8}/g)!.map(x => parseInt(x, 2))) }
export const newSecret = () => toBase32(randomBytes(20))
export const stepOf = (ms = Date.now()) => Math.floor(ms / 30_000)
export function codeAt(secret: string, step: number) { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(step)); const h = createHmac('sha1', fromBase32(secret)).update(b).digest(), o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0') }
/** The step of a right code, or null. A code works one time: `last` is the step that was used before. */
export function checkCode(secret: string, code: string, last = 0, now = Date.now()): number | null { const c = code.replace(/\s/g, ''); if (!/^\d{6}$/.test(c)) return null; for (const d of [0, -1, 1]) { const s = stepOf(now) + d; if (s > last && timingSafeEqual(Buffer.from(codeAt(secret, s)), Buffer.from(c))) return s } return null }
export const digest = (t: string) => createHash('sha256').update(t).digest('hex')
export const recoveryCodes = () => Array.from({ length: 10 }, () => toBase32(randomBytes(10)).slice(0, 12).replace(/(.{4})(?=.)/g, '$1-').toLowerCase())
export const plainCode = (c: string) => c.toLowerCase().replace(/[^a-z2-7]/g, '')

/** Keeps the second-step secret and the mail password unreadable in the database file. The key is a file next to it, so it helps when only the database leaks, not when the whole folder does. */
export function makeBox(dir: string) {
  const f = join(dir, 'secret.key'); if (!existsSync(f)) writeFileSync(f, randomBytes(32), { mode: 0o600 }); const key = () => readFileSync(f) // read each time: a restore can bring another key
  return {
    shut(t: string) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(), iv), d = Buffer.concat([c.update(t, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), d]).toString('base64') },
    /** Null when the key is another one, for example after a restore on another computer. */
    open(t: string | null | undefined): string | null { if (!t) return null; try { const b = Buffer.from(t, 'base64'), d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8') } catch { return null } },
  }
}
export type Box = ReturnType<typeof makeBox>
/** So many requests in one minute for one visitor. */
export function makeLimit() { const seen = new Map<string, { n: number; end: number }>(); return (key: string, max: number, now = Date.now()) => { if (seen.size > 20_000) for (const [k, v] of seen) if (v.end < now) seen.delete(k); const s = seen.get(key); if (!s || s.end < now) { seen.set(key, { n: 1, end: now + 60_000 }); return true } return ++s.n <= max } }
