// Who outside the office has an account: invite, and stop.
import { useEffect, useRef, useState } from 'react'
import { Copy, Mail, Plus, UserPlus } from 'lucide-react'
import { Button, Dialog, Field, Input, Loading, Note, Tag, useToast } from '../family'
import { del, http, useData } from '../lib/api'
import { useSession } from '../lib/session'
import { Confirm, Day, FormDialog, Load, Quiet, Section, useAct, useTitle } from '../parts'
import { SignIn } from './SignIn'
import { SendDialog } from './Messages'
import type { Contractor } from '../lib/types'

export type PartKind = 'tenant' | 'owner' | 'contractor' | 'worker'
type Line = { id: string; kind: PartKind; ref_id: string; person: string; email: string; name: string; property: string | null; ends_on?: string }
type Access = { parts: Line[]; invites: Line[] }
export const PART: Record<PartKind, string> = { tenant: 'Tenant', owner: 'Owner', contractor: 'Contractor', worker: 'Own maintenance' }
/** The invitation is shown one time. Without a mail server the manager copies it. */
function Invite({ kind, id, name = '', email = '', onClose }: { kind: PartKind; id: string; name?: string; email?: string; onClose: () => void }) {
  const { settings } = useSession(), toast = useToast(), [url, setUrl] = useState(''), [sent, setSent] = useState(''), [who, setWho] = useState(''), [mail, setMail] = useState(false), words = `Hello ${who},\n\nThis is your invitation to ${settings.organisation || 'our property app'}. Open it and choose a password:\n${url}\n\nIt works one time, for 14 days. Please do not give it to other people.`
  if (mail && kind !== 'worker') return <SendDialog to={[{ kind, id }]} name={name} subject="Your invitation" body={words} onClose={onClose} />
  if (url) return <Dialog open onOpenChange={o => !o && onClose()} title="The invitation" text={`Send it only to ${who}. It works one time, for 14 days. It is shown only now.`} foot={<>{settings.mail && kind !== 'worker' && email && email === sent && <Button icon={Mail} onClick={() => setMail(true)}>Email it</Button>}<Button icon={Copy} onClick={() => void navigator.clipboard.writeText(words).then(() => toast('Copied'), () => toast('It cannot be copied here'))}>Copy a message</Button><Button kind="main" icon={Copy} onClick={() => void navigator.clipboard.writeText(url).then(() => toast('Copied'), () => toast('It cannot be copied here'))}>Copy the link</Button></>}><p className="pa-url">{url}</p></Dialog>
  return <InviteForm kind={kind} name={name} email={email} onClose={onClose} onSave={async v => { const r = await http('POST', '/api/invites', { kind, ref_id: id, ...v }); setWho(v.name); setSent(v.email); setUrl(location.origin + r.path) }} />
}
function InviteForm({ kind, name, email, onSave, onClose }: { kind: PartKind; name: string; email: string; onSave: (v: { name: string; email: string }) => Promise<void>; onClose: () => void }) {
  // FormDialog closes after saving; here the next step is the link, so closing is left to the person
  const saved = useRef(false)
  return <FormDialog title={`Invite: ${PART[kind].toLowerCase()}`} text="They choose their own password. They see only what belongs to them." save="Make the invitation" fields={[{ key: 'name', label: 'Name of the person', need: true }, { key: 'email', label: 'Email', kind: 'email', need: true, help: 'They sign in with it.' }]} value={{ name, email }} onClose={() => { if (!saved.current) onClose() }} onSave={async v => { saved.current = true; try { await onSave(v) } catch (e) { saved.current = false; throw e } }} />
}
function Lines({ d, full }: { d: Access; full?: boolean }) {
  const act = useAct(), [stop, setStop] = useState<Line | null>(null), row = (l: Line, waiting: boolean) => <li key={l.id} className="fam-row"><span><b>{l.person}</b><span className="fam-soft">{full ? [PART[l.kind], l.kind === 'worker' ? '' : l.name, l.property].filter(Boolean).join(', ') : l.email}</span></span><span className="fam-small fam-soft">{full && l.email} {waiting && <Tag>Invited, until <Day value={l.ends_on} /></Tag>}</span><span className="fam-line pa-end">{waiting ? <Button onClick={() => void act(() => del(`/api/invites/${l.id}`), 'The invitation is taken back')}>Take back</Button> : <Button onClick={() => setStop(l)}>Stop access</Button>}</span></li>
  return <>{d.parts.length + d.invites.length > 0 ? <ul className="fam-list">{d.parts.map(l => row(l, false))}{d.invites.map(l => row(l, true))}</ul> : <Quiet>Nobody yet.</Quiet>}{stop && <Confirm title={`Stop the access of ${stop.person}?`} text="It stops at once. Their requests and messages stay in the record. If they have no other access, the account is removed." yes="Stop access" onYes={() => del(`/api/parts/${stop.id}`)} onClose={() => setStop(null)} />}</>
}
/** On the page of a tenancy or an owner. */
export function AccessFor({ kind, id, name, email }: { kind: 'tenant' | 'owner'; id: string; name: string; email: string }) {
  const { data } = useData<Access>('/api/access'), [add, setAdd] = useState(false), mine = (l: Line) => l.kind === kind && l.ref_id === id; if (!data) return null
  return <><Lines d={{ parts: data.parts.filter(mine), invites: data.invites.filter(mine) }} /><div className="fam-line pa-top"><Button icon={UserPlus} onClick={() => setAdd(true)}>Invite</Button></div>{add && <Invite kind={kind} id={id} name={name} email={email} onClose={() => setAdd(false)} />}</>
}
export function AccountsList() {
  const { data, error } = useData<Access>('/api/access'), { admin } = useSession(), c = useData<Contractor[]>('/api/contractors').data?.filter(x => !x.archived) ?? [], [pick, setPick] = useState(false), [add, setAdd] = useState<{ kind: PartKind; id: string; name: string; email: string } | null>(null)
  return <Section title="Accounts outside the office" action={admin && <Button icon={Plus} kind="main" onClick={() => setPick(true)}>Invite maintenance</Button>}><p className="fam-soft">Tenants, owners and maintenance people who sign in. You invite a tenant on the page of the tenancy, and an owner on the page of the owner.</p><Load data={data} error={error}>{data && <Lines d={data} full />}</Load>
    {pick && <FormDialog title="Invite maintenance" save="Go on" fields={[{ key: 'who', label: 'Who is it?', kind: 'select', items: [{ value: 'worker', label: 'Our own maintenance person' }, ...c.map(x => ({ value: x.id, label: [x.name, x.trade].filter(Boolean).join(', ') }))], help: 'A new contractor: first add it under Contractors.' }]} onClose={() => setPick(false)} onSave={async v => { const x = c.find(y => y.id === v.who); setAdd(x ? { kind: 'contractor', id: x.id, name: x.name, email: x.email } : { kind: 'worker', id: '', name: '', email: '' }) }} />}{add && <Invite kind={add.kind} id={add.id} name={add.name} email={add.email} onClose={() => setAdd(null)} />}</Section>
}

/** The person opens the invitation. The code is after the #, so it never goes to a server log. */
export function Join() {
  useTitle('Your invitation'); const [token] = useState(() => location.hash.slice(1)), [d, setD] = useState<{ organisation: string; name: string; email: string; kind: PartKind; what: string; known: boolean; here: boolean } | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { http('POST', '/api/join/look', { token }).then(setD, e => setError(e.message)) }, [token])
  const join = async (body: object = {}) => { setBusy(true); setError(''); try { await http('POST', '/api/join', { token, ...body }); location.replace('/my') } catch (e) { setError((e as Error).message); setBusy(false) } }
  if (!d) return <main className="pa-signin">{error ? <div className="fam-stack"><h1>This invitation does not work</h1><p>{error}</p><a className="fam-btn" data-kind="plain" href="/">Sign in</a></div> : <Loading />}</main>
  const head = <><p className="fam-soft">{d.organisation}</p><h1>Hello {d.name}</h1><p>{PART[d.kind]}{d.what && `: ${d.what}`}</p></>
  if (d.known && !d.here) return <><SignIn setup={false} again={() => join()} note={<>{head}<Note>You have an account already. Sign in with {d.email}, and this is added to it.</Note>{error && <p className="fam-error" role="alert">{error}</p>}</>} /></>
  if (d.here) return <main className="pa-signin"><div className="fam-stack">{head}{error && <p className="fam-error" role="alert">{error}</p>}<Button kind="main" wide busy={busy} disabled={busy} onClick={() => void join()}>Add this to my account</Button></div></main>
  return <main className="pa-signin"><form className="fam-stack" onSubmit={e => { e.preventDefault(); void join(Object.fromEntries(new FormData(e.currentTarget))) }}>{head}<Field label="Your name"><Input name="name" required defaultValue={d.name} autoComplete="name" /></Field><Field label="Email" help="You sign in with it."><Input value={d.email} readOnly autoComplete="username" /></Field><Field label="Choose a password" help="10 characters or more."><Input name="password" type="password" required minLength={10} autoComplete="new-password" /></Field>{error && <p className="fam-error" role="alert">{error}</p>}<Button kind="main" wide type="submit" busy={busy} disabled={busy}>Start</Button></form></main>
}
