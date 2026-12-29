// The inspection on a phone: a list of rooms, then one room at a time. After it is finished: the report.
import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { ArrowLeft, ArrowRight, Camera, Check, CircleAlert, CloudOff, CloudUpload, EyeOff, ListChecks, Printer, RotateCcw, Trash2 } from 'lucide-react'
import { Actions, Bar, Button, cx, Dialog, Empty, Field, IconButton, Input, Note, PageHead, Segmented, State, useToast } from '../family'
import { noticeText, visitFaults, back } from '../../shared/nz.ts'
import { ACTIONS, GRADES, type Action } from '../../shared/rules.ts'
import { del, FileBase, patch, post, refresh } from '../lib/api'
import { byName } from '../lib/bundle'
import { decide, fetchPack, Desk, entryKey, keepEnding, send, useOnline, usePack, useWaiting } from '../lib/offline'
import { useSession } from '../lib/session'
import { clock, FormDialog, ActionTag, Back, Change, choices, Confirm, Day, Due, Frame, Grade, GradeKey, Load, LongText, PhotoButtons, Pictures, Quiet, Section, useAct, useTitle } from '../parts'
import { SendDialog } from './Messages'
import { Last } from './Compare'
import type { Check as Tick, Entry, Item, Pack, Problem, Report, Room } from '../lib/types'

export function Inspection() {
  const { id = '', room } = useParams(), { user } = useSession(), { pack, error } = usePack(user.id, id), desk = useMemo(() => new Desk(user.id, id), [user.id, id]); useTitle(pack?.inspection.name ?? 'Inspection')
  if (!pack) return <Frame><Load data={null} error={error} /></Frame>
  if (pack.inspection.status === 'finished') return <Finished pack={pack} />
  const list = inOrder(pack), at = list.findIndex(r => r.id === room)
  return <Frame>{at >= 0 ? <OneRoom key={room} pack={pack} desk={desk} rooms={list} at={at} /> : <Overview pack={pack} rooms={list} />}</Frame>
}
const inOrder = (p: Pack) => { const f = new Map(p.floors.map(x => [x.id, x])); return [...p.rooms].sort((a, b) => f.get(a.floor_id)!.building_id.localeCompare(f.get(b.floor_id)!.building_id) || f.get(a.floor_id)!.level - f.get(b.floor_id)!.level || byName(a, b)) }
const entryOf = (p: Pack, room: string, item?: string | null) => p.entries.find(e => e.id === entryKey(p.inspection.id, room, item))
const beforeOf = (p: Pack, room: string, item: string | null = null) => p.before.find(b => b.room_id === room && b.item_id === item)
const isDone = (e?: Entry) => !!e && (!!e.grade || !!e.not_seen)

/** Is the work safe? Always in words. */
export function Sending() {
  const { user } = useSession(), w = useWaiting(user.id), on = useOnline()
  if (w.failed.length) return <Note tone="late" action={<div className="fam-line"><Button onClick={() => void decide(user.id, true)}>Try again</Button><Button kind="quiet" onClick={() => void decide(user.id, false)}>Let it go</Button></div>}>{w.failed.length} not accepted by the server: {w.failed[0].error}</Note>
  if (w.saving) return <p className="pa-sync" role="status"><CloudUpload className="fam-icon" aria-hidden />Saving on this device …</p>
  if (w.waiting) return <p className="pa-sync" role="status">{on ? <CloudUpload className="fam-icon" aria-hidden /> : <CloudOff className="fam-icon" aria-hidden />}{on ? `Sending ${w.waiting} …` : `No signal. ${w.waiting} saved on this device, sent later.`}</p>
  return <p className="pa-sync" role="status">{on ? <Check className="fam-icon" aria-hidden /> : <CloudOff className="fam-icon" aria-hidden />}{on ? 'All sent' : 'No signal. You can go on.'}</p>
}

function Overview({ pack: p, rooms }: { pack: Pack; rooms: Room[] }) {
  const go = useNavigate(), { user, today, manager } = useSession(), w = useWaiting(user.id), on = useOnline(), i = p.inspection, done = rooms.filter(r => isDone(entryOf(p, r.id))), next = rooms.find(r => !isDone(entryOf(p, r.id))), [end, setEnd] = useState(false), [edit, setEdit] = useState(false), act = useAct(), byFloor = p.floors.filter(f => rooms.some(r => r.floor_id === f.id)), other = !manager && i.assigned_to && i.assigned_to !== user.id
  return <><Back to="/inspections">Inspections</Back><PageHead title={i.name} text={p.property.name}>{manager && !p.entries.length && !p.problems.length && <Button kind="quiet" icon={Trash2} onClick={() => setEdit(true)}>Remove</Button>}</PageHead><Sending />
    {other && <Note tone="soon">This inspection is given to somebody else. You can look at it.</Note>}
    <div className="pa-progress"><Bar value={done.length / rooms.length * 100} label={`${done.length} of ${rooms.length} rooms`} /><span>{done.length} of {rooms.length} rooms</span>{i.due_date && <Due date={i.due_date} />}</div>
    {p.rental && <Visit pack={p} may={!other} />}{p.start && <Note>Compared with "{p.start.name}", <Day value={p.start.finished_at} />.</Note>}
    {byFloor.sort((a, b) => a.building_id.localeCompare(b.building_id) || a.level - b.level).map(f => <Section key={f.id} title={[f.name, p.buildings.length > 1 && p.buildings.find(b => b.id === f.building_id)?.name].filter(Boolean).join(', ')}><ul className="fam-list">{rooms.filter(r => r.floor_id === f.id).map(r => { const e = entryOf(p, r.id), n = p.problems.filter(x => x.room_id === r.id).length; return <li key={r.id}><button className="fam-row pa-roomrow" onClick={() => go(`/inspection/${i.id}/${r.id}`)}><span><b>{r.name}</b>{n > 0 && <span className="fam-soft">{n} {n === 1 ? 'problem' : 'problems'}</span>}</span>{e?.not_seen ? <State tone="wait">Not seen</State> : <Grade value={e?.grade} />}</button></li> })}</ul></Section>)}
    {!other && <Actions className="pa-bottom" items={[next ? { label: done.length ? `Go on: ${next.name}` : 'Start', icon: ArrowRight, onPress: () => go(`/inspection/${i.id}/${next.id}`) } : { label: 'Finish the inspection', icon: Check, onPress: () => setEnd(true) }, ...(next && done.length ? [{ label: 'Finish now', icon: ListChecks, onPress: () => setEnd(true) }] : [])]} />}
    {end && <Finish pack={p} left={rooms.length - done.length} ready={on && !w.saving && !w.waiting && !w.failed.length} onClose={() => setEnd(false)} />}{edit && <Confirm title="Remove this inspection?" text="Nobody has worked on it yet." yes="Remove" onYes={async () => { await del(`/api/inspections/${i.id}`); go('/inspections') }} onClose={() => setEdit(false)} />}{void act}{void today}</>
}
function Finish({ pack: p, left, ready, onClose }: { pack: Pack; left: number; ready: boolean; onClose: () => void }) {
  const [{ summary, meter }, setEnding] = useState(p.ending ?? { summary: p.inspection.summary, meter: p.inspection.meter }), ends = p.inspection.kind === 'in' || p.inspection.kind === 'out', [error, setError] = useState(''), [busy, setBusy] = useState(false), { user } = useSession()
  const put = (x: { summary?: string; meter?: string }) => { const all = { summary, meter, ...x }; setEnding(all); void keepEnding(user.id, p.inspection.id, all).catch(() => setError('It is not saved. This device may be full.')) }
  const go = async () => { setBusy(true); try { await send(user.id); await post(`/api/inspections/${p.inspection.id}/finish`, { summary, meter }); location.reload() } catch (e) { setError((e as Error).message); setBusy(false) } }
  return <Dialog open onOpenChange={o => !o && onClose()} title="Finish the inspection?" text="It becomes a report. After that, only a manager can open it again." foot={<><Button onClick={onClose}>Not yet</Button><Button kind="main" disabled={!ready || busy} busy={busy} onClick={() => void go()}>Finish</Button></>}>{left > 0 && <Note tone="soon">{left} {left === 1 ? 'room has' : 'rooms have'} no grade. The report will say so.</Note>}{!ready && <Note tone="soon">Something is not sent yet. Wait for a connection.</Note>}<Field label="Summary for the report"><LongText defaultValue={summary} onChange={e => put({ summary: e.target.value })} /></Field>{ends && <Field label="Water meter" help="If the tenant pays for water. A photo of the meter helps."><Input value={meter} onChange={e => put({ meter: e.target.value })} /></Field>}{error && <p className="fam-error" role="alert">{error}</p>}</Dialog>
}
/** When we go in, and when the tenant was told. The app only warns; a person decides. */
function Visit({ pack: p, may }: { pack: Pack; may: boolean }) {
  const i = p.inspection, { user, settings } = useSession(), toast = useToast(), [edit, setEdit] = useState(false), [mail, setMail] = useState(false), faults = p.tenancy ? visitFaults({ ...i, last_visit: p.last_visit, zone: settings.zone }) : [], ends = i.kind === 'in' || i.kind === 'out'
  const text = i.visit_at && noticeText({ names: p.tenancy?.names ?? '', address: [p.property.address, p.property.city].filter(Boolean).join(', '), when: clock(i.visit_at), person: user.name, organisation: settings.organisation, kind: i.kind })
  return <Section title="The visit" action={may && <><Button onClick={() => setEdit(true)}>{i.visit_at ? 'Change' : 'Set the time'}</Button>{text && !ends && <Button onClick={() => void navigator.clipboard.writeText(text).then(() => toast('The notice is copied', { text: 'Paste it in an email or a message.' }), () => toast('It cannot be copied here'))}>Copy the notice</Button>}{text && !ends && settings.mail && p.tenancy?.email && <Button onClick={() => setMail(true)}>Email it</Button>}</>}>
    {mail && text && p.tenancy && <SendDialog to={[{ kind: 'tenant', id: p.tenancy.id }]} name={p.tenancy.names} subject="Inspection of your home" body={text} onClose={() => setMail(false)} onSent={async () => { await patch(`/api/inspections/${i.id}`, { notice_at: new Intl.DateTimeFormat('sv-SE', { timeZone: settings.zone || undefined, dateStyle: 'short', timeStyle: 'short' }).format(new Date()).replace(' ', 'T') }); await fetchPack(user.id, i.id) }} />}
    <p>{i.visit_at ? clock(i.visit_at) : 'No time yet.'}{!ends && i.notice_at && <span className="fam-soft"> Notice given: {clock(i.notice_at)}.</span>}</p>{p.tenancy && <p className="fam-soft">{[p.tenancy.names, p.tenancy.phone, p.tenancy.email].filter(Boolean).join(', ')}</p>}
    {faults.length > 0 && <Note tone="soon">{faults.join(' ')} {i.visit_at && !i.notice_at && `Give it before ${clock(back(i.visit_at, 48))}.`}</Note>}{!p.tenancy && !ends && <p className="fam-soft">No tenant now, so no notice is needed.</p>}
    {edit && <FormDialog title="The visit" text="For a rental home: 48 hours of notice or more, not more than 14 days before, between 8 am and 7 pm, and not more than one time in 4 weeks." fields={[{ key: 'visit_at', label: 'We go in on', kind: 'datetime' }, ...(ends ? [] : [{ key: 'notice_at', label: 'The tenant got the notice on', kind: 'datetime' as const, help: 'Leave it empty until you sent it.' }])]} value={i} onClose={() => setEdit(false)} onSave={async v => { await patch(`/api/inspections/${i.id}`, v); await fetchPack(user.id, i.id); await refresh() }} />}</Section>
}

const empty = (room_id: string, item_id: string | null) => ({ room_id, item_id, grade: null as number | null, not_seen: 0, checks: {} as Record<string, Tick>, note: '' })
type Draft = ReturnType<typeof empty>
/** The form keeps its own values, so that an answer from the server never changes what somebody is typing. */
function useEntry(pack: Pack, desk: Desk, room: string, item: string | null) {
  const saved = entryOf(pack, room, item), [e, set] = useState<Draft>(() => saved ? { room_id: room, item_id: item, grade: saved.grade, not_seen: saved.not_seen, checks: saved.checks, note: saved.note } : empty(room, item)), last = useRef(e)
  const put = (x: Partial<Draft>) => { last.current = { ...last.current, ...x }; set(last.current); void desk.saveEntry(last.current).catch(() => alert('Not saved. This device may be full.')) }
  return [e, put] as const
}
export function GradePick({ value, onPick, small }: { value: number | null; onPick: (g: number) => void; small?: boolean }) {
  return <div className="pa-pick" role="group" aria-label="Grade" data-small={small || undefined}>{GRADES.map(g => <button key={g.grade} type="button" data-g={g.grade} aria-pressed={value === g.grade} onClick={() => onPick(g.grade)} title={g.means}><b>{g.grade}</b><span>{g.word}</span></button>)}</div>
}

function OneRoom({ pack: p, desk, rooms, at }: { pack: Pack; desk: Desk; rooms: Room[]; at: number }) {
  const room = rooms[at], go = useNavigate(), toast = useToast(), base = `/inspection/${p.inspection.id}`, [e, put] = useEntry(p, desk, room.id, null), was = beforeOf(p, room.id), items = p.items.filter(i => i.room_id === room.id).sort(byName), floor = p.floors.find(f => f.id === room.floor_id), key = entryKey(p.inspection.id, room.id), photos = p.files.filter(f => f.owner_type === 'entry' && f.owner_id === key), problems = p.problems.filter(x => x.room_id === room.id), known = p.known.filter(x => x.room_id === room.id), checks = p.inspection.template.filter(t => !t.kinds.length || t.kinds.includes(room.kind)), [problem, setProblem] = useState<Problem | null>(null), [help, setHelp] = useState(false)
  useEffect(() => { scrollTo(0, 0) }, [room.id])
  const newProblem = (title = '', item: string | null = null) => setProblem({ id: crypto.randomUUID(), property_id: p.property.id, room_id: room.id, item_id: item, inspection_id: p.inspection.id, title, note: '', action: 'repair', status: 'open', x: null, y: null, created_by: desk.user, created_at: new Date().toISOString(), closed_at: null })
  const add = async (type: 'entry' | 'problem', owner: string, files: File[]) => { try { for (const f of files) await desk.addPhoto(type, owner, f) } catch { toast('The photo is not saved', { text: 'This device may be full.' }) } }
  const next = rooms[at + 1], leave = () => go(next ? `${base}/${next.id}` : base, { replace: true })
  return <div className="pa-inspect"><div className="fam-ask-top"><Button data-icon="" aria-label="All rooms" onClick={() => go(base)}><ArrowLeft className="fam-icon" aria-hidden /></Button><Bar value={(at + 1) / rooms.length * 100} label={`Room ${at + 1} of ${rooms.length}`} /><span className="fam-num">{at + 1} / {rooms.length}</span></div><Sending />
    <h1>{room.name}</h1><p className="fam-soft">{floor?.name}. {was ? <>Before: {was.grade}, <Day value={was.graded_at} /></> : 'No grade before'}</p>
    <section className="fam-stack"><header className="pa-line"><h2>Grade</h2><Button kind="quiet" onClick={() => setHelp(true)}>What do they mean?</Button></header><GradePick value={e.grade} onPick={grade => put({ grade, not_seen: 0 })} />{e.grade ? <Change before={was?.grade} now={e.grade} /> : null}
      <Button icon={EyeOff} aria-pressed={!!e.not_seen} onClick={() => put(e.not_seen ? { not_seen: 0 } : { not_seen: 1, grade: null })}>{e.not_seen ? 'Not seen this time' : 'I could not see this room'}</Button></section>
    <section className="fam-stack"><h2>Photos</h2>{p.tenancy && <p className="fam-small fam-soft">Try not to show the belongings of the tenant.</p>}<Last room={room.id} photos={p.last_photos} /><PhotoButtons onFiles={f => add('entry', key, f)} /><Pictures files={photos} onRemove={f => void desk.remove('files', f.id)} /></section>
    <section className="fam-stack"><header className="pa-line"><h2>Problems</h2><Button icon={CircleAlert} onClick={() => newProblem()}>Add a problem</Button></header>{known.length > 0 && <Note>Known before: {known.map(k => k.title).join('; ')}</Note>}
      {problems.length > 0 && <ul className="fam-list">{problems.map(x => <li key={x.id} className="pa-problem"><div className="fam-line"><ActionTag action={x.action} /><b>{x.title}</b></div>{x.note && <p>{x.note}</p>}<Pictures files={p.files.filter(f => f.owner_type === 'problem' && f.owner_id === x.id)} onRemove={f => void desk.remove('files', f.id)} /><div className="fam-line"><PhotoButtons onFiles={f => add('problem', x.id, f)} /><Button kind="quiet" onClick={() => setProblem(x)}>Change</Button><IconButton icon={Trash2} label={`Remove ${x.title}`} onClick={() => void desk.remove('problems', x.id)} /></div></li>)}</ul>}</section>
    {checks.length > 0 && <section className="fam-stack"><h2>Check</h2><ul className="pa-checks">{checks.map(c => <li key={c.label}><span>{c.label}</span><Segmented label={c.label} value={e.checks[c.label] ?? ''} onChange={v => { put({ checks: { ...e.checks, [c.label]: v as Tick } }); if (v === 'problem') newProblem(c.label) }} items={[{ value: 'ok', label: 'OK' }, { value: 'problem', label: 'Problem' }, { value: 'na', label: 'None here' }]} /></li>)}</ul></section>}
    {items.length > 0 && <section className="fam-stack"><h2>Items</h2>{items.map(i => <OneItem key={i.id} pack={p} desk={desk} item={i} onProblem={() => newProblem('', i.id)} />)}</section>}
    <section><Field label="Notes"><LongText defaultValue={e.note} onChange={x => put({ note: x.target.value })} /></Field></section>
    <Actions className="pa-bottom" items={[{ label: next ? `Next: ${next.name}` : 'All rooms', icon: ArrowRight, onPress: leave }]} />
    {problem && <ProblemSheet problem={problem} items={items} onClose={() => setProblem(null)} onSave={async (x, f) => { await desk.saveProblem(x); await add('problem', x.id, f); setProblem(null) }} />}
    {help && <Dialog open onOpenChange={setHelp} title="The grades" text="1 is the best and 5 is the worst."><GradeKey more /></Dialog>}</div>
}
function OneItem({ pack: p, desk, item, onProblem }: { pack: Pack; desk: Desk; item: Item; onProblem: () => void }) {
  const [e, put] = useEntry(p, desk, item.room_id!, item.id), was = beforeOf(p, item.room_id!, item.id), key = entryKey(p.inspection.id, item.room_id!, item.id), files = p.files.filter(f => f.owner_type === 'entry' && f.owner_id === key), n = p.problems.filter(x => x.item_id === item.id).length
  return <details className="pa-oneitem"><summary><span><b>{item.name}</b><span className="fam-soft">{[item.make, item.model].filter(Boolean).join(' ')}{n ? ` ${n} ${n === 1 ? 'problem' : 'problems'}` : ''}</span></span><Grade value={e.grade} /></summary><div className="fam-stack"><GradePick small value={e.grade} onPick={grade => put({ grade, not_seen: 0 })} /><Change before={was?.grade} now={e.grade} /><PhotoButtons onFiles={async f => { for (const x of f) await desk.addPhoto('entry', key, x) }} /><Pictures files={files} onRemove={f => void desk.remove('files', f.id)} /><Input aria-label={`Note about ${item.name}`} placeholder="Note" defaultValue={e.note} onChange={x => put({ note: x.target.value })} /><Button icon={CircleAlert} onClick={onProblem}>Add a problem</Button></div></details>
}
function ProblemSheet({ problem, items, onSave, onClose }: { problem: Problem; items: Item[]; onSave: (p: Problem, files: File[]) => Promise<void>; onClose: () => void }) {
  const [x, set] = useState(problem), [files, setFiles] = useState<File[]>([]), [error, setError] = useState('')
  const save = () => x.title.trim() ? void onSave({ ...x, title: x.title.trim() }, files).catch(() => setError('It is not saved. This device may be full.')) : setError('Say what is wrong.')
  return <Dialog open onOpenChange={o => !o && onClose()} title="A problem" foot={<><Button onClick={onClose}>Cancel</Button><Button kind="main" onClick={save}>Save</Button></>}><form className="fam-stack" onSubmit={e => { e.preventDefault(); save() }}><Field label="What is wrong?"><Input autoFocus value={x.title} onChange={e => set({ ...x, title: e.target.value })} /></Field>
    <div className="fam-field"><span className="fam-label">What must happen?</span><Segmented label="What must happen?" value={x.action} onChange={v => set({ ...x, action: v as Action })} items={choices(ACTIONS)} /><span className="fam-help">{x.action === 'watch' ? 'Look again next time.' : x.action === 'repair' ? 'Fix it.' : 'Put in a new one.'}</span></div>
    {items.length > 0 && <Field label="Item"><select className="fam-input" value={x.item_id ?? ''} onChange={e => set({ ...x, item_id: e.target.value || null })}><option value="">The room itself</option>{items.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}</select></Field>}
    <Field label="More"><LongText defaultValue={x.note} onChange={e => set({ ...x, note: e.target.value })} /></Field><PhotoButtons onFiles={f => setFiles(o => [...o, ...f])} />{files.length > 0 && <p className="pa-sync"><Camera className="fam-icon" aria-hidden />{files.length} {files.length === 1 ? 'photo' : 'photos'}</p>}{error && <p className="fam-error" role="alert">{error}</p>}</form></Dialog>
}

function Finished({ pack: p }: { pack: Pack }) {
  const r = p.inspection.report, { manager } = useSession(), [ask, setAsk] = useState(false)
  return <Frame><div className="pa-noprint"><Back to={`/p/${p.property.id}/inspections`}>{p.property.name}</Back><div className="fam-line pa-reporttools"><Button kind="main" icon={Printer} onClick={() => void ready().then(() => print())}>Print or save as PDF</Button>{manager && <Button icon={RotateCcw} onClick={() => setAsk(true)}>Open again</Button>}</div></div>{r ? <ReportPage name={p.inspection.name} r={r} /> : <Empty icon={ListChecks} title="No report" text="Connect to the network and try again." />}{ask && <Confirm title="Open the inspection again?" text="The report goes away until somebody finishes the inspection again. The grades go out of the record until then." yes="Open again" danger={false} onYes={() => post(`/api/inspections/${p.inspection.id}/reopen`).then(() => location.reload())} onClose={() => setAsk(false)} />}</Frame>
}
/** Wait until every photo is there. */
const ready = () => Promise.all([...document.querySelectorAll<HTMLImageElement>('.pa-report img')].map(i => i.decode().catch(() => undefined)))
const CHECK = { ok: 'OK', problem: 'Problem', na: 'None here' }
export function ReportPage({ name, r }: { name: string; r: Report }) {
  const fileUrl = useContext(FileBase)
  const graded = r.rooms.filter(x => x.grade), count = [1, 2, 3, 4, 5].map(g => graded.filter(x => x.grade === g).length), worse = r.rooms.filter(x => x.before && x.grade && x.grade > x.before.grade), better = r.rooms.filter(x => x.before && x.grade && x.grade < x.before.grade), left = r.rooms.filter(x => !x.grade), Pics = ({ a }: { a: { id: string; caption: string }[] }) => a.length ? <div className="pa-reportpics">{a.map(f => <img key={f.id} src={fileUrl(f.id, 800)} alt={f.caption || 'Photo'} />)}</div> : null
  return <article className="pa-report"><header>{r.organisation && <p className="fam-soft">{r.organisation}</p>}<h1>{name}</h1><p>{r.property.name}{r.property.address && `, ${r.property.address}`}</p><p className="fam-soft">Finished <Day value={r.finished_at} /> by {r.person}</p>{r.tenant && <p className="fam-soft">Tenant: {r.tenant}</p>}{r.visit_at && <p className="fam-soft">Visit: {clock(r.visit_at)}</p>}{r.compared && <p className="fam-soft">"Before" is "{r.compared.name}", <Day value={r.compared.at} /></p>}{r.meter && <p>Water meter: {r.meter}</p>}</header>
    {r.summary && <p className="pa-summary">{r.summary}</p>}
    <table className="pa-counts"><thead><tr>{GRADES.map(g => <th key={g.grade}><Grade value={g.grade} /></th>)}<th>Not graded</th></tr></thead><tbody><tr>{count.map((n, i) => <td key={i}>{n}</td>)}<td>{left.length}</td></tr></tbody></table>
    <p>{[`${graded.length} of ${r.rooms.length} rooms have a grade.`, worse.length ? `Worse than before: ${worse.map(x => x.name).join(', ')}.` : '', better.length ? `Better than before: ${better.map(x => x.name).join(', ')}.` : ''].filter(Boolean).join(' ')}</p>
    <h2>What must be done</h2>{r.problems.length ? <ul className="pa-reportlist">{(['change', 'repair', 'watch'] as Action[]).flatMap(a => r.problems.filter(x => x.action === a)).map(x => <li key={x.id}><div className="fam-line"><ActionTag action={x.action} /><b>{x.title}</b><span className="fam-soft">{[x.room, x.item].filter(Boolean).join(', ')}</span></div>{x.note && <p>{x.note}</p>}<Pics a={x.photos} /></li>)}</ul> : <Quiet>Nothing was reported.</Quiet>}
    <h2>Room by room</h2>{r.rooms.map(x => <section key={x.room_id} className={cx('pa-reportroom')}><div className="pa-line"><h3>{x.name} <span className="fam-soft">{x.floor}{new Set(r.rooms.map(y => y.building)).size > 1 && `, ${x.building}`}</span></h3><span className="fam-line">{x.not_seen ? 'Not seen' : <><Grade value={x.grade} /><Change before={x.before?.grade} now={x.grade} /></>}</span></div>{x.note && <p>{x.note}</p>}{Object.keys(x.checks).length > 0 && <p className="fam-small">{Object.entries(x.checks).map(([k, v]) => `${k}: ${CHECK[v]}`).join(' · ')}</p>}{x.items.map(i => <div key={i.item_id} className="pa-line pa-reportitem"><span>{i.name}{i.note && <span className="fam-soft">: {i.note}</span>}</span>{i.not_seen ? 'Not seen' : <span className="fam-line"><Grade value={i.grade} /><Change before={i.before?.grade} now={i.grade} /></span>}</div>)}<Pics a={[...x.photos, ...x.items.flatMap(i => i.photos)]} /></section>)}
    {(r.kind === 'in' || r.kind === 'out') && <><h2>Signatures</h2><p className="fam-small">Sign only if you agree with everything in this report.</p><div className="pa-sign">{['Landlord or manager', 'Tenant'].map(x => <div key={x}><span>{x}</span><span>Date</span></div>)}</div></>}<h2>The grades</h2><GradeKey more /><p className="fam-small fam-soft">This report shows what one person could see on the day. It is not a structural, fire or safety survey. Hidden parts were not opened.</p></article>
}
