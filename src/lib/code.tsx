// A code for this device: it locks what the device keeps for work without signal.
import { useEffect, useState } from 'react'
import { Button, Field, Input, State } from '../family'
import { Confirm, FormDialog, Section } from '../parts'
import { changeCode, wipe } from './offline'
import { canLock, hasCode, unlock } from './vault'
export function CodeDoor({ onOpen }: { onOpen: () => void }) {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [lost, setLost] = useState(false)
  return <main className="pa-signin"><form className="fam-stack" onSubmit={async e => { e.preventDefault(); setBusy(true); const ok = await unlock(String(new FormData(e.currentTarget).get('code'))); setBusy(false); if (ok) onOpen(); else setError('This code is wrong.') }}><h1>The code of this device</h1><Field label="Code"><Input name="code" type="password" autoFocus required autoComplete="off" /></Field>{error && <p className="fam-error" role="alert">{error}</p>}<Button kind="main" wide type="submit" busy={busy} disabled={busy}>Open</Button><Button kind="quiet" type="button" onClick={() => setLost(true)}>I lost the code</Button></form>{lost && <Confirm title="Remove everything from this device?" text="Work that is not sent yet is lost. What the server has stays there." yes="Remove" onYes={() => wipe().then(() => location.reload())} onClose={() => setLost(false)} />}</main>
}
export function CodeSetting() {
  const [on, setOn] = useState<boolean | null>(null), [open, setOpen] = useState<'on' | 'off' | null>(null); useEffect(() => { void hasCode().then(setOn) }, [open]); if (!canLock() || on === null) return null
  return <Section title="Code for this device" action={on ? <Button kind="quiet" onClick={() => setOpen('off')}>Take it away</Button> : <Button onClick={() => setOpen('on')}>Set a code</Button>}>{on ? <State tone="ok">On. The app asks for it when it opens.</State> : <p className="fam-soft">This device keeps your houses and inspections, so that you can work without signal. A code locks them if you lose the phone.</p>}
    {open === 'on' && <FormDialog title="A code for this device" text="6 signs or more. A longer code is much safer. Nobody can give you a lost code: then the work that is not sent is gone." fields={[{ key: 'code', label: 'Code', kind: 'password', need: true, half: true }, { key: 'again', label: 'The same code again', kind: 'password', need: true, half: true }]} onClose={() => setOpen(null)} onSave={async v => { if (v.code.length < 6) throw new Error('Use 6 signs or more.'); if (v.code !== v.again) throw new Error('The two codes are not the same.'); await changeCode(v.code) }} />}{open === 'off' && <Confirm title="Take the code away?" text="What this device keeps can then be read by everybody who can open the app on it." yes="Take it away" onYes={() => changeCode(null)} onClose={() => setOpen(null)} />}</Section>
}
