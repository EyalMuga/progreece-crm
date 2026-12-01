import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { HashRouter, MemoryRouter } from 'react-router-dom'
import { api } from './lib/api'
import App from './App'
import './index.css'

// בהדגמה (קובץ יחיד בתוך תצוגה מקדימה) אין כתובת לנווט בה, לכן ניווט בזיכרון
const Router = api.mode === 'demo' ? MemoryRouter : HashRouter
const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } } })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <Router><App /></Router>
    </QueryClientProvider>
  </StrictMode>,
)
