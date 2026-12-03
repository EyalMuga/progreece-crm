import { StrictMode } from 'react'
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
const shareToken = window.location.hash.match(/^#\/share\/([A-Za-z0-9-]{4,})/)?.[1] ?? null
const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } } })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      {shareToken ? <SharePage token={shareToken} /> : <Router><App /></Router>}
    </QueryClientProvider>
  </StrictMode>,
)
