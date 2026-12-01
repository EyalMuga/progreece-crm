import { useEffect, useMemo, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { api } from './lib/api'
import { AppProvider, useLookups, useSession, type ActivityInit } from './lib/store'
import { Spinner, ErrorNote } from './components/ui'
import Layout from './components/Layout'
import ContactDrawer from './components/ContactDrawer'
import ActivityForm from './components/ActivityForm'
import ContactForm from './components/ContactForm'
import Login from './pages/Login'
import Agenda from './pages/Agenda'
import Leads from './pages/Leads'
import Contacts from './pages/Contacts'
import Calendar from './pages/Calendar'
import Settings from './pages/Settings'
import ComingSoon from './pages/ComingSoon'

export default function App() {
  const session = useSession()
  if (session.isLoading) return <div className="pt-24"><Spinner /></div>
  if (session.error) return <div className="mx-auto max-w-md p-6"><ErrorNote error={session.error} /></div>
  const s = session.data!
  if (s.state !== 'ready') return <Login session={s} />
  return <Shell user={s.user} account={s.account} />
}

function Shell({ user, account }: { user: import('./lib/types').User; account: import('./lib/types').Account }) {
  const qc = useQueryClient()
  const lookups = useLookups()
  const [contactId, openContact] = useState<string | null>(null)
  const [activity, openActivity] = useState<ActivityInit | null>(null)
  const [newContact, openNewContact] = useState(false)

  // זמן אמת: כל שינוי בשרת מרענן את השאילתות הרלוונטיות, בלי רענון דף
  useEffect(() => api.subscribe((table) => { void qc.invalidateQueries({ queryKey: [table] }) }), [qc])

  const ctx = useMemo(() => {
    if (!lookups.data) return null
    const names = new Map(lookups.data.users.map((u) => [u.id, u.full_name]))
    return {
      user, account, lookups: lookups.data,
      userName: (id?: string | null) => (id ? names.get(id) ?? '' : ''),
      isManager: user.role === 'admin' || user.role === 'manager',
      openContact, openActivity, openNewContact,
    }
  }, [user, account, lookups.data])

  if (lookups.error) return <div className="mx-auto max-w-md p-6"><ErrorNote error={lookups.error} /></div>
  if (!ctx) return <div className="pt-24"><Spinner /></div>

  return (
    <AppProvider value={ctx}>
      <Layout>
        <Routes>
          <Route path="/" element={<Agenda />} />
          <Route path="/calendar" element={<Calendar />} />
          <Route path="/leads" element={<Leads />} />
          <Route path="/contacts" element={<Contacts />} />
          <Route path="/settings/*" element={<Settings />} />
          <Route path="/soon/:what" element={<ComingSoon />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
      {contactId && <ContactDrawer id={contactId} onClose={() => openContact(null)} />}
      {activity && <ActivityForm init={activity} onClose={() => openActivity(null)} />}
      {newContact && <ContactForm onClose={() => openNewContact(false)} />}
    </AppProvider>
  )
}
