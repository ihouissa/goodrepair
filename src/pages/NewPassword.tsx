import { useState } from 'react'
import { Button, Field, Input } from '../family'
import { http } from '../lib/api'
import { useTitle } from '../parts'
/** The code is after the # so it is never sent to a server log. */
export function NewPassword() {
  useTitle('New password'); const [token] = useState(() => location.hash.slice(1)), [done, setDone] = useState(false), [error, setError] = useState('')
  return <main className="pa-signin"><form className="fam-stack" onSubmit={e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)); http('POST', '/api/reset', { token, password: f.password }).then(() => { setDone(true); history.replaceState(null, '', '/new-password') }, x => setError(x.message)) }}><h1>{done ? 'Your password is new' : 'A new password'}</h1>{done ? <a className="fam-btn" data-kind="main" href="/">Sign in</a> : <><Field label="New password" help="10 characters or more. All devices are signed out."><Input name="password" type="password" required minLength={10} autoFocus autoComplete="new-password" /></Field>{error && <p className="fam-error" role="alert">{error}</p>}<Button kind="main" type="submit" wide>Save</Button></>}</form></main>
}
export function Forgot({ onBack }: { onBack: () => void }) {
  const [sent, setSent] = useState(false), [error, setError] = useState('')
  return <main className="pa-signin"><form className="fam-stack" onSubmit={e => { e.preventDefault(); http('POST', '/api/forgot', Object.fromEntries(new FormData(e.currentTarget))).then(() => setSent(true), x => setError(x.message)) }}><h1>Forgot your password?</h1>{sent ? <p>If this address has an account, an email with a link is on its way. The link works for 30 minutes.</p> : <><Field label="Email"><Input name="email" type="email" required autoFocus autoComplete="username" /></Field>{error && <p className="fam-error" role="alert">{error}</p>}<Button kind="main" type="submit" wide>Send me a link</Button></>}<Button kind="quiet" type="button" onClick={onBack}>Back</Button></form></main>
}
