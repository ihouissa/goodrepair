// One room or one item, with its whole record.
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { CircleAlert, MapPin, MoreHorizontal, Pencil, Plus, Trash2, Wrench } from 'lucide-react'
import { Button, Facts, Menu, Note, PageHead } from '../family'
import { ITEM_KINDS, ROOM_KINDS } from '../../shared/rules.ts'
import { area } from '../../shared/geometry.ts'
import { del, patch, useData } from '../lib/api'
import { byName, history, latest, whereIs } from '../lib/bundle'
import { useSession } from '../lib/session'
import type { Bundle, Problem } from '../lib/types'
import { BeforeNow } from './Compare'
import { Coin, Back, Cash, Change, Confirm, Day, Documents, DOCUMENTS, Due, Frame, Grade, GradeChart, jobRow, LinkButton, Links, Load, PhotoButtons, PickFile, Pictures, Quiet, Section, useAct, useTitle, useUpload } from '../parts'
import { ItemForm, JobForm, ProblemForm, RoomForm, ScheduleForm } from '../forms'
import { every, Happened, ProblemList } from './Property'

export function Place() {
  const { id = '', room: rid, item: iid } = useParams(), { data: b, error } = useData<Bundle>(`/api/properties/${id}`), { manager, money, settings } = useSession(), go = useNavigate(), up = useUpload(), act = useAct()
  const [open, setOpen] = useState<'edit' | 'item' | 'problem' | 'job' | 'plan' | 'gone' | Problem | null>(null), close = () => setOpen(null)
  const room = b?.rooms.find(r => r.id === (rid ?? b.items.find(i => i.id === iid)?.room_id)), item = b?.items.find(i => i.id === iid), it = rid ? room : item; useTitle(it?.name ?? '')
  if (!b || !it) return <Frame><Load data={null} error={b ? { status: 404, message: '', name: '' } : error} /></Frame>
  const is = rid ? (x: { room_id: string | null; item_id: string | null }) => x.room_id === rid || b.items.some(i => i.id === x.item_id && i.room_id === rid) : (x: { item_id: string | null }) => x.item_id === iid
  const l = latest(b), g = l.get(it.id), grades = b.grades.filter(x => x.grade && (rid ? x.room_id === rid && !x.item_id : x.item_id === iid)), problems = b.problems.filter(p => p.status !== 'closed' && is(p)), jobs = b.jobs.filter(is), plans = b.schedules.filter(is), floor = b.floors.find(f => f.id === (rid ? room?.floor_id : item?.floor_id))
  const own = b.files.filter(f => f.owner_id === it.id), taken = b.files.filter(f => f.kind === 'photo' && (f.owner_type === 'entry' ? (rid ? f.owner_id.split('.')[1] === rid : f.owner_id.split('.')[2] === iid) : f.owner_type === 'problem' ? b.problems.some(p => p.id === f.owner_id && is(p)) : f.owner_type === 'job' && jobs.some(j => j.id === f.owner_id)))
  const kind = rid ? 'room' : 'item', preset = { room_id: room?.id ?? null, item_id: item?.id ?? null }, size = rid && room!.points.length && floor?.scale ? `${area(room!.points, floor.scale).toFixed(1)} m²` : null
  const from = (f: { owner_type: string; created_at: string; phase: string }) => `${f.owner_type === 'entry' ? 'Inspection' : f.owner_type === 'problem' ? 'Problem' : f.owner_type === 'job' ? `Job${f.phase ? `, ${f.phase}` : ''}` : ''}`
  return <Coin value={b.property.currency ?? null}><Frame><Back to={item?.room_id ? `/p/${id}/room/${item.room_id}` : `/p/${id}/${rid ? 'places' : 'items'}`}>{item?.room_id ? room?.name : b.property.name}</Back>
    <PageHead title={it.name} text={[rid ? ROOM_KINDS[room!.kind as 'other'] : ITEM_KINDS[item!.kind as 'other'], whereIs(b, rid ? { floor_id: room!.floor_id } : { room_id: item!.room_id, floor_id: item!.floor_id }), size].filter(Boolean).join(', ')}>
      {floor && <LinkButton to={`/p/${id}/plan/${floor.id}?${kind}=${it.id}`} icon={MapPin}>On the plan</LinkButton>}<Button icon={CircleAlert} kind="main" onClick={() => setOpen('problem')}>Report a problem</Button>
      {manager && <Menu trigger={<Button data-icon="" aria-label={`More for this ${kind}`}><MoreHorizontal className="fam-icon" aria-hidden /></Button>} items={[{ label: 'Change', icon: Pencil, onPick: () => setOpen('edit') }, { label: 'Add a job', icon: Wrench, onPick: () => setOpen('job') }, { label: 'Add repeating work', icon: Plus, onPick: () => setOpen('plan') }, { label: 'Remove', icon: Trash2, danger: true, onPick: () => setOpen('gone') }]} />}</PageHead>
    {it.archived > 0 && <Note tone="soon" action={manager && <Button onClick={() => void act(() => patch(`/api/${kind}s/${it.id}`, { archived: false }), 'It is back')}>Put it back</Button>}>This {kind} was removed. Its record stays.</Note>}
    <div className="fam-two"><div>
      <Section title="Condition"><div className="fam-line pa-now"><Grade value={g?.now.grade} />{g && <><Change before={g.before?.grade} now={g.now.grade} /><span className="fam-soft"><Day value={g.now.finished_at} /></span></>}</div>{g?.now.note && <p className="pa-notes">{g.now.note}</p>}<GradeChart rows={grades.map(x => ({ grade: x.grade!, at: x.finished_at, name: x.inspection }))} /></Section>
      {problems.length > 0 && <Section title="Open problems"><ProblemList b={b} problems={problems} onJob={setOpen} /></Section>}
      <Section title="Photos" action={manager && <PhotoButtons busy={up.busy} onFiles={f => up.send({ owner_type: kind, owner_id: it.id, kind: 'photo' }, f)} />}>{taken.length + own.filter(f => f.kind === 'photo').length ? <Pictures files={[...own.filter(f => f.kind === 'photo'), ...taken]} text={from} onRemove={manager ? f => void act(() => del(`/api/files/${f.id}`), 'Removed') : undefined} /> : <Quiet>No photos yet.</Quiet>}</Section>
      <BeforeNow files={taken.filter(f => f.owner_type === 'entry')} />
      <Section title="Record">{(h => h.length ? <ul className="fam-list">{h.map(e => <Happened key={e.id} e={e} />)}</ul> : <Quiet>Nothing yet. Grades, problems and jobs come here by themselves.</Quiet>)(history(b, is))}</Section></div>
    <div>{item && <Section title="Details"><Facts rows={[{ name: 'Make', value: item.make || '–' }, { name: 'Model', value: item.model || '–' }, { name: 'Serial number', value: item.serial || '–' }, { name: 'How many', value: item.quantity }, { name: 'Installed', value: item.install_date ? <Day value={item.install_date} /> : '–' }, { name: 'Expected life', value: item.life_years ? `${item.life_years} years` : '–' }, ...(money ? [{ name: 'Cost to replace', value: item.cost == null ? '–' : <Cash value={item.cost} /> }] : []), { name: 'Warranty', value: item.warranty_until ? <Due date={item.warranty_until} soon={60} word="Ends" /> : '–' }, { name: 'Supplier', value: item.supplier || '–' }]} /></Section>}
      {it.notes && <Section title="Notes"><p className="pa-notes">{it.notes}</p></Section>}
      {rid && <Section title="Items here" action={manager && <Button kind="quiet" icon={Plus} onClick={() => setOpen('item')}>Add</Button>}>{(a => a.length ? <Links tight rows={a.map(i => ({ id: i.id, to: `/p/${id}/item/${i.id}`, title: i.name, text: [i.make, i.model].filter(Boolean).join(' '), end: <Grade small value={l.get(i.id)?.now.grade} /> }))} /> : <Quiet>None.</Quiet>)(b.items.filter(i => i.room_id === rid && !i.archived).sort(byName))}</Section>}
      <Section title="Jobs">{jobs.length ? <Links tight rows={jobs.map(j => jobRow(j, b.today))} /> : <Quiet>None.</Quiet>}</Section>
      {plans.length > 0 && <Section title="Repeating work"><ul className="fam-list" data-tight>{plans.map(s => <li key={s.id} className="fam-row"><span><b>{s.title}</b><span className="fam-soft">{every(s)}</span></span><span data-under><Due date={s.next_due} soon={14} /></span></li>)}</ul></Section>}
      <Section title="Documents" action={manager && <PickFile label="Add" kind="quiet" accept={DOCUMENTS} multiple busy={up.busy} onFiles={f => up.send({ owner_type: kind, owner_id: it.id, kind: 'document' }, f)} />}>{(d => d.length ? <Documents files={d} manager={manager} /> : <Quiet>Manuals, invoices, warranty papers.</Quiet>)(own.filter(f => f.kind === 'document'))}</Section></div></div>
    {open === 'edit' && (rid ? <RoomForm b={b} room={room!} onClose={close} /> : <ItemForm b={b} item={item} onClose={close} />)}{open === 'item' && <ItemForm b={b} preset={{ room_id: room!.id }} onClose={close} />}{open === 'problem' && <ProblemForm b={b} preset={preset} onClose={close} />}{open === 'job' && <JobForm b={b} preset={preset} onClose={close} />}{open === 'plan' && <ScheduleForm b={b} preset={preset} onClose={close} />}{open && typeof open === 'object' && <JobForm b={b} problem={open} onClose={close} />}
    {open === 'gone' && <Confirm title={`Remove ${it.name}?`} text="With a record, it leaves the plan and the lists, but the record stays. Without a record, it is deleted." yes="Remove" onYes={() => del(`/api/${kind}s/${it.id}`).then(() => go(`/p/${id}/${rid ? 'places' : 'items'}`))} onClose={close} />}{void settings}</Frame></Coin>
}
