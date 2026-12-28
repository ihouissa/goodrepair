import yazl from 'yazl'
import { existsSync } from 'node:fs'
import { writeCsv } from '../shared/csv.ts'
import type { Db, Row } from './db.ts'
import type { Store } from './files.ts'

/** Users without passwords. Sessions are never exported. */
export const TABLES = ['properties', 'buildings', 'floors', 'rooms', 'items', 'inspections', 'entries', 'problems', 'jobs', 'schedules', 'certificates', 'tenancies', 'healthy', 'rents', 'money', 'letters', 'listings', 'viewings', 'applicants', 'messages', 'quotes', 'meters', 'readings', 'charges', 'plans', 'pets', 'keys', 'key_moves', 'files', 'contractors', 'templates', 'owners', 'statements', 'invoices', 'tasks', 'notes', 'log']
/** Not part of one property: an export of one property has no other owners, statements or tasks. */
const COMMON = ['contractors', 'templates'], ALL_ONLY = ['owners', 'statements', 'invoices']

export function exportZip(db: Db, store: Store, settings: object, property?: string) {
  const zip = new yazl.ZipFile(), data: Record<string, Row[]> = {}
  for (const t of TABLES) {
    if (property && ALL_ONLY.includes(t)) { data[t] = []; continue }
    const rows = !property || COMMON.includes(t) ? db.all(`SELECT * FROM ${t}`) : db.all(`SELECT * FROM ${t} WHERE ${t === 'properties' ? 'id' : 'property_id'} = ?`, property)
    data[t] = rows; const head = db.all(`SELECT name FROM pragma_table_info('${t}')`).map(c => c.name)
    zip.addBuffer(Buffer.from(writeCsv(head, rows.map(r => head.map(h => r[h])))), `csv/${t}.csv`)
  }
  const people = db.all(`SELECT id, name, email, role, active FROM users${property ? " WHERE role <> 'outside'" : ''}`)
  zip.addBuffer(Buffer.from(writeCsv(['id', 'name', 'email', 'role', 'active'], people.map(p => [p.id, p.name, p.email, p.role, p.active]))), 'csv/people.csv')
  zip.addBuffer(Buffer.from(JSON.stringify({ made: new Date().toISOString(), settings, people, ...data }, null, 1)), 'everything.json')
  zip.addBuffer(Buffer.from('Every table is in csv/ (opens in Excel) and in everything.json.\nThe files are in files/. The name of each one starts with its id in csv/files.csv.\nAmounts are whole numbers in the smallest unit of the currency (see "settings" in everything.json).\nA grade of 1 is the best and 5 is the worst.\nPasswords are not in this export.\n'), 'READ-ME.txt')
  for (const f of data.files) { const p = store.path(f.id, f.ext); if (existsSync(p)) zip.addFile(p, `files/${f.id}-${f.name.replace(/\.\w{1,5}$/, '').replace(/[^\p{L}\p{N} _-]/gu, '_').slice(0, 80)}.${f.ext}`, { compress: !/^image|zip|officedocument/.test(f.type) }) }
  zip.end()
  return zip.outputStream as import('node:stream').Readable
}
