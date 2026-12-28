// Email through the user's own mail server. Every message to a tenant or an owner was sent by a person, and stays in the record.
import nodemailer from 'nodemailer'
import { randomUUID } from 'node:crypto'
import type { Db, Row } from './db.ts'
import type { Box } from './second.ts'

/** The code in a private link or an invitation opens a page. It has no place in the record of messages. */
export const noKeys = (s: string) => s.replace(/(\/(?:join#|[tocl]\/))[\w-]{32}(?![\w-])/g, '$1…')
export type MailSetup = { host: string; port: number; secure: boolean; user: string; pass: string; from: string; name: string }
export function makeMail(db: Db, box: Box) {
  const setup = (): (MailSetup & { ready: boolean }) | null => { const m = db.setting('mail') as MailSetup | undefined; return m ? { ...m, pass: box.open(m.pass) ?? '', ready: !m.user || !!box.open(m.pass) } : null }
  const post = (m: MailSetup) => nodemailer.createTransport({ host: m.host, port: m.port, secure: m.secure, requireTLS: !m.secure && !!m.user, auth: m.user ? { user: m.user, pass: m.pass } : undefined, connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000, disableFileAccess: true, disableUrlAccess: true })
  /** Text only, one person each: nobody sees the address of another tenant. */
  const direct = async (to: { name: string; email: string }, subject: string, text: string, m = setup()) => { if (!m?.ready) throw new Error('Email is not set up.'); await post(m).sendMail({ from: { name: m.name, address: m.from }, to: { name: to.name, address: to.email }, subject: subject.replace(/[\r\n]+/g, ' '), text }) }
  let busy = false
  const flush = async () => {
    if (busy || !setup()?.ready) return; busy = true
    try { for (;;) {
      const x = db.one("SELECT * FROM messages WHERE state = 'waiting' AND (next_try IS NULL OR next_try <= ?) ORDER BY created_at LIMIT 1", new Date().toISOString()); if (!x) break
      try { await direct({ name: x.to_name, email: x.to_email }, x.subject, x.body); db.update('messages', x.id, { state: 'sent', sent_at: new Date().toISOString(), error: '', body: noKeys(x.body) }) }
      catch (e) { const n = x.tries + 1, code = (e as { responseCode?: number }).responseCode ?? 0, final = (code >= 500 && code < 600) || n >= 5; db.update('messages', x.id, { state: final ? 'failed' : 'waiting', tries: n, next_try: new Date(Date.now() + 60_000 * 5 ** n).toISOString(), error: (e as Error).message.slice(0, 300) }) }
    } } finally { busy = false }
  }
  const queue = (m: { to_name: string; to_email: string; subject: string; body: string; property_id?: string | null; tenancy_id?: string | null; owner_id?: string | null; job_id?: string | null; created_by: string }) => { const r = db.insert('messages', { id: randomUUID(), ...m, state: 'waiting', created_at: new Date().toISOString() }) as Row; setImmediate(() => void flush()); return r }
  return { setup, direct, queue, flush }
}
export type Mail = ReturnType<typeof makeMail>
