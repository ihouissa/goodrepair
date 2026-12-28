import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { Db } from './db.ts'

const scrypt = promisify(scryptCb) as (p: string, s: Buffer, n: number, o: object) => Promise<Buffer>
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
export type User = { id: string; email: string; name: string; role: 'manager' | 'inspector' | 'outside'; every: number; money: number; second: number; summary?: number | null }
export class Fault extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status } }

export async function hashPassword(p: string) { const salt = randomBytes(16); return `${salt.toString('hex')}:${(await scrypt(p.normalize('NFKC'), salt, 32, COST)).toString('hex')}` }
export async function checkPassword(p: string, saved: string) { const [salt, hash] = saved.split(':'); return timingSafeEqual(await scrypt(p.normalize('NFKC'), Buffer.from(salt, 'hex'), 32, COST), Buffer.from(hash, 'hex')) }
const nobody = await hashPassword(randomBytes(12).toString('hex'))

const DAYS = 30, COOKIE = 'pa_session', digest = (t: string) => createHash('sha256').update(t).digest('hex')
const readCookie = (req: FastifyRequest) => /(?:^|;\s*)pa_session=([A-Za-z0-9_-]{43})/.exec(req.headers.cookie ?? '')?.[1]
const cookie = (req: FastifyRequest, value: string, age: number) => `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${req.protocol === 'https' ? '; Secure' : ''}`

export function userOf(db: Db, req: FastifyRequest): User | null {
  const t = readCookie(req); if (!t) return null
  return db.one(`SELECT u.id, u.email, u.name, u.role, u.role = 'manager' AND u.every AS every, u.role = 'manager' AND u.money AS money, u.second IS NOT NULL AS second, u.summary FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ? AND u.active = 1`, digest(t), Date.now()) as User | undefined ?? null
}
export function startSession(db: Db, req: FastifyRequest, reply: FastifyReply, userId: string) {
  const token = randomBytes(32).toString('base64url') // only its digest is saved
  db.run('DELETE FROM sessions WHERE expires < ?', Date.now())
  db.insert('sessions', { token: digest(token), user_id: userId, expires: Date.now() + DAYS * 864e5 })
  reply.header('set-cookie', cookie(req, token, DAYS * 86400))
}
export function endSession(db: Db, req: FastifyRequest, reply: FastifyReply) {
  const t = readCookie(req); if (t) db.run('DELETE FROM sessions WHERE token = ?', digest(t))
  reply.header('set-cookie', cookie(req, '', 0))
}

/** Ten wrong passwords for one address from one place, then wait 15 minutes. */
export function makeGate(max = 10, wait = 15 * 60_000, words = 'Too many wrong passwords. Wait 15 minutes.') {
  const tries = new Map<string, { n: number; until: number }>()
  return {
    check(key: string) { const t = tries.get(key); if (t && t.until > Date.now() && t.n >= max) throw new Fault(429, words) },
    wrong(key: string) { if (tries.size > 5000) for (const [k, t] of tries) if (t.until < Date.now()) tries.delete(k); const t = tries.get(key); tries.set(key, { n: t && t.until > Date.now() ? t.n + 1 : 1, until: Date.now() + wait }) },
    right: (key: string) => void tries.delete(key),
  }
}
/** Who is asking, for the limits. One IPv6 customer has a whole /64, so only that part counts. */
export function visitor(req: FastifyRequest) {
  const ip = req.ip.replace(/^::ffff:(?=\d+\.)/i, ''); if (!ip.includes(':')) return ip
  const [a, b] = ip.split('::'), l = a ? a.split(':') : [], r = b ? b.split(':') : []; return [...l, ...(b === undefined ? [] : Array(Math.max(0, 8 - l.length - r.length)).fill('0')), ...r].slice(0, 4).map(x => parseInt(x, 16).toString(16)).join(':')
}
/** After a new password: every session, reset link and calendar link of this person ends. */
export function endAll(db: Db, user: string) { db.run('DELETE FROM sessions WHERE user_id = ?', user); db.run('DELETE FROM resets WHERE user_id = ?', user); db.run("DELETE FROM links WHERE kind = 'calendar' AND ref_id = ?", user) }
/** The name in the address bar: this computer or the Tailscale network. Another name can be a website that points its own name at this computer. */
const ownName = (h: string) => { const n = h.trim().toLowerCase().replace(/:\d+$/, '').replace(/^\[|\]$/g, ''), [a, b] = n.split('.').map(Number); return n === 'localhost' || n === '::1' || /^127\.\d+\.\d+\.\d+$/.test(n) || (/^100\.\d+\.\d+\.\d+$/.test(n) && a === 100 && b >= 64 && b < 128) || n.startsWith('fd7a:115c:a1e0:') || n.endsWith('.ts.net') }
/** Test sign-in: only a visitor on this computer or in the same Tailscale network, never one from the open internet. */
export function isNear(req: FastifyRequest) {
  if (req.headers['tailscale-funnel-request']) return false
  if (![req.headers.host ?? '', ...[req.headers['x-forwarded-host'] ?? []].flat().flatMap(x => x.split(','))].every(ownName)) return false
  const ip = req.ip.replace(/^::ffff:/, ''), [a, b] = ip.split('.').map(Number)
  return ip === '::1' || a === 127 || (a === 100 && b >= 64 && b < 128) || ip.toLowerCase().startsWith('fd7a:115c:a1e0:')
}
export const SAMPLE_MANAGER = 'manager@example.test'
/** Why the test sign-in may not be used here, or null when it may. */
export function testSignInFault(db: Db, host: string, env = process.env.NODE_ENV): string | null {
  if (env === 'production') return 'it is not allowed in production'
  if (!['127.0.0.1', '::1', 'localhost'].includes(host)) return 'the server must listen only on this computer'
  if (!db.one('SELECT 1 FROM users WHERE email = ?', SAMPLE_MANAGER)) return 'it works only with the sample data'
  if (db.setting('restored')) return 'a backup was restored here, so the data can be real'
  return null
}
export async function signIn(db: Db, email: string, password: string): Promise<string | null> {
  const u = db.one('SELECT id, pass, active FROM users WHERE email = ?', email.trim())
  const ok = await checkPassword(password, u?.pass ?? nobody) // the same work when the address is not known
  return u && u.active && ok ? u.id : null
}
