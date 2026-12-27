import { useState } from 'react'
import { Mail, Plus } from 'lucide-react'
import { Button, Checkbox, Dialog, Empty, Field, Input, Note, Option, PageHead, State, useToast } from '../family'
import { http, post, refresh, useData } from '../lib/api'
import { useSession } from '../lib/session'
import { Day, Frame, LinkButton, Load, LongText, Quiet, Section, useAct, useTitle } from '../parts'
import type { Tenancy } from '../lib/types'

export type Message = { id: string; to_name: string; to_email: string; subject: string; body: string; state: 'waiting' | 'sent' | 'failed'; error: string; sent_at: string | null; created_at: string; property: string | null; person: string | null }
type To = { kind: 'tenant' | 'owner' | 'contractor'; id: string }
export function MessagesPage() {
  useTitle('Messages'); const { data, error } = useData<Message[]>('/api/messages'), { settings, admin } = useSession(), [write, setWrite] = useState(false)
  return <Frame><PageHead title="Messages" text="Every email to tenants, owners and contractors">{settings.mail && <Button kind="main" icon={Plus} onClick={() => setWrite(true)}>Write to tenants</Button>}</PageHead>{!settings.mail && <Note tone="soon" action={admin && <LinkButton to="/settings/general">Set up email</LinkButton>}>Email is not set up. You can still copy every letter and link, and send it yourself.</Note>}<Load data={data} error={error}>{data?.length ? <MessageList list={data} /> : settings.mail && <Empty icon={Mail} title="No messages yet" text="Write to one tenant or to many. Each person gets an own email." />}</Load>{write && <ToMany onClose={() => setWrite(false)} />}</Frame>
}
export function MessageList({ list }: { list: Message[] }) {
  const [open, setOpen] = useState<Message | null>(null), act = useAct()
  return <><ul className="fam-list">{list.map(m => <li key={m.id}><button className="fam-row" onClick={() => setOpen(m)}><span><b>{m.subject}</b><span className="fam-soft">{[m.to_name, m.property].filter(Boolean).join(', ')}</span></span><State tone={m.state === 'sent' ? 'done' : m.state === 'failed' ? 'late' : 'wait'}>{m.state === 'sent' ? 'Sent' : m.state === 'failed' ? 'Not sent' : 'On its way'}</State><Day value={m.sent_at ?? m.created_at} /></button></li>)}</ul>{open && <Dialog wide open onOpenChange={o => !o && setOpen(null)} title={open.subject} text={`To ${open.to_name}, ${open.to_email}${open.person ? `. Sent by ${open.person}` : ''}`} foot={open.state === 'failed' && <Button kind="main" onClick={() => void act(() => post(`/api/messages/${open.id}/again`), 'We try again').then(() => setOpen(null))}>Try again</Button>}>{open.error && <Note tone="late">{open.error}</Note>}<p className="pa-notes">{open.body}</p></Dialog>}</>
}
/** The messages of one house. */
export function HouseMessages({ property }: { property: string }) { const { data } = useData<Message[]>(`/api/messages?property=${property}`), { settings } = useSession(); return data?.length || settings.mail ? <Section title="Messages">{data?.length ? <MessageList list={data.slice(0, 20)} /> : <Quiet>None yet.</Quiet>}</Section> : null }
/** One message that somebody can still change before it goes. */
export function SendDialog({ to, name, subject, body, property, job, onClose, onSent }: { to: To[]; name: string; subject: string; body: string; property?: string | null; job?: string | null; onClose: () => void; onSent?: () => Promise<unknown> }) {
  const [s, setS] = useState(subject), [b, setB] = useState(body), [error, setError] = useState(''), [busy, setBusy] = useState(false), toast = useToast()
  const go = async () => { setBusy(true); setError(''); try { const r = await http('POST', '/api/messages', { to, subject: s, body: b, property_id: property ?? null, job_id: job ?? null }); await onSent?.(); await refresh(); toast(r.none.length ? `${r.queued} on their way. No address: ${r.none.join(', ')}` : 'On its way'); onClose() } catch (e) { setError((e as Error).message); setBusy(false) } }
  return <Dialog wide open onOpenChange={o => !o && onClose()} title={`Email to ${name}`} foot={<><Button onClick={onClose}>Cancel</Button><Button kind="main" icon={Mail} busy={busy} disabled={busy} onClick={() => void go()}>Send</Button></>}><div className="fam-stack"><Field label="Subject"><Input value={s} onChange={e => setS(e.target.value)} /></Field><Field label="Message"><LongText className="pa-letter" defaultValue={b} onChange={e => setB(e.target.value)} /></Field>{error && <p className="fam-error" role="alert">{error}</p>}</div></Dialog>
}
function ToMany({ onClose }: { onClose: () => void }) {
  const list = useData<{ tenancies: (Tenancy & { property: string; active: boolean })[] }>('/api/rent').data?.tenancies.filter(t => t.active) ?? [], [off, setOff] = useState<Set<string>>(new Set()), [next, setNext] = useState(false), on = list.filter(t => t.email && !off.has(t.id)), none = list.filter(t => !t.email)
  if (next) return <SendDialog to={on.map(t => ({ kind: 'tenant' as const, id: t.id }))} name={`${on.length} tenants`} subject="" body={'Kia ora {name},\n\n\n\nThis is about {address}.'} onClose={onClose} />
  return <Dialog wide open onOpenChange={o => !o && onClose()} title="Who gets it?" text="Each person gets an own email and does not see the others." foot={<><Button onClick={onClose}>Cancel</Button><Button kind="main" disabled={!on.length} onClick={() => setNext(true)}>Write to {on.length}</Button></>}><div>{list.filter(t => t.email).map(t => <Option key={t.id} control={<Checkbox checked={!off.has(t.id)} onCheckedChange={x => setOff(o => { const n = new Set(o); if (x) n.delete(t.id); else n.add(t.id); return n })} />}>{t.names} <span className="fam-soft">{t.property}</span></Option>)}</div>{none.length > 0 && <Note>No email address: {none.map(t => t.names).join(', ')}</Note>}</Dialog>
}
