// The home page of a tenant, an owner or a maintenance person with an account.
import { Navigate, Route, Routes, useNavigate, useParams } from 'react-router'
import { Building2, House, Settings as Cog, Wrench, type LucideIcon } from 'lucide-react'
import { Empty, Loading, Segmented, Tag } from '../family'
import type { Side, Stage } from '../../shared/request.ts'
import { useData } from '../lib/api'
import { useSession } from '../lib/session'
import { clock, day, Load, Quiet, Section, Shell, useTitle } from '../parts'
import { Room } from './Open'
import { StageState } from './Request'
import { You } from './Settings'

type Line = { id: string; door: 'c' | 'w'; title: string; address: string; due: string | null; visit_at: string | null; urgent: number; state: string; stage: Stage; next: Side | null; unread: number }
type My = { today: string; organisation: string; contact: string; homes: { id: string; address: string }[]; owners: { id: string; name: string }[]; work: Line[] | null }
function Page({ children }: { children: (m: My) => React.ReactNode }) {
  const { data: m, error } = useData<My>('/api/my'), { user } = useSession(), nav: [string, string, LucideIcon, RegExp][] = m ? [...(m.homes.length ? [['/my/home', 'My home', House, /^\/my\/home/]] : []), ...(m.work ? [['/my/jobs', 'Jobs', Wrench, /^\/my\/job/]] : []), ...(m.owners.length ? [['/my/owner', 'My properties', Building2, /^\/my\/owner/]] : []), ['/my/you', 'You', Cog, /^\/my\/you/]] as [string, string, LucideIcon, RegExp][] : []
  return <Shell nav={nav} back={user.role === 'outside' ? undefined : 'To the office'}><div className="pa-open"><Load data={m} error={error}>{m && children(m)}</Load></div></Shell>
}
const first = (m: My) => m.homes.length ? '/my/home' : m.work ? '/my/jobs' : m.owners.length ? '/my/owner' : '/my/you'
/** More homes or more owners: choose one at the top. */
function One({ kind, list, of }: { kind: 't' | 'o'; list: { id: string; label: string }[]; of: string }) {
  const { id } = useParams(), go = useNavigate(), at = list.find(x => x.id === id) ?? list[0]; if (!at) return <Empty icon={House} title="Nothing here any more" text="Ask your property manager if you think that this is wrong." />
  return <>{list.length > 1 && <Segmented label="Choose" value={at.id} onChange={x => go(`${of}/${x}`)} items={list.map(x => ({ value: x.id, label: x.label }))} />}<Room key={at.id} kind={kind} base={`/api/my/${kind}/${at.id}`} /></>
}
function Jobs({ m }: { m: My }) {
  useTitle('Jobs'); const go = useNavigate(), all = m.work ?? [], over = (l: Line) => l.stage === 'closed' || l.stage === 'stopped', now = (l: Line) => !over(l) && l.next === 'work', today = all.filter(l => now(l) && l.visit_at?.slice(0, 10) === m.today), next = all.filter(l => now(l) && !today.includes(l)), wait = all.filter(l => !over(l) && l.next !== 'work'), old = all.filter(over)
  const list = (a: Line[]) => <ul className="fam-list">{a.map(l => <li key={l.id}><button className="fam-row pa-reqrow" onClick={() => go(`/my/job/${l.door}/${l.id}`)}><span><b>{l.title}</b><span className="fam-soft">{l.address}{l.visit_at ? `, ${clock(l.visit_at)}` : l.due ? `, before ${day(l.due)}` : ''}</span></span>{!!l.urgent && !over(l) && <Tag tone="late">Urgent</Tag>}{l.unread > 0 && <Tag tone="new">{l.unread === 1 ? '1 new message' : `${l.unread} new messages`}</Tag>}<StageState stage={l.stage} next={l.next} me="work" /></button></li>)}</ul>
  return <><header><p className="fam-soft">{m.organisation}</p><h1>Jobs</h1></header><Section title="Today">{today.length ? list(today) : <Quiet>No visits today.</Quiet>}</Section><Section title="Next">{next.length ? list(next) : <Quiet>Nothing waits for you.</Quiet>}</Section>{wait.length > 0 && <Section title="Waiting for others">{list(wait)}</Section>}{old.length > 0 && <details className="pa-old"><summary>{old.length} finished</summary>{list(old)}</details>}{m.contact && <footer className="fam-soft">{m.organisation} {m.contact}</footer>}</>
}
function Job() { const { door = '', id = '' } = useParams(), go = useNavigate(); return <><div><button className="pa-back pa-plain" onClick={() => go('/my/jobs')}>‹ Jobs</button></div>{door === 'c' || door === 'w' ? <Room kind={door} base={`/api/my/${door}/${id}`} /> : <Loading />}</> }
export function Portal() {
  return <Routes>
    <Route path="/my/home/:id?" element={<Page>{m => <One kind="t" of="/my/home" list={m.homes.map(h => ({ id: h.id, label: h.address }))} />}</Page>} /><Route path="/my/owner/:id?" element={<Page>{m => <One kind="o" of="/my/owner" list={m.owners.map(o => ({ id: o.id, label: o.name }))} />}</Page>} />
    <Route path="/my/jobs" element={<Page>{m => <Jobs m={m} />}</Page>} /><Route path="/my/job/:door/:id" element={<Page>{() => <Job />}</Page>} /><Route path="/my/you" element={<Page>{() => <><h1>You</h1><You outside /></>}</Page>} />
    <Route path="*" element={<Page>{m => <Navigate to={first(m)} replace />}</Page>} />
  </Routes>
}
