// Email to tenants, owners and contractors, the daily summary, and "forgot password".
import { createHash, randomBytes } from 'node:crypto'
import { z } from 'zod'
import { APP } from '../shared/app.ts'
import { todayIn } from '../shared/rules.ts'
import { endAll, Fault, hashPassword, makeGate, type User } from './auth.ts'
import type { Db, Row } from './db.ts'
import { noKeys, type Mail, type MailSetup } from './mail.ts'
import type { Ctx } from './office.ts'
import type { Box } from './second.ts'

const digest = (t: string) => createHash('sha256').update(t).digest('hex'), id = z.uuid()
let ctxDay: Ctx['day'], ctxMore: Ctx['more'], ctxDb: Db | undefined
export function messages(ctx: Ctx, box: Box) {
  const { app, db, admin, manager, find, parse, log, mail, settings, today, sees } = ctx; ctxDay = ctx.day; ctxMore = ctx.more; ctxDb = db
  const need = () => { if (!mail.setup()?.ready) throw new Fault(409, 'Email is not set up. A manager with full rights does that under Settings.') }
  // Not the words of the other server: they can come from something that is not a mail server
  const REASON: Record<string, string> = { EAUTH: 'The user name or the password is wrong.', ENOAUTH: 'The user name or the password is missing.', ECONNECTION: 'The server does not answer. Look at the name and the port.', ETIMEDOUT: 'The server does not answer. Look at the name and the port.', EDNS: 'This server name is not known.', ESOCKET: 'There is no safe connection. Look at the port and at "secure".', ETLS: 'There is no safe connection. Look at the port and at "secure".', EENVELOPE: 'The server refuses the address of the sender or of the test.' }
  app.get('/api/mail', async req => { admin(req); const m = mail.setup(); return m ? { ...m, pass: '', has_pass: !!m.pass, ready: m.ready } : null })
  app.post('/api/mail', async req => {
    const u = admin(req), b = parse(z.object({ host: z.string().trim().min(1, 'Write the server').max(200).regex(/^[\w.:-]+$/, 'This is not a server name'), port: z.number().int().min(1).max(65535), secure: z.boolean(), user: z.string().trim().max(200), pass: z.string().max(500), from: z.email('This is not an email address'), name: z.string().trim().max(200), test_to: z.email('This is not an email address') }), req.body)
    const old = mail.setup(), { test_to, ...m } = b; if (!m.pass && old && old.host === m.host && old.user === m.user) m.pass = old.pass // never sent back to the screen; and never used for another server
    try { await mail.direct({ name: u.name, email: test_to }, `${APP.name}: a test`, 'This is a test. Email works.', { ...m, ready: true } as MailSetup & { ready: boolean }) } catch (e) { app.log.warn(e); throw new Fault(400, `The test did not work, so nothing was saved. ${REASON[/ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|ETIMEDOUT/.test((e as Error).message) ? 'ECONNECTION' : (e as { code?: string }).code ?? ''] ?? 'The server did not take the message.'}`) }
    db.setSetting('mail', { ...m, pass: m.pass ? box.shut(m.pass) : '' }); log(u, null, 'changed', 'settings', 'mail', m.host); return { ok: true }
  })
  app.delete('/api/mail', async req => { const u = admin(req); db.run("DELETE FROM settings WHERE key = 'mail'"); log(u, null, 'removed', 'settings', 'mail'); return { ok: true } })

  /** One message for each person. {name} and {address} are filled in for each. */
  const mine = (u: User, m: Row) => m.property_id ? sees(u, m.property_id) : u.every && u.money
  app.post('/api/messages', async req => {
    const u = manager(req), b = parse(z.object({ to: z.array(z.object({ kind: z.enum(['tenant', 'owner', 'contractor']), id })).min(1, 'Choose who gets it').max(1000), property_id: id.nullable().default(null), job_id: id.nullable().default(null), subject: z.string().trim().min(1, 'Write a subject').max(200), body: z.string().trim().min(1, 'Write the message').max(20000) }), req.body); need()
    const none: string[] = [], list = [...new Map(b.to.map(t => [t.kind + t.id, t])).values()].map(t => {
      if (t.kind === 'tenant') { const x = find(u, 'tenancies', t.id), p = db.get('properties', x.property_id)!; return { name: x.names, email: x.email, address: p.address || p.name, property_id: p.id, tenancy_id: x.id } }
      if (t.kind === 'owner') { const x = db.get('owners', t.id); if (!x || !u.money || !(u.every || db.all('SELECT id FROM properties WHERE owner_id = ?', t.id).every(p => sees(u, p.id)))) throw new Fault(404, 'Not found.'); return { name: x.name, email: x.email, address: '', property_id: b.property_id && find(u, 'properties', b.property_id).id, owner_id: x.id } }
      const x = db.get('contractors', t.id); if (!x) throw new Fault(404, 'Not found.'); const j = b.job_id && find(u, 'jobs', b.job_id); return { name: x.name, email: x.email, address: '', property_id: j ? j.property_id : null, job_id: j ? j.id : null }
    }), good = list.filter(x => { const ok = z.email().safeParse(x.email).success; if (!ok) none.push(x.name); return ok }); if (!good.length) throw new Fault(400, `No email address: ${none.join(', ')}.`)
    return db.tx(() => { for (const { name, email, address, ...x } of good) { const fill = (s: string) => s.replaceAll('{name}', name).replaceAll('{address}', address), m = mail.queue({ ...x, to_name: name, to_email: email, subject: fill(b.subject), body: fill(b.body), created_by: u.id }); log(u, m.property_id, 'sent', 'message', m.id, 'by email') } return { queued: good.length, none } })
  })
  app.get<{ Querystring: { property?: string } }>('/api/messages', async req => { const u = manager(req); return (req.query.property ? db.all('SELECT m.*, u.name AS person, p.name AS property FROM messages m LEFT JOIN users u ON u.id = m.created_by LEFT JOIN properties p ON p.id = m.property_id WHERE m.property_id = ? ORDER BY m.created_at DESC LIMIT 300', req.query.property) : db.all('SELECT m.*, u.name AS person, p.name AS property FROM messages m LEFT JOIN users u ON u.id = m.created_by LEFT JOIN properties p ON p.id = m.property_id ORDER BY m.created_at DESC LIMIT 300')).filter(m => mine(u, m) && (u.money || !m.owner_id)).map(m => ({ ...m, body: noKeys(m.body) })) })
  app.post<{ Params: { id: string } }>('/api/messages/:id/again', async req => { const u = manager(req), m = db.get('messages', req.params.id); need(); if (!m || !mine(u, m)) throw new Fault(404, 'Not found.'); if (m.state !== 'failed') throw new Fault(409, 'This message is not stopped.'); db.update('messages', m.id, { state: 'waiting', tries: 0, next_try: null }); setImmediate(() => void mail.flush()); return { ok: true } })
  app.post('/api/me/summary', async req => { const u = ctx.me(req), b = parse(z.object({ hour: z.number().int().min(0).max(23).nullable() }), req.body); if (b.hour !== null) need(); db.update('users', u.id, { summary: b.hour, summary_on: b.hour === null ? null : today() }); return { ok: true } })

  // ---- Forgot password. The answer is always the same, so nobody learns who has an account ----
  const gate = makeGate(5, 60 * 60_000)
  app.post('/api/forgot', async req => {
    const b = parse(z.object({ email: z.string().trim().max(200) }), req.body), base = settings() as unknown as { address: string }, ok = { ok: true }; if (!mail.setup()?.ready || !base.address) throw new Fault(409, 'This app cannot send email yet. Ask a manager for a new password.')
    gate.check(b.email.toLowerCase()); gate.wrong(b.email.toLowerCase()); 
    // After the answer: its time must not say if the address is known
    setTimeout(() => { try { forgot(b.email, base.address) } catch (e) { app.log.error(e) } }, 400); return ok
  })
  const forgot = (to: string, address: string) => {
    const u = db.one('SELECT * FROM users WHERE email = ? AND active = 1', to); if (!u) return
    const t = randomBytes(32).toString('base64url'); db.run('DELETE FROM resets WHERE user_id = ? OR expires < ?', u.id, Date.now()); db.insert('resets', { digest: digest(t), user_id: u.id, expires: Date.now() + 30 * 60_000 })
    void mail.direct({ name: u.name, email: u.email }, `${APP.name}: a new password`, `Hello ${u.name},\n\nSomebody asked for a new password for this account. If it was you, open this link in the next 30 minutes:\n\n${address}/new-password#${t}\n\nIf it was not you, do nothing. Your password did not change.`).catch(e => app.log.error(e))
  }
  app.post('/api/reset', async req => {
    const b = parse(z.object({ token: z.string().max(100), password: z.string().min(10, 'Use 10 characters or more').max(200) }), req.body), pass = await hashPassword(b.password)
    return db.tx(() => { const x = db.one('SELECT * FROM resets WHERE digest = ? AND expires > ?', digest(b.token), Date.now()); if (!x) throw new Fault(400, 'This link is old or was used already. Ask for a new one.'); db.update('users', x.user_id, { pass }); endAll(db, x.user_id); log({ id: x.user_id } as User, null, 'changed', 'password', x.user_id, 'by email'); return { ok: true } })
  })
}
/** One email each morning to a person of the team who asked for it. */
export async function summaries(db: Db, mail: Mail, at = new Date()) {
  if (!ctxDay || ctxDb !== db || !mail.setup()?.ready) return 0; const zone = db.setting('zone') || undefined, day = todayIn(zone, at), hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' }).format(at)); let n = 0
  for (const x of db.all("SELECT id, name, email, role, role = 'manager' AND every AS every, role = 'manager' AND money AS money, second IS NOT NULL AS second FROM users WHERE active = 1 AND summary IS NOT NULL AND summary <= ? AND ifnull(summary_on, '') < ?", hour, day)) {
    db.update('users', x.id, { summary_on: day }); const d = ctxDay(x as User), names = new Map((d as unknown as { names: [string, string][] }).names), lines = [...d.alerts, ...ctxMore?.(x as User) ?? []].sort((a, b) => a.rank - b.rank).slice(0, 25).map(a => `- ${a.title}${names.get(a.property_id) ? `, ${names.get(a.property_id)}` : ''}: ${a.text}`), now = d.events.filter(e => e.date === day).map(e => `- ${e.time ? `${e.time} ` : ''}${e.what}${e.text ? `, ${e.text}` : ''}`), base = db.setting('address')
    if (!lines.length && !now.length) continue; await mail.direct({ name: x.name, email: x.email }, `Today: ${now.length} planned, ${lines.length} need you`, `Hello ${x.name},\n\n${now.length ? `Today:\n${now.join('\n')}\n\n` : ''}${lines.length ? `Needs you:\n${lines.join('\n')}\n\n` : ''}${base ? `${base}\n\n` : ''}You can stop this email under Settings.`).then(() => n++, () => db.update('users', x.id, { summary_on: null }))
  } return n
}
