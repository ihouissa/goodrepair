// Backup: one file with the database and every file. Restore: look first, then a clear yes. The old data always stays in a folder.
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statfsSync, statSync, writeFileSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { join } from 'node:path'
import { Transform, type Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { DatabaseSync } from 'node:sqlite'
import yauzl from 'yauzl'
import yazl from 'yazl'
import { Fault } from './auth.ts'
import { SCHEMA, type Db } from './db.ts'
import { TYPES } from './files.ts'

const MAGIC = Buffer.from('PROPBAK1'), PART = 64 * 1024, KDF = { N: 2 ** 16, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }
const keyOf = (password: string, salt: Buffer) => scryptSync(password.normalize('NFKC'), salt, 32, KDF)
const nonce = (n: number, last: boolean) => { const b = Buffer.alloc(12); b.writeUInt32BE(n, 4); b[11] = last ? 1 : 0; return b }
/** AES-256-GCM in parts. Each part has its number and says if it is the last one, so parts cannot be cut off or change places. The key is new for each file. */
export function shut(password: string) {
  const salt = randomBytes(16), key = keyOf(password, salt); let rest = Buffer.alloc(0), n = 0
  const seal = (d: Buffer, last: boolean) => { const c = createCipheriv('aes-256-gcm', key, nonce(n++, last)), x = Buffer.concat([c.update(d), c.final()]); return Buffer.concat([x, c.getAuthTag()]) }
  return new Transform({ construct(cb) { this.push(Buffer.concat([MAGIC, salt])); cb() }, transform(d, _, cb) { rest = Buffer.concat([rest, d]); while (rest.length > PART) { this.push(seal(rest.subarray(0, PART), false)); rest = rest.subarray(PART) } cb() }, flush(cb) { this.push(seal(rest, true)); cb() } })
}
export function unshut(password: string) {
  let key: Buffer | null = null, rest = Buffer.alloc(0), n = 0; const whole = PART + 16, bad = () => new Fault(400, n ? 'This backup is damaged. Nothing was changed.' : 'The password is wrong, or the backup is damaged.')
  const part = (d: Buffer, last: boolean) => { if (d.length < 16) throw bad(); const c = createDecipheriv('aes-256-gcm', key!, nonce(n, last)); c.setAuthTag(d.subarray(-16)); try { const x = Buffer.concat([c.update(d.subarray(0, -16)), c.final()]); n++; return x } catch { throw bad() } }
  return new Transform({ transform(d, _, cb) { try { rest = Buffer.concat([rest, d]); if (!key) { if (rest.length < 24) return cb(); key = keyOf(password, rest.subarray(8, 24)); rest = rest.subarray(24) } while (rest.length > whole) { this.push(part(rest.subarray(0, whole), false)); rest = rest.subarray(whole) } cb() } catch (e) { cb(e as Error) } }, flush(cb) { try { if (!key) throw bad(); this.push(part(rest, true)); cb() } catch (e) { cb(e as Error) } } })
}
const hashOf = async (f: string) => { const h = createHash('sha256'); for await (const d of createReadStream(f)) h.update(d); return h.digest('hex') }
type Manifest = { format: 1; schema: number; made: string; app: string; counts: Record<string, number>; files: Record<string, string> }
export type Look = { id: string; made: string; organisation: string; counts: Record<string, number>; missing: number; managers: string[]; locked: boolean }
const COUNT = ['properties', 'rooms', 'items', 'tenancies', 'inspections', 'jobs', 'files']
const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')

export async function makeBackup(db: Db, dir: string, app: string, password: string | null): Promise<Readable> {
  const tmp = join(dir, 'tmp', `backup-${randomBytes(6).toString('hex')}.sqlite`); db.run('VACUUM INTO ?', tmp)
  const c = new DatabaseSync(tmp); c.exec('PRAGMA journal_mode = DELETE; DELETE FROM sessions; DELETE FROM resets'); if (!password) c.exec("DELETE FROM settings WHERE key = 'mail'") // the mail password has no place in an open file
  const rows = c.prepare('SELECT id, ext FROM files').all() as { id: string; ext: string }[], counts = Object.fromEntries(COUNT.map(t => [t, (c.prepare(`SELECT count(*) n FROM ${t}`).get() as { n: number }).n])); c.exec('VACUUM'); c.close()
  const zip = new yazl.ZipFile(), files: Record<string, string> = {}; for (const f of rows) { const p = join(dir, 'files', `${f.id}.${f.ext}`); if (existsSync(p)) files[`files/${f.id}.${f.ext}`] = await hashOf(p) } files['data.sqlite'] = await hashOf(tmp)
  // The key of the second step and mail password goes only into a backup with a password
  if (password) { const k = readFileSync(join(dir, 'secret.key')); files['secret.key'] = createHash('sha256').update(k).digest('hex'); zip.addBuffer(k, 'secret.key') }
  zip.addBuffer(Buffer.from(JSON.stringify({ format: 1, schema: SCHEMA, made: new Date().toISOString(), app, counts, files } satisfies Manifest)), 'backup.json'); zip.addFile(tmp, 'data.sqlite'); for (const f of Object.keys(files)) if (f.startsWith('files/')) zip.addFile(join(dir, f), f, { compress: false }); zip.end()
  const src = zip.outputStream as Readable, done = () => rmSync(tmp, { force: true }); if (!password) { src.on('close', done); src.on('end', done); return src } const t = shut(password); src.on('error', e => t.destroy(e)); t.on('close', done); return src.pipe(t)
}

/** When the last backup was made, and after how many days the app reminds. */
export const lastBackup = (db: Db) => ({ last: (db.setting('backup_at') ?? null) as string | null, remind: (db.setting('backup_remind') ?? 7) as number })

/** Free space on the disk, less one GB that always stays free. */
export const roomFor = (dir: string) => { const s = statfsSync(dir); return Math.max(0, s.bavail * s.bsize - 1e9) }
const parts = (d: { all: (q: string) => { sql?: string }[] }) => d.all("SELECT sql FROM sqlite_master WHERE type IN ('trigger', 'view')").map(x => x.sql!)
/** Call it before the swap; call the answer after it. What was stopped since the backup stays stopped: sessions, private links, and people who left. */
export function afterRestore(db: Db) {
  const used = !!db.one('SELECT 1 FROM users'), links = new Set(db.all('SELECT digest FROM links').map(l => l.digest)), left = db.all('SELECT id FROM users WHERE active = 0').map(u => u.id as string), given = new Set(db.all('SELECT id FROM parts').map(p => p.id)), off = db.all('SELECT id FROM contractors WHERE archived = 1').map(c => c.id as string), over = db.all("SELECT id FROM tenancies WHERE end_date IS NOT NULL AND end_date < date('now', '-30 days')").map(t => t.id as string), owned = new Map(db.all('SELECT id, owner_id FROM properties').map(p => [p.id as string, p.owner_id as string | null]))
  return () => db.tx(() => {
    db.run('DELETE FROM sessions'); db.run('DELETE FROM resets'); db.setSetting('restored', new Date().toISOString()); db.run('DELETE FROM invites'); if (!used) return
    for (const p of db.all('SELECT * FROM parts')) if (!given.has(p.id)) db.run('DELETE FROM parts WHERE id = ?', p.id)
    // Closed since the backup by another way: a contractor who is not used any more, a tenancy that is over, a home that was sold
    const shut = (kind: string, ref: string) => { db.run('DELETE FROM parts WHERE kind = ? AND ref_id = ?', kind, ref); db.run('DELETE FROM links WHERE (kind = ? AND ref_id = ?) OR (kind = ? AND ref_id IN (SELECT id FROM quotes WHERE contractor_id = ?))', kind, ref, kind, ref) }
    for (const c of off) shut('contractor', c); for (const t of over) shut('tenant', t); for (const p of db.all('SELECT id, owner_id FROM properties WHERE owner_id IS NOT NULL')) if (owned.has(p.id) && owned.get(p.id) !== p.owner_id) shut('owner', p.owner_id)
    db.run("UPDATE users SET active = 0, email = id || '@removed.invalid' WHERE role = 'outside' AND id NOT IN (SELECT user_id FROM parts)")
    for (const l of db.all('SELECT id, digest FROM links')) if (!links.has(l.digest)) db.run('DELETE FROM links WHERE id = ?', l.id)
    for (const id of left) if (db.one("SELECT 1 FROM users WHERE role = 'manager' AND active = 1 AND every = 1 AND money = 1 AND id <> ?", id)) db.run('UPDATE users SET active = 0 WHERE id = ?', id)
  })
}

/** Unpack into a new folder, and check everything. The data in use is not touched. */
export async function lookAt(dir: string, from: Readable & { truncated?: boolean }, password: string | null, now: Db): Promise<Look> {
  const id = randomBytes(12).toString('hex'), to = join(dir, 'restore', id), raw = join(dir, 'tmp', `restore-${id}`), zipFile = `${raw}.zip`; mkdirSync(join(to, 'files'), { recursive: true, mode: 0o700 })
  try {
    await pipeline(from, createWriteStream(raw, { mode: 0o600 })); if (from.truncated) throw new Fault(413, 'This backup is too large.')
    const f = await open(raw), head = Buffer.alloc(8); await f.read(head, 0, 8, 0); await f.close(); const locked = head.equals(MAGIC)
    if (locked) { if (!password) throw new Fault(400, 'This backup has a password. Write it.'); await pipeline(createReadStream(raw), unshut(password), createWriteStream(zipFile, { mode: 0o600 })) } else if (head.subarray(0, 2).toString() === 'PK') renameSync(raw, zipFile); else throw new Fault(415, 'This is not a backup of this app.')
    const names = new Set<string>(), space = roomFor(dir); let total = 0
    await new Promise<void>((ok, no) => yauzl.open(zipFile, { lazyEntries: true, validateEntrySizes: true }, (e, z) => {
      if (e) return no(new Fault(400, 'This backup is damaged. Nothing was changed.')); z.on('error', () => no(new Fault(400, 'This backup is damaged. Nothing was changed.'))); z.on('end', ok)
      z.on('entry', x => { if (!/^(backup\.json|data\.sqlite|secret\.key|files\/[0-9a-f-]{36}\.[a-z0-9]{2,5})$/.test(x.fileName) || names.has(x.fileName)) return no(new Fault(415, 'This is not a backup of this app.')); total += x.uncompressedSize; if (total > Math.min(200e9, space) || x.uncompressedSize > 20e9) return no(new Fault(413, 'This backup is too large.')); names.add(x.fileName); z.openReadStream(x, (e2, r) => e2 ? no(new Fault(400, 'This backup is damaged. Nothing was changed.')) : pipeline(r, createWriteStream(join(to, x.fileName), { mode: 0o600 })).then(() => z.readEntry(), () => no(new Fault(400, 'This backup is damaged. Nothing was changed.')))) }); z.readEntry()
    }))
    let m: Manifest; try { m = JSON.parse(readFileSync(join(to, 'backup.json'), 'utf8')) } catch { throw new Fault(415, 'This is not a backup of this app.') }
    if (m.format !== 1 || m.schema > SCHEMA) throw new Fault(409, 'This backup was made by a newer version of the app. Update the app first.')
    for (const [n, h] of Object.entries(m.files)) if (!names.has(n) || await hashOf(join(to, n)) !== h) throw new Fault(400, `This backup is damaged: ${n.startsWith('files/') ? 'a photo or document' : 'the database'} is not the same as when it was made. Nothing was changed.`)
    const d = new DatabaseSync(join(to, 'data.sqlite')); try {
      if ((d.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check !== 'ok' || (d.prepare('PRAGMA user_version').get() as { user_version: number }).user_version > SCHEMA) throw new Error()
      // The database is only data. A trigger of somebody else is a program, and the id of a file becomes a path
      const own = new Set(parts(now)); if (parts({ all: q => d.prepare(q).all() as { sql: string }[] }).some(s => !own.has(s)) || (d.prepare('SELECT id, ext, type FROM files').all() as { id: string; ext: string; type: string }[]).some(f => !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(f.id) || TYPES[f.ext] !== f.type)) throw new Fault(415, 'This backup was changed by somebody. It is not used.')
      const managers = (d.prepare("SELECT email FROM users WHERE role = 'manager' AND active = 1").all() as { email: string }[]).map(x => x.email); if (!managers.length) throw new Fault(400, 'There is no manager in this backup, so nobody could sign in.')
      const org = d.prepare("SELECT value FROM settings WHERE key = 'organisation'").get() as { value: string } | undefined, look: Look = { id, made: m.made, organisation: org ? JSON.parse(org.value) : '', counts: m.counts, missing: (d.prepare('SELECT count(*) n FROM files').get() as { n: number }).n - [...names].filter(n => n.startsWith('files/')).length, managers, locked }; writeFileSync(join(to, 'ready.json'), JSON.stringify(look)); return look
    } catch (e) { if (e instanceof Fault) throw e; throw new Fault(400, 'The database in this backup is damaged. Nothing was changed.') } finally { d.close() }
  } catch (e) { rmSync(to, { recursive: true, force: true }); throw e } finally { rmSync(raw, { force: true }); rmSync(zipFile, { force: true }) }
}
const PARTS = ['data.sqlite', 'data.sqlite-wal', 'data.sqlite-shm', 'files', 'small', 'secret.key']
/** The swap. What was here before goes to old-<date>. If a step fails, everything goes back. */
export function swapIn(db: Db, dir: string, id: string): { kept: string; made: string } {
  const from = join(dir, 'restore', id); if (!/^[0-9a-f]{24}$/.test(id) || !existsSync(join(from, 'ready.json'))) throw new Fault(404, 'Choose the backup again.')
  const { made } = JSON.parse(readFileSync(join(from, 'ready.json'), 'utf8')) as Look
  const kept = join(dir, `old-${stamp()}`), moved: string[] = []; mkdirSync(kept, { mode: 0o700 }); db.close()
  try {
    for (const p of PARTS) if (existsSync(join(dir, p)) && !(p === 'secret.key' && !existsSync(join(from, p)))) { renameSync(join(dir, p), join(kept, p)); moved.push(p) }
    for (const p of ['data.sqlite', 'files', 'secret.key']) if (existsSync(join(from, p))) renameSync(join(from, p), join(dir, p)); mkdirSync(join(dir, 'small'), { recursive: true, mode: 0o700 }); db.reopen(); rmSync(from, { recursive: true, force: true }); return { kept, made }
  } catch (e) { try { db.close() } catch { /* it was not open */ } for (const p of moved) { rmSync(join(dir, p), { recursive: true, force: true }); renameSync(join(kept, p), join(dir, p)) } db.reopen(); throw e }
}
/** Backups that somebody looked at but did not use. */
export const tidy = (dir: string) => { const r = join(dir, 'restore'); if (existsSync(r)) for (const d of readdirSync(r)) if (Date.now() - statSync(join(r, d)).mtimeMs > 36e5) rmSync(join(r, d), { recursive: true, force: true }) }
