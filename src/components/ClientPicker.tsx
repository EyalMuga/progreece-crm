import { tx } from '../lib/i18n'
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { api } from '../lib/api'
import type { ClientRef } from '../lib/dealActions'

/** חיפוש כרטיס לקוח לפי שם או טלפון, ובחירה */
export default function ClientPicker({ onPick, autoFocus, className = '' }: { onPick: (c: ClientRef) => void; autoFocus?: boolean; className?: string }) {
  const [q, setQ] = useState(''); const [deb, setDeb] = useState('')
  const box = useRef<HTMLInputElement>(null)
  useEffect(() => { const t = setTimeout(() => setDeb(q), 150); return () => clearTimeout(t) }, [q])
  useEffect(() => { if (autoFocus) box.current?.focus() }, [autoFocus])
  const res = useQuery({ queryKey: ['contacts', 'search', deb], queryFn: () => api.searchContacts(deb), enabled: deb.trim().length >= 2 })
  return (
    <div className={`relative ${className}`}>
      <Search size={15} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
      <input ref={box} className="field !ps-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('חיפוש לקוח לפי שם או טלפון')} />
      {deb.trim().length >= 2 && (
        <div className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-lg border border-line bg-white shadow-pop">
          {res.data?.map((c) => (
            <button type="button" key={c.id} onClick={() => { onPick({ id: c.id, name: c.full_name }); setQ('') }} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-start text-sm hover:bg-brand-soft">
              <span className="text-ink">{c.full_name}</span><span className="num text-xs text-slate-500">{c.phone}</span>
            </button>
          ))}
          {res.isFetched && !res.data?.length && <div className="px-3 py-2.5 text-sm text-slate-400">{tx('לא נמצא לקוח')}</div>}
        </div>
      )}
    </div>
  )
}
