import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { HashRouter, MemoryRouter } from 'react-router-dom'
import { api } from './lib/api'
import App from './App'
import SharePage from './pages/SharePage'
import './index.css'

// בהדגמה (קובץ יחיד בתוך תצוגה מקדימה) אין כתובת לנווט בה, לכן ניווט בזיכרון
const Router = api.mode === 'demo' ? MemoryRouter : HashRouter
// דף הזמינות למשקיעים פתוח בלי כניסה למערכת: #/share/<קוד>
const tokenOf = () => window.location.hash.match(/^#\/share\/([A-Za-z0-9-]{4,})/)?.[1] ?? null
function Root() {
  const [token, setToken] = useState(tokenOf)
  useEffect(() => { const h = () => setToken(tokenOf()); window.addEventListener('hashchange', h); return () => window.removeEventListener('hashchange', h) }, [])
  return token ? <SharePage key={token} token={token} /> : <Router><App /></Router>
}
const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } } })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <Root />
    </QueryClientProvider>
  </StrictMode>,
)
