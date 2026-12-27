// The second step at sign-in, for each person.
import { useState } from 'react'
import { Copy } from 'lucide-react'
import { renderSVG } from 'uqr'
import { Button, Dialog, Field, Input, State, useToast } from '../family'
import { http } from '../lib/api'
import { useSession } from '../lib/session'
import { FormDialog, Section } from '../parts'

export const QrCode = ({ text, label }: { text: string; label: string }) => <div className="pa-qr" role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: renderSVG(text, { border: 1 }) }} />
export function SecondStep() {
  const { user, again, settings } = useSession(), [open, setOpen] = useState<'on' | 'off' | null>(null)
  return <Section title="Second step at sign-in" action={user.second ? !settings.need_second && <Button kind="quiet" onClick={() => setOpen('off')}>Switch off</Button> : <Button onClick={() => setOpen('on')}>Set up</Button>}>{user.second ? <State tone="ok">On. After the password you give a code from your phone.</State> : <p className="fam-soft">A code from an authenticator app on your phone. Then a stolen password is not enough.</p>}
    {open === 'on' && <Setup onClose={() => { setOpen(null); void again() }} />}{open === 'off' && <FormDialog title="Switch off the second step?" fields={[{ key: 'password', label: 'Your password', kind: 'password', need: true }]} save="Switch off" onClose={() => setOpen(null)} onSave={async v => { await http('POST', '/api/me/second/off', v); await again() }} />}</Section>
}
function Setup({ onClose }: { onClose: () => void }) {
  const [x, setX] = useState<{ secret: string; uri: string } | null>(null), [codes, setCodes] = useState<string[] | null>(null), [error, setError] = useState(''), toast = useToast()
  const send = async (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)); setError(''); try { if (x) setCodes((await http('POST', '/api/me/second/on', f)).codes); else setX(await http('POST', '/api/me/second', f)) } catch (z) { setError((z as Error).message) } }
  return <Dialog open onOpenChange={o => !o && onClose()} title={codes ? 'Your recovery codes' : 'Set up the second step'} foot={codes ? <><Button icon={Copy} onClick={() => void navigator.clipboard.writeText(codes.join('\n')).then(() => toast('Copied'), () => toast('It cannot be copied here'))}>Copy</Button><Button kind="main" onClick={onClose}>I saved them</Button></> : <><Button onClick={onClose}>Cancel</Button><Button kind="main" type="submit" form="pa-second">Next</Button></>}>
    {codes ? <><p>Keep them in a safe place, not on this phone. Each one works one time, when you do not have your phone. You see them only now.</p><ul className="pa-codes">{codes.map(c => <li key={c}>{c}</li>)}</ul></> : <form id="pa-second" className="fam-stack" onSubmit={e => void send(e)}>{x ? <><p>Scan this with an authenticator app, for example Aegis, 2FAS or the one on your phone.</p><QrCode text={x.uri} label="Code to scan with the authenticator app" /><details><summary className="fam-soft">I cannot scan it</summary><p className="pa-url">{x.secret}</p></details><Field label="The 6 numbers in the app"><Input key="code" name="code" inputMode="numeric" autoFocus required autoComplete="one-time-code" /></Field></> : <Field label="Your password"><Input name="password" type="password" autoFocus required autoComplete="current-password" /></Field>}{error && <p className="fam-error" role="alert">{error}</p>}</form>}</Dialog>
}
export function MustSecond() { const { signOut } = useSession(); return <main className="pa-signin"><div className="fam-stack" style={{ maxWidth: 380 }}><h1>One more step</h1><p>Managers of this app must use a second step at sign-in.</p><SecondStep /><Button kind="quiet" onClick={() => void signOut()}>Sign out</Button></div></main> }
