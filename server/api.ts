import { randomBytes, randomUUID } from 'node:crypto'
import { APP } from '../shared/app.ts'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { ACTIONS, attention, BACKUP_DAYS, CERT_KINDS, digits, INSPECTION_KINDS, isDate, ITEM_KINDS, JOB_STATES, nextDue, PROPERTY_TYPES, ROOM_KINDS, STANDARD, todayIn, type AlertInput, type Repeat } from '../shared/rules.ts'
import { check, checkAll, isBoarding, NO_BOARDING, houseRooms, isNzRental, isTime, keepUntil, NZ_TEMPLATES, STANDARDS, STATE_WORD, type Answers, type Healthy, type Standard } from '../shared/nz.ts'
import { LISTS, readLines, same, type ListKind } from '../shared/importing.ts'
import { PROVINCES, setProvince } from '../shared/rent.ts'
import { readProperties, writeCsv } from '../shared/csv.ts'
import { shapeFault, type Point } from '../shared/geometry.ts'
import { checkPassword, endAll, endSession, Fault, hashPassword, isNear, makeGate, SAMPLE_MANAGER, signIn, startSession, testSignInFault, userOf, visitor, type User } from './auth.ts'
import type { Db, Row } from './db.ts'
import { LIMITS, WIDTHS, type Kind, type Store } from './files.ts'
import { office, type Ctx } from './office.ts'
import { portal } from './portal.ts'
import { requests } from './requests.ts'
import { more } from './more.ts'
import { folder } from './folder.ts'
import { messages } from './messages.ts'
import { checkCode, makeLimit, newSecret, plainCode, recoveryCodes, digest as sha, type Box } from './second.ts'
import type { Mail } from './mail.ts'
import { afterRestore, lastBackup, lookAt, makeBackup, roomFor, swapIn, tidy } from './backup.ts'
import { exportZip, TABLES } from './export.ts'

const keys = <T extends object>(o: T) => Object.keys(o) as [string, ...string[]]
const id = z.uuid(), text = (max: number) => z.string().trim().max(max), name = text(200).min(1, 'Give it a name')
const date = z.string().refine(isDate, 'This is not a date').nullable(), cost = z.number().int().min(0).max(1e13).nullable(), link = id.nullable()
const flag = z.union([z.boolean(), z.literal(0), z.literal(1)]).transform(Number)
const points = z.array(z.tuple([z.number().finite(), z.number().finite()])).max(200).refine(p => !p.length || !shapeFault(p as Point[]), { error: i => shapeFault(i.input as Point[]) ?? 'This shape is not right' })
const xy = z.number().finite().nullable(), time = z.string().refine(isTime, 'This is not a date with a time').nullable()

/** What may be sent for each kind of thing. `need` must be there when it is made. */
const THINGS = {
  buildings: { word: 'building', shape: { property_id: id, name, year_built: z.number().int().min(1000).max(2200).nullable() }, need: ['property_id', 'name'] },
  floors: { word: 'floor', shape: { property_id: id, building_id: id, name, level: z.number().int().min(-20).max(300), height: z.number().min(1).max(50), scale: z.number().positive().max(100).nullable(), openings: z.array(z.object({ kind: z.enum(['door', 'window']), a: z.tuple([z.number().finite(), z.number().finite()]), b: z.tuple([z.number().finite(), z.number().finite()]) })).max(500), roof: z.enum(['', 'flat', 'gable', 'hip']), plan_id: link, plan_w: z.number().min(10).max(30000), plan_h: z.number().min(10).max(30000), move_x: z.number().min(-1e5).max(1e5), move_y: z.number().min(-1e5).max(1e5) }, need: ['property_id', 'building_id', 'name'] },
  rooms: { word: 'room', shape: { property_id: id, floor_id: id, name, kind: z.enum(keys(ROOM_KINDS)), points, parts: z.record(z.uuid(), z.array(z.string().max(200)).max(2000)), notes: text(5000), archived: flag }, need: ['property_id', 'floor_id', 'name'] },
  items: { word: 'item', shape: { property_id: id, building_id: link, floor_id: link, room_id: link, name, kind: z.enum(keys(ITEM_KINDS)), make: text(200), model: text(200), serial: text(200), install_date: date, life_years: z.number().int().min(1).max(200).nullable(), cost, quantity: z.number().int().min(1).max(100000), warranty_until: date, expires: date, supplier: text(200), notes: text(5000), x: xy, y: xy, archived: flag }, need: ['property_id', 'name'] },
  schedules: { word: 'repeating work', shape: { property_id: id, room_id: link, item_id: link, title: name, details: text(5000), every: z.number().int().min(1).max(1000), unit: z.enum(['day', 'week', 'month', 'year']), first_due: z.string().refine(isDate, 'This is not a date'), count_from: z.enum(['due', 'done']), contractor_id: link, cost, active: flag }, need: ['property_id', 'title', 'every', 'unit', 'first_due'] },
  jobs: { word: 'job', shape: { property_id: id, room_id: link, item_id: link, problem_id: link, title: name, details: text(5000), access: text(1000), assigned_to: link, contractor_id: link, due_date: date, estimate: cost, cost, status: z.enum(keys(JOB_STATES)) }, need: ['property_id', 'title'] },
  tenancies: { word: 'tenancy', shape: { property_id: id, names: name, phone: text(100), email: text(200), start_date: z.string().refine(isDate, 'This is not a date'), end_date: date, notes: text(5000), fixed: flag, every: z.enum(['week', 'fortnight']), rent_from: date, last_increase: date, open_balance: z.number().int().min(-1e10).max(1e10), bank_ref: text(60), bond: cost, bond_paid_on: date, bond_lodged_on: date, bond_number: text(60) }, need: ['property_id', 'names', 'start_date'] },
  certificates: { word: 'certificate', shape: { property_id: id, building_id: link, item_id: link, name, kind: z.enum(keys(CERT_KINDS)), number: text(200), issuer: text(200), issued: date, expires: date, remind_days: z.number().int().min(0).max(1000), notes: text(5000) }, need: ['property_id', 'name'] },
} as const
type Thing = keyof typeof THINGS
const NO_PLACE = { contractors: z.object({ name, trade: text(200), phone: text(100), email: text(200), insurance_until: date, notes: text(5000), archived: flag }), templates: z.object({ name, kind: z.enum(keys(INSPECTION_KINDS)), body: z.array(z.object({ label: name, kinds: z.array(z.enum(keys(ROOM_KINDS))).max(20) })).max(200), archived: flag }) }
const PARENTS: Record<string, string> = { building_id: 'buildings', floor_id: 'floors', room_id: 'rooms', item_id: 'items', problem_id: 'problems', plan_id: 'files' }
/** Inspectors do not see amounts. */
const MONEY = new Set(['price', 'bill', 'owed', 'cost', 'estimate', 'open_balance', 'bond', 'bond_number', 'bank_ref', 'rents', 'approval_note'])
const hideMoney = (v: unknown): unknown => Array.isArray(v) ? v.map(hideMoney) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => !MONEY.has(k)).map(([k, x]) => [k, hideMoney(x)])) : v
const open = (r: Row) => { for (const k of ['points', 'template', 'rooms', 'checks', 'body', 'report', 'answers', 'openings', 'parts']) if (typeof r[k] === 'string') r[k] = JSON.parse(r[k]); return r }

export const entryKey = (inspection: string, room: string, item?: string | null) => `${inspection}.${room}.${item ?? ''}`

export function api(app: FastifyInstance, db: Db, store: Store, testSignIn: () => boolean = () => false, box: Box, mail: Mail, dir: string) {
  const now = () => new Date().toISOString(), today = () => todayIn(db.setting('zone'))
  const settings = () => ({ organisation: db.setting('organisation') ?? '', currency: db.setting('currency') ?? 'USD', zone: db.setting('zone') ?? '', assumptions: db.setting('assumptions') ?? STANDARD, tax_number: db.setting('tax_number') ?? '', province: db.setting('province') ?? '', tax: db.setting('tax') ?? (db.setting('currency') === 'NZD' ? 15 : 0), contact: db.setting('contact') ?? '', need_second: !!db.setting('need_second'), mail: !!mail.setup()?.ready, address: db.setting('address') ?? '' })
  const log = (u: User | null, property: string | null, what: string, thing: string, thingId: string, details = '') => void db.insert('log', { at: now(), user_id: u?.id ?? null, property_id: property, what, thing, thing_id: thingId, details: details.slice(0, 500) })
  const parse = <T>(s: z.ZodType<T>, v: unknown): T => { const r = s.safeParse(v ?? {}); if (r.success) return r.data; const i = r.error.issues[0]; throw new Fault(400, `${i.path.length ? `${i.path.join('.')}: ` : ''}${i.message}`) }

  setProvince(db.setting('province') ?? '')
  const currencyOf = (p: string | null | undefined): string => (p && db.get('properties', p)?.currency) || db.setting('currency') || 'USD'
  /** Requests in one minute for one visitor. */
  const LIMIT = Number(process.env.RATE ?? 1200), allow = makeLimit()
  // ---- Who may do what ----
  /** Tenants, owners and maintenance people have the role "outside". They get nothing from the routes of the office: only /api/my, where every answer looks at their parts. */
  const me = (req: FastifyRequest): User => { const u = userOf(db, req); if (!u) throw new Fault(401, 'Sign in first.'); if (u.role === 'outside') throw new Fault(403, 'This page is for the office.'); if (u.role === 'manager' && !u.second && db.setting('need_second')) throw new Fault(403, 'First set up the second step at sign-in, under Settings.'); return u }
  /** A manager who sees every property and the money: people, settings, export and backup. */
  const admin = (req: FastifyRequest): User => { const u = manager(req); if (!u.every || !u.money) throw new Fault(403, 'Only a manager with full rights can do this.'); return u }
  const cashier = (req: FastifyRequest): User => { const u = manager(req); if (!u.money) throw new Fault(403, 'You do not have the right to see amounts.'); return u }
  const manager = (req: FastifyRequest): User => { const u = me(req); if (u.role !== 'manager') throw new Fault(403, 'Only a manager can do this.'); return u }
  const person_ = (req: FastifyRequest): User => { const u = userOf(db, req); return u?.role === 'outside' ? u : me(req) }
  const sees = (u: User, property: string) => u.role !== 'outside' && ((u.role === 'manager' && !!u.every) || !!db.one('SELECT 1 FROM property_people WHERE property_id = ? AND user_id = ?', property, u.id))
  /** "Not found" for both, so that nobody can learn what exists. */
  const find = (u: User, table: string, key: string): Row => { const r = db.get(table, key); if (!r || !sees(u, table === 'properties' ? r.id : r.property_id)) throw new Fault(404, 'Not found.'); return r }
  const sameProperty = (property: string, row: Row) => { for (const [k, table] of Object.entries(PARENTS)) if (row[k] && db.get(table, row[k])?.property_id !== property) throw new Fault(400, `${k}: this belongs to another property.`)
    if (row.contractor_id && !db.get('contractors', row.contractor_id)) throw new Fault(400, 'This contractor is not there.')
    if (row.assigned_to) canWork(row.assigned_to, property, true) }
  /** `job`: an own maintenance worker can get a job in every home, but sees only that job. */
  const canWork = (userId: string, property: string, job = false) => { const u = db.get('users', userId) as User & { active: number } | undefined; if (!u?.active || !(sees(u, property) || (job && ctx.req!.isWorker(u.id)))) throw new Fault(400, 'This person cannot open this property. Give access first, in Settings.') }
  const visible = (u: User) => u.every ? db.all('SELECT * FROM properties ORDER BY name COLLATE NOCASE') : db.all('SELECT p.* FROM properties p JOIN property_people a ON a.property_id = p.id WHERE a.user_id = ? AND (p.archived = 0 OR ?) ORDER BY p.name COLLATE NOCASE', u.id, u.role === 'manager')

  app.addHook('onRequest', async req => {
    // The path as the router understood it: /%61pi/second is /api/second
    const path = req.routeOptions.url ?? req.url, room = /^\/api\/(signin|second|forgot|reset|setup|join)/.test(path) ? 'door' : path.startsWith('/api/open/') ? 'open' : 'app'
    if ((path.startsWith('/api/') || req.url.includes('%')) && !allow(`${visitor(req)} ${room}`, { door: LIMIT / 20, open: LIMIT / 5, app: LIMIT }[room])) throw new Fault(429, 'Too many requests. Wait one minute.')
    if (req.method === 'GET' || req.method === 'HEAD') return
    // Another website must not send something in the name of a person who is signed in
    const site = req.headers['sec-fetch-site'], from = req.headers.origin
    if ((site && site !== 'same-origin' && site !== 'none') || (from && (URL.canParse(from) ? new URL(from).host : '') !== req.host)) throw new Fault(403, 'This request comes from another website.')
  })
  app.addHook('preSerialization', async (req, _reply, payload) => /^\/api\/(open\/|my(\/|$)|me(\/|$))/.test(req.routeOptions.url ?? req.url) || userOf(db, req)?.money ? payload : hideMoney(payload))

  // ---- Sign in ----
  const gate = makeGate()
  const password = z.string().min(10, 'Use 10 characters or more').max(200), email = z.email('This is not an email address').max(200)
  const testPeople = (req: FastifyRequest) => testSignIn() && isNear(req) && !testSignInFault(db, 'localhost') ? db.all("SELECT id, name, role FROM users WHERE active = 1 ORDER BY email = ? DESC, role = 'outside', name", SAMPLE_MANAGER).map(x => { const p = new Set(db.all('SELECT kind FROM parts WHERE user_id = ?', x.id).map(k => k.kind as string)), all = [...(x.role === 'outside' ? [] : [x.role as string]), ...(p.has('tenant') ? ['tenant'] : []), ...(p.has('owner') ? ['owner'] : []), ...(p.has('contractor') || p.has('worker') ? ['maintenance'] : [])]; return { id: x.id as string, name: x.name as string, role: all.join(' and ') } }) : null
  app.post('/api/test-signin', async (req, reply) => {
    const p = testPeople(req)?.find(x => x.id === (req.body as { id?: string } | null)?.id); if (!p) throw new Fault(404, 'Not found.')
    startSession(db, req, reply, p.id); return { ok: true }
  })
  app.get('/api/me', async req => { const u = userOf(db, req), people = testPeople(req), { organisation, currency, zone, contact } = settings(); return { user: u, ...(people ? { testPeople: people } : {}), setup: !db.one('SELECT 1 FROM users'), ...(u ? { settings: u.role === 'outside' ? { organisation, currency, zone, contact } : settings(), today: today(), portal: !!db.one('SELECT 1 FROM parts WHERE user_id = ?', u.id) } : {}) } })
  app.post('/api/setup', async (req, reply) => {
    const b = parse(z.object({ name, email, password, organisation: text(200).default(''), currency: z.string().regex(/^[A-Z]{3}$/), zone: text(100).default('') }), req.body), pass = await hashPassword(b.password)
    validZone(b.zone); validCurrency(b.currency)
    const u = db.tx(() => {
      if (db.one('SELECT 1 FROM users')) throw new Fault(403, 'This app already has a manager. Sign in.')
      for (const k of ['organisation', 'currency', 'zone'] as const) db.setSetting(k, b[k])
      const r = db.insert('users', { id: randomUUID(), email: b.email, name: b.name, role: 'manager', pass, active: 1, created_at: now() })
      if (!db.one('SELECT 1 FROM templates')) for (const t of b.zone === 'Pacific/Auckland' || b.currency === 'NZD' ? [...NZ_TEMPLATES, STARTERS[2]] : [...STARTERS, ...NZ_TEMPLATES]) db.insert('templates', { id: randomUUID(), ...t, archived: 0, created_at: now() })
      return r
    })
    startSession(db, req, reply, u.id); return { ok: true }
  })
  app.post('/api/signin', async (req, reply) => {
    const b = parse(z.object({ email: text(200), password: z.string().max(200) }), req.body), key = `${visitor(req)} ${b.email.toLowerCase()}`
    gate.check(key); gate.wrong(key) // counted before the slow check, so that many at the same time do not get through
    const uid = await signIn(db, b.email, b.password)
    if (!uid) { throw new Fault(401, 'The email address or the password is wrong.') }
    if (db.get('users', uid)!.second) { const t = randomBytes(24).toString('base64url'); for (const [k, v] of tickets) if (v.end < Date.now()) tickets.delete(k); tickets.set(sha(t), { user: uid, end: Date.now() + 5 * 60_000, key }); return { second: t } }
    gate.right(key); startSession(db, req, reply, uid); return { ok: true }
  })
  /** The password was right. The session begins only after the code. */
  const tickets = new Map<string, { user: string; end: number; key: string }>(), secondGate = makeGate(6)
  const useCode = (uid: string, code: string): boolean => {
    const x = db.get('users', uid)!, secret = box.open(x.second); if (!secret) return useRecovery(x, code)
    const step = checkCode(secret, code, x.second_last); if (step) { db.update('users', uid, { second_last: step }); return true } return useRecovery(x, code)
  }
  const useRecovery = (x: Row, code: string) => { const all = JSON.parse(x.recovery) as string[], h = sha(plainCode(code)); if (!plainCode(code) || !all.includes(h)) return false; db.update('users', x.id, { recovery: all.filter(y => y !== h) }); log({ id: x.id } as User, null, 'used', 'recovery code', x.id, `${all.length - 1} left`); return true }
  app.post('/api/second', async (req, reply) => {
    const b = parse(z.object({ ticket: text(100), code: text(40) }), req.body), t = tickets.get(sha(b.ticket)); if (!t || t.end < Date.now()) throw new Fault(401, 'This took too long. Sign in again.')
    secondGate.check(t.user); if (!useCode(t.user, b.code)) { secondGate.wrong(t.user); throw new Fault(401, 'This code is wrong, or it was used already.') }
    tickets.delete(sha(b.ticket)); secondGate.right(t.user); gate.right(t.key); startSession(db, req, reply, t.user); return { ok: true }
  })
  // These work before the second step is set up, also when it is a must
  const signed = (req: FastifyRequest) => { const u = userOf(db, req); if (!u) throw new Fault(401, 'Sign in first.'); return u }, sure = async (u: User, p: string) => { gate.check(u.id); gate.wrong(u.id); if (!await checkPassword(p, db.get('users', u.id)!.pass)) { throw new Fault(403, 'The password is wrong.') } gate.right(u.id) }, waiting = new Map<string, { secret: string; end: number }>()
  app.post('/api/me/second', async req => { const u = signed(req), b = parse(z.object({ password: z.string().max(200) }), req.body); await sure(u, b.password); const secret = newSecret(); waiting.set(u.id, { secret, end: Date.now() + 15 * 60_000 }); return { secret, uri: `otpauth://totp/${encodeURIComponent(APP.name)}:${encodeURIComponent(u.email)}?secret=${secret}&issuer=${encodeURIComponent(APP.name)}` } })
  app.post('/api/me/second/on', async req => { const u = signed(req), b = parse(z.object({ code: text(20) }), req.body), w = waiting.get(u.id); if (!w || w.end < Date.now()) throw new Fault(409, 'This took too long. Begin again.'); secondGate.check(u.id); const step = checkCode(w.secret, b.code); if (!step) { secondGate.wrong(u.id); throw new Fault(400, 'This code is wrong. Look at the clock of your phone.') } const codes = recoveryCodes(); db.update('users', u.id, { second: box.shut(w.secret), second_last: step, recovery: codes.map(c => sha(plainCode(c))) }); waiting.delete(u.id); log(u, null, 'switched on', 'second step', u.id); return { codes } })
  app.post('/api/me/second/off', async req => { const u = signed(req), b = parse(z.object({ password: z.string().max(200) }), req.body); await sure(u, b.password); if (u.role === 'manager' && db.setting('need_second')) throw new Fault(409, 'Managers must have the second step.'); db.update('users', u.id, { second: null, second_last: 0, recovery: '[]' }); log(u, null, 'switched off', 'second step', u.id); return { ok: true } })
  app.post('/api/signout', async (req, reply) => { endSession(db, req, reply); return { ok: true } })
  app.post('/api/me/password', async (req, reply) => {
    const u = person_(req), b = parse(z.object({ old: z.string().max(200), password }), req.body)
    gate.check(u.id); gate.wrong(u.id); if (!await checkPassword(b.old, db.get('users', u.id)!.pass)) throw new Fault(403, 'The old password is wrong.'); gate.right(u.id)
    db.update('users', u.id, { pass: await hashPassword(b.password) }); endAll(db, u.id); startSession(db, req, reply, u.id); return { ok: true }
  })

  // ---- People and settings ----
  app.get('/api/people', async req => { const u = me(req), rows = db.all('SELECT id, name, role, active, email, every, money, second IS NOT NULL AS second, id IN (SELECT user_id FROM parts WHERE kind = \'worker\') AS worker FROM users ORDER BY name').filter(r => r.role !== 'outside' || r.worker); if (u.role !== 'manager') return rows.map(({ id, name }) => ({ id, name })); const a = db.all('SELECT * FROM property_people'); if (!u.every || !u.money) return rows.map(({ id, name, role, active, worker }) => ({ id, name, role, active, worker, properties: a.filter(x => x.user_id === id && sees(u, x.property_id)).map(x => x.property_id) })); return rows.map(r => ({ ...r, properties: a.filter(x => x.user_id === r.id).map(x => x.property_id) })) })
  const person = z.object({ name, email, role: z.enum(['manager', 'inspector']), every: flag, money: flag, no_second: z.boolean(), password, active: flag, properties: z.array(id).max(5000) })
  const give = (uid: string, list?: string[]) => { if (!list) return; db.run('DELETE FROM property_people WHERE user_id = ?', uid); for (const p of new Set(list)) { if (!db.get('properties', p)) throw new Fault(400, 'This property is not there.'); db.insert('property_people', { property_id: p, user_id: uid }) } }
  const freeEmail = (e: string | undefined, not = '') => { if (e && db.one('SELECT 1 FROM users WHERE email = ? AND id <> ?', e, not)) throw new Fault(409, 'Somebody already uses this email address.') }
  app.post('/api/people', async req => {
    const u = admin(req), b = parse(person.partial({ active: true, properties: true, every: true, money: true, no_second: true }), req.body), pass = await hashPassword(b.password), uid = randomUUID()
    db.tx(() => { freeEmail(b.email); db.insert('users', { id: uid, name: b.name, email: b.email, role: b.role, every: b.every ?? 1, money: b.money ?? 1, pass, active: 1, created_at: now() }); give(uid, b.properties); log(u, null, 'added', 'person', uid, b.name) }); return { id: uid }
  })
  app.patch<{ Params: { id: string } }>('/api/people/:id', async req => {
    const u = admin(req), b = parse(person.partial(), req.body), r = db.get('users', req.params.id); if (!r) throw new Fault(404, 'Not found.'); if (r.role === 'outside' && ['role', 'every', 'money', 'active', 'properties'].some(k => k in b)) throw new Fault(409, 'This person is not in the office. Change the access under Settings, Access.')
    const { password: p, properties, no_second, ...rest } = b, pass = p && await hashPassword(p)
    db.tx(() => {
      freeEmail(b.email, r.id); db.update('users', r.id, { ...rest, ...(pass ? { pass } : {}), ...(no_second ? { second: null, second_last: 0, recovery: '[]' } : {}) }); give(r.id, properties)
      if (!db.one("SELECT 1 FROM users WHERE role = 'manager' AND active = 1 AND every = 1 AND money = 1")) throw new Fault(409, 'There must always be one active manager with full rights.')
      if (pass || b.active === 0 || no_second) endAll(db, r.id)
      log(u, null, 'changed', 'person', r.id, r.name)
    }); return { ok: true }
  })
  const validZone = (z: string) => { try { todayIn(z) } catch { throw new Fault(400, 'This time zone is not known.') } }
  const validCurrency = (c: string) => { if (!Intl.supportedValuesOf('currency').includes(c)) throw new Fault(400, 'This currency is not known. Use three letters, for example AED.') }
  const pct = z.number().min(0).max(100)
  app.patch('/api/settings', async req => {
    const u = admin(req), b = parse(z.object({ organisation: text(200), currency: z.string().regex(/^[A-Z]{3}$/, 'Use three letters, for example AED'), zone: text(100), tax: z.number().min(0).max(50), contact: text(200), tax_number: text(40), province: z.enum(['', ...Object.keys(PROVINCES)] as [string]), need_second: z.boolean(), address: z.union([z.literal(''), z.url({ protocol: /^https?$/ }).max(300).transform(a => a.replace(/\/+$/, ''))]), assumptions: z.object({ years: z.number().int().min(1).max(40), inflation: z.number().min(0).max(50), useGrades: z.boolean(), lifeLeft: z.object({ 1: pct, 2: pct, 3: pct, 4: pct, 5: pct }) }) }).partial(), req.body)
    if (b.zone) validZone(b.zone)
    if (b.currency) { validCurrency(b.currency); if (digits(b.currency) !== digits(settings().currency) && db.one('SELECT 1 FROM items WHERE cost IS NOT NULL UNION SELECT 1 FROM jobs WHERE cost IS NOT NULL OR estimate IS NOT NULL UNION SELECT 1 FROM schedules WHERE cost IS NOT NULL')) throw new Fault(409, 'There are already amounts, and the new currency has another number of decimals. The amounts would be wrong.') }
    db.tx(() => { for (const [k, v] of Object.entries(b)) db.setSetting(k, v); setProvince(db.setting('province') ?? ''); log(u, null, 'changed', 'settings', 'settings', Object.keys(b).join(', ')) }); return settings()
  })
  for (const [table, shape] of Object.entries(NO_PLACE) as unknown as [string, z.ZodObject<Record<string, z.ZodType>>][]) {
    app.get(`/api/${table}`, async req => { me(req); return db.all(`SELECT * FROM ${table} ORDER BY name COLLATE NOCASE`).map(open) })
    app.post(`/api/${table}`, async req => { const u = manager(req), b = parse(shape.partial().required({ name: true }), req.body) as Row, r = db.insert(table, { id: randomUUID(), ...(table === 'templates' ? { body: [] } : {}), ...b, created_at: now() }); log(u, null, 'added', table.slice(0, -1), r.id, r.name); return { id: r.id } })
    app.patch<{ Params: { id: string } }>(`/api/${table}/:id`, async req => { const u = manager(req), b = parse(shape.partial(), req.body) as Row, r = db.get(table, req.params.id); if (!r) throw new Fault(404, 'Not found.'); db.update(table, r.id, b); log(u, null, 'changed', table.slice(0, -1), r.id, r.name); return { ok: true } })
  }

  // ---- Rental homes ----
  const healthyOf = (p: string) => { const out: Healthy & { [k: string]: Answers } = {}; for (const h of db.all('SELECT * FROM healthy WHERE property_id = ? ORDER BY created_at, rowid', p)) out[h.standard as Standard] = JSON.parse(h.answers); return out }
  const tenancyOf = (p: string) => db.one("SELECT * FROM tenancies WHERE property_id = ? AND start_date <= ? AND ifnull(end_date, '9') >= ? ORDER BY start_date DESC", p, today(), today())
  /** The day of the last inspection during this tenancy. The walk at the start or the end is not one of them. */
  /** Contact details of a tenant: for managers, and for the person who has an open visit or job there. */
  const mayReach = (u: User, p: string) => u.role === 'manager' || !!db.one("SELECT 1 FROM inspections WHERE property_id = ? AND assigned_to = ? AND status = 'open' UNION SELECT 1 FROM jobs WHERE property_id = ? AND assigned_to = ? AND status IN ('open', 'doing')", p, u.id, p, u.id)
  const showTenancy = <T extends Row | undefined | null>(u: User, t: T): T => !t || u.role === 'manager' ? t : { ...t, notes: '', ...(mayReach(u, t.property_id) ? {} : { names: 'Tenant', phone: '', email: '' }) }
  const lastVisit = (p: string, not = ''): string | null => { const t = tenancyOf(p); return db.all("SELECT visit_at, finished_at FROM inspections WHERE property_id = ? AND id <> ? AND status = 'finished' AND kind NOT IN ('in', 'out')", p, not).map(i => i.visit_at?.slice(0, 10) ?? todayIn(db.setting('zone'), new Date(i.finished_at))).filter(d => !t || d >= t.start_date).sort().at(-1) ?? null }
  const rentalOf = (p: Row) => { const t = tenancyOf(p.id), all = checkAll(healthyOf(p.id)); return { property_id: p.id, name: p.name, booked: !!db.one("SELECT 1 FROM inspections WHERE property_id = ? AND status = 'open' AND kind NOT IN ('in', 'out')", p.id), inspect_months: p.inspect_months, tenanted: !!t, since: lastVisit(p.id) ?? t?.start_date ?? null, not_met: all.filter(x => x.state === 'not').map(x => STANDARDS[x.standard].toLowerCase()), open: all.filter(x => x.state === 'unknown').length } }
  app.post<{ Params: { id: string } }>('/api/properties/:id/healthy', async req => {
    const u = manager(req), p = find(u, 'properties', req.params.id), b = parse(z.object({ standard: z.enum(keys(STANDARDS)), answers: z.record(z.string().max(40), z.union([z.string().max(2000), z.number().finite().min(0).max(1e5), z.boolean(), z.null()])), checked_on: z.string().refine(isDate, 'This is not a date') }), req.body)
    if (b.checked_on > today()) throw new Fault(400, 'The date is in the future.')
    // A new line each time: the older answers stay as evidence
    return db.tx(() => { const r = db.insert('healthy', { id: randomUUID(), property_id: p.id, ...b, user_id: u.id, created_at: now() }), x = check(b.standard as Standard, b.answers); log(u, p.id, 'checked', 'healthy homes', r.id, `${STANDARDS[b.standard as Standard]}: ${STATE_WORD[x.state]}`); return { id: r.id, ...x } })
  })
  /** A house from a few numbers: property, building, floors and rooms in one step. */
  app.post('/api/houses', async req => {
    const u = manager(req), b = parse(z.object({ property: property.partial().required({ name: true }), shape: z.object({ bedrooms: z.number().int().min(0).max(20), bathrooms: z.number().int().min(0).max(10), storeys: z.number().int().min(1).max(2), dining: z.boolean(), laundry: z.boolean(), garage: z.boolean(), toilet: z.boolean() }) }), req.body)
    return db.tx(() => {
      const p = addProperty(u, b.property), building = db.insert('buildings', { id: randomUUID(), property_id: p.id, name: 'House', year_built: b.property.year_built ?? null, created_at: now() }), floors = ['Ground floor', 'Upstairs'].slice(0, b.shape.storeys).map((name, level) => db.insert('floors', { id: randomUUID(), property_id: p.id, building_id: building.id, name, level, height: 2.7, created_at: now() }))
      for (const r of houseRooms(b.shape)) db.insert('rooms', { id: randomUUID(), property_id: p.id, floor_id: floors[r.level].id, name: r.name, kind: r.kind, created_at: now() }); return { id: p.id }
    })
  })

  // ---- Properties ----
  const LATEST = `SELECT e.room_id, e.item_id, e.grade, e.property_id, max(i.finished_at) AS graded_at FROM entries e JOIN inspections i ON i.id = e.inspection_id WHERE i.status = 'finished' AND e.grade IS NOT NULL`
  app.get('/api/portfolio', async req => portfolioOf(me(req)))
  const portfolioOf = (u: User) => {
    const properties = visible(u), live = properties.filter(p => !p.archived), ids = new Set(live.map(p => p.id)), mine = (sql: string) => db.all(sql).filter(r => ids.has(r.property_id))
    const grades = new Map(mine(`${LATEST} AND e.item_id IS NULL GROUP BY e.room_id`).map(g => [g.room_id, g]))
    const rooms = mine('SELECT id, property_id, name FROM rooms WHERE archived = 0').map(r => ({ ...r, grade: grades.get(r.id)?.grade ?? null, graded_at: grades.get(r.id)?.graded_at ?? null })) as unknown as AlertInput['rooms']
    const d = { rooms, jobs: mine('SELECT * FROM jobs'), problems: mine('SELECT * FROM problems'), schedules: mine('SELECT * FROM schedules'), certificates: mine('SELECT * FROM certificates'), inspections: mine('SELECT id, property_id, name, status, due_date, finished_at FROM inspections'), items: mine('SELECT id, property_id, name, warranty_until, expires, archived FROM items'), rentals: live.filter(isNzRental as (p: Row) => boolean).map(rentalOf) } as unknown as AlertInput
    const count = (a: { property_id: string }[]) => { const m = new Map<string, number>(); for (const r of a) m.set(r.property_id, (m.get(r.property_id) ?? 0) + 1); return m }
    const nr = count(rooms), np = count(d.problems.filter(p => p.status !== 'closed')), nj = count(d.jobs.filter(j => j.status === 'open' || j.status === 'doing'))
    return { today: today(), alerts: attention(d, today()), properties: properties.map(p => ({ ...p, tenant: showTenancy(u, tenancyOf(p.id))?.names ?? null, rooms: nr.get(p.id) ?? 0, problems: np.get(p.id) ?? 0, jobs: nj.get(p.id) ?? 0, grades: [1, 2, 3, 4, 5].map(g => rooms.filter(r => r.property_id === p.id && r.grade === g).length), last: (d.inspections as unknown as Row[]).filter(i => i.property_id === p.id && i.finished_at).map(i => i.finished_at).sort().at(-1) ?? null })) }
  }
  const property = z.object({ name, address: text(300), city: text(100), country: text(100), type: z.enum(keys(PROPERTY_TYPES)), size_m2: z.number().positive().max(1e8).nullable(), year_built: z.number().int().min(1000).max(2200).nullable(), owner: text(200), notes: text(5000), photo_id: link, owner_id: link, currency: z.string().regex(/^[A-Z]{3}$/, 'Use three letters, for example AED').nullable(), inspect_months: z.number().int().min(1).max(60).nullable(), archived: flag })
  const addProperty = (u: User, b: Row) => { if (b.photo_id) throw new Fault(400, 'Add the photo after the property is made.'); if (b.owner_id && !db.get('owners', b.owner_id)) throw new Fault(400, 'This owner is not there.'); const r = db.insert('properties', { id: randomUUID(), ...b, created_at: now() }); if (!u.every) db.insert('property_people', { property_id: r.id, user_id: u.id }); log(u, r.id, 'added', 'property', r.id, r.name); return r }
  app.post('/api/properties', async req => { const u = manager(req), b = parse(property.partial().required({ name: true }), req.body); return { id: db.tx(() => addProperty(u, b)).id } })
  app.patch<{ Params: { id: string } }>('/api/properties/:id', async req => {
    const u = manager(req), r = find(u, 'properties', req.params.id), b = parse(property.partial(), req.body)
    const photo = b.photo_id ? db.get('files', b.photo_id) : null; if (b.photo_id && !(photo && photo.property_id === r.id && photo.kind === 'photo')) throw new Fault(400, 'This photo belongs to another property.')
    if (b.owner_id && !db.get('owners', b.owner_id)) throw new Fault(400, 'This owner is not there.')
    if (b.currency) validCurrency(b.currency)
    if (b.currency !== undefined && (b.currency ?? settings().currency) !== currencyOf(r.id)) { if (db.one('SELECT 1 FROM items WHERE property_id = ? AND cost IS NOT NULL UNION SELECT 1 FROM jobs WHERE property_id = ? AND (cost IS NOT NULL OR estimate IS NOT NULL) UNION SELECT 1 FROM money WHERE property_id = ? UNION SELECT 1 FROM rents WHERE property_id = ? UNION SELECT 1 FROM schedules WHERE property_id = ? AND cost IS NOT NULL', r.id, r.id, r.id, r.id, r.id)) throw new Fault(409, 'There are already amounts for this property. They would be wrong in another currency.'); if (r.owner_id && db.one('SELECT count(*) n FROM properties WHERE owner_id = ?', r.owner_id)!.n > 1) throw new Fault(409, 'All houses of one owner need the same currency.') }
    db.tx(() => { db.update('properties', r.id, b); if (b.owner_id !== undefined && b.owner_id !== r.owner_id) ctx.req!.newOwner(r.id); log(u, r.id, 'changed', 'property', r.id, Object.keys(b).join(', ')) }); return { ok: true }
  })
  app.post('/api/properties/import', async req => {
    const u = manager(req), b = parse(z.object({ csv: z.string().max(5e6), save: z.boolean().default(false) }), req.body)
    let r; try { r = readProperties(b.csv, visible(u).map(p => p.name)) } catch (e) { throw new Fault(400, (e as Error).message) }
    const good = r.lines.filter(l => !l.faults.length)
    if (b.save) db.tx(() => { for (const l of good) addProperty(u, parse(property.partial().required({ name: true }), l.value)) })
    return { ...r, saved: b.save ? good.length : 0 }
  })
  /** Look first (save: false), then save only the good lines. The faults are found here again, so the screen cannot skip them. */
  app.post('/api/import', { bodyLimit: 20e6 }, async req => {
    const u = manager(req), b = parse(z.object({ kind: z.enum(Object.keys(LISTS) as [ListKind]), rows: z.array(z.array(z.union([z.string().max(10000), z.number(), z.boolean(), z.null()])).max(200)).min(1, 'There are no lines in this list').max(5000), cols: z.record(z.string(), z.number().int().min(-1).max(200)), first: z.number().int().default(2), property_id: id.nullable().default(null), save: z.boolean().default(false) }), req.body); if (b.kind === 'tenancies') cashier(req); if (b.property_id) find(u, 'properties', b.property_id)
    const lines = readLines(b.kind, b.rows, b.cols, b.first, settings().currency), homes = visible(u).filter(p => !p.archived), roomsOf = new Map<string, Row[]>(), seen = new Set<string>(), home = (v: unknown) => homes.filter(p => same(p.name, v) || same(p.address, v))
    for (const l of lines) {
      const v = l.value; if (b.kind === 'properties') { if (homes.some(p => same(p.name, v.name)) || seen.has(String(v.name).toLowerCase())) l.faults.push('This name is already there'); seen.add(String(v.name).toLowerCase()); continue }
      const hit = v.property ? home(v.property) : [], p = v.property ? hit.length === 1 ? hit[0] : null : b.property_id ? homes.find(x => x.id === b.property_id)! : null; if (!p) { l.faults.push(!v.property ? 'Property is empty' : hit.length ? `"${v.property}" is there more than one time` : `The property "${v.property}" is not there`); continue } v.property_id = p.id
      if (b.kind === 'items') { if (v.room) { if (!roomsOf.has(p.id)) roomsOf.set(p.id, db.all('SELECT id, name, floor_id FROM rooms WHERE property_id = ? AND archived = 0', p.id)); const r = roomsOf.get(p.id)!.filter(x => same(x.name, v.room)); if (r.length === 1) v.room_id = r[0].id; else l.notes.push(r.length ? `There is more than one "${v.room}": the item goes to the whole property` : `The room "${v.room}" is not there: the item goes to the whole property`) } if (!u.money) v.cost = null; const k = `${p.id} ${v.room_id ?? ''} ${v.name} ${v.serial ?? ''}`.toLowerCase(); if (seen.has(k) || db.one('SELECT 1 FROM items WHERE property_id = ? AND ifnull(room_id, ?) = ? AND name = ? COLLATE NOCASE AND serial = ? AND archived = 0', p.id, '', v.room_id ?? '', v.name, v.serial ?? '')) l.notes.push('The same item is already there'); seen.add(k) }
      if (b.kind === 'tenancies') { if (isBoarding(p as never)) l.faults.push(NO_BOARDING); if (v.email && !z.email().safeParse(v.email).success) l.faults.push(`Email: "${v.email}" is not an address`); if (v.end_date && v.start_date && v.end_date < v.start_date) l.faults.push('The end is before the start'); if (v.rent_from && v.start_date && v.rent_from < v.start_date) l.faults.push('The rent is counted from before the start'); if (v.start_date && (seen.has(p.id) || db.one("SELECT 1 FROM tenancies WHERE property_id = ? AND ifnull(end_date, '9') >= ?", p.id, v.start_date))) l.faults.push('This property already has a tenancy at that time'); if (!l.faults.length) seen.add(p.id) }
    }
    const good = lines.filter(l => !l.faults.length); if (b.save) db.tx(() => {
      for (const l of good) { const { property: _p, room: _r, ...v } = l.value, set = Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null))
        if (b.kind === 'properties') addProperty(u, set); else if (b.kind === 'items') { place(set); db.insert('items', { id: randomUUID(), ...set, created_at: now() }) } else { const { rent, ...t } = set as Row, r = db.insert('tenancies', { id: randomUUID(), ...t, created_at: now() }); if (rent) db.insert('rents', { id: randomUUID(), tenancy_id: r.id, property_id: r.property_id, amount: rent, from_date: t.rent_from ?? t.start_date, created_at: now() }) } }
      log(u, b.property_id, 'imported', b.kind, 'import', `${good.length}`)
    }); return { lines: lines.slice(0, 2000), total: lines.length, good: good.length, saved: b.save ? good.length : 0 }
  })
  app.get<{ Params: { id: string } }>('/api/properties/:id', async req => {
    const u = me(req), p = find(u, 'properties', req.params.id), of = (t: string, order = 'created_at') => db.all(`SELECT * FROM ${t} WHERE property_id = ? ORDER BY ${order}`, p.id).map(open)
    return {
      property: p, today: today(), buildings: of('buildings'), floors: of('floors', 'level'), rooms: of('rooms', 'name COLLATE NOCASE'), items: of('items', 'name COLLATE NOCASE'), problems: of('problems', 'created_at DESC'), jobs: of('jobs', 'created_at DESC'), schedules: of('schedules', 'next_due'), certificates: of('certificates', 'expires'), files: of('files', 'created_at DESC').filter(f => maySee(u, f)), tenancies: of('tenancies', 'start_date DESC').map(t => showTenancy(u, t)), rents: of('rents', 'from_date'), healthy: of('healthy', 'created_at DESC, rowid DESC'), rental: isNzRental(p as never) ? { ...rentalOf(p), last_visit: lastVisit(p.id) } : null,
      inspections: db.all("SELECT id, property_id, name, kind, status, assigned_to, due_date, finished_at, created_at FROM inspections WHERE property_id = ? ORDER BY ifnull(finished_at, '9') DESC, created_at DESC", p.id),
      grades: db.all("SELECT e.id, e.room_id, e.item_id, e.grade, e.note, e.inspection_id, i.name AS inspection, i.finished_at FROM entries e JOIN inspections i ON i.id = e.inspection_id WHERE e.property_id = ? AND i.status = 'finished' AND (e.grade IS NOT NULL OR e.note <> '') ORDER BY i.finished_at DESC", p.id),
    }
  })
  app.get<{ Params: { id: string } }>('/api/properties/:id/log', async req => { const u = manager(req); find(u, 'properties', req.params.id); return db.all('SELECT l.*, u.name AS person FROM log l LEFT JOIN users u ON u.id = l.user_id WHERE l.property_id = ? ORDER BY l.id DESC LIMIT 300', req.params.id).map(l => u.money || PLAIN.has(l.thing) ? l : { ...l, details: '' }) })
  /** Lines of the log without amounts in them. */
  const PLAIN = new Set(['property', 'building', 'floor', 'room', 'item', 'inspection', 'problem', 'photo', 'plan', 'model', 'certificate', 'letting', 'healthy homes'])

  // ---- Buildings, floors, rooms, items, repeating work, jobs, certificates ----
  for (const table of Object.keys(THINGS) as Thing[]) {
    const { word, shape, need } = THINGS[table], all = z.object(shape as Record<string, z.ZodType>), make = all.partial().required(Object.fromEntries(need.map(k => [k, true])) as never), edit = all.omit({ property_id: true, ...(table === 'jobs' ? { problem_id: true } : {}) } as never).partial()
    app.post(`/api/${table}`, async req => {
      const u = manager(req), b = parse(make, req.body) as Row; find(u, 'properties', b.property_id); sameProperty(b.property_id, b)
      if (table === 'schedules') b.next_due = b.first_due
      if (table === 'tenancies' && isBoarding(db.get('properties', b.property_id) as never)) throw new Fault(409, NO_BOARDING)
      if (table === 'items') place(b)
      if (table === 'jobs') { if (b.status && b.status !== 'open') throw new Fault(400, 'A new job starts as "to do".'); b.created_by = u.id }
      if (!u.money) for (const k of MONEY) delete b[k]
      return db.tx(() => {
        if (table === 'jobs' && b.problem_id) { const p = db.get('problems', b.problem_id)!; if (p.status !== 'open') throw new Fault(409, 'This problem already has a job, or it is closed.'); b.room_id ??= p.room_id; b.item_id ??= p.item_id; db.update('problems', p.id, { status: 'job' }) }
        const r = db.insert(table, { id: randomUUID(), ...b, created_at: now() }); log(u, b.property_id, 'added', word, r.id, r.name ?? r.title ?? ''); return { id: r.id }
      })
    })
    app.patch<{ Params: { id: string } }>(`/api/${table}/:id`, async req => {
      const u = table === 'jobs' ? me(req) : manager(req), r = find(u, table, req.params.id), b = parse(edit, req.body) as Row
      if (!u.money) for (const k of MONEY) delete b[k]
      if (table === 'jobs') jobRules(u, r, b)
      if (table === 'items') place(b, r)
      sameProperty(r.property_id, b)
      if (table === 'schedules' && ['first_due', 'every', 'unit', 'count_from'].some(k => k in b)) { const s = { ...r, ...b } as unknown as Repeat, last = db.one("SELECT max(done_date) d FROM jobs WHERE schedule_id = ? AND status = 'done'", r.id)?.d; b.next_due = last && last >= s.first_due ? nextDue({ ...s, next_due: s.first_due }, last) : s.first_due }
      db.tx(() => {
        const q = table === 'jobs' && 'contractor_id' in b ? ctx.req!.chosen(r) : null; if (q && q.contractor_id !== b.contractor_id) db.update('quotes', q.id, { state: 'declined' })
        db.update(table, r.id, b); log(u, r.property_id, b.archived ? 'removed' : 'changed', word, r.id, `${r.name ?? r.title ?? 'Tenancy'}: ${Object.keys(b).join(', ')}`)
        if (table === 'jobs' && b.status && b.status !== r.status && r.problem_id) db.update('problems', r.problem_id, b.status === 'cancelled' ? { status: 'open', closed_at: null } : { status: 'job', closed_at: null })
      }); return { ok: true }
    })
    app.delete<{ Params: { id: string } }>(`/api/${table}/:id`, async req => {
      const u = manager(req), r = find(u, table, req.params.id)
      if (table === 'jobs') throw new Fault(409, 'A job stays in the record. Cancel it instead.')
      if (table === 'tenancies' && (!r.end_date || keepUntil(r.end_date) > today())) throw new Fault(409, 'In New Zealand the records of a tenancy stay for 12 months after its end. Set the end date first.')
      return db.tx(() => {
        if (table === 'rooms' || table === 'items') {
          const k = table === 'rooms' ? 'room_id' : 'item_id', used = ['entries', 'problems', 'jobs', 'schedules', ...(table === 'rooms' ? ['items'] : ['certificates'])].some(t => db.one(`SELECT 1 FROM ${t} WHERE ${k} = ?`, r.id)) || db.one('SELECT 1 FROM files WHERE owner_id = ?', r.id) || (table === 'rooms' && db.one('SELECT 1 FROM inspections WHERE property_id = ? AND instr(rooms, ?)', r.property_id, r.id))
          log(u, r.property_id, 'removed', word, r.id, r.name)
          if (used) { db.update(table, r.id, { archived: 1 }); return { ok: true, kept: true } }
        } else log(u, r.property_id, 'removed', word, r.id, r.name ?? r.title ?? '')
        try { db.run(`DELETE FROM ${table} WHERE id = ?`, r.id); if (table === 'tenancies') ctx.stopParts!('tenant', r.id) } catch { throw new Fault(409, `This ${word} still has something in it, or a record. Empty it first.`) }
        return { ok: true }
      })
    })
  }
  /** An item in a room is also on the floor and in the building of that room. */
  function place(b: Row, old: Row = {}) {
    if (b.room_id) b.floor_id = db.get('rooms', b.room_id)?.floor_id ?? null
    else if (b.room_id === null && !('floor_id' in b)) b.floor_id = old.floor_id ?? null
    if (b.floor_id) b.building_id = db.get('floors', b.floor_id)?.building_id ?? null
  }
  function jobRules(u: User, r: Row, b: Row) {
    if ('estimate' in b && b.estimate !== r.estimate && r.approval) Object.assign(b, { approval: '', approval_at: null }) // the owner said yes to another amount
    if (u.role !== 'manager') { if (r.assigned_to !== u.id) throw new Fault(403, 'This job is not given to you.'); if (Object.keys(b).some(k => k !== 'status') || !['open', 'doing'].includes(b.status) || !['open', 'doing'].includes(r.status)) throw new Fault(403, 'Only a manager can change this.') }
    if (u.role !== 'manager' && ctx.req!.blocked(r)) throw new Fault(409, 'Please wait: the owner has not said yes yet.')
    if (b.status === 'done' && r.status !== 'done') throw new Fault(400, 'Use "Mark as done", so that the date is saved.')
    if (b.status && b.status !== 'done' && r.status === 'done') Object.assign(b, { done_date: null, finished_at: null, fixed: '', visit_at: null })
    // Another person does it: the one before loses the job, and the new one starts from the beginning
    if ('assigned_to' in b && b.assigned_to !== r.assigned_to) Object.assign(b, { accepted_at: ctx.req!.chosen(r) ? r.accepted_at : null, ...(ctx.req!.chosen(r) ? {} : { visit_at: null, finished_at: null, fixed: '' }) })
    const q = ctx.req!.chosen(r); if ('contractor_id' in b && q && b.contractor_id !== q.contractor_id) Object.assign(b, { accepted_at: null, visit_at: null, finished_at: null, fixed: '' })
    if (r.status === 'cancelled' && b.status && b.status !== 'cancelled' && r.problem_id && db.get('problems', r.problem_id)!.status !== 'open') throw new Fault(409, 'The problem already has another job.')
  }
  app.post<{ Params: { id: string } }>('/api/jobs/:id/done', async req => {
    const u = me(req), r = find(u, 'jobs', req.params.id), b = parse(z.object({ done_date: z.string().refine(isDate, 'This is not a date'), done_note: text(5000).default(''), cost: cost.optional() }), req.body)
    if (u.role !== 'manager') { if (r.assigned_to !== u.id) throw new Fault(403, 'This job is not given to you.'); if (ctx.req!.blocked(r)) throw new Fault(409, 'Please wait: the owner has not said yes yet.') }
    if (!u.money) delete b.cost
    if (r.status === 'done') return { ok: true, already: true }
    if (r.status === 'cancelled') throw new Fault(409, 'This job is cancelled.')
    if (b.done_date > today()) throw new Fault(400, 'The date is in the future.')
    return db.tx(() => {
      db.update('jobs', r.id, { ...b, status: 'done' }); if (r.problem_id) db.update('problems', r.problem_id, { status: 'closed', closed_at: now() })
      let next: string | undefined
      if (r.schedule_id) { const s = db.get('schedules', r.schedule_id)!; next = nextDue(s as unknown as Repeat, b.done_date); db.update('schedules', s.id, { next_due: next }) }
      log(u, r.property_id, 'finished', 'job', r.id, r.title); return { ok: true, next }
    })
  })
  app.post<{ Params: { id: string } }>('/api/schedules/:id/job', async req => {
    const u = manager(req), s = find(u, 'schedules', req.params.id), there = db.one("SELECT id FROM jobs WHERE schedule_id = ? AND status IN ('open','doing')", s.id)
    if (there) return { id: there.id }
    return db.tx(() => { const r = db.insert('jobs', { id: randomUUID(), property_id: s.property_id, room_id: s.room_id, item_id: s.item_id, schedule_id: s.id, title: s.title, details: s.details, contractor_id: s.contractor_id, due_date: s.next_due, estimate: s.cost, created_by: u.id, created_at: now() }); log(u, s.property_id, 'added', 'job', r.id, s.title); return { id: r.id } })
  })
  /** A tower has many floors that are the same. Room 101 on level 1 becomes 201 on level 2. */
  app.post<{ Params: { id: string } }>('/api/floors/:id/copy', async req => {
    const u = manager(req), f = find(u, 'floors', req.params.id), b = parse(z.object({ count: z.number().int().min(1).max(100), items: z.boolean().default(false) }), req.body)
    return db.tx(() => {
      const rooms = db.all('SELECT * FROM rooms WHERE floor_id = ? AND archived = 0', f.id), items = b.items ? db.all('SELECT * FROM items WHERE floor_id = ? AND archived = 0', f.id) : [], made: string[] = []
      for (let i = 1; i <= b.count; i++) {
        const level = f.level + i, floor = db.insert('floors', { ...f, id: randomUUID(), level, name: `Level ${level}`, created_at: now() }), map = new Map<string, string>(), renumber = (s: string) => s.replace(/\b(\d{1,3})(\d{2})\b/, (all, a, z) => Number(a) === f.level ? `${level}${z}` : all)
        for (const r of rooms) { const n = randomUUID(); map.set(r.id, n); db.insert('rooms', { ...r, id: n, floor_id: floor.id, parts: '{}', name: renumber(r.name), created_at: now() }) }
        for (const r of items) db.insert('items', { ...r, id: randomUUID(), floor_id: floor.id, room_id: r.room_id && (map.get(r.room_id) ?? null), name: renumber(r.name), serial: '', created_at: now() })
        made.push(floor.id)
      }
      log(u, f.property_id, 'copied', 'floor', f.id, `${f.name}, ${b.count} times`); return { ids: made }
    })
  })

  // ---- Problems. The phone makes the id, so sending it again does no harm ----
  app.put<{ Params: { id: string } }>('/api/problems/:id', async req => {
    const u = me(req), key = parse(id, req.params.id), b = parse(z.object({ property_id: id, room_id: link.default(null), item_id: link.default(null), inspection_id: link.default(null), title: name, note: text(5000).default(''), action: z.enum(keys(ACTIONS)), x: xy.optional(), y: xy.optional() }), req.body)
    find(u, 'properties', b.property_id); sameProperty(b.property_id, b)
    const old = db.get('problems', key); if (!old && db.get('jobs', key)) throw new Fault(409, 'This number is already used.')
    if (old && (old.property_id !== b.property_id)) throw new Fault(404, 'Not found.')
    if (old && u.role !== 'manager' && old.created_by !== u.id) throw new Fault(403, 'Somebody else reported this problem.')
    if (old && old.status !== 'open') return { id: key, status: old.status }
    if (b.inspection_id) { const i = find(u, 'inspections', b.inspection_id); if (i.property_id !== b.property_id) throw new Fault(400, 'The inspection belongs to another property.'); if (i.status !== 'open') throw new Fault(409, 'This inspection is already finished. A manager can open it again.') }
    if (old?.inspection_id && db.get('inspections', old.inspection_id)?.status === 'finished' && u.role !== 'manager') throw new Fault(409, 'This inspection is already finished.')
    db.tx(() => { if (old) db.update('problems', key, { title: b.title, note: b.note, action: b.action, room_id: b.room_id, item_id: b.item_id, ...(b.x !== undefined ? { x: b.x, y: b.y ?? null } : {}) }); else db.insert('problems', { id: key, ...b, created_by: u.id, created_at: now() }); log(u, b.property_id, old ? 'changed' : 'reported', 'problem', key, b.title) })
    return { id: key }
  })
  app.post<{ Params: { id: string } }>('/api/problems/:id/close', async req => {
    const u = manager(req), p = find(u, 'problems', req.params.id), b = parse(z.object({ open: z.boolean().default(false) }), req.body)
    if (p.status === 'job') throw new Fault(409, 'This problem has a job. Finish or cancel the job.')
    db.tx(() => { db.update('problems', p.id, b.open ? { status: 'open', closed_at: null } : { status: 'closed', closed_at: now() }); log(u, p.property_id, b.open ? 'opened' : 'closed', 'problem', p.id, p.title) }); return { ok: true }
  })
  app.delete<{ Params: { id: string } }>('/api/problems/:id', async req => {
    const u = me(req), p = find(u, 'problems', req.params.id), i = p.inspection_id && db.get('inspections', p.inspection_id)
    if (p.status !== 'open' || !i || i.status !== 'open' || (u.role !== 'manager' && p.created_by !== u.id)) throw new Fault(409, 'This problem stays in the record. A manager can close it.')
    const files = db.all("SELECT * FROM files WHERE owner_type = 'problem' AND owner_id = ?", p.id)
    db.tx(() => { for (const f of files) db.run('DELETE FROM files WHERE id = ?', f.id); if (db.one('SELECT 1 FROM jobs WHERE problem_id = ?', p.id)) throw new Fault(409, 'This problem stays in the record. A manager can close it.'); db.run('DELETE FROM problems WHERE id = ?', p.id); log(u, p.property_id, 'removed', 'problem', p.id, p.title) })
    for (const f of files) await store.remove(f.id, f.ext)
    return { ok: true }
  })

  // ---- Inspections ----
  app.get('/api/inspections', async req => { const u = me(req), ok = new Map(visible(u).map(p => [p.id, p.name])); return db.all("SELECT i.id, i.property_id, i.name, i.kind, i.status, i.assigned_to, i.due_date, i.finished_at, i.created_at, json_array_length(i.rooms) AS total, (SELECT count(*) FROM entries e WHERE e.inspection_id = i.id AND e.item_id IS NULL AND (e.grade IS NOT NULL OR e.not_seen = 1)) AS done, u.name AS person FROM inspections i LEFT JOIN users u ON u.id = i.assigned_to ORDER BY i.status DESC, ifnull(i.due_date, '9'), i.finished_at DESC").filter(i => ok.has(i.property_id)).map(i => ({ ...i, property: ok.get(i.property_id) })) })
  app.post('/api/inspections', async req => {
    const u = me(req), b = parse(z.object({ id: id.optional(), property_id: id, name, kind: z.enum(keys(INSPECTION_KINDS)).default('routine'), template_id: link.default(null), rooms: z.array(id).min(1, 'Choose one room or more').max(5000), assigned_to: link.default(null), due_date: date.default(null), visit_at: time.default(null), notice_at: time.default(null) }), req.body)
    find(u, 'properties', b.property_id); if (u.role !== 'manager') b.assigned_to = u.id; if (b.assigned_to) canWork(b.assigned_to, b.property_id)
    const mine = new Set(db.all('SELECT id FROM rooms WHERE property_id = ? AND archived = 0', b.property_id).map(r => r.id)); if (b.rooms.some(r => !mine.has(r))) throw new Fault(400, 'A room is not in this property.')
    if (b.id) { const there = db.get('inspections', b.id); if (there) { if (there.property_id !== b.property_id) throw new Fault(409, 'This number is already used.'); return { id: there.id } } } // sent two times
    const t = b.template_id && db.get('templates', b.template_id); if (b.template_id && !t) throw new Fault(400, 'This template is not there.')
    const { template_id: _, id: given, ...rest } = b
    return db.tx(() => { const r = db.insert('inspections', { id: given ?? randomUUID(), ...rest, rooms: [...new Set(b.rooms)], template: t ? JSON.parse(t.body) : [], created_at: now() }); log(u, b.property_id, 'added', 'inspection', r.id, r.name); return { id: r.id } })
  })
  /** The grade before this inspection, for each room and item. */
  const start = (i: Row) => i.kind === 'out' ? db.one("SELECT id, name, finished_at FROM inspections WHERE property_id = ? AND kind = 'in' AND status = 'finished' AND id <> ? AND finished_at < ? ORDER BY finished_at DESC", i.property_id, i.id, i.finished_at ?? '9999') : undefined
  /** At the end of a tenancy, the start of it is what counts, not the last routine visit. */
  const before = (i: Row) => start(i) ? db.all('SELECT room_id, item_id, grade, property_id, ? AS graded_at FROM entries WHERE inspection_id = ? AND grade IS NOT NULL', start(i)!.finished_at, start(i)!.id) : db.all(`${LATEST} AND e.property_id = ? AND i.id <> ? AND i.finished_at < ? GROUP BY e.room_id, e.item_id`, i.property_id, i.id, i.finished_at ?? '9999')
  /** All that a phone needs to work without signal. */
  const pack = (i: Row) => {
    const all = (sql: string) => db.all(sql, i.id).map(open), rooms = new Set(i.rooms as string[])
    return {
      // The photos of the inspection before this one, so that the new photo shows the same place
      last_photos: db.all("SELECT f.id, f.owner_id, i.finished_at AS at FROM files f JOIN inspections i ON i.id = substr(f.owner_id, 1, 36) WHERE f.owner_type = 'entry' AND f.property_id = ? AND i.status = 'finished' AND i.id <> ? AND i.finished_at < ? ORDER BY i.finished_at DESC", i.property_id, i.id, i.finished_at ?? '9999').filter((f, _, all) => { const [, r, x] = f.owner_id.split('.'); return !x && rooms.has(r) && f.at === all.find(y => y.owner_id.split('.')[1] === r && !y.owner_id.split('.')[2])!.at }).map(f => ({ id: f.id, room_id: f.owner_id.split('.')[1], at: f.at })),
      inspection: i, today: today(), start: start(i) ?? null, tenancy: tenancyOf(i.property_id) ?? (i.kind === 'out' ? db.one('SELECT * FROM tenancies WHERE property_id = ? AND start_date <= ? ORDER BY start_date DESC', i.property_id, today()) : null) ?? null, last_visit: lastVisit(i.property_id, i.id), rental: isNzRental(db.get('properties', i.property_id) as never), property: db.get('properties', i.property_id), buildings: db.all('SELECT * FROM buildings WHERE property_id = ?', i.property_id), floors: db.all('SELECT * FROM floors WHERE property_id = ? ORDER BY level', i.property_id),
      rooms: db.all('SELECT * FROM rooms WHERE property_id = ?', i.property_id).map(open).filter(r => rooms.has(r.id)), items: db.all('SELECT * FROM items WHERE property_id = ? AND archived = 0', i.property_id).filter(x => rooms.has(x.room_id)),
      entries: all('SELECT * FROM entries WHERE inspection_id = ?'), problems: all('SELECT * FROM problems WHERE inspection_id = ? ORDER BY created_at'), before: before(i),
      known: db.all("SELECT * FROM problems WHERE property_id = ? AND status <> 'closed' AND ifnull(inspection_id, '') <> ?", i.property_id, i.id).filter(p => rooms.has(p.room_id)),
      files: db.all("SELECT * FROM files WHERE (owner_type = 'entry' AND substr(owner_id, 1, 36) = ?) OR (owner_type = 'problem' AND owner_id IN (SELECT id FROM problems WHERE inspection_id = ?)) ORDER BY created_at", i.id, i.id),
    }
  }
  const inspection = (u: User, key: string) => open(find(u, 'inspections', key))
  app.get<{ Params: { id: string } }>('/api/inspections/:id', async req => { const u = me(req), i = inspection(u, req.params.id), p = pack(i), r = i.report as Row | null; return { ...p, tenancy: showTenancy(u, p.tenancy), inspection: r && !mayReach(u, i.property_id) ? { ...i, report: { ...r, tenant: '' } } : i } })
  const mayInspect = (u: User, i: Row) => { if (u.role !== 'manager' && i.assigned_to && i.assigned_to !== u.id) throw new Fault(403, 'This inspection is given to somebody else.'); if (i.status !== 'open') throw new Fault(409, 'This inspection is already finished. A manager can open it again.') }
  app.put<{ Params: { id: string } }>('/api/inspections/:id/entry', async req => {
    const u = me(req), i = inspection(u, req.params.id), b = parse(z.object({ room_id: id, item_id: link.default(null), grade: z.number().int().min(1).max(5).nullable(), not_seen: flag.default(0), checks: z.record(z.string().max(200), z.enum(['ok', 'problem', 'na'])).default({}), note: text(5000).default(''), changed_at: z.iso.datetime() }), req.body)
    mayInspect(u, i); if (!i.rooms.includes(b.room_id)) throw new Fault(400, 'This room is not in the inspection.')
    if (b.item_id && db.get('items', b.item_id)?.room_id !== b.room_id) throw new Fault(400, 'This item is not in the room.')
    if (b.not_seen) b.grade = null
    // A phone with a wrong clock must not win for ever
    const changed_at = b.changed_at > now() ? now() : new Date(b.changed_at).toISOString(), key = entryKey(i.id, b.room_id, b.item_id), old = db.get('entries', key), row = { ...b, changed_at, user_id: u.id }
    if (old && old.changed_at > changed_at) return { entry: open(old), older: true }
    if (old) db.update('entries', key, row); else db.insert('entries', { id: key, inspection_id: i.id, property_id: i.property_id, ...row })
    return { entry: open(db.get('entries', key)!) }
  })
  app.patch<{ Params: { id: string } }>('/api/inspections/:id', async req => {
    const u = me(req), i = inspection(u, req.params.id), b = parse(z.object({ name, assigned_to: link, due_date: date, visit_at: time, notice_at: time }).partial(), req.body); if (u.role !== 'manager' && (i.assigned_to !== u.id || Object.keys(b).some(k => k !== 'visit_at' && k !== 'notice_at'))) throw new Fault(403, 'Only a manager can change this.'); if (i.status !== 'open') throw new Fault(409, 'This inspection is already finished.')
    if (b.assigned_to) canWork(b.assigned_to, i.property_id); db.update('inspections', i.id, b); log(u, i.property_id, 'changed', 'inspection', i.id, i.name); return { ok: true }
  })
  app.delete<{ Params: { id: string } }>('/api/inspections/:id', async req => {
    const u = manager(req), i = inspection(u, req.params.id)
    if (i.status === 'finished' || db.one('SELECT 1 FROM entries WHERE inspection_id = ? UNION SELECT 1 FROM problems WHERE inspection_id = ?', i.id, i.id) || db.one("SELECT 1 FROM files WHERE owner_type = 'entry' AND substr(owner_id, 1, 36) = ?", i.id)) throw new Fault(409, 'Somebody already worked on this inspection. It stays in the record.')
    db.tx(() => { db.run('DELETE FROM inspections WHERE id = ?', i.id); log(u, i.property_id, 'removed', 'inspection', i.id, i.name) }); return { ok: true }
  })
  app.post<{ Params: { id: string } }>('/api/inspections/:id/finish', async req => {
    const u = me(req), i = inspection(u, req.params.id), b = parse(z.object({ summary: text(5000).default(''), meter: text(200).default('') }), req.body); mayInspect(u, i)
    return db.tx(() => {
      const p = pack(i), seen = p.entries.filter(e => !e.item_id && (e.grade || e.not_seen)); if (!seen.length) throw new Fault(409, 'Grade one room or more first.')
      const finished_at = now(), was = (r: string, x: string | null) => { const g = p.before.find(g => g.room_id === r && g.item_id === x); return g ? { grade: g.grade, at: g.graded_at } : null }
      const fl = new Map(p.floors.map(f => [f.id, f])), bl = new Map(p.buildings.map(x => [x.id, x])), photos = (type: string, key: string) => p.files.filter(f => f.owner_type === type && f.owner_id === key).map(f => ({ id: f.id, caption: f.caption }))
      const line = (r: Row, x: Row | null) => { const e = p.entries.find(e => e.room_id === r.id && e.item_id === (x?.id ?? null)); return { room_id: r.id, item_id: x?.id ?? null, name: x?.name ?? r.name, grade: e?.grade ?? null, not_seen: !!e?.not_seen, note: e?.note ?? '', checks: e?.checks ?? {}, before: was(r.id, x?.id ?? null), photos: photos('entry', entryKey(i.id, r.id, x?.id)) } }
      // A copy of everything as it is now. Later a room can get another name; this report does not change.
      const report = { property: { name: p.property!.name, address: [p.property!.address === p.property!.name ? '' : p.property!.address, p.property!.city, p.property!.country].filter(Boolean).join(', ') }, organisation: settings().organisation, person: u.name, finished_at, summary: b.summary, kind: i.kind, meter: b.meter, tenant: p.tenancy?.names ?? '', visit_at: i.visit_at, compared: p.start ? { name: p.start.name, at: p.start.finished_at } : null,
        rooms: p.rooms.map(r => ({ r, f: fl.get(r.floor_id)! })).sort((a, z) => (bl.get(a.f.building_id)!.name).localeCompare(bl.get(z.f.building_id)!.name) || a.f.level - z.f.level || a.r.name.localeCompare(z.r.name, 'en', { numeric: true })).map(({ r, f }) => ({ ...line(r, null), floor: f.name, building: bl.get(f.building_id)!.name, items: p.items.filter(x => x.room_id === r.id).map(x => line(r, x)).filter(x => x.grade || x.not_seen || x.note || x.photos.length) })),
        problems: p.problems.map(x => ({ id: x.id, title: x.title, note: x.note, action: x.action, room: p.rooms.find(r => r.id === x.room_id)?.name ?? '', item: p.items.find(y => y.id === x.item_id)?.name ?? '', photos: photos('problem', x.id) })) }
      db.update('inspections', i.id, { status: 'finished', finished_at, finished_by: u.id, summary: b.summary, meter: b.meter, report }); log(u, i.property_id, 'finished', 'inspection', i.id, i.name); return { ok: true }
    })
  })
  app.post<{ Params: { id: string } }>('/api/inspections/:id/reopen', async req => { const u = manager(req), i = inspection(u, req.params.id); if (i.status === 'open') return { ok: true }; db.tx(() => { db.update('inspections', i.id, { status: 'open', finished_at: null, finished_by: null, report: null }); log(u, i.property_id, 'opened again', 'inspection', i.id, i.name) }); return { ok: true } })

  // ---- Jobs of all properties, and looking ahead ----
  app.get('/api/maintenance', async req => { const u = me(req), boss = u.role === 'manager', ok = new Map(visible(u).filter(p => !p.archived).map(p => [p.id, p.name])), of = (sql: string) => db.all(sql).filter(r => ok.has(r.property_id)).map(r => ({ ...r, property: ok.get(r.property_id) }))
    return { today: today(), jobs: of("SELECT j.*, u.name AS person, c.name AS contractor FROM jobs j LEFT JOIN users u ON u.id = j.assigned_to LEFT JOIN contractors c ON c.id = j.contractor_id ORDER BY ifnull(j.due_date, '9')").map(j => boss && ['open', 'doing'].includes((j as Row).status) ? { ...j, stage: ctx.req!.stageOfJob(j) } : j), problems: of("SELECT * FROM problems WHERE status = 'open' ORDER BY created_at DESC"), schedules: of('SELECT * FROM schedules WHERE active = 1 ORDER BY next_due'), certificates: of("SELECT * FROM certificates ORDER BY ifnull(expires, '9')") } })
  app.get<{ Params: { id: string } }>('/api/jobs/:id', async req => { const u = me(req), j = find(u, 'jobs', req.params.id); return { today: today(), job: j, property: db.get('properties', j.property_id), room: j.room_id && open(db.get('rooms', j.room_id)!), item: j.item_id && db.get('items', j.item_id), problem: j.problem_id && db.get('problems', j.problem_id), schedule: j.schedule_id && db.get('schedules', j.schedule_id), files: db.all("SELECT * FROM files WHERE (owner_type = 'job' AND owner_id = ?) OR (owner_type = 'problem' AND owner_id = ?) OR (kind = 'photo' AND owner_type = 'quote' AND owner_id IN (SELECT id FROM quotes WHERE job_id = ? AND state = 'chosen')) ORDER BY created_at", j.id, j.problem_id ?? '', j.id) } })
  app.get('/api/ahead', async req => { const u = cashier(req); const g = new Map(db.all(`${LATEST} AND e.item_id IS NOT NULL GROUP BY e.item_id`).map(r => [r.item_id, r])), zone = db.setting('zone')
    return { today: today(), items: db.all('SELECT i.id, i.property_id, i.room_id, i.name, i.kind, i.install_date, i.life_years, i.cost, i.quantity, p.name AS property, p.currency FROM items i JOIN properties p ON p.id = i.property_id WHERE i.archived = 0 AND p.archived = 0').filter(i => sees(u, i.property_id)).map(i => { const x = g.get(i.id); return { ...i, currency: i.currency || settings().currency, grade: x?.grade ?? null, graded_on: x ? todayIn(zone, new Date(x.graded_at)) : null } }) } })

  const ctx: Ctx = { app, person: person_, db, store, me, manager, admin, cashier, mail, currencyOf, find, parse, log, today, now, settings, visible, tenancyOf, canWork, sees }
  ctx.more = u => portfolioOf(u).alerts; office(ctx); requests(ctx); more(ctx); folder(ctx); portal(ctx); messages(ctx, box)

  // ---- Files ----
  /** Agreements of tenants, and papers with prices, are only for people who may see amounts. */
  const maySee = (u: User, f: Row) => !!u.money || !(f.owner_type === 'tenancy' || (f.owner_type === 'quote' && f.kind !== 'photo')), findFile = (u: User, key: string) => { const f = find(u, 'files', key); if (!maySee(u, f)) throw new Fault(404, 'Not found.'); return f }
  const ownerOf = (u: User, type: string, key: string, property: string, kind: Kind) => {
    const boss = u.role === 'manager'
    if (type === 'entry') { const [i, r, x] = key.split('.'), row = inspection(u, i ?? ''); mayInspect(u, row); if (kind !== 'photo' || !row.rooms.includes(r) || (x && db.get('items', x)?.room_id !== r)) throw new Fault(400, 'This place is not in the inspection.'); return row.property_id }
    if (type === 'healthy') { const [p, s] = key.split('.'); if (!boss) throw new Fault(403, 'Only a manager can add this.'); if (!(s in STANDARDS)) throw new Fault(400, 'This standard is not known.'); return find(u, 'properties', p).id }
    const table = ({ property: 'properties', building: 'buildings', floor: 'floors', room: 'rooms', item: 'items', problem: 'problems', job: 'jobs', certificate: 'certificates', tenancy: 'tenancies', quote: 'quotes' } as Record<string, string>)[type]; if (!table) throw new Fault(400, 'This place for a file is not known.')
    const row = find(u, table, key)
    if (type === 'problem' && row.inspection_id && db.get('inspections', row.inspection_id)?.status === 'finished' && !boss) throw new Fault(409, 'This inspection is already finished.')
    if (!boss && !(kind === 'photo' && (type === 'problem' || (type === 'job' && row.assigned_to === u.id)))) throw new Fault(403, 'Only a manager can add this.')
    void property; return table === 'properties' ? row.id : row.property_id
  }
  app.post('/api/files', async req => {
    const u = me(req), q = parse(z.object({ id: id.optional(), owner_type: text(20), owner_id: text(120), kind: z.enum(['photo', 'document', 'plan', 'model']), name: text(200).default('file'), caption: text(500).default(''), phase: z.enum(['', 'before', 'after']).default('') }), req.query), key = q.id ?? randomUUID()
    const there = db.get('files', key); if (there) { findFile(u, key); req.raw.resume(); return there }
    const property = ownerOf(u, q.owner_type, q.owner_id, '', q.kind), part = await req.file({ limits: { fileSize: LIMITS[q.kind], files: 1 } }); if (!part) throw new Fault(400, 'There is no file.')
    const saved = await store.save(key, q.kind, q.name, part.file)
    try { return db.tx(() => { ownerOf(u, q.owner_type, q.owner_id, '', q.kind); const r = db.insert('files', { id: key, property_id: property, owner_type: q.owner_type, owner_id: q.owner_id, kind: q.kind, name: q.name.replace(/[/\\\p{Cc}]/gu, '_') || 'file', ...saved, caption: q.caption, phase: q.phase, created_by: u.id, created_at: now() }); log(u, property, 'added', q.kind, key, q.name); return r }) }
    catch (e) { await store.remove(key, saved.ext); throw e }
  })
  app.get<{ Params: { id: string }; Querystring: { w?: string } }>('/api/files/:id', async (req, reply: FastifyReply) => {
    const f = findFile(me(req), req.params.id), picture = f.type.startsWith('image/'), w = WIDTHS.find(x => String(x) === req.query.w)
    reply.header('cache-control', 'private, max-age=31536000, immutable').header('content-security-policy', "default-src 'none'; sandbox").header('content-disposition', `${picture ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(`${f.name.replace(/\.\w{1,5}$/, '')}.${f.ext}`)}`)
    if (picture && w) return reply.type('image/jpeg').send(await store.thumb(f.id, f.ext, w))
    return reply.type(f.type).header('content-length', f.size).send(store.stream(f.id, f.ext))
  })
  app.delete<{ Params: { id: string } }>('/api/files/:id', async req => {
    const u = me(req), f = findFile(u, req.params.id), i = f.owner_type === 'entry' ? f.owner_id.slice(0, 36) : f.owner_type === 'problem' ? db.get('problems', f.owner_id)?.inspection_id : null
    if (u.role !== 'manager' && f.created_by !== u.id) throw new Fault(403, 'Somebody else added this file.')
    if (i && db.get('inspections', i)?.status === 'finished') throw new Fault(409, 'This photo belongs to a finished report.')
    if (f.owner_type === 'job' && db.get('jobs', f.owner_id)?.status === 'done') throw new Fault(409, 'This photo belongs to a finished job.')
    if (db.one('SELECT 1 FROM floors WHERE plan_id = ?', f.id)) throw new Fault(409, 'A floor uses this plan.')
    db.tx(() => { db.run('UPDATE properties SET photo_id = NULL WHERE photo_id = ?', f.id); db.run('DELETE FROM files WHERE id = ?', f.id); log(u, f.property_id, 'removed', f.kind, f.id, f.name) }); await store.remove(f.id, f.ext); return { ok: true }
  })

  // ---- Backup and restore ----
  /** First the password, then a normal download: a large backup does not have to fit in the memory of the browser. */
  const wanted = new Map<string, { user: string; password: string | null; end: number }>()
  app.get('/api/backup', async req => { admin(req); return lastBackup(db) })
  app.post('/api/backup/remind', async req => { const u = admin(req), b = parse(z.object({ days: z.literal([...BACKUP_DAYS]) }), req.body); db.setSetting('backup_remind', b.days); log(u, null, 'changed', 'settings', 'backup', `remind after ${b.days} days`); return { ok: true } })
  app.post('/api/backup', async req => { const u = admin(req), b = parse(z.object({ password: z.string().max(200).nullable().default(null) }), req.body); if (b.password !== null && b.password.length < 10) throw new Fault(400, 'Use 10 characters or more for the password.'); const t = randomBytes(24).toString('base64url'); for (const [k, w] of wanted) if (w.end < Date.now()) wanted.delete(k); wanted.set(t, { user: u.id, password: b.password, end: Date.now() + 60_000 }); return { path: `/api/backup/${t}` } })
  app.get<{ Params: { token: string } }>('/api/backup/:token', async (req, reply) => { const u = admin(req), w = wanted.get(req.params.token); wanted.delete(req.params.token); if (!w || w.user !== u.id || w.end < Date.now()) throw new Fault(404, 'Press "Make a backup" again.'); log(u, null, 'made', 'backup', 'backup', w.password ? 'with a password' : 'without a password')
    // It counts only when the whole file went out. A download that stops half way is not a backup
    const at = now(); reply.raw.once('finish', () => { try { if (req.method === 'GET' && reply.raw.statusCode === 200) db.setSetting('backup_at', at) } catch (e) { app.log.error(e) } })
    return reply.type('application/octet-stream').header('content-disposition', `attachment; filename="property-backup-${today()}${w.password ? '.locked' : '.zip'}"`).send(await makeBackup(db, dir, APP.name, w.password)) })
  /** Also on a new, empty copy: then nobody can sign in yet. */
  const mayRestore = (req: FastifyRequest) => db.one('SELECT 1 FROM users') ? admin(req) : null, busyRestore = { on: false }
  app.post('/api/restore/look', async req => { mayRestore(req); tidy(dir); if (busyRestore.on) throw new Fault(409, 'Another backup is being read.'); busyRestore.on = true; try { const part = await req.file({ limits: { fileSize: Math.min(60e9, roomFor(dir) / 2), files: 1 } }); if (!part) throw new Fault(400, 'There is no file.'); const p = (part.fields.password as { value?: string } | undefined)?.value || null; return await lookAt(dir, part.file, p, db) } finally { busyRestore.on = false } })
  app.post('/api/restore/go', async (req, reply) => { const u = mayRestore(req), b = parse(z.object({ id: text(40), yes: z.literal('RESTORE', { error: 'Write RESTORE to go on.' }) }), req.body), was = afterRestore(db), r = swapIn(db, dir, b.id); was(); db.setSetting('backup_at', r.made); tickets.clear(); waiting.clear(); log(null, null, 'restored', 'backup', 'backup', `by ${u?.email ?? 'a new copy'}. The old data is in ${r.kept.split('/').at(-1)}`); reply.header('set-cookie', 'pa_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'); return { kept: r.kept } })

  // ---- Export: people own their data ----
  app.get<{ Querystring: { property?: string } }>('/api/export.zip', async (req, reply) => { const u = req.query.property ? cashier(req) : admin(req); if (req.query.property) find(u, 'properties', req.query.property); log(u, req.query.property ?? null, 'exported', 'everything', 'export'); return reply.type('application/zip').header('content-disposition', `attachment; filename="export-${today()}.zip"`).send(exportZip(db, store, settings(), req.query.property)) })
  app.get<{ Params: { table: string } }>('/api/export/:table.csv', async (req, reply) => { admin(req); const t = req.params.table; if (!TABLES.includes(t)) throw new Fault(404, 'Not found.'); const rows = db.all(`SELECT * FROM ${t}`), head = db.all(`SELECT name FROM pragma_table_info('${t}')`).map(c => c.name); return reply.type('text/csv; charset=utf-8').header('content-disposition', `attachment; filename="${t}-${today()}.csv"`).send(writeCsv(head, rows.map(r => head.map(h => r[h])))) })
}

const WET = ['kitchen', 'bathroom'], IN = ['room', 'living', 'bedroom', 'kitchen', 'bathroom', 'corridor', 'office', 'shop', 'stairs', 'store']
/** Written for this app. A person changes them in Settings. */
export const STARTERS = [
  { name: 'Routine check', kind: 'routine', body: [{ label: 'Walls and ceiling', kinds: IN }, { label: 'Floor', kinds: [] }, { label: 'Doors and locks', kinds: IN }, { label: 'Windows', kinds: ['room', 'living', 'bedroom', 'kitchen', 'office', 'shop'] }, { label: 'Lights and sockets', kinds: [] }, { label: 'Taps, drains and leaks', kinds: [...WET, 'plant'] }, { label: 'Damp or mould', kinds: IN }, { label: 'Air conditioning or heating', kinds: ['living', 'bedroom', 'office', 'shop'] }, { label: 'Way out is free', kinds: ['corridor', 'stairs', 'parking'] }] },
  { name: 'Move in or move out', kind: 'out', body: [{ label: 'Clean', kinds: [] }, { label: 'Marks and holes in walls', kinds: IN }, { label: 'Floor', kinds: IN }, { label: 'Doors, locks and keys', kinds: IN }, { label: 'Windows and blinds', kinds: ['room', 'living', 'bedroom', 'kitchen'] }, { label: 'Appliances work', kinds: ['kitchen'] }, { label: 'Taps, shower and toilet', kinds: WET }, { label: 'Things left behind', kinds: [] }] },
  { name: 'Common areas and plant', kind: 'routine', body: [{ label: 'Clean and tidy', kinds: [] }, { label: 'Lights work', kinds: [] }, { label: 'Way out is free', kinds: ['corridor', 'stairs', 'parking', 'roof'] }, { label: 'Fire doors close', kinds: ['corridor', 'stairs', 'plant'] }, { label: 'Leaks or rust', kinds: ['plant', 'roof', 'parking'] }, { label: 'Noise or heat from machines', kinds: ['plant', 'roof'] }, { label: 'Drains are clear', kinds: ['roof', 'parking', 'plant', 'outside'] }] },
]
