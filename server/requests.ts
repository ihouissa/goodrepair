// One maintenance request that everybody can follow, its messages, and the accounts of tenants, owners and maintenance people.
import { randomBytes, randomUUID } from 'node:crypto'
import type { FastifyRequest } from 'fastify'
import { z } from 'zod'
import { addDays } from '../shared/rules.ts'
import { needsOwner, NEXT, stageOf, type Side, type Stage } from '../shared/request.ts'
import { Fault, hashPassword, startSession, userOf, type User } from './auth.ts'
import type { Row } from './db.ts'
import { digest, type Ctx } from './office.ts'

const id = z.uuid(), text = (n: number) => z.string().trim().max(n)
/** Who reads or writes: `ref` is the tenancy, the owner, or for maintenance the price request or the own worker. */
export type Party = { kind: Exclude<Side, 'office'>; ref: string }
export type Office = { kind: 'office'; user: User }
/** What the other parts of the server use. */
export type Requests = {
  jobOf: (problem: string) => Row | undefined; rootOf: (j: Row) => string; reporter: (p: Row | null | undefined) => Row | null; ownerOf: (property: string) => Row | undefined; isWorker: (user: string) => boolean; state: (p: Row | null | undefined, j: Row | null | undefined) => Stage; stageOfJob: (j: Row) => Stage
  chosen: (j: Row) => Row | undefined; workKey: (j: Row | null | undefined) => string | null; workName: (key: string) => string; askOwner: (job: string) => void; billOver: (j: Row) => boolean; newOwner: (property: string) => void; blocked: (j: Row) => boolean
  write: (root: string, property: string, by: Party | Office, words: string, to: Party[], answer?: boolean) => Row; thread: (root: string, me: Party) => object[]; unread: (root: string, me: Party) => number; newForOffice: (u: User, root: string) => Row[]
}
export const PARTS = ['tenant', 'owner', 'contractor', 'worker'] as const
export function requests(ctx: Ctx): void {
  const { app, db, manager, cashier, find, parse, log, today, now, settings } = ctx

  // ---- The request: a problem and its job, or a job alone ----
  const jobOf = (problem: string) => db.one("SELECT * FROM jobs WHERE problem_id = ? AND status <> 'cancelled' ORDER BY created_at DESC", problem)
  const rootOf = (j: Row): string => j.problem_id ?? j.id
  /** The tenancy that reported it, until 30 days after its end: as long as the page of the tenant is open. */
  const reporter = (p: Row | null | undefined): Row | null => { const m = /^tenant:(.+)$/.exec(p?.created_by ?? ''), t = m && db.get('tenancies', m[1]); return t && !(t.end_date && addDays(t.end_date, 30) < today()) ? t : null }
  const ownerOf = (property: string) => { const p = db.get('properties', property); return p?.owner_id ? db.get('owners', p.owner_id) : undefined }
  const isWorker = (user: string) => !!db.one("SELECT 1 FROM parts WHERE user_id = ? AND kind = 'worker'", user)
  const state = (p: Row | null | undefined, j: Row | null | undefined): Stage => stageOf({ problem: p as never ?? null, job: j as never ?? null, quotes: j ? db.all('SELECT state FROM quotes WHERE job_id = ?', j.id) as never : [], tenant: !!reporter(p), limit: j ? ownerOf(j.property_id)?.spend_limit ?? null : null, staff: !!j?.assigned_to && db.get('users', j.assigned_to)?.role !== 'outside' })
  const stageOfJob = (j: Row) => state(j.problem_id ? db.get('problems', j.problem_id) : null, j)
  /** Who does the work now: the chosen contractor, or a person. */
  const chosen = (j: Row) => db.one("SELECT * FROM quotes WHERE job_id = ? AND state = 'chosen'", j.id)
  const workKey = (j: Row | null | undefined): string | null => j ? chosen(j)?.id ?? j.assigned_to ?? null : null
  const workName = (key: string): string => { const q = db.get('quotes', key); return (q ? db.get('contractors', q.contractor_id)?.name : db.get('users', key)?.name) ?? 'Maintenance' }
  /** The bill is above the limit, and the owner did not say yes to that much. */
  const billOver = (j: Row) => { const bill = chosen(j)?.bill as number | null | undefined, limit = ownerOf(j.property_id)?.spend_limit; return bill != null && limit != null && bill > limit && !(['yes', 'urgent'].includes(j.approval) && bill <= (j.estimate ?? limit)) }
  /** Another owner: open questions begin again, by the limit of the new one. The answers of the owner before stay with that owner. */
  const newOwner = (property: string) => db.run("UPDATE jobs SET approval = '', approval_note = '', approval_at = NULL, approval_by = NULL WHERE property_id = ? AND status IN ('open', 'doing') AND approval <> ''", property)
  /** Above the limit of the owner, the question goes to the page of the owner by itself. */
  const askOwner = (jobId: string) => { const j = db.get('jobs', jobId)!, o = ownerOf(j.property_id); if (o && needsOwner(j as never, o.spend_limit)) { db.update('jobs', j.id, { approval: 'asked', approval_by: o.id, approval_at: now(), approval_note: '' }); log(null, j.property_id, 'asked the owner about', 'job', j.id) } }

  // ---- Messages. The office reads all; the others only what was written to them ----
  const write = (root: string, property: string, by: Party | Office, words: string, to: Party[], answer = false) => db.tx(() => {
    if (!answer && by.kind !== 'office' && db.one('SELECT count(*) n FROM notes WHERE by_kind = ? AND by_ref = ? AND at > ?', by.kind, by.ref, new Date(Date.now() - 864e5).toISOString())!.n >= 40) throw new Fault(429, 'That is a lot for one day. Please call us.')
    const n = db.insert('notes', { id: randomUUID(), root, property_id: property, by_kind: by.kind, by_ref: by.kind === 'office' ? by.user.id : by.ref, text: words, at: now() })
    for (const p of to) db.insert('note_to', { note_id: n.id, kind: p.kind, ref: p.ref }); return n
  })
  const reads = (root: string, who: { kind: Side; ref: string }) => db.run('INSERT INTO note_reads VALUES (?, ?, ?, ?) ON CONFLICT (root, kind, ref) DO UPDATE SET at = excluded.at', root, who.kind, who.ref, now())
  const allNotes = (root: string) => { const to = db.all('SELECT t.* FROM note_to t JOIN notes n ON n.id = t.note_id WHERE n.root = ?', root); return db.all('SELECT * FROM notes WHERE root = ? ORDER BY at, rowid', root).map(n => ({ ...n, to: to.filter(t => t.note_id === n.id) as unknown as Party[] }) as Row & { to: Party[] }) }
  const mineOf = (root: string, me: Party) => allNotes(root).filter(n => (n.by_kind === me.kind && n.by_ref === me.ref) || n.to.some(t => t.kind === me.kind && t.ref === me.ref))
  /** For a person outside the office: no names of colleagues, and never that another contractor or the owner reads it too. */
  const thread = (root: string, me: Party) => { const list = mineOf(root, me), j = db.get('problems', root) ? jobOf(root) : db.get('jobs', root), does = j?.accepted_at && (j.status === 'done' || !['owner', 'no', 'above'].includes(stageOfJob(j))) ? workKey(j) : null; reads(root, me); return list.map(n => ({ id: n.id, at: n.at, text: n.text, mine: n.by_kind === me.kind && n.by_ref === me.ref, from: n.by_kind as Side, name: n.by_kind === 'work' && me.kind === 'tenant' ? workName(n.by_ref) : '', to: [...new Set(n.to.filter(t => t.kind !== me.kind && (t.kind !== 'owner') && !(me.kind === 'tenant' && t.kind === 'work' && t.ref !== does)).map(t => t.kind))] })) }
  const unread = (root: string, me: Party) => { const at = db.one('SELECT at FROM note_reads WHERE root = ? AND kind = ? AND ref = ?', root, me.kind, me.ref)?.at ?? ''; return mineOf(root, me).filter(n => n.at > at && !(n.by_kind === me.kind && n.by_ref === me.ref)).length }
  const mayOwner = (u: User, property: string) => { const o = ownerOf(property); return !!u.money && !!o && ctx.seesOwner!(u, o.id) ? o : null }
  /** Messages of the owner can have amounts in them, as the answers of the owner. */
  const forOffice = (u: User, root: string) => allNotes(root).filter(n => (u.money && ctx.seesOwner!(u, n.by_kind === 'owner' ? n.by_ref : n.to.find(t => t.kind === 'owner')?.ref ?? '')) || (n.by_kind !== 'owner' && !n.to.some(t => t.kind === 'owner')))
  const newForOffice = (u: User, root: string) => { const at = db.one("SELECT at FROM note_reads WHERE root = ? AND kind = 'office' AND ref = ?", root, u.id)?.at ?? ''; return forOffice(u, root).filter(n => n.at > at && n.by_kind !== 'office') }

  const target = (u: User, key: string): { p: Row | null; j: Row | null; root: string; property: string } => {
    const a = db.get('problems', key), b = a ? null : db.get('jobs', key); if (a) { find(u, 'problems', key); return { p: a, j: jobOf(a.id) ?? null, root: a.id, property: a.property_id } }
    if (!b) throw new Fault(404, 'Not found.'); find(u, 'jobs', key); const p = b.problem_id ? db.get('problems', b.problem_id)! : null; return { p, j: b, root: rootOf(b), property: b.property_id }
  }
  /** Who can get a message from the office now. */
  const readers = (u: User, p: Row | null, j: Row | null, property: string): (Party & { name: string })[] => {
    const t = reporter(p), o = j ? mayOwner(u, property) : null, key = workKey(j), asked = j && !key ? db.all("SELECT id FROM quotes WHERE job_id = ? AND state IN ('asked', 'given')", j.id).map(q => q.id as string) : []
    return [...(t ? [{ kind: 'tenant' as const, ref: t.id as string, name: t.names as string }] : []), ...(o ? [{ kind: 'owner' as const, ref: o.id as string, name: o.name as string }] : []), ...[...(key ? [key] : []), ...asked].map(ref => ({ kind: 'work' as const, ref, name: workName(ref) }))]
  }
  app.get<{ Params: { id: string } }>('/api/requests/:id', async req => {
    const u = manager(req), { p, j, root, property } = target(u, req.params.id), stage = state(p, j), t = reporter(p), key = workKey(j), notes = forOffice(u, root), q = j && chosen(j); reads(root, { kind: 'office', ref: u.id })
    const nameOf = (x: { kind: string; ref: string }) => x.kind === 'office' ? db.get('users', x.ref)?.name ?? '' : x.kind === 'tenant' ? db.get('tenancies', x.ref)?.names ?? '' : x.kind === 'owner' ? db.get('owners', x.ref)?.name ?? '' : workName(x.ref)
    return { today: today(), id: root, stage, next: NEXT[stage], problem: p, job: j, property: db.get('properties', property), tenant: t && { id: t.id, names: t.names, phone: t.phone }, who: key && { name: workName(key), contractor: !!q, phone: q ? db.get('contractors', q.contractor_id)?.phone ?? '' : '' }, limit: j ? mayOwner(u, property)?.spend_limit ?? null : null, bill: u.money ? q?.bill ?? null : null, over: !!u.money && !!j && billOver(j), photos: p ? db.all("SELECT * FROM files WHERE owner_type = 'problem' AND owner_id = ? ORDER BY created_at", p.id) : [], to: readers(u, p, j, property), notes: notes.map(n => ({ id: n.id, at: n.at, text: n.text, from: n.by_kind, mine: n.by_kind === 'office' && n.by_ref === u.id, name: nameOf({ kind: n.by_kind, ref: n.by_ref }), to: n.to.map(x => ({ kind: x.kind, name: nameOf(x) })) })) }
  })
  app.post<{ Params: { id: string } }>('/api/requests/:id/notes', async req => {
    const u = manager(req), { p, j, root, property } = target(u, req.params.id), b = parse(z.object({ text: text(3000).min(1, 'Write the message'), to: z.array(z.object({ kind: z.enum(['tenant', 'owner', 'work']), ref: id })).max(30) }), req.body), may = readers(u, p, j, property)
    const to = [...new Map(b.to.map(x => [x.kind + x.ref, x])).values()]; if (to.some(x => !may.some(y => y.kind === x.kind && y.ref === x.ref))) throw new Fault(400, 'This person cannot read this request.')
    return { id: write(root, property, { kind: 'office', user: u }, b.text, to).id }
  })
  /** The job goes to somebody without asking for a price first: a contractor, or an own worker. */
  app.post<{ Params: { id: string } }>('/api/jobs/:id/send', async req => {
    const u = manager(req), j = find(u, 'jobs', req.params.id), b = parse(z.object({ contractor_id: id.nullable().default(null), user_id: id.nullable().default(null), access: text(1000).optional() }), req.body); if (!['open', 'doing'].includes(j.status)) throw new Fault(409, 'This job is not open.'); if (!b.contractor_id === !b.user_id) throw new Fault(400, 'Choose one person or one contractor.')
    if (b.user_id) ctx.canWork(b.user_id, j.property_id, true); const c = b.contractor_id && db.get('contractors', b.contractor_id); if (b.contractor_id && (!c || c.archived)) throw new Fault(400, 'This contractor is not there.')
    return db.tx(() => {
      db.run("UPDATE quotes SET state = 'declined' WHERE job_id = ? AND state IN ('asked', 'given', 'chosen')", j.id)
      if (b.contractor_id) { const q = db.one('SELECT * FROM quotes WHERE job_id = ? AND contractor_id = ?', j.id, b.contractor_id); if (q) db.update('quotes', q.id, { state: 'chosen' }); else db.insert('quotes', { id: randomUUID(), job_id: j.id, property_id: j.property_id, contractor_id: b.contractor_id, state: 'chosen', created_at: now() }) }
      db.update('jobs', j.id, { contractor_id: b.contractor_id, assigned_to: b.user_id, accepted_at: null, visit_at: null, finished_at: null, finished_text: '', fixed: '', ...(b.access === undefined ? {} : { access: b.access }) }); askOwner(j.id); log(u, j.property_id, 'sent', 'job', j.id, c ? c.name : db.get('users', b.user_id!)!.name); return { ok: true }
    })
  })
  app.post<{ Params: { id: string } }>('/api/jobs/:id/urgent', async req => { const u = cashier(req), j = find(u, 'jobs', req.params.id); if (!['open', 'doing'].includes(j.status)) throw new Fault(409, 'This job is not open.'); if (j.approval === 'yes') throw new Fault(409, 'The owner said yes already.'); db.tx(() => { db.update('jobs', j.id, { approval: 'urgent', approval_by: ownerOf(j.property_id)?.id ?? null, approval_at: now() }); log(u, j.property_id, 'went on without the owner, urgent', 'job', j.id) }); return { ok: true } })

  // ---- Accounts for people outside the office: only by invitation ----
  /** What a part gives, in words. Refuses a manager who may not give it. */
  const partOf = (u: User, kind: string, ref: string): { property_id: string | null; name: string } => {
    if (kind === 'tenant' || kind === 'owner') return ctx.linkRow!(u, kind, ref)
    if (!u.every || !u.money) throw new Fault(403, 'Only a manager with full rights can do this.')
    if (kind === 'worker') return { property_id: null, name: 'Own maintenance' }; const c = db.get('contractors', ref); if (!c) throw new Fault(404, 'Not found.'); return { property_id: null, name: c.name }
  }
  const row = (u: User, r: Row) => { try { const x = partOf(u, r.kind, r.ref_id); return [{ ...x, property: x.property_id && db.get('properties', x.property_id)?.name }] } catch { return [] } }
  app.get('/api/access', async req => { const u = manager(req); return {
    parts: db.all('SELECT p.id, p.kind, p.ref_id, p.created_at, x.name AS person, x.email FROM parts p JOIN users x ON x.id = p.user_id ORDER BY x.name COLLATE NOCASE, p.created_at').flatMap(r => row(u, r).map(x => ({ ...r, ...x }))),
    invites: db.all('SELECT id, kind, ref_id, name AS person, email, ends_on, created_at FROM invites WHERE ends_on >= ? ORDER BY created_at DESC', today()).flatMap(r => row(u, r).map(x => ({ ...r, ...x }))) } })
  app.post('/api/invites', async req => {
    const u = manager(req), b = parse(z.object({ kind: z.enum(PARTS), ref_id: id.or(z.literal('')).default(''), name: text(200).min(1, 'Write the name'), email: z.email('This is not an email address').max(200) }), req.body); if (b.kind === 'worker') b.ref_id = ''
    const x = partOf(u, b.kind, b.ref_id), there = db.one('SELECT id, role, active FROM users WHERE email = ?', b.email); if (there && !there.active) throw new Fault(409, 'This account is switched off. Switch it on under Settings, People.')
    if (there && db.one('SELECT 1 FROM parts WHERE user_id = ? AND kind = ? AND ref_id = ?', there.id, b.kind, b.ref_id)) throw new Fault(409, 'This person has access already.')
    const token = randomBytes(24).toString('base64url'), ends_on = addDays(today(), 14); db.tx(() => { db.run('DELETE FROM invites WHERE ends_on < ? OR (kind = ? AND ref_id = ? AND email = ?)', today(), b.kind, b.ref_id, b.email); db.insert('invites', { id: randomUUID(), ...b, digest: digest(token), ends_on, created_by: u.id, created_at: now() }); log(u, x.property_id, 'invited', b.kind, b.ref_id || 'worker') })
    return { path: `/join#${token}`, ends_on }
  })
  app.delete<{ Params: { id: string } }>('/api/invites/:id', async req => { const u = manager(req), i = db.get('invites', req.params.id); if (!i) throw new Fault(404, 'Not found.'); const x = partOf(u, i.kind, i.ref_id); db.run('DELETE FROM invites WHERE id = ?', i.id); log(u, x.property_id, 'took back the invitation of', i.kind, i.ref_id || 'worker'); return { ok: true } })
  /** Access stops with the next press. An account that has nothing left goes, with its name and email. */
  const stopPart = (part: Row) => { db.run('DELETE FROM parts WHERE id = ?', part.id); const u = db.get('users', part.user_id)!; if (u.role !== 'outside' || db.one('SELECT 1 FROM parts WHERE user_id = ?', u.id)) return; db.run('DELETE FROM sessions WHERE user_id = ?', u.id); db.run('DELETE FROM resets WHERE user_id = ?', u.id); db.run('UPDATE tasks SET user_id = NULL WHERE user_id = ?', u.id); if (db.one('SELECT 1 FROM jobs WHERE assigned_to = ?', u.id)) db.update('users', u.id, { active: 0, email: `${u.id}@removed.invalid`, second: null, recovery: '[]' }); else db.run('DELETE FROM users WHERE id = ?', u.id) }
  ctx.stopParts = (kind, ref) => { db.run('DELETE FROM invites WHERE kind = ? AND ref_id = ?', kind, ref); for (const p of db.all('SELECT * FROM parts WHERE kind = ? AND ref_id = ?', kind, ref)) stopPart(p) }
  app.delete<{ Params: { id: string } }>('/api/parts/:id', async req => { const u = manager(req), p = db.get('parts', req.params.id); if (!p) throw new Fault(404, 'Not found.'); const x = partOf(u, p.kind, p.ref_id); db.tx(() => { if (p.kind === 'worker') db.run("UPDATE jobs SET assigned_to = NULL, accepted_at = NULL, visit_at = NULL WHERE assigned_to = ? AND status IN ('open', 'doing') AND (SELECT role FROM users WHERE id = ?) = 'outside'", p.user_id, p.user_id); stopPart(p); log(u, x.property_id, 'stopped the access of', p.kind, p.ref_id || 'worker') }); return { ok: true } })

  const invite = (token: string) => { const i = db.one('SELECT * FROM invites WHERE digest = ? AND ends_on >= ?', digest(token), today()); if (!i) throw new Fault(404, 'This invitation is old, or was used already. Ask your property manager for a new one.'); return i }
  const what = (i: Row) => i.kind === 'tenant' ? (p => p ? [p.address || p.name, p.city].filter(Boolean).join(', ') : '')(db.get('properties', db.get('tenancies', i.ref_id)?.property_id ?? '')) : i.kind === 'owner' ? db.get('owners', i.ref_id)?.name ?? '' : i.kind === 'contractor' ? db.get('contractors', i.ref_id)?.name ?? '' : ''
  const known = (i: Row) => db.one('SELECT * FROM users WHERE email = ? AND active = 1', i.email), token = z.object({ token: z.string().max(100) })
  app.post('/api/join/look', async req => { const i = invite(parse(token, req.body).token), u = userOf(db, req); return { organisation: settings().organisation, name: i.name, email: i.email, kind: i.kind, what: what(i), known: !!known(i), here: !!u && u.id === known(i)?.id } })
  app.post('/api/join', async (req: FastifyRequest, reply) => {
    const b = parse(token.extend({ name: text(200).default(''), password: z.string().max(200).default('') }), req.body), first = invite(b.token), old = known(first), pass = old ? '' : (() => { if (b.password.length < 10) throw new Fault(400, 'Use 10 characters or more for the password.'); return hashPassword(b.password) })(), done = await pass
    const user = db.tx(() => {
      const i = invite(b.token), u = known(i); let key: string // looked at again: it works only one time
      if (u) { if (userOf(db, req)?.id !== u.id) throw new Fault(401, 'Sign in with this email address first.'); key = u.id } else { if (!done) throw new Fault(409, 'Load the page again.'); const off = db.one('SELECT * FROM users WHERE email = ?', i.email); if (off) throw new Fault(409, 'This account is switched off. Ask your property manager.'); key = db.insert('users', { id: randomUUID(), email: i.email, name: b.name || i.name, pass: done, role: 'outside', active: 1, every: 0, money: 0, created_at: now() }).id }
      if (!what(i) && i.kind !== 'worker') throw new Fault(404, 'This invitation is old, or was used already. Ask your property manager for a new one.')
      if (!db.one('SELECT 1 FROM parts WHERE user_id = ? AND kind = ? AND ref_id = ?', key, i.kind, i.ref_id)) db.insert('parts', { id: randomUUID(), user_id: key, kind: i.kind, ref_id: i.ref_id, created_by: i.created_by, created_at: now() })
      db.run('DELETE FROM invites WHERE id = ?', i.id); log({ id: key } as User, i.kind === 'tenant' ? db.get('tenancies', i.ref_id)!.property_id : null, 'joined as', i.kind, i.ref_id || 'worker'); return { id: key, fresh: !u }
    })
    if (user.fresh) startSession(db, req, reply, user.id); return { ok: true }
  })

  ctx.req = { jobOf, rootOf, reporter, ownerOf, isWorker, state, stageOfJob, chosen, workKey, workName, askOwner, billOver, newOwner, blocked: j => ['owner', 'no', 'above'].includes(stageOfJob(j)), write, thread, unread, newForOffice }
}
