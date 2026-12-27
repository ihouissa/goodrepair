// Two photos of the same place next to each other.
import { useState } from 'react'
import { Select } from '../family'
import { fileUrl } from '../lib/api'
import type { FileRow } from '../lib/types'
import { day, Section } from '../parts'
export function BeforeNow({ files }: { files: FileRow[] }) {
  const all = files.filter(f => f.kind === 'photo').toSorted((a, b) => a.created_at.localeCompare(b.created_at)), days = new Set(all.map(f => f.created_at.slice(0, 10))), [a, setA] = useState(''), [b, setB] = useState(''); if (days.size < 2) return null
  const one = (id: string, set: (x: string) => void, label: string) => { const f = all.find(x => x.id === id)!; return <figure className="fam-stack" style={{ gap: 6 }}><img src={fileUrl(f.id, 800)} alt={`${label}, ${day(f.created_at)}`} /><Select label={label} items={all.map((x, i) => ({ value: x.id, label: `${day(x.created_at)}${all.filter(y => y.created_at.slice(0, 10) === x.created_at.slice(0, 10)).length > 1 ? `, photo ${i + 1}` : ''}` }))} value={id} onValueChange={v => v && set(v)} /></figure> }
  return <Section title="Before and now"><div className="pa-two">{one(a || all[0].id, setA, 'Before')}{one(b || all.at(-1)!.id, setB, 'Now')}</div></Section>
}
/** During an inspection: how it looked last time. */
export function Last({ room, photos }: { room: string; photos?: { id: string; room_id: string; at: string }[] }) { const p = photos?.filter(x => x.room_id === room).slice(0, 4) ?? []; return p.length ? <details><summary className="fam-soft">Last time, {day(p[0].at)}: {p.length} {p.length === 1 ? 'photo' : 'photos'}</summary><div className="pa-two">{p.map(x => <img key={x.id} src={fileUrl(x.id, 240)} alt="Last time" />)}</div></details> : null }
