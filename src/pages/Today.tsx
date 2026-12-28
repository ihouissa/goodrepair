// The first page: what must happen today, and what comes.
import { useState } from 'react'
import { Link } from 'react-router'
import { Plus } from 'lucide-react'
import { Button, Checkbox, Numbers, Option, PageHead, Tag } from '../family'
import { type Alert } from '../../shared/rules.ts'
import { patch, post, useData } from '../lib/api'
import { useSession } from '../lib/session'
import { Cash, day, FormDialog, Frame, Load, pick, Quiet, Section, useAct, useTitle } from '../parts'
import { Alerts } from './Portfolio'
import type { Person } from '../lib/types'

type Event = { date: string; time?: string; what: string; text: string; to: string; place?: string }
/** The visits of one day in the order of their times, for the map of this device. The addresses go to Google only when somebody presses it. */
export const route = (events: Event[]) => { const places = [...new Set(events.flatMap(e => e.place ?? []))].slice(0, 10), last = places.at(-1); return last && `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', destination: last, ...(places.length > 1 && { waypoints: places.slice(0, -1).join('|') }) })}` }
type Data = { today: string; alerts: Alert[]; events: Event[]; tasks: { id: string; title: string; due_date: string | null; done_at: string | null; property: string | null; person: string | null; user_id: string | null }[]; numbers: { homes: number; let: number; late: number; owed: number; to_let: number } | null; names: [string, string][] }
export function Today() {
  useTitle('Today'); const { data: d, error } = useData<Data>('/api/today'), p = useData<{ alerts: Alert[] }>('/api/portfolio').data, { user, manager, settings } = useSession(), [add, setAdd] = useState(false), people = useData<Person[]>('/api/people').data, act = useAct()
  const mine = new Set(d?.alerts.filter(a => a.key.startsWith('q')).map(a => a.key.slice(1))), alerts = [...d?.alerts ?? [], ...(p?.alerts ?? []).filter(a => !(a.key.startsWith('p') && mine.has(a.key.slice(1))))].sort((a, b) => a.rank - b.rank), days = [...new Set(d?.events.map(e => e.date))], n = d?.numbers, first = user.name.split(' ')[0]
  return <Frame><PageHead title={`${settings.zone === 'Pacific/Auckland' ? 'Kia ora' : 'Hello'}, ${first}`} text={d && new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(d.today))}><Button icon={Plus} onClick={() => setAdd(true)}>Add a task</Button></PageHead>
    <Load data={d && p} error={error}>{d && <>{n && <Numbers rows={[{ name: 'Homes with a tenant', value: `${n.let} of ${n.homes}` }, { name: 'Late with the rent', value: n.late }, { name: 'Late rent', value: <Cash value={n.owed} /> }, { name: 'To let', value: n.to_let }]} />}
      <div className="fam-two pa-top"><div><Section title={`Needs you${alerts.length ? `, ${alerts.length}` : ''}`}>{alerts.length ? <Alerts alerts={alerts} names={new Map(d.names)} most={12} /> : <Quiet>Nothing is late. Well done.</Quiet>}</Section></div>
        <div><Section title="Tasks">{d.tasks.length ? <ul>{d.tasks.map(t => <li key={t.id}><Option control={<Checkbox checked={!!t.done_at} onCheckedChange={x => void act(() => patch(`/api/tasks/${t.id}`, { done: x }))} />}>{t.done_at ? <s className="fam-soft">{t.title}</s> : t.title} <span className="fam-small fam-soft">{[t.property, t.user_id !== user.id && t.person, t.due_date && day(t.due_date)].filter(Boolean).join(', ')}</span></Option></li>)}</ul> : <Quiet>None.</Quiet>}</Section>
          <Section title="The next 30 days">{days.length ? <div className="fam-list">{days.map(x => <div key={x} className="pa-event"><span className="fam-soft">{x === d.today ? <Tag tone="new">Today</Tag> : new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(x))}</span><div className="fam-stack" style={{ gap: 8 }}>{d.events.filter(e => e.date === x).map((e, i) => <Link key={i} to={e.to}><b>{e.time && `${e.time} `}{e.what}</b>{e.text && <span className="fam-small fam-soft">{e.text}</span>}</Link>)}{(x === d.today || new Set(d.events.flatMap(e => e.date === x && e.place || [])).size > 1) && route(d.events.filter(e => e.date === x)) && <a className="fam-small pa-route" href={route(d.events.filter(e => e.date === x))} target="_blank" rel="noreferrer">Route in Google Maps</a>}</div></div>)}</div> : <Quiet>Nothing is planned.</Quiet>}</Section></div></div></>}</Load>
    {add && d && <FormDialog title="Add a task" fields={[{ key: 'title', label: 'What must be done?', need: true }, { key: 'due_date', label: 'On or before', kind: 'date', half: true }, { key: 'property_id', label: 'Property', kind: 'select', items: d.names.map(([value, label]) => ({ value, label })), none: 'None', half: true }, ...(manager ? [{ key: 'user_id', label: 'Person', kind: 'select' as const, items: pick((people ?? []).filter(x => x.active && x.role !== 'outside')), half: true }] : [])]} value={{ due_date: d.today, user_id: user.id }} onClose={() => setAdd(false)} onSave={v => post('/api/tasks', v)} />}</Frame>
}
