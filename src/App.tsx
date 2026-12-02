import { lang, setLang, langPicked, clearLangPick } from './lib/i18n'
import { useEffect, useMemo, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { api } from './lib/api'
import { AppProvider, useLookups, useSession, type ActivityInit, type OppInit } from './lib/store'
import { Spinner, ErrorNote } from './components/ui'
import Layout from './components/Layout'
import ContactDrawer from './components/ContactDrawer'
import ActivityForm from './components/ActivityForm'
import ContactForm from './components/ContactForm'
import Login from './pages/Login'
import Agenda from './pages/Agenda'
import Leads from './pages/Leads'
import WhatsApp from './pages/WhatsApp'
import Contacts from './pages/Contacts'
import Calendar from './pages/Calendar'
import Settings from './pages/Settings'
import ComingSoon from './pages/ComingSoon'
import Dashboard from './pages/Dashboard'
import Pipeline from './pages/Pipeline'
import Inventory from './pages/Inventory'
import Reports from './pages/Reports'
import Team from './pages/Team'
import OpportunityForm from './components/OpportunityForm'
import Onboarding from './components/Onboarding'
import NextStepHost from './components/NextStep'
import { setNextStepRule } from './lib/nextStep'
import { setDefaultCurrency } from './components/charts'

export default function App() {
  const session = useSession()
  if (session.isLoading) return <div className="pt-24"><Spinner /></div>
  if (session.error) return <div className="mx-auto max-w-md p-6"><ErrorNote error={session.error} /></div>
  const s = session.data!
  if (s.state !== 'ready') return <Login session={s} />
  setDefaultCurrency(s.account.currency)
  setNextStepRule(s.account.settings?.require_next_step?.on === true)
  // השפה שנשמרה למשתמש קובעת, גם במכשיר חדש. ההחלפה מרעננת את הדף פעם אחת
  if (s.user.lang && s.user.lang !== lang && !langPicked() && setLang(s.user.lang)) return <div className="pt-24"><Spinner /></div>
  return <Shell user={s.user} account={s.account} />
}

function Shell({ user, account }: { user: import('./lib/types').User; account: import('./lib/types').Account }) {
  // שפה שנבחרה במפורש לפני הכניסה (קישור עם lang או מסך הכניסה) נשמרת למשתמש, במקום לחזור לשפה הקודמת שלו
  const qcLang = useQueryClient()
  useEffect(() => {
    if (!langPicked()) return
    if (user.lang === lang) { clearLangPick(); return }
    api.updateUser(user.id, { lang }).then(() => qcLang.invalidateQueries({ queryKey: ['session'] })).catch(() => {}).finally(clearLangPick)
  }, [user.id, user.lang, qcLang])
  const qc = useQueryClient()
  const loc = useLocation()
  const lookups = useLookups()
  const [contactId, openContact] = useState<string | null>(null)
  const [activity, openActivity] = useState<ActivityInit | null>(null)
  const [newContact, openNewContact] = useState<boolean | 'caller'>(false)
  const [opp, openOpportunity] = useState<OppInit | null>(null)
  const [project, setProjectState] = useState<string>(() => { try { return localStorage.getItem('crm.project') ?? '' } catch { return '' } })
  const setProject = (id: string) => { setProjectState(id); api.setWorkspace(id); void qc.invalidateQueries(); try { localStorage.setItem('crm.project', id) } catch { /* אין אחסון */ } }

  // זמן אמת: כל שינוי בשרת מרענן את השאילתות הרלוונטיות, בלי רענון דף
  useEffect(() => api.subscribe((table) => { void qc.invalidateQueries({ queryKey: [table] }); void qc.invalidateQueries({ queryKey: ['summary'] }) }), [qc])

  // סביבה שנשמרה ואינה קיימת עוד (או שאין למשתמש גישה אליה) חוזרת ל"הכול"
  const wsValid = project === 'main' ? (lookups.data?.projects.some((p) => p.is_workspace) ? 'main' : '') : lookups.data?.projects.some((p) => p.id === project && p.is_workspace) ? project : ''
  if (lookups.data) api.setWorkspace(wsValid)
  const ctx = useMemo(() => {
    if (!lookups.data) return null
    const names = new Map(lookups.data.users.map((u) => [u.id, u.full_name]))
    return {
      user, account, lookups: lookups.data,
      userName: (id?: string | null) => (id ? names.get(id) ?? '' : ''),
      isManager: user.role === 'admin' || user.role === 'manager',
      openContact, openActivity, openNewContact, openOpportunity,
      project: wsValid, setProject,
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, account, lookups.data, wsValid])

  if (lookups.error) return <div className="mx-auto max-w-md p-6"><ErrorNote error={lookups.error} /></div>
  if (!ctx) return <div className="pt-24"><Spinner /></div>

  return (
    <AppProvider value={ctx}>
      {loc.pathname.startsWith('/contact/') ? <Routes><Route path="/contact/:id" element={<ContactPage />} /></Routes> : (
      <Layout>
        <Routes>
          <Route path="/" element={<Agenda />} />
          <Route path="/calendar" element={<Calendar />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/leads" element={<Leads />} />
          <Route path="/pipeline" element={<Pipeline />} />
          <Route path="/inventory" element={<Inventory />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/team" element={<Team />} />
          <Route path="/contacts" element={<Contacts />} />
          <Route path="/whatsapp" element={<WhatsApp />} />
          <Route path="/settings/*" element={<Settings />} />
          <Route path="/soon/:what" element={<ComingSoon />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>)}
      {user.role === 'admin' && account.settings?.onboarded !== true && api.mode === 'supabase' && <Onboarding />}
      <NextStepHost />
      {contactId && <ContactDrawer id={contactId} onClose={() => openContact(null)} />}
      {activity && <ActivityForm init={activity} onClose={() => openActivity(null)} />}
      {newContact && <ContactForm caller={newContact === 'caller'} onClose={() => openNewContact(false)} />}
      {opp && <OpportunityForm init={opp} onClose={() => openOpportunity(null)} />}
    </AppProvider>
  )
}

/** כרטיס מתעניין בכרטיסייה נפרדת של הדפדפן, כמו חלון המתעניין ב-Bmby */
function ContactPage() {
  const { id } = useParams()
  const nav = useNavigate()
  if (!id) return <Navigate to="/contacts" replace />
  return <ContactDrawer id={id} page onClose={() => { window.close(); nav('/contacts') }} />
}
