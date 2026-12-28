// Parts of this app, made from the family pack.
import { createContext, useContext, useEffect, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router'
import { ArrowLeft, Building2, Camera, Ellipsis, HandCoins, KeyRound, Mail as MailIcon, Sun, Users, ClipboardCheck, CloudOff, Download, FileText, ImagePlus, Settings as Cog, TrendingUp, Trash2, TrendingDown, Minus, Upload, Wrench, type LucideIcon } from 'lucide-react'
import { Button, Checkbox, cx, Dialog, Empty, Field, IconButton, Input, List, Loading, Num, Option, Select, State, Tag, useToast, type RowData, type Tone } from './family'
import { APP } from '../shared/app.ts'
import { ACTIONS, change, GRADES, gradeWord, inWords, JOB_STATES, money, plainMoney, readMoney, todayIn, when, type Action } from '../shared/rules.ts'
import { del, fileUrl, http, refresh, upload, useOld, type ApiError } from './lib/api'
import { useSession } from './lib/session'
import { clean, shrink, useOnline, useWaiting } from './lib/offline'
import type { FileRow, Job, Problem } from './lib/types'

// ---- The frame for people outside the office: the same look, with only their own pages ----
export function Shell({ nav, back, children }: { nav: [string, string, LucideIcon, RegExp][]; back?: string; children: ReactNode }) {
  const at = useLocation().pathname, { user } = useSession(), on = useOnline()
  return <div className="fam-shell"><nav className="fam-side" aria-label="Main"><Link to="/my" className="fam-logo pa-logo" aria-label={APP.name}><img className="on-light" src="/symbol.svg" alt="" /><img className="on-dark" src="/symbol-dark.svg" alt="" /><span>{APP.name}</span></Link>{nav.map(([to, label, I, here]) => <Link key={to} to={to} className="fam-nav" aria-current={here.test(at) ? 'page' : undefined}><I className="fam-icon" aria-hidden />{label}</Link>)}{back && <Link to="/" className="fam-nav"><ArrowLeft className="fam-icon" aria-hidden />{back}</Link>}<div className="fam-side-foot"><div>{user.name}</div></div></nav>
    <main className="fam-main"><div className="fam-page"><TestPeople />{!on && <p className="pa-offline" role="status"><CloudOff className="fam-icon" aria-hidden />No signal. What you write is sent only when you are back.</p>}{children}</div></main></div>
}
/** Only on a test copy, and only when the server allows it: be another person with one press. */
export function TestPeople() {
  const { testPeople, user } = useSession(), [error, setError] = useState(''); if (!testPeople?.length) return null
  const as = async (id: string) => { try { await http('POST', '/api/test-signin', { id }); await clean(user.id); localStorage.removeItem('me'); location.assign('/') } catch (e) { setError((e as Error).message) } }
  return <div className="pa-test pa-noprint"><label><span>Test copy. You are</span><select value={user.id} onChange={e => void as(e.target.value)}>{testPeople.map(p => <option key={p.id} value={p.id}>{p.name}, {p.role}</option>)}</select></label>{error && <span role="alert">{error}</span>}</div>
}

// ---- The frame. The pack's Shell shows the logo as a picture with letters; the name of this app is not final, so here it is text from shared/app.ts ----
export function Frame({ full, children }: { full?: boolean; children: ReactNode }) {
  const { user, money } = useSession(), at = useLocation().pathname, w = useWaiting(user.id), on = useOnline(), old = useOld()
  const nav: [string, string, LucideIcon, RegExp][] = [['/', 'Today', Sun, /^\/$/], ['/properties', 'Properties', Building2, /^\/(p\/|properties|import)/], ['/inspections', 'Inspections', ClipboardCheck, /^\/inspection/], ['/maintenance', 'Maintenance', Wrench, /^\/(maintenance|job)/], ...(user.role === 'manager' ? [...(money ? [['/rent', 'Rent', HandCoins, /^\/(rent|tenancy)/]] : []), ['/letting', 'Letting', KeyRound, /^\/letting/], ['/messages', 'Messages', MailIcon, /^\/messages/], ...(money ? [['/owners', 'Owners', Users, /^\/(owner|statement)/], ['/ahead', 'Ahead', TrendingUp, /^\/(ahead|numbers)/]] : [])] as [string, string, LucideIcon, RegExp][] : []), ['/settings', 'Settings', Cog, /^\/settings/]], more = nav.length > 5 && nav.slice(4).some(n => n[3].test(at))
  return <div className="fam-shell" data-rail={full || undefined}><nav className="fam-side" aria-label="Main"><Link to="/" className="fam-logo pa-logo" aria-label={APP.name}><img className="on-light" src="/symbol.svg" alt="" /><img className="on-dark" src="/symbol-dark.svg" alt="" />{!full && <span>{APP.name}</span>}</Link>
    {nav.map(([to, label, I, here], n) => <Link key={to} to={to} className="fam-nav" data-wide={(nav.length > 5 && n > 3) || undefined} aria-current={here.test(at) ? 'page' : undefined}><I className="fam-icon" aria-hidden />{label}{to === '/inspections' && w.waiting + w.failed.length > 0 && <Tag tone="new"><Num>{w.waiting + w.failed.length}</Num></Tag>}</Link>)}{nav.length > 5 && <Link to="/more" className="fam-nav pa-more" aria-current={more || at === '/more' ? 'page' : undefined}><Ellipsis className="fam-icon" aria-hidden />More</Link>}
    <div className="fam-side-foot">{!on && <State tone="soon">No signal</State>}<div>{user.name}</div></div></nav>
    <main className="fam-main" data-full={full || undefined}>{full ? children : <div className="fam-page"><TestPeople />{(!on || old) && <p className="pa-offline" role="status"><CloudOff className="fam-icon" aria-hidden />{on ? 'No connection to the server.' : 'No signal.'}{old ? ` You see what this device saved on ${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(old))}. Inspections work; other changes wait until you are back.` : ' Inspections still work.'}</p>}{children}</div>}</main></div>
}
export const Back = ({ to, children }: { to: string; children: ReactNode }) => <Link to={to} className="pa-back">‹ {children}</Link>
export function LinkTabs({ label, items }: { label: string; items: { to: string; label: string; end?: boolean }[] }) {
  const r = useRef<HTMLElement>(null), at = useLocation().pathname
  useEffect(() => { const n = r.current, a = n?.querySelector<HTMLElement>('[data-on]'); if (n && a) n.scrollLeft = a.offsetLeft - n.offsetLeft - 40 }, [at])
  return <nav ref={r} className="fam-seg pa-tabs" aria-label={label}>{items.map(i => <NavLink key={i.to} to={i.to} end={i.end} replace>{({ isActive }) => <span data-on={isActive || undefined}>{i.label}</span>}</NavLink>)}</nav>
}
export const LinkButton = ({ to, kind = 'plain', icon: I, children }: { to: string; kind?: 'main' | 'plain' | 'quiet'; icon?: LucideIcon; children: ReactNode }) => <Link to={to} className="fam-btn" data-kind={kind}>{I && <I className="fam-icon" aria-hidden />}{children}</Link>
export function Load({ error, data, children }: { error?: ApiError; data: unknown; children?: ReactNode }) {
  if (data) return <>{children}</>
  if (error) return <Empty icon={error.status ? FileText : CloudOff} title={error.status === 404 ? 'This is not here' : error.status ? 'Something went wrong' : 'No connection'} text={error.status === 404 ? 'It does not exist, or you do not have access to it.' : error.status ? error.message : 'This page is not saved on this device. Today, the houses, the jobs and the inspections are.'}><Button onClick={() => void refresh()}>Try again</Button></Empty>
  return <Loading rows={5} />
}

// ---- Grades ----
/** Always a number and a word. Colour is the third sign, never the only one. */
export const Grade = ({ value, small }: { value: number | null | undefined; small?: boolean }) => <span className="pa-grade" data-small={small || undefined}><i data-g={value ?? 0}>{value ?? '–'}</i>{small ? <span className="fam-hide">{gradeWord(value)}</span> : <span>{gradeWord(value)}</span>}</span>
export function Change({ before, now }: { before: number | null | undefined; now: number | null | undefined }) {
  const c = change(before, now); if (c === 'none' || c === 'first') return <span className="fam-soft">{c === 'first' ? 'First grade' : ''}</span>
  const I = c === 'worse' ? TrendingDown : c === 'better' ? TrendingUp : Minus
  return <span className="pa-change" data-c={c}><I className="fam-icon" aria-hidden />{c === 'worse' ? `Worse, was ${before}` : c === 'better' ? `Better, was ${before}` : 'Same as before'}</span>
}
export const GradeKey = ({ more }: { more?: boolean }) => <dl className="pa-key" data-more={more || undefined}>{GRADES.map(g => <div key={g.grade}><dt><Grade value={g.grade} /></dt>{more && <dd className="fam-soft">{g.means}</dd>}</div>)}</dl>
/** How many rooms have each grade. */
export function GradeBar({ counts, total }: { counts: number[]; total: number }) {
  const none = Math.max(0, total - counts.reduce((a, b) => a + b, 0)), say = [...counts.map((n, i) => n ? `${n} ${GRADES[i].word.toLowerCase()}` : ''), none ? `${none} not graded` : ''].filter(Boolean).join(', ')
  return <span className="pa-gradebar" role="img" aria-label={`Rooms: ${say || 'none'}`} title={say}>{total === 0 ? null : [...counts, none].map((n, i) => n ? <i key={i} data-g={i === 5 ? 0 : i + 1} style={{ flexGrow: n }} /> : null)}</span>
}
/** Grades over time. The best is at the top. */
export function GradeChart({ rows }: { rows: { grade: number; at: string; name: string }[] }) {
  const { settings } = useSession(), p = [...rows].sort((a, b) => a.at.localeCompare(b.at)); if (p.length < 2) return null
  const t0 = Date.parse(p[0].at), t1 = Date.parse(p.at(-1)!.at), W = 520, H = 150, x = (s: string) => 34 + (t1 > t0 ? (Date.parse(s) - t0) / (t1 - t0) : .5) * (W - 70), y = (g: number) => 14 + (g - 1) * 26
  return <figure className="pa-chart"><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Grades: ${p.map(r => `${day(r.at, settings.zone)}: ${r.grade}`).join(', ')}`}>{[1, 2, 3, 4, 5].map(g => <g key={g}><line x1="26" x2={W} y1={y(g)} y2={y(g)} /><text x="6" y={y(g) + 4}>{g}</text></g>)}
    <polyline points={p.map(r => `${x(r.at)},${y(r.grade)}`).join(' ')} />{p.map((r, i) => <g key={i}><circle cx={x(r.at)} cy={y(r.grade)} r="6" data-g={r.grade}><title>{`${r.name}: ${r.grade} ${gradeWord(r.grade)}`}</title></circle>{(i === 0 || i === p.length - 1) && <text x={x(r.at)} y={H - 6} textAnchor={i ? 'end' : 'start'}>{day(r.at, settings.zone)}</text>}</g>)}</svg></figure>
}

/** Months or years. Wide: columns. Narrow, or more than 12: one line for each, so the last one is never cut off. */
export function TimeChart({ rows, format, label, height = 120 }: { rows: { name: string; value: number; now?: boolean }[]; format: (n: number) => ReactNode; label: string; height?: number }) {
  const max = Math.max(...rows.map(r => r.value)) || 1
  return <div className="pa-time" data-long={rows.length > 12 || undefined}><figure aria-label={label} style={{ '--tall': `${height}px` } as CSSProperties}>{rows.map(r => <div key={r.name} data-now={r.now || undefined} style={{ '--share': r.value / max } as CSSProperties}><span>{r.name}</span><i /><span>{format(r.value)}</span></div>)}</figure></div>
}
/** Short money for a chart: 990, 12.3K, 123K. Never more than three digits. */
export const shortMoney = (n: number, unit: number) => new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 3 }).format(n / unit)
/** Many lines. The pack's TextArea does not say when the text changes. */
export const LongText = (p: ComponentProps<typeof Input>) => <Input render={<textarea />} {...p} />

// ---- Dates and money ----
export const day = (s: string | null | undefined, zone?: string) => !s ? 'No date' : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${s.length > 10 ? todayIn(zone, new Date(s)) : s}T00:00:00Z`))
export function Day({ value }: { value: string | null | undefined }) { const { settings } = useSession(); return <span className="fam-num">{day(value, settings.zone)}</span> }
export function Due({ date, soon = 7, word = 'Due' }: { date: string | null; soon?: number; word?: string }) { const { today } = useSession(); if (!date) return <span className="fam-soft">No date</span>; const w = when(date, today, soon); return <State tone={w === 'ok' ? 'wait' : w}>{`${w === 'late' && word === 'Ends' ? 'Ended' : word} ${inWords(date, today)}`}</State> }
export const clock = (s: string) => `${new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${s}:00Z`))}, ${new Intl.DateTimeFormat('en-NZ', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(`${s}:00Z`))}`
/** The currency of the property on this page, when it is another one. */
export const Coin = createContext<string | null>(null)
export const useCoin = () => { const { settings } = useSession(); return useContext(Coin) || settings.currency }
export function Cash({ value, currency }: { value: number | null | undefined; currency?: string }) { const c = useCoin(); return <span className="fam-num">{money(value, currency ?? c)}</span> }
export const jobTone = (s: Job['status']): Tone => s === 'done' ? 'done' : 'wait'

// ---- A form in a dialog, from a list of fields ----
export type FieldDef = { key: string; label: string; kind?: 'text' | 'long' | 'date' | 'datetime' | 'number' | 'money' | 'select' | 'check' | 'password' | 'email'; items?: { value: string; label: string }[]; none?: string; help?: string; need?: boolean; half?: boolean; when?: (v: Record<string, any>) => boolean }
export const choices = (o: Record<string, string>) => Object.entries(o).map(([value, label]) => ({ value, label }))
export const pick = (a: { id: string; name: string }[]) => a.map(x => ({ value: x.id, label: x.name }))
export function FormDialog({ title, text, fields, value = {}, onSave, onClose, save = 'Save', extra }: { title: string; text?: string; fields: FieldDef[]; value?: Record<string, any>; onSave: (v: any) => Promise<unknown>; onClose: () => void; save?: string; extra?: ReactNode }) {
  const coin = useCoin(), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const [v, set] = useState<Record<string, any>>(() => Object.fromEntries(fields.map(f => [f.key, f.kind === 'money' ? plainMoney(value[f.key], coin) : f.kind === 'check' ? !!value[f.key] : f.kind === 'select' ? value[f.key] ?? (f.none ? '' : f.items?.[0]?.value ?? '') : value[f.key] == null ? '' : String(value[f.key])])))
  const shown = fields.filter(f => !f.when || f.when(v)), put = (k: string, x: unknown) => set(o => ({ ...o, [k]: x }))
  const submit = async () => {
    const out: Record<string, unknown> = {}
    for (const f of shown) {
      const x = v[f.key]
      if (f.need && !String(x).trim()) return setError(`${f.label} is empty.`)
      if (f.kind === 'money') { const m = readMoney(x, coin); if (m === undefined) return setError(`${f.label}: write an amount, for example 1250.`); out[f.key] = m }
      else if (f.kind === 'number') { const n = String(x).trim() ? Number(String(x).replace(/,/g, '')) : null; if (n !== null && !Number.isFinite(n)) return setError(`${f.label}: write a number.`); if (n !== null || !f.need) out[f.key] = n }
      else out[f.key] = f.kind === 'date' || f.kind === 'datetime' || (f.kind === 'select' && f.none) ? x || null : x
    }
    setBusy(true); setError('')
    try { await onSave(out); await refresh(); onClose() } catch (e) { setError((e as Error).message); setBusy(false) }
  }
  return <Dialog open onOpenChange={o => !o && onClose()} title={title} text={text} wide={shown.length > 7} foot={<><Button onClick={onClose}>Cancel</Button><Button kind="main" busy={busy} disabled={busy} type="submit" form="pa-form">{save}</Button></>}>
    <form id="pa-form" className="pa-form" noValidate onSubmit={e => { e.preventDefault(); void submit() }}>{shown.map((f, i) => f.kind === 'check' ? <div key={f.key} data-half={f.half || undefined}><Option control={<Checkbox checked={v[f.key]} onCheckedChange={x => put(f.key, x)} />}>{f.label}</Option>{f.help && <p className="fam-help">{f.help}</p>}</div>
      : <div key={f.key} data-half={f.half || undefined}><Field label={`${f.label}${f.need || f.kind === 'select' ? '' : ''}${f.kind === 'money' ? ` (${coin})` : ''}`} help={f.help}>{f.kind === 'long' ? <LongText defaultValue={v[f.key]} onChange={e => put(f.key, e.target.value)} />
        : f.kind === 'select' ? <Select label={f.label} items={[...(f.none ? [{ value: '', label: f.none }] : []), ...(f.items ?? [])]} value={v[f.key]} onValueChange={x => put(f.key, x ?? '')} />
        : <Input autoFocus={i === 0} type={f.kind === 'datetime' ? 'datetime-local' : f.kind === 'date' || f.kind === 'password' || f.kind === 'email' ? f.kind : 'text'} inputMode={f.kind === 'number' || f.kind === 'money' ? 'decimal' : undefined} autoComplete={f.kind === 'password' ? 'new-password' : 'off'} value={v[f.key]} onChange={e => put(f.key, e.target.value)} />}</Field></div>)}</form>
    {extra}{error && <p className="fam-error" role="alert">{error}</p>}</Dialog>
}
/** A question before something that cannot be undone. */
export function Confirm({ title, text, yes, danger = true, onYes, onClose }: { title: string; text: string; yes: string; danger?: boolean; onYes: () => Promise<unknown>; onClose: () => void }) { const [e, set] = useState(''); return <Dialog open onOpenChange={o => !o && onClose()} title={title} text={text} foot={<><Button onClick={onClose}>Cancel</Button><Button kind={danger ? 'danger' : 'main'} onClick={() => onYes().then(refresh).then(onClose, x => set(x.message))}>{yes}</Button></>}>{e && <p className="fam-error" role="alert">{e}</p>}</Dialog> }
export function useAct() { const toast = useToast(); return async (work: () => Promise<unknown>, done?: string) => { try { await work(); await refresh(); if (done) toast(done) } catch (e) { toast('That did not work', { text: (e as Error).message }) } } }

// ---- Files ----
export function PickFile({ label, accept, multiple, camera, icon, kind, onFiles, busy }: { label: string; accept: string; multiple?: boolean; camera?: boolean; icon?: LucideIcon; kind?: 'main' | 'plain' | 'quiet'; onFiles: (f: File[]) => void | Promise<void>; busy?: boolean }) {
  const r = useRef<HTMLInputElement>(null)
  return <><Button kind={kind} icon={icon ?? Upload} busy={busy} disabled={busy} onClick={() => r.current?.click()}>{label}</Button><input ref={r} hidden type="file" aria-label={label} accept={accept} multiple={multiple} capture={camera ? 'environment' : undefined} onChange={e => { const f = [...e.target.files ?? []]; e.target.value = ''; if (f.length) void onFiles(f) }} /></>
}
export const PHOTOS = 'image/jpeg,image/png,image/webp', DOCUMENTS = '.pdf,.docx,.xlsx,image/jpeg,image/png,image/webp'
export function PhotoButtons({ onFiles, busy }: { onFiles: (f: File[]) => void | Promise<void>; busy?: boolean }) { return <div className="fam-line"><PickFile label="Take a photo" camera icon={Camera} accept={PHOTOS} onFiles={onFiles} busy={busy} /><PickFile label="Choose photos" multiple icon={ImagePlus} accept={PHOTOS} onFiles={onFiles} busy={busy} /></div> }
export function Pictures({ files, onRemove, text }: { files: FileRow[]; onRemove?: (f: FileRow) => void; text?: (f: FileRow) => string }) {
  const [open, setOpen] = useState<FileRow | null>(null); if (!files.length) return null
  return <><ul className="pa-pics">{files.map(f => <li key={f.id}><button onClick={() => setOpen(f)} aria-label={`Open photo: ${f.caption || f.name}`}><img src={f.local ?? fileUrl(f.id, 240)} alt={f.caption || 'Photo'} loading="lazy" /></button>{text && <span className="fam-small fam-soft">{text(f)}</span>}</li>)}</ul>
    {open && <Dialog wide open onOpenChange={o => !o && setOpen(null)} title={open.caption || 'Photo'} foot={onRemove && <Button icon={Trash2} onClick={() => { onRemove(open); setOpen(null) }}>Remove</Button>}><img className="pa-big" src={open.local ?? fileUrl(open.id, 800)} alt={open.caption || 'Photo'} /></Dialog>}</>
}
export function useUpload() { const [busy, set] = useState(false), act = useAct(); return { busy, send: async (q: { owner_type: string; owner_id: string; kind: 'photo' | 'document' | 'model'; phase?: string }, files: File[]) => { set(true); await act(async () => { for (const f of files) { const g = q.kind === 'photo' ? await shrink(f) : f; await upload(q, g, g.name) } }, files.length > 1 ? `${files.length} files added` : 'Added'); set(false) } } }
export const size = (n: number) => n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} kB` : `${(n / 1e6).toFixed(1)} MB`
export function Documents({ files, manager }: { files: FileRow[]; manager?: boolean }) { const act = useAct(), [gone, setGone] = useState<FileRow | null>(null); return <><ul className="fam-list">{files.map(f => <li key={f.id} className="fam-row pa-doc"><span><b>{f.name}</b><span className="fam-soft">{f.ext.toUpperCase()}, {size(f.size)}, <Day value={f.created_at} /></span>{f.note && <span className="fam-small">{f.note}</span>}</span><span className="fam-line"><a className="fam-btn" data-kind="quiet" data-icon href={fileUrl(f.id)} download aria-label={`Download ${f.name}`}><Download className="fam-icon" aria-hidden /></a>{manager && <IconButton icon={Trash2} label={`Remove ${f.name}`} onClick={() => setGone(f)} />}</span></li>)}</ul>{gone && <Confirm title="Remove this file?" text={`${gone.name} is removed from the server. This cannot be undone.`} yes="Remove" onYes={() => del(`/api/files/${gone.id}`)} onClose={() => setGone(null)} />}{void act}</> }

// ---- Lists that link ----
export type LinkRow = Omit<RowData, 'id'> & { id: string; to: string }
export function Links({ rows, tight, label }: { rows: LinkRow[]; tight?: boolean; label?: string }) { const go = useNavigate(); return <List label={label} tight={tight} rows={rows} onPick={id => go(rows.find(r => r.id === id)!.to)} /> }
export const Section = ({ title, action, children, level = 2 }: { title: string; action?: ReactNode; children: ReactNode; level?: 2 | 3 }) => { const H = level === 2 ? 'h2' : 'h3'; return <section className="pa-section"><header><H>{title}</H>{action && <div className="fam-line">{action}</div>}</header>{children}</section> }
export const Quiet = ({ children }: { children: ReactNode }) => <p className="fam-soft pa-quiet">{children}</p>
export const ActionTag = ({ action }: { action: Action }) => <Tag tone={action === 'change' ? 'late' : action === 'repair' ? 'soon' : undefined}>{ACTIONS[action]}</Tag>
export const problemState = (p: Problem) => p.status === 'closed' ? 'Closed' : p.status === 'job' ? 'Has a job' : 'Open'
export const jobRow = (j: Job, today: string, where?: string): LinkRow => { const live = j.status === 'open' || j.status === 'doing', w = j.due_date && live ? when(j.due_date, today, 7) : 'ok'; return { id: j.id, to: `/job/${j.id}`, title: j.title, text: [where, j.contractor ?? j.person].filter(Boolean).join(', ') || undefined, state: { tone: live ? w === 'ok' ? 'wait' : w : 'done', text: live ? j.due_date ? `${JOB_STATES[j.status]}, due ${inWords(j.due_date, today)}` : JOB_STATES[j.status] : j.status === 'done' ? `Done ${day(j.done_date)}` : 'Cancelled' } } }
export { cx }
export function useTitle(t: string) { useEffect(() => { document.title = t ? `${t} · ${APP.name}` : APP.name }, [t]) }

/** The pages that do not fit in the menu of a phone. */
export function MorePage() { useTitle('More'); const { money, manager } = useSession(); return <Frame><h1>More</h1><div className="pa-top"><Links rows={[['/rent', 'Rent', 'Who has paid, who is late, bank lines, letters'], ['/letting', 'Letting', 'Viewings, applications, new tenancies'], ['/messages', 'Messages', 'Email to tenants, owners and contractors'], ['/owners', 'Owners', 'Bills, statements, what goes to the owner'], ['/ahead', 'Looking ahead', 'What needs replacing in the coming years'], ['/settings', 'Settings', 'People, templates, export']].filter(([to]) => (money || !['/rent', '/owners', '/ahead'].includes(to)) && (manager || to === '/settings')).map(([to, title, text]) => ({ id: to, to, title, text }))} /></div></Frame> }
