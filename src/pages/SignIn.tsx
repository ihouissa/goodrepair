import { useState, type ReactNode } from 'react'
import { Button, Field, Input } from '../family'
import { APP } from '../../shared/app.ts'
import { http } from '../lib/api'
import { useTitle } from '../parts'
import { Restore } from './Data'
import { Forgot } from './NewPassword'
import type { Me } from '../lib/types'

export function SignIn({ setup, again, testPeople, note }: { note?: ReactNode; setup: boolean; again: () => Promise<void>; testPeople?: Me['testPeople'] }) {
  useTitle(setup ? 'Start' : 'Sign in')
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [ticket, setTicket] = useState('')
  const go = async (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)); setBusy(true); setError(''); try { const r = await http(
    'POST', ticket ? '/api/second' : setup ? '/api/setup' : '/api/signin', ticket ? { ticket, code: f.code } : setup ? { ...f, currency: String(f.currency).toUpperCase(), zone: Intl.DateTimeFormat().resolvedOptions().timeZone } : f); if (r.second) { setTicket(r.second); setBusy(false); return } await again() } catch (x) { setError((x as Error).message); setBusy(false) } }
  const as = async (id: string) => { setBusy(true); setError(''); try { await http('POST', '/api/test-signin', { id }); await again() } catch (x) { setError((x as Error).message); setBusy(false) } }
  const [lost, setLost] = useState(false), [typed, setTyped] = useState(false), easy = !!testPeople?.length && !typed; if (lost) return <Forgot onBack={() => setLost(false)} />
  if (ticket) return <main className="pa-signin"><form className="fam-stack" onSubmit={go}><h1>The second step</h1><Field label="Code" help="The 6 numbers in your authenticator app, or one of your recovery codes."><Input key="code" name="code" autoFocus required autoComplete="one-time-code" /></Field>{error && <p className="fam-error" role="alert">{error}</p>}<Button kind="main" wide type="submit" busy={busy} disabled={busy}>Sign in</Button><Button kind="quiet" type="button" onClick={() => { setTicket(''); setError('') }}>Back</Button></form></main>
  return <main className="pa-signin"><form className="fam-stack" onSubmit={go}><div className="fam-logo pa-logo"><img className="on-light" src="/symbol.svg" alt="" /><img className="on-dark" src="/symbol-dark.svg" alt="" /><span>{APP.name}</span></div>
    {note}{note ? null : <h1>{setup ? 'Make the first account' : 'Sign in'}</h1>}{setup && <p className="fam-soft">This person is the manager. The manager can add other people later.</p>}
    {setup && <><Field label="Your name"><Input name="name" required autoComplete="name" /></Field><Field label="Company or owner" help="It is printed on the reports. You can leave it empty."><Input name="organisation" /></Field><Field label="Currency" help="Three letters, for example NZD or AED."><Input name="currency" required pattern="[A-Za-z]{3}" maxLength={3} defaultValue="NZD" /></Field></>}
    {easy ? <><p className="fam-soft">Test copy: open it as</p>{testPeople!.map((p, i) => <Button key={p.id} kind={i ? undefined : 'main'} wide type="button" disabled={busy} onClick={() => void as(p.id)}>{p.name}, {p.role}</Button>)}{error && <p className="fam-error" role="alert">{error}</p>}<Button kind="quiet" type="button" onClick={() => { setTyped(true); setError('') }}>Use an email and password</Button></> : <>
    <Field label="Email"><Input name="email" type="email" required autoComplete="username" /></Field><Field label="Password" help={setup ? '10 characters or more.' : undefined}><Input name="password" type="password" required minLength={setup ? 10 : undefined} autoComplete={setup ? 'new-password' : 'current-password'} /></Field>
    {error && <p className="fam-error" role="alert">{error}</p>}<Button kind="main" wide type="submit" busy={busy} disabled={busy}>{setup ? 'Start' : 'Sign in'}</Button>{setup ? <div className="fam-line"><span className="fam-soft">Do you have a backup?</span><Restore /></div> : <Button kind="quiet" type="button" onClick={() => setLost(true)}>Forgot your password?</Button>}</>}</form></main>
}
