// The parts that every person uses to follow a request: the state, who must act, and the messages.
import { useState } from 'react'
import { Navigate, useParams } from 'react-router'
import { Send, Wrench } from 'lucide-react'
import { Button, Checkbox, Facts, Field, Note, Option, PageHead, Segmented, State } from '../family'
import type { Side, Stage } from '../../shared/request.ts'
import { http, post, useData } from '../lib/api'
import { SIDES, toneOf, WORDS } from '../lib/request'
import { useSession } from '../lib/session'
import { Back, Cash, clock, Day, FormDialog, Frame, LinkButton, Load, LongText, Pictures, Quiet, Section, useAct, useTitle } from '../parts'
import { JobForm } from '../forms'
import type { Bundle, Contractor, FileRow, Job, Problem, Property } from '../lib/types'

export type ThreadNote = { id: string; at: string; text: string; mine: boolean; from: Side; name: string; to: Side[] }
export const StageState = ({ stage, next, me }: { stage: Stage; next: Side | null; me: Side }) => <State tone={toneOf(stage, next, me)}>{WORDS[me][stage]}</State>
/** One line that says who must act now. */
export function Turn({ stage, next, me }: { stage: Stage; next: Side | null; me: Side }) { return <div className="pa-turn"><StageState stage={stage} next={next} me={me} /><span className="fam-small fam-soft">{next === null ? 'Nobody has to do anything now.' : next === me ? 'It is your turn.' : next === 'office' && me !== 'office' ? 'It is our turn.' : `Next: ${SIDES[next].toLowerCase()}.`}</span></div> }

const named = (s: Side, me: Side) => s === me ? 'you' : SIDES[s].toLowerCase()
function Lines({ notes, me }: { notes: (ThreadNote | OfficeNote)[]; me: Side }) {
  if (!notes.length) return <Quiet>No messages yet.</Quiet>
  return <ul className="pa-thread">{notes.map(n => { const readers = me === 'office' ? (n.to as OfficeNote['to']).map(t => t.name || SIDES[t.kind]) : [...(n.from === 'office' ? [] : ['the office']), ...(n.from !== me ? ['you'] : []), ...(n.to as Side[]).filter(k => k !== 'office').map(k => named(k, me))]
    return <li key={n.id} data-mine={n.mine || undefined}><div className="pa-line"><b>{n.mine ? 'You' : n.name || SIDES[n.from]}</b><span className="fam-small fam-soft"><Day value={n.at} /></span></div><p className="pa-notes">{n.text}</p><span className="fam-small fam-soft">{readers.length ? `Can read it: ${readers.join(', ')}` : 'Only the office reads it'}</span></li> })}</ul>
}
/** Messages for a tenant, an owner or maintenance. `other` is the one more person who can read it, when there is one. */
export function Thread({ notes, me, path, other, open, again }: { notes: ThreadNote[]; me: Side; path: string; other?: { field: 'work' | 'tenant'; label: string } | null; open: boolean; again: () => Promise<void> }) {
  const [text, setText] = useState(''), [both, setBoth] = useState('office'), [busy, setBusy] = useState(false), [error, setError] = useState(''), more = !!other && both === 'both'
  const send = async () => { if (!text.trim()) return setError('Write the message first.'); setBusy(true); setError(''); try { await http('POST', path, { text, ...(more ? { [other!.field]: true } : {}) }); setText(''); await again() } catch (e) { setError((e as Error).message) } setBusy(false) }
  return <Section title="Messages"><Lines notes={notes} me={me} />{open && <form className="fam-stack pa-top" onSubmit={e => { e.preventDefault(); void send() }}><Field label="Write a message"><LongText value={text} maxLength={3000} onChange={e => setText(e.target.value)} /></Field>
    {other && <Segmented label="Who can read it?" value={both} onChange={setBoth} items={[{ value: 'office', label: 'The office only' }, { value: 'both', label: `The office and ${other.label}` }]} />}<p className="fam-small fam-soft">{more ? `The office and ${other!.label} can read this. Nobody else.` : 'Only the office can read this.'}</p>{error && <p className="fam-error" role="alert">{error}</p>}<div><Button type="submit" icon={Send} busy={busy} disabled={busy}>Send the message</Button></div></form>}</Section>
}

// ---- The office ----
type OfficeNote = Omit<ThreadNote, 'to'> & { to: { kind: Exclude<Side, 'office'>; name: string }[] }
export type OfficeRequest = { today: string; id: string; stage: Stage; next: Side | null; problem: Problem | null; job: (Job & { access: string; visit_at: string | null; finished_text: string; fixed: string }) | null; property: Property; tenant: { id: string; names: string; phone: string } | null; who: { name: string; contractor: boolean; phone: string } | null; limit: number | null; bill: number | null; over: boolean; photos: FileRow[]; to: { kind: Exclude<Side, 'office'>; ref: string; name: string }[]; notes: OfficeNote[] }
export function RequestBox({ id, live }: { id: string; live: boolean }) {
  const { data: r } = useData<OfficeRequest>(`/api/requests/${id}`), { money } = useSession(), act = useAct(), [send, setSend] = useState(false), [text, setText] = useState(''), [on, setOn] = useState<string[]>([]), [error, setError] = useState(''); if (!r) return null
  const key = (t: { kind: string; ref: string }) => `${t.kind} ${t.ref}`, to = r.to.filter(t => on.includes(key(t))), j = r.job
  const write = async () => { if (!text.trim()) return setError('Write the message first.'); setError(''); try { await post(`/api/requests/${r.id}/notes`, { text, to: to.map(({ kind, ref }) => ({ kind, ref })) }); setText(''); await act(async () => undefined) } catch (e) { setError((e as Error).message) } }
  return <><Section title="Where it is" action={live && j && !j.finished_at && <Button icon={Send} onClick={() => setSend(true)}>{r.who ? 'Send to somebody else' : 'Send to maintenance'}</Button>}><Turn stage={r.stage} next={r.next} me="office" />
    <Facts rows={[...(r.who ? [{ name: 'Who does it', value: <>{r.who.name}{r.who.phone && <>, <a href={`tel:${r.who.phone}`}>{r.who.phone}</a></>}</> }] : []), ...(j?.visit_at ? [{ name: 'Time', value: clock(j.visit_at) }] : []), ...(r.tenant ? [{ name: 'Tenant', value: <>{r.tenant.names}{r.tenant.phone && <>, <a href={`tel:${r.tenant.phone}`}>{r.tenant.phone}</a></>}</> }] : []), ...(j?.access ? [{ name: 'How to get in', value: j.access }] : []), ...(j?.finished_text ? [{ name: 'They wrote', value: j.finished_text }] : [])]} />
    {live && r.limit !== null && j && j.estimate == null && <Note tone="soon">No expected cost is written down, so the owner is not asked. The owner wants to be asked above <Cash value={r.limit} />.</Note>}{r.over && <Note tone="late">The bill is above the limit of the owner, and the owner did not say yes to it. Speak with the owner.</Note>}
    {money && ['owner', 'above', 'no'].includes(r.stage) && <div className="fam-line"><Button kind="quiet" onClick={() => void act(() => post(`/api/jobs/${j!.id}/urgent`), 'The work can go on')}>Urgent: go on without the owner</Button></div>}</Section>
    <Section title="Messages"><Lines notes={r.notes} me="office" /><form className="fam-stack pa-top" onSubmit={e => { e.preventDefault(); void write() }}><Field label="Write a message"><LongText value={text} maxLength={3000} onChange={e => setText(e.target.value)} /></Field>{r.to.length > 0 && <fieldset className="pa-readers"><legend>Who can read it?</legend>{r.to.map(t => <Option key={key(t)} control={<Checkbox checked={on.includes(key(t))} onCheckedChange={x => setOn(o => x ? [...o, key(t)] : o.filter(k => k !== key(t)))} />}>{t.name}, {SIDES[t.kind].toLowerCase()}</Option>)}</fieldset>}
      <p className="fam-small fam-soft">{to.length ? `The office and ${to.map(t => t.name).join(', ')} can read this.` : 'A note for the office. Nobody outside can read it.'}</p>{error && <p className="fam-error" role="alert">{error}</p>}<div><Button type="submit" icon={Send}>{to.length ? 'Send the message' : 'Save the note'}</Button></div></form></Section>{send && j && <SendJob job={j.id} access={j.access} onClose={() => setSend(false)} />}</>
}
function SendJob({ job, access, onClose }: { job: string; access: string; onClose: () => void }) {
  const people = useData<{ id: string; name: string; worker?: number; active: number }[]>('/api/people').data, c = useData<Contractor[]>('/api/contractors').data; if (!people || !c) return null
  const items = [...people.filter(p => p.worker && p.active).map(p => ({ value: `u${p.id}`, label: `${p.name}, own maintenance` })), ...c.filter(x => !x.archived).map(x => ({ value: `c${x.id}`, label: [x.name, x.trade].filter(Boolean).join(', ') }))]
  return <FormDialog title="Send the job" text="They see it on their page and say yes or no. If the cost is above the limit of the owner, the owner is asked first." save="Send" fields={[{ key: 'who', label: 'To', kind: 'select', items }, { key: 'access', label: 'How to get in', kind: 'long', help: 'Key, gate, dog. Only the person who does the job reads this.' }]} value={{ access }} onClose={onClose} onSave={v => { if (!v.who) throw new Error('First add a contractor, or invite a maintenance person, under Settings.'); return post(`/api/jobs/${job}/send`, { [v.who[0] === 'u' ? 'user_id' : 'contractor_id']: v.who.slice(1), access: v.access }) }} />
}
/** A report without a job yet. */
export function RequestPage() {
  const { id = '' } = useParams(), { data: r, error } = useData<OfficeRequest>(`/api/requests/${id}`), b = useData<Bundle>(r && !r.job ? `/api/properties/${r.property.id}` : null).data, act = useAct(), [make, setMake] = useState(false), p = r?.problem; useTitle(p?.title ?? 'Request')
  if (r?.job) return <Navigate to={`/job/${r.job.id}`} replace />
  return <Frame><Back to="/maintenance/problems">Problems</Back><Load data={r} error={error}>{r && p && <><PageHead title={p.title} text={r.property.name}>{p.status === 'open' && <><Button kind="main" icon={Wrench} onClick={() => setMake(true)}>Make a job</Button><Button onClick={() => void act(() => post(`/api/problems/${p.id}/close`), 'Closed')}>Close, no job needed</Button></>}</PageHead>
    <div className="fam-two"><div>{!!p.urgent && <Note tone="late">The tenant says it is urgent.</Note>}{p.note && <Section title={p.created_by.startsWith('tenant:') ? 'The tenant wrote' : 'More'}><p className="pa-notes">{p.note}</p></Section>}<Section title="Photos">{r.photos.length ? <Pictures files={r.photos} /> : <Quiet>No photos.</Quiet>}</Section></div><div><RequestBox id={p.id} live={p.status !== 'closed'} /><LinkButton to={`/p/${r.property.id}/maintenance`} kind="quiet">Open the house</LinkButton></div></div></>}</Load>{make && b && p && <JobForm b={b} problem={p} onClose={() => setMake(false)} />}</Frame>
}
