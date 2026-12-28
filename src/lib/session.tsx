import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { forget, get, post, refresh, store } from './api'
import { clean, keepAll, keepPage, keptPage, lockOld, send } from './offline'
import { needsCode } from './vault'
import { CodeDoor } from './code'
import { Stuck } from './stuck'
import type { Me, Settings, User } from './types'

export type SessionValue = { user: User; settings: Settings; today: string; manager: boolean; money: boolean; admin: boolean; portal: boolean; testPeople?: Me['testPeople']; again: () => Promise<void>; signOut: () => Promise<void> }
export const Ctx = createContext<SessionValue | null>(null)
export const useSession = () => useContext(Ctx)!
const KEEP = 'me', saved = (): Me | null => { try { return JSON.parse(localStorage.getItem(KEEP) ?? 'null') } catch { return null } }, keep = (m: Me | null) => { try { if (m) localStorage.setItem(KEEP, JSON.stringify(m)); else localStorage.removeItem(KEEP) } catch { /* private window */ } }

export function Session({ outside, children }: { outside: (setup: boolean, again: () => Promise<void>, testPeople?: Me['testPeople']) => ReactNode; children: ReactNode }) {
  const [me, set] = useState<Me | null>(null), [wait, setWait] = useState(true), [slow, setSlow] = useState(false), [fault, setFault] = useState(false), [door, setDoor] = useState(false)
  const again = async (choose = false) => { try { let m = await get<Me>('/api/me', 10_000); if (!m.user && m.testPeople?.length && !choose) { await post('/api/test-signin', { id: m.testPeople[0].id }); m = await get<Me>('/api/me', 10_000) } set(m); keep(m.user ? m : null); setFault(false) } catch { const s = saved(); set(s); setFault(!s) } finally { setWait(false) } } // without signal: who was here last
  useEffect(() => { void needsCode().then(setDoor, () => undefined).then(() => again()); const f = () => { keep(null); forget(); void again() }; addEventListener('signed-out', f); return () => removeEventListener('signed-out', f) }, [])
  // A person outside the office keeps nothing on the device
  const uid = door || me?.user?.role === 'outside' ? undefined : me?.user?.id
  useEffect(() => { if (!uid) return; store.keep = (u, d) => keepPage(uid, u, d); store.kept = u => keptPage(uid, u); const go = () => void send(uid), back = () => { go(); void refresh() }; void lockOld().then(go); const quiet = setTimeout(() => void keepAll(uid).catch(() => undefined), 4000); const t = setInterval(go, 20_000), seen = () => { if (document.visibilityState === 'visible') go() }; addEventListener('online', back); document.addEventListener('visibilitychange', seen); return () => { clearTimeout(quiet); store.keep = store.kept = undefined; clearInterval(t); removeEventListener('online', back); document.removeEventListener('visibilitychange', seen) } }, [uid])
  useEffect(() => { const t = setTimeout(() => setSlow(true), 400); return () => clearTimeout(t) }, [])
  if (wait) return slow ? <main className="pa-signin"><p role="status" className="fam-soft">Opening …</p></main> : <span hidden />
  if (fault) return <Stuck title="No connection to the server" text="Nothing is saved on this device yet, so the app needs a connection the first time." />
  if (!me?.user) return <>{outside(!!me?.setup, () => again(), me?.testPeople)}</>
  const user = me.user
  if (door) return <CodeDoor onOpen={() => setDoor(false)} />
  return <Ctx value={{ user, settings: me.settings, today: me.today, manager: user.role === 'manager', money: !!user.money, admin: !!(user.every && user.money), portal: !!me.portal, testPeople: me.testPeople, again: () => again(), signOut: async () => { await post('/api/signout'); await clean(user.id); keep(null); forget(); await again(true) } }}>{children}</Ctx>
}
