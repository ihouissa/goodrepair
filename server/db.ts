import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

/** Each step runs one time. Never change an old step; add a new one. */
const STEPS = [`
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('manager','inspector')), pass TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
CREATE TABLE sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE properties (id TEXT PRIMARY KEY, name TEXT NOT NULL, address TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '', country TEXT NOT NULL DEFAULT '', type TEXT NOT NULL DEFAULT 'other', size_m2 REAL, year_built INTEGER, owner TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', photo_id TEXT, archived INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE property_people (property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY (property_id, user_id));
CREATE TABLE buildings (id TEXT PRIMARY KEY, property_id TEXT NOT NULL REFERENCES properties(id), name TEXT NOT NULL, year_built INTEGER, created_at TEXT NOT NULL);
CREATE TABLE floors (id TEXT PRIMARY KEY, property_id TEXT NOT NULL REFERENCES properties(id), building_id TEXT NOT NULL REFERENCES buildings(id), name TEXT NOT NULL, level INTEGER NOT NULL DEFAULT 0, height REAL NOT NULL DEFAULT 3, scale REAL, plan_id TEXT, plan_w REAL NOT NULL DEFAULT 1200, plan_h REAL NOT NULL DEFAULT 800, move_x REAL NOT NULL DEFAULT 0, move_y REAL NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE rooms (id TEXT PRIMARY KEY, property_id TEXT NOT NULL REFERENCES properties(id), floor_id TEXT NOT NULL REFERENCES floors(id), name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'room', points TEXT NOT NULL DEFAULT '[]', notes TEXT NOT NULL DEFAULT '', archived INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE items (id TEXT PRIMARY KEY, property_id TEXT NOT NULL REFERENCES properties(id), building_id TEXT REFERENCES buildings(id), floor_id TEXT REFERENCES floors(id), room_id TEXT REFERENCES rooms(id), name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'other', make TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', serial TEXT NOT NULL DEFAULT '', install_date TEXT, life_years INTEGER, cost INTEGER, quantity INTEGER NOT NULL DEFAULT 1, warranty_until TEXT, supplier TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', x REAL, y REAL, archived INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE contractors (id TEXT PRIMARY KEY, name TEXT NOT NULL, trade TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', insurance_until TEXT, notes TEXT NOT NULL DEFAULT '', archived INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE templates (id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'routine', body TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE inspections (id TEXT PRIMARY KEY, property_id TEXT NOT NULL REFERENCES properties(id), name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'routine', template TEXT NOT NULL DEFAULT '[]', rooms TEXT NOT NULL DEFAULT '[]', assigned_to TEXT REFERENCES users(id), due_date TEXT, status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','finished')), summary TEXT NOT NULL DEFAULT '', report TEXT, finished_at TEXT, finished_by TEXT, created_at TEXT NOT NULL);
CREATE TABLE entries (id TEXT PRIMARY KEY, inspection_id TEXT NOT NULL REFERENCES inspections(id) ON DELETE CASCADE, property_id TEXT NOT NULL, room_id TEXT NOT NULL REFERENCES rooms(id), item_id TEXT REFERENCES items(id), grade INTEGER CHECK (grade BETWEEN 1 AND 5), not_seen INTEGER NOT NULL DEFAULT 0, checks TEXT NOT NULL DEFAULT '{}', note TEXT NOT NULL DEFAULT '', changed_at TEXT NOT NULL, user_id TEXT NOT NULL);
CREATE UNIQUE INDEX entry_place ON entries (inspection_id, room_id, ifnull(item_id, ''));
CREATE TABLE problems (id TEXT PRIMARY KEY, property_id TEXT NOT NULL REFERENCES properties(id), room_id TEXT REFERENCES rooms(id), item_id TEXT REFERENCES items(id), inspection_id TEXT REFERENCES inspections(id), title TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', action TEXT NOT NULL CHECK (action IN ('watch','repair','change')), status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','job','closed')), x REAL, y REAL, created_by TEXT NOT NULL, created_at TEXT NOT NULL, closed_at TEXT);
CREATE TABLE schedules (id TEXT PRIMARY KEY, property_id TEXT NOT NULL REFERENCES properties(id), room_id TEXT REFERENCES rooms(id), item_id TEXT REFERENCES items(id), title TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', every INTEGER NOT NULL, unit TEXT NOT NULL, first_due TEXT NOT NULL, next_due TEXT NOT NULL, count_from TEXT NOT NULL DEFAULT 'due', contractor_id TEXT REFERENCES contractors(id), cost INTEGER, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
CREATE TABLE jobs (id TEXT PRIMARY KEY, property_id TEXT NOT NULL REFERENCES properties(id), room_id TEXT REFERENCES rooms(id), item_id TEXT REFERENCES items(id), problem_id TEXT REFERENCES problems(id), schedule_id TEXT REFERENCES schedules(id), title TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','doing','done','cancelled')), assigned_to TEXT REFERENCES users(id), contractor_id TEXT REFERENCES contractors(id), due_date TEXT, estimate INTEGER, cost INTEGER, done_date TEXT, done_note TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE certificates (id TEXT PRIMARY KEY, property_id TEXT NOT NULL REFERENCES properties(id), building_id TEXT REFERENCES buildings(id), item_id TEXT REFERENCES items(id), name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'certificate', number TEXT NOT NULL DEFAULT '', issuer TEXT NOT NULL DEFAULT '', issued TEXT, expires TEXT, remind_days INTEGER NOT NULL DEFAULT 30, notes TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
CREATE TABLE files (id TEXT PRIMARY KEY, property_id TEXT NOT NULL REFERENCES properties(id), owner_type TEXT NOT NULL, owner_id TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('photo','document','plan','model')), name TEXT NOT NULL, type TEXT NOT NULL, ext TEXT NOT NULL, size INTEGER NOT NULL, width INTEGER, height INTEGER, caption TEXT NOT NULL DEFAULT '', phase TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX file_owner ON files (owner_type, owner_id);
CREATE TABLE log (id INTEGER PRIMARY KEY, at TEXT NOT NULL, user_id TEXT, property_id TEXT, what TEXT NOT NULL, thing TEXT NOT NULL, thing_id TEXT NOT NULL, details TEXT NOT NULL DEFAULT '');
CREATE TRIGGER log_no_update BEFORE UPDATE ON log BEGIN SELECT RAISE(ABORT, 'The log cannot change'); END;
CREATE TRIGGER log_no_delete BEFORE DELETE ON log BEGIN SELECT RAISE(ABORT, 'The log cannot change'); END;
${['buildings', 'floors', 'rooms', 'items', 'entries', 'problems', 'schedules', 'jobs', 'certificates', 'files', 'inspections'].map(t => `CREATE INDEX ${t}_property ON ${t} (property_id);`).join('\n')}
`, `
ALTER TABLE properties ADD COLUMN inspect_months INTEGER;
ALTER TABLE items ADD COLUMN expires TEXT;
ALTER TABLE inspections ADD COLUMN visit_at TEXT;
ALTER TABLE inspections ADD COLUMN notice_at TEXT;
ALTER TABLE inspections ADD COLUMN meter TEXT NOT NULL DEFAULT '';
CREATE TABLE tenancies (id TEXT PRIMARY KEY, property_id TEXT NOT NULL REFERENCES properties(id), names TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', start_date TEXT NOT NULL, end_date TEXT, notes TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
CREATE INDEX tenancies_property ON tenancies (property_id);
CREATE TABLE healthy (id TEXT PRIMARY KEY, property_id TEXT NOT NULL REFERENCES properties(id), standard TEXT NOT NULL, answers TEXT NOT NULL, checked_on TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX healthy_property ON healthy (property_id);
`, `
CREATE TABLE owners (id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', account TEXT NOT NULL DEFAULT '', fee_percent REAL NOT NULL DEFAULT 0, spend_limit INTEGER, notes TEXT NOT NULL DEFAULT '', archived INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
ALTER TABLE properties ADD COLUMN owner_id TEXT REFERENCES owners(id);
ALTER TABLE tenancies ADD COLUMN fixed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tenancies ADD COLUMN every TEXT NOT NULL DEFAULT 'week';
ALTER TABLE tenancies ADD COLUMN rent_from TEXT;
ALTER TABLE tenancies ADD COLUMN open_balance INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tenancies ADD COLUMN bank_ref TEXT NOT NULL DEFAULT '';
ALTER TABLE tenancies ADD COLUMN bond INTEGER;
ALTER TABLE tenancies ADD COLUMN bond_paid_on TEXT;
ALTER TABLE tenancies ADD COLUMN bond_lodged_on TEXT;
ALTER TABLE tenancies ADD COLUMN bond_number TEXT NOT NULL DEFAULT '';
CREATE TABLE rents (id TEXT PRIMARY KEY, tenancy_id TEXT NOT NULL REFERENCES tenancies(id) ON DELETE CASCADE, property_id TEXT NOT NULL REFERENCES properties(id), amount INTEGER NOT NULL, from_date TEXT NOT NULL, notice_on TEXT, how TEXT NOT NULL DEFAULT 'hand', agreed INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, UNIQUE (tenancy_id, from_date));
CREATE TABLE money (id TEXT PRIMARY KEY, property_id TEXT REFERENCES properties(id), owner_id TEXT REFERENCES owners(id), tenancy_id TEXT REFERENCES tenancies(id) ON DELETE SET NULL, job_id TEXT REFERENCES jobs(id), kind TEXT NOT NULL CHECK (kind IN ('rent','other_in','owner_in','bill','fee','payout')), amount INTEGER NOT NULL CHECK (amount > 0), date TEXT NOT NULL, text TEXT NOT NULL DEFAULT '', bank_key TEXT UNIQUE, created_by TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX money_owner ON money (owner_id, date);
CREATE INDEX money_tenancy ON money (tenancy_id);
CREATE TABLE statements (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES owners(id), from_date TEXT NOT NULL, to_date TEXT NOT NULL, data TEXT NOT NULL, created_by TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE (owner_id, from_date));
CREATE TABLE letters (id TEXT PRIMARY KEY, property_id TEXT NOT NULL REFERENCES properties(id), tenancy_id TEXT NOT NULL REFERENCES tenancies(id) ON DELETE CASCADE, kind TEXT NOT NULL, body TEXT NOT NULL, given_on TEXT NOT NULL, how TEXT NOT NULL, received_on TEXT NOT NULL, covers TEXT, created_by TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE listings (id TEXT PRIMARY KEY, property_id TEXT NOT NULL REFERENCES properties(id), rent INTEGER NOT NULL, available_on TEXT, text TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','let','closed')), created_at TEXT NOT NULL);
CREATE TABLE viewings (id TEXT PRIMARY KEY, listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE, property_id TEXT NOT NULL REFERENCES properties(id), at TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE applicants (id TEXT PRIMARY KEY, listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE, property_id TEXT NOT NULL REFERENCES properties(id), viewing_id TEXT REFERENCES viewings(id) ON DELETE SET NULL, name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', stage TEXT NOT NULL DEFAULT 'viewer' CHECK (stage IN ('viewer','applied','preferred','chosen','declined')), people INTEGER, checks TEXT NOT NULL DEFAULT '{}', notes TEXT NOT NULL DEFAULT '', delete_on TEXT, created_at TEXT NOT NULL);
CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT NOT NULL, property_id TEXT REFERENCES properties(id), user_id TEXT REFERENCES users(id), due_date TEXT, done_at TEXT, created_by TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE links (id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('tenant','owner')), ref_id TEXT NOT NULL, digest TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL, UNIQUE (kind, ref_id));
ALTER TABLE jobs ADD COLUMN approval TEXT NOT NULL DEFAULT '';
ALTER TABLE jobs ADD COLUMN approval_note TEXT NOT NULL DEFAULT '';
ALTER TABLE jobs ADD COLUMN approval_at TEXT;
ALTER TABLE problems ADD COLUMN urgent INTEGER NOT NULL DEFAULT 0;
`, `
ALTER TABLE users ADD COLUMN every INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN money INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN second TEXT;
ALTER TABLE users ADD COLUMN second_last INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN recovery TEXT NOT NULL DEFAULT '[]';
CREATE TABLE resets (digest TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE links_new (id TEXT PRIMARY KEY, kind TEXT NOT NULL, ref_id TEXT NOT NULL, digest TEXT NOT NULL UNIQUE, ends_on TEXT, used_at TEXT, created_by TEXT, created_at TEXT NOT NULL, UNIQUE (kind, ref_id));
INSERT INTO links_new (id, kind, ref_id, digest, ends_on, created_at) SELECT id, kind, ref_id, digest, date('now', '+12 months'), created_at FROM links;
DROP TABLE links; ALTER TABLE links_new RENAME TO links;
`, `
CREATE TABLE messages (id TEXT PRIMARY KEY, property_id TEXT REFERENCES properties(id), tenancy_id TEXT REFERENCES tenancies(id) ON DELETE CASCADE, owner_id TEXT REFERENCES owners(id), job_id TEXT REFERENCES jobs(id), to_name TEXT NOT NULL, to_email TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL, state TEXT NOT NULL CHECK (state IN ('waiting','sent','failed')), tries INTEGER NOT NULL DEFAULT 0, next_try TEXT, error TEXT NOT NULL DEFAULT '', sent_at TEXT, created_by TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX messages_property ON messages (property_id);
ALTER TABLE users ADD COLUMN summary INTEGER;
ALTER TABLE users ADD COLUMN summary_on TEXT;
ALTER TABLE tenancies ADD COLUMN last_increase TEXT;
`, `
CREATE TABLE quotes (id TEXT PRIMARY KEY, job_id TEXT NOT NULL REFERENCES jobs(id), property_id TEXT NOT NULL REFERENCES properties(id), contractor_id TEXT NOT NULL REFERENCES contractors(id), state TEXT NOT NULL DEFAULT 'asked' CHECK (state IN ('asked','given','no','chosen','declined')), amount INTEGER, text TEXT NOT NULL DEFAULT '', can_start TEXT, given_at TEXT, done_text TEXT NOT NULL DEFAULT '', done_at TEXT, bill INTEGER, bill_number TEXT NOT NULL DEFAULT '', bill_at TEXT, created_at TEXT NOT NULL, UNIQUE (job_id, contractor_id));
CREATE TABLE meters (id TEXT PRIMARY KEY, property_id TEXT NOT NULL REFERENCES properties(id), name TEXT NOT NULL, unit TEXT NOT NULL DEFAULT 'm³', number TEXT NOT NULL DEFAULT '', price INTEGER, archived INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE readings (id TEXT PRIMARY KEY, meter_id TEXT NOT NULL REFERENCES meters(id) ON DELETE CASCADE, property_id TEXT NOT NULL REFERENCES properties(id), date TEXT NOT NULL, value REAL NOT NULL, created_by TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE (meter_id, date));
CREATE TABLE charges (id TEXT PRIMARY KEY, tenancy_id TEXT NOT NULL REFERENCES tenancies(id) ON DELETE CASCADE, property_id TEXT NOT NULL REFERENCES properties(id), kind TEXT NOT NULL CHECK (kind IN ('water','other')), text TEXT NOT NULL, amount INTEGER NOT NULL CHECK (amount > 0), date TEXT NOT NULL, due_date TEXT, paid_on TEXT, money_id TEXT REFERENCES money(id) ON DELETE SET NULL, created_at TEXT NOT NULL);
CREATE TABLE plans (id TEXT PRIMARY KEY, tenancy_id TEXT NOT NULL REFERENCES tenancies(id) ON DELETE CASCADE, property_id TEXT NOT NULL REFERENCES properties(id), owed INTEGER NOT NULL, amount INTEGER NOT NULL CHECK (amount > 0), every TEXT NOT NULL DEFAULT 'week', from_date TEXT NOT NULL, text TEXT NOT NULL DEFAULT '', ended_on TEXT, created_at TEXT NOT NULL);
CREATE TABLE pets (id TEXT PRIMARY KEY, tenancy_id TEXT NOT NULL REFERENCES tenancies(id) ON DELETE CASCADE, property_id TEXT NOT NULL REFERENCES properties(id), what TEXT NOT NULL, assist INTEGER NOT NULL DEFAULT 0, asked_on TEXT NOT NULL, answer TEXT NOT NULL DEFAULT '' CHECK (answer IN ('','yes','no')), answered_on TEXT, text TEXT NOT NULL DEFAULT '', bond INTEGER, bond_paid_on TEXT, bond_lodged_on TEXT, created_at TEXT NOT NULL);
CREATE TABLE keys (id TEXT PRIMARY KEY, property_id TEXT NOT NULL REFERENCES properties(id), name TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 1, archived INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE key_moves (id TEXT PRIMARY KEY, key_id TEXT NOT NULL REFERENCES keys(id) ON DELETE CASCADE, property_id TEXT NOT NULL REFERENCES properties(id), who TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 1, out_on TEXT NOT NULL, back_by TEXT, back_on TEXT, created_at TEXT NOT NULL);
CREATE TABLE invoices (id TEXT PRIMARY KEY, number INTEGER NOT NULL UNIQUE, owner_id TEXT REFERENCES owners(id), statement_id TEXT UNIQUE REFERENCES statements(id), date TEXT NOT NULL, data TEXT NOT NULL, created_by TEXT NOT NULL, created_at TEXT NOT NULL);
ALTER TABLE money ADD COLUMN category TEXT NOT NULL DEFAULT '';
ALTER TABLE properties ADD COLUMN currency TEXT;
ALTER TABLE viewings ADD COLUMN places INTEGER NOT NULL DEFAULT 10;
ALTER TABLE floors ADD COLUMN openings TEXT NOT NULL DEFAULT '[]';
ALTER TABLE floors ADD COLUMN roof TEXT NOT NULL DEFAULT '';
ALTER TABLE rooms ADD COLUMN parts TEXT NOT NULL DEFAULT '{}';
ALTER TABLE files ADD COLUMN note TEXT NOT NULL DEFAULT '';
${['quotes', 'meters', 'readings', 'charges', 'pets', 'keys', 'key_moves'].map(t => `CREATE INDEX ${t}_property ON ${t} (property_id);`).join(' ')}
`, `
CREATE TABLE users_new (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('manager','inspector','outside')), pass TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, every INTEGER NOT NULL DEFAULT 1, money INTEGER NOT NULL DEFAULT 1, second TEXT, second_last INTEGER NOT NULL DEFAULT 0, recovery TEXT NOT NULL DEFAULT '[]', summary INTEGER, summary_on TEXT);
INSERT INTO users_new (id, email, name, role, pass, active, created_at, every, money, second, second_last, recovery, summary, summary_on) SELECT id, email, name, role, pass, active, created_at, every, money, second, second_last, recovery, summary, summary_on FROM users;
DROP TABLE users; ALTER TABLE users_new RENAME TO users;
CREATE TABLE parts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK (kind IN ('tenant','owner','contractor','worker')), ref_id TEXT NOT NULL DEFAULT '', created_by TEXT, created_at TEXT NOT NULL, UNIQUE (user_id, kind, ref_id));
CREATE TABLE invites (id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('tenant','owner','contractor','worker')), ref_id TEXT NOT NULL DEFAULT '', name TEXT NOT NULL, email TEXT NOT NULL COLLATE NOCASE, digest TEXT NOT NULL UNIQUE, ends_on TEXT NOT NULL, created_by TEXT, created_at TEXT NOT NULL);
CREATE TABLE notes (id TEXT PRIMARY KEY, root TEXT NOT NULL, property_id TEXT NOT NULL REFERENCES properties(id), by_kind TEXT NOT NULL CHECK (by_kind IN ('office','tenant','owner','work')), by_ref TEXT NOT NULL, text TEXT NOT NULL, at TEXT NOT NULL);
CREATE INDEX notes_root ON notes (root); CREATE INDEX notes_property ON notes (property_id);
CREATE TABLE note_to (note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK (kind IN ('tenant','owner','work')), ref TEXT NOT NULL, PRIMARY KEY (note_id, kind, ref));
CREATE TABLE note_reads (root TEXT NOT NULL, kind TEXT NOT NULL, ref TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (root, kind, ref));
ALTER TABLE jobs ADD COLUMN accepted_at TEXT;
ALTER TABLE jobs ADD COLUMN visit_at TEXT;
ALTER TABLE jobs ADD COLUMN finished_at TEXT;
ALTER TABLE jobs ADD COLUMN finished_text TEXT NOT NULL DEFAULT '';
ALTER TABLE jobs ADD COLUMN fixed TEXT NOT NULL DEFAULT '';
ALTER TABLE jobs ADD COLUMN access TEXT NOT NULL DEFAULT '';
ALTER TABLE jobs ADD COLUMN approval_by TEXT;
UPDATE jobs SET approval_by = (SELECT owner_id FROM properties p WHERE p.id = jobs.property_id) WHERE approval <> '';
UPDATE jobs SET accepted_at = (SELECT ifnull(given_at, q.created_at) FROM quotes q WHERE q.job_id = jobs.id AND q.state = 'chosen'), finished_at = (SELECT bill_at FROM quotes q WHERE q.job_id = jobs.id AND q.state = 'chosen'), finished_text = ifnull((SELECT done_text FROM quotes q WHERE q.job_id = jobs.id AND q.state = 'chosen'), '');
`, `
ALTER TABLE applicants ADD COLUMN stage_before TEXT NOT NULL DEFAULT 'viewer';
`]
export const SCHEMA = STEPS.length

export type Row = Record<string, any>
export type Db = ReturnType<typeof openDb>
export function openDb(dir: string) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const start = () => {
  const d = new DatabaseSync(dir === ':memory:' ? dir : join(dir, 'data.sqlite'))
  d.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 4000; PRAGMA synchronous = NORMAL')
  const at = (d.prepare('PRAGMA user_version').get() as Row).user_version as number
  if (at > STEPS.length) { d.close(); throw new Error('This data was made by a newer version of the app. Update the app.') }
  // A step can build a table again. With the checks on, that would delete every line that points to it
  if (at < STEPS.length) d.exec('PRAGMA foreign_keys = OFF')
  for (let i = at; i < STEPS.length; i++) { d.exec('BEGIN'); try { d.exec(STEPS[i]); if (d.prepare('PRAGMA foreign_key_check').all().length) throw new Error('The update would lose a link between two records. Nothing was changed.'); d.exec(`PRAGMA user_version = ${i + 1}`); d.exec('COMMIT') } catch (e) { d.exec('ROLLBACK'); throw e } }
  d.exec('PRAGMA foreign_keys = ON'); return d }
  let d = start(); const made = new Map<string, ReturnType<typeof d.prepare>>()
  const st = (sql: string) => { let s = made.get(sql); if (!s) made.set(sql, s = d.prepare(sql)); return s }
  const v = (x: unknown): SQLInputValue => x === undefined ? null : typeof x === 'boolean' ? Number(x) : x !== null && typeof x === 'object' ? JSON.stringify(x) : x as SQLInputValue
  let deep = 0
  const db = {
    all: (sql: string, ...p: unknown[]) => st(sql).all(...p.map(v)) as Row[],
    one: (sql: string, ...p: unknown[]) => st(sql).get(...p.map(v)) as Row | undefined,
    run: (sql: string, ...p: unknown[]) => st(sql).run(...p.map(v)),
    // Table and column names come from the code, never from a request
    insert(table: string, row: Row) { const k = Object.keys(row); db.run(`INSERT INTO ${table} (${k.join(', ')}) VALUES (${k.map(() => '?').join(', ')})`, ...k.map(x => row[x])); return row },
    update(table: string, id: string, row: Row) { const k = Object.keys(row); if (k.length) db.run(`UPDATE ${table} SET ${k.map(x => `${x} = ?`).join(', ')} WHERE id = ?`, ...k.map(x => row[x]), id) },
    get: (table: string, id: string) => db.one(`SELECT * FROM ${table} WHERE id = ?`, id),
    /** All or nothing. */
    tx<T>(work: () => T): T { if (deep) return work(); deep++; d.exec('BEGIN IMMEDIATE'); try { const r = work(); d.exec('COMMIT'); return r } catch (e) { d.exec('ROLLBACK'); throw e } finally { deep-- } },
    setting: (key: string) => { const r = db.one('SELECT value FROM settings WHERE key = ?', key); return r ? JSON.parse(r.value) : undefined },
    setSetting: (key: string, value: unknown) => void db.run('INSERT INTO settings VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value)),
    close: () => d.close(),
    /** After a restore: the same object, another database file. */
    reopen: () => { made.clear(); d = start() },
  }
  return db
}
