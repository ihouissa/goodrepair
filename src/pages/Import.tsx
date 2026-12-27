// A list from Excel or CSV: choose the file, check the columns, look at the lines, then save.
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { FileUp } from 'lucide-react'
import { Button, Field, Note, PageHead, Select, State } from '../family'
import { readCsv } from '../../shared/csv.ts'
import { guess, headLine, LISTS, type Cell, type Line, type ListKind, type Want } from '../../shared/importing.ts'
import { money } from '../../shared/rules.ts'
import { http, refresh, useData } from '../lib/api'
import { useSession } from '../lib/session'
import { Back, Frame, PickFile, Section, useAct, useTitle } from '../parts'
import type { Property } from '../lib/types'

type Sheet = { name: string; rows: Cell[][] }
export async function readTable(f: File): Promise<Sheet[]> {
  const head = new Uint8Array(await f.slice(0, 4).arrayBuffer()); if (f.size > 20e6) throw new Error('This file is too large. The limit is 20 MB.')
  if (head[0] === 0xd0 && head[1] === 0xcf) throw new Error('This is an old Excel file (.xls), or it has a password. Open it in Excel and save it as .xlsx or CSV.')
  if (head[0] === 0x50 && head[1] === 0x4b) { const { default: read } = await import('read-excel-file/browser'); try { return (await read(f)).map((s: { sheet: string; data: unknown[][] }) => ({ name: s.sheet, rows: s.data.map(r => r.map(c => c instanceof Date ? c.toISOString().slice(0, 10) : c as Cell)) })) } catch { throw new Error('This Excel file cannot be read. Save it as CSV and try again.') } }
  return [{ name: f.name, rows: readCsv(await f.text(), true) }]
}
export function ImportPage() {
  useTitle('Import'); const [q] = useSearchParams(), { money: cash, settings } = useSession(), go = useNavigate(), act = useAct(), home = q.get('property'), homes = useData<{ properties: Property[] }>('/api/portfolio').data?.properties
  const [kind, setKind] = useState<ListKind>((q.get('kind') as ListKind) in LISTS ? q.get('kind') as ListKind : 'items'), [sheets, setSheets] = useState<Sheet[]>([]), [at, setAt] = useState(0), [top, setTop] = useState(0), [cols, setCols] = useState<Record<string, number>>({}), [error, setError] = useState(''), [r, setR] = useState<{ lines: Line[]; total: number; good: number } | null>(null), [busy, setBusy] = useState(false)
  const rows = sheets[at]?.rows ?? [], head = rows[top] ?? [], body = rows.slice(top + 1), fields = (LISTS[kind].fields as Want[]).filter(f => cash || (f.kind !== 'money'))
  const start = (s: Sheet[], n: number, k = kind) => { const t = headLine(k, s[n]?.rows ?? []); setSheets(s); setAt(n); setTop(t); setCols(guess(k, s[n]?.rows[t] ?? [])); setR(null) }
  const pick = async (f: File[]) => { setError(''); try { const s = (await readTable(f[0])).filter(x => x.rows.length > 1); if (!s.length) throw new Error('This file has no lines.'); start(s, 0) } catch (e) { setSheets([]); setError((e as Error).message) } }
  const send = (save: boolean) => http('POST', '/api/import', { kind, rows: body, cols, first: top + 2, property_id: kind === 'items' ? home : null, save })
  // Look again each time a column changes
  useEffect(() => { if (!body.length) return; let live = true; setBusy(true); const t = setTimeout(() => send(false).then(x => { if (live) { setR(x); setError('') } }, e => { if (live) { setR(null); setError(e.message) } }).finally(() => live && setBusy(false)), 250); return () => { live = false; clearTimeout(t) } }, [sheets, at, top, kind, JSON.stringify(cols)])
  const example = `data:text/csv,${encodeURIComponent(`\uFEFF${fields.map(f => f.label).join(',')}\n`)}`, show = (l: Line) => fields.filter(f => l.value[f.key] != null).slice(0, 6).map(f => f.kind === 'money' ? money(l.value[f.key] as number, settings.currency) : f.items?.[l.value[f.key] as string] ?? l.value[f.key]).join(' · ')
  return <Frame><Back to={home ? `/p/${home}/items` : '/properties'}>{homes?.find(p => p.id === home)?.name ?? 'Properties'}</Back><PageHead title="Import a list" text="From Excel (.xlsx) or CSV. Nothing is saved until you press Add." />
    <div className="fam-line">{!home && <span style={{ width: 170 }}><Select label="What is in the list?" items={Object.entries(LISTS).filter(([k]) => cash || k !== 'tenancies').map(([value, l]) => ({ value, label: l.label }))} value={kind} onValueChange={v => { setKind(v as ListKind); if (sheets.length) start(sheets, at, v as ListKind) }} /></span>}<PickFile label="Choose the file" icon={FileUp} kind={sheets.length ? 'plain' : 'main'} accept=".xlsx,.csv,text/csv" onFiles={pick} /><a className="fam-btn" data-kind="quiet" href={example} download={`${kind}.csv`}>Get an empty list</a></div>{error && <p className="fam-error" role="alert">{error}</p>}
    {rows.length > 0 && <div className="fam-two pa-top"><div>{r && <Section title={`${r.good} of ${r.total} lines are ready`} action={<Button kind="main" disabled={!r.good || busy} onClick={() => void act(async () => { await send(true); await refresh(); go(home ? `/p/${home}/items` : kind === 'tenancies' ? '/rent' : '/properties') }, `${r.good} added`)}>Add {r.good}</Button>}>{r.good < r.total && <Note tone="soon">The other lines are left out. Correct them in your file, and choose it again later: only the new ones are then without a fault.</Note>}<ul className="fam-list">{[...r.lines].sort((a, b) => b.faults.length - a.faults.length || b.notes.length - a.notes.length || a.line - b.line).slice(0, 200).map(l => <li key={l.line} className="pa-problem"><div className="pa-line"><b>Line {l.line}</b><State tone={l.faults.length ? 'late' : l.notes.length ? 'soon' : 'ok'}>{l.faults.length ? 'Left out' : l.notes.length ? 'Look at this' : 'Ready'}</State></div><span className="fam-soft">{show(l)}</span>{[...l.faults, ...l.notes].map(x => <span key={x} className="fam-small">{x}.</span>)}</li>)}</ul></Section>}</div>
      <div><Section title="Which column is it?"><div className="fam-stack">{sheets.length > 1 && <Field label="Sheet"><Select label="Sheet" items={sheets.map((s, i) => ({ value: String(i), label: s.name }))} value={String(at)} onValueChange={v => start(sheets, Number(v))} /></Field>}<Field label="Line with the titles"><Select label="Line with the titles" items={rows.slice(0, 15).map((x, i) => ({ value: String(i), label: `${i + 1}: ${x.filter(Boolean).slice(0, 3).join(', ') || 'empty'}` }))} value={String(top)} onValueChange={v => { setTop(Number(v)); setCols(guess(kind, rows[Number(v)] ?? [])) }} /></Field>
        {fields.filter(f => !(home && f.key === 'property')).map(f => <Field key={f.key} label={`${f.label}${f.need ? ', needed' : ''}`}><Select label={f.label} items={[{ value: '-1', label: 'Not in the list' }, ...head.map((h, i) => ({ value: String(i), label: String(h ?? '') || `Column ${i + 1}` }))]} value={String(cols[f.key] ?? -1)} onValueChange={v => setCols(o => ({ ...o, [f.key]: Number(v) }))} /></Field>)}</div></Section></div></div>}</Frame>
}
