import './family/css/index.css'
import './app.css'
import { createRoot } from 'react-dom/client'
import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes, useLocation } from 'react-router'
import { arabic, Family, Loading, Toasts } from './family'
import { Session, useSession } from './lib/session'
import { SignIn } from './pages/SignIn'
import { Portfolio } from './pages/Portfolio'
import { Today } from './pages/Today'
import { RentPage, TenancyPage } from './pages/Rent'
import { Owners, OwnerPage, StatementPage } from './pages/Owners'
import { Letting, ListingPage } from './pages/Letting'
import { Open } from './pages/Open'
import { PropertyPage } from './pages/Property'
import { Place } from './pages/Place'
import { Inspections, NewInspection } from './pages/Inspections'
import { Inspection } from './pages/Inspection'
import { Maintenance, JobPage } from './pages/Maintenance'
import { Ahead } from './pages/Ahead'
import { SettingsPage } from './pages/Settings'
import { MustSecond } from './pages/Second'
import { ImportPage } from './pages/Import'
import { MessagesPage } from './pages/Messages'
import { Labels } from './pages/HouseMore'
import { NumbersPage } from './pages/Numbers'
import { InvoicePage, YearPage } from './pages/Year'
import { NewPassword } from './pages/NewPassword'
import { Portal } from './pages/Portal'
import { Join } from './pages/Access'
import { RequestPage } from './pages/Request'
import { Frame, Load, MorePage } from './parts'
import { Guard } from './lib/stuck'
import { lang, startLang } from './lang'
import { ApiError } from './lib/api'

const Plan = lazy(() => import('./pages/Plan').then(m => ({ default: m.Plan }))), Model = lazy(() => import('./pages/Model').then(m => ({ default: m.Model })))
const LANG = lang() === 'ar' ? { locale: 'en-GB', words: arabic, dir: 'rtl' as const } : { locale: 'en-GB' }
function App() {
  const { settings, manager, money, user, portal } = useSession(), at = useLocation().pathname
  if (manager && settings.need_second && !user.second) return <Family {...LANG}><MustSecond /></Family>
  if (user.role === 'outside' || (portal && /^\/my(\/|$)/.test(at))) return <Family {...LANG} currency={settings.currency}><Portal /></Family>
  return <Family {...LANG} currency={settings.currency}><Suspense fallback={<Frame><Loading /></Frame>}><Routes>
    <Route path="/" element={<Today />} /><Route path="/properties" element={<Portfolio />} /><Route path="/more" element={<MorePage />} />
    <Route path="/p/:id/plan/:floor" element={<Plan />} /><Route path="/p/:id/model" element={<Model />} />
    <Route path="/p/:id/room/:room" element={<Place />} /><Route path="/p/:id/item/:item" element={<Place />} />
    <Route path="/p/:id/:tab?" element={<PropertyPage />} />
    <Route path="/inspections" element={<Inspections />} /><Route path="/inspections/new" element={<NewInspection />} /><Route path="/inspection/:id/:room?" element={<Inspection />} />
    <Route path="/maintenance/:tab?" element={<Maintenance />} /><Route path="/job/:id" element={<JobPage />} />
    {money && <><Route path="/ahead" element={<Ahead />} /><Route path="/numbers" element={<NumbersPage />} /><Route path="/owner/:id/year/:year" element={<YearPage />} /><Route path="/invoice/:id" element={<InvoicePage />} /><Route path="/rent/:tab?" element={<RentPage />} /><Route path="/tenancy/:id" element={<TenancyPage />} /><Route path="/owners" element={<Owners />} /><Route path="/owner/:id" element={<OwnerPage />} /><Route path="/statement/:id" element={<StatementPage />} /></>}{manager && <><Route path="/p/:id/labels" element={<Labels />} /><Route path="/request/:id" element={<RequestPage />} /><Route path="/import" element={<ImportPage />} /><Route path="/messages" element={<MessagesPage />} /><Route path="/letting" element={<Letting />} /><Route path="/letting/:id" element={<ListingPage />} /></>}<Route path="/settings/:tab?" element={<SettingsPage />} />
    <Route path="*" element={<Frame><Load data={null} error={new ApiError(404, '')} /></Frame>} />
  </Routes></Suspense></Family>
}
const open = /^\/(t|o|c|l)\/([\w-]+)/.exec(location.pathname)
await startLang().catch(() => undefined) // without the file it stays English
createRoot(document.getElementById('root')!).render(<BrowserRouter><Family {...LANG}><Toasts><Guard>{location.pathname === '/new-password' ? <NewPassword /> : location.pathname === '/join' ? <Join /> : open ? <Open kind={open[1] as 't'} token={open[2]} /> : <Session outside={(setup, again, people) => <SignIn setup={setup} again={again} testPeople={people} />}><App /></Session>}</Guard></Toasts></Family></BrowserRouter>)
// Paper is white
let theme: string | undefined; const root = document.documentElement
addEventListener('beforeprint', () => { theme = root.dataset.theme; root.dataset.theme = 'light'; document.querySelectorAll<HTMLDetailsElement>('main details').forEach(d => { d.open = true }) }); addEventListener('afterprint', () => { if (theme) root.dataset.theme = theme })
if (!open && import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js')
