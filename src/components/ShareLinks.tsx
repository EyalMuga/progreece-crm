import { tx } from '../lib/i18n'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Copy, ExternalLink, MessageCircle, Trash2, UserRound, X } from 'lucide-react'
import { api } from '../lib/api'
import type { CalcModel, Project, ShareLink } from '../lib/types'
import type { ClientRef } from '../lib/dealActions'
import ClientPicker from './ClientPicker'
import { Btn, ErrorNote, Modal } from './ui'

export const shareUrl = (token: string) => `${location.origin}${location.pathname}${api.mode === 'demo' ? '?demo=1' : ''}#/share/${token}`
const waNumber = (p?: string | null) => { const d = (p ?? '').replace(/\D/g, ''); return d.startsWith('0') ? `972${d.slice(1)}` : d }
const when = (iso: string) => new Date(iso).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

/** שליחת קישור בוואטסאפ: לטלפון של הלקוח בקישור אישי, אחרת בחירת איש קשר בוואטסאפ */
export async function sendShareLink(l: ShareLink, projectName: string) {
  const phone = l.contact_id ? waNumber((await api.getContact(l.contact_id)).phone) : ''
  const first = l.contact_name?.split(' ')[0]
  const what = l.unit_ids?.length ? tx('הדירות שבחרנו עבורך ב{0}, עם המחירים והתשואות', projectName) : tx('דף הזמינות של {0}: הדירות הפנויות, תוכניות הקומה{1}', projectName, l.show_prices ? tx(', המחירים והתשואות') : '')
  const text = `${first ? tx('היי {0},', first) : tx('היי,')} ${tx('מצרף את {0}.', what)}\n${shareUrl(l.token)}`
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
}

/** קישורי זמינות למשקיעים: יצירה (כללי לפרויקט או אישי ללקוח), העתקה ושליחה בוואטסאפ, כמה פעמים נפתח, וביטול */
export default function ShareLinks({ project, preset, context, onClose }: { project: Project; preset?: ClientRef | null; context?: { unit_ids: string[]; overrides: ShareLink['overrides']; calc: CalcModel | null } | null; onClose: () => void }) {
  const qc = useQueryClient()
  const [personal, setPersonal] = useState(!!preset)
  const [client, setClient] = useState<ClientRef | null>(preset ?? null)
  const [prices, setPrices] = useState(true)
  const [copied, setCopied] = useState<string | null>(null)
  const [fresh, setFresh] = useState<string | null>(null)
  const hasCtx = !!context && (context.unit_ids.length > 0 || Object.keys(context.overrides ?? {}).length > 0 || !!context.calc)
  const [withCtx, setWithCtx] = useState(hasCtx)
  const links = useQuery({ queryKey: ['share_links', project.id], queryFn: () => api.listShareLinks(project.id) })
  const create = useMutation({
    mutationFn: () => api.createShareLink({ project_id: project.id, contact_id: personal ? client?.id ?? null : null, show_prices: prices, ...(personal && withCtx && context ? { unit_ids: context.unit_ids, overrides: context.overrides ?? {}, calc: context.calc } : {}) }),
    onSuccess: (l) => { setFresh(l.id); void qc.invalidateQueries({ queryKey: ['share_links', project.id] }) },
  })
  const revoke = useMutation({ mutationFn: (id: string) => api.revokeShareLink(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['share_links', project.id] }) })
  const copy = async (l: ShareLink) => { try { await navigator.clipboard.writeText(shareUrl(l.token)); setCopied(l.id); setTimeout(() => setCopied(null), 1600) } catch { /* הדפדפן חסם העתקה */ } }
  // החלון נפתח מיד (כדי שהדפדפן לא יחסום אותו) והכתובת נטענת אליו כשמספר הטלפון מגיע
  const send = async (l: ShareLink) => { const w = window.open('', '_blank'); const url = await sendShareLink(l, project.name); if (w) w.location.href = url; else window.location.href = url }
  const canCreate = !personal || !!client

  return (
    <Modal wide title={tx('דף זמינות למשקיעים · {0}', project.name)} onClose={onClose}>
      <p className="mb-4 text-sm text-slate-600">{tx('דף לקריאה בלבד, בלי כניסה למערכת: תוכניות הקומה, הדירות הפנויות והפרטים שלהן, וכפתור וואטסאפ אליך. המצב מתעדכן לבד: דירה ששוריינה מופיעה כשמורה.')}</p>

      <div className="space-y-3 rounded-xl border border-line p-4">
        <div className="seg"><button data-on={!personal} onClick={() => setPersonal(false)}>{tx('קישור כללי לפרויקט')}</button><button data-on={personal} onClick={() => setPersonal(true)}>{tx('קישור אישי ללקוח')}</button></div>
        <p className="text-xs text-slate-500">{personal ? tx('כל פתיחה של הקישור נרשמת בכרטיס הלקוח, כך שרואים מתי הוא חזר להסתכל.') : tx('אפשר להעביר לכמה משקיעים, לקבוצות ולפרסום. סופרים כמה פעמים נפתח.')}</p>
        {personal && (client
          ? <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/40 bg-brand-soft py-1 pe-1.5 ps-3 text-sm"><UserRound size={14} className="text-brand" /><b>{client.name}</b><button type="button" onClick={() => setClient(null)} className="p-0.5 text-slate-500" aria-label={tx('הסרת הלקוח')}><X size={13} /></button></span>
          : <ClientPicker onPick={setClient} />)}
        <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={prices} onChange={(e) => setPrices(e.target.checked)} />{tx('להציג מחירים ותשואות')}</label>
        {personal && hasCtx && context && (
          <label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" className="mt-1" checked={withCtx} onChange={(e) => setWithCtx(e.target.checked)} />
            <span>{tx('לכלול את מה שסיכמתם בפגישה')}<br /><span className="text-xs text-slate-500">{[context.unit_ids.length ? tx('{0} דירות שנבחרו מופיעות ראשונות', context.unit_ids.length) : '', Object.keys(context.overrides ?? {}).length ? tx('מחירים שעודכנו') : '', context.calc ? tx('פרמטרי חישוב שהותאמו') : ''].filter(Boolean).join(', ')}</span></span></label>
        )}
        <Btn variant="primary" disabled={!canCreate || create.isPending} onClick={() => create.mutate()}>{create.isPending ? tx('יוצר…') : tx('יצירת קישור')}</Btn>
        {create.error != null && <ErrorNote error={create.error} />}
      </div>

      <h3 className="mb-2 mt-5 text-sm font-bold text-ink">{tx('קישורים שנוצרו')}</h3>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {(links.data ?? []).map((l) => (
          <li key={l.id} className={`flex flex-wrap items-center gap-2 px-3 py-2.5 ${fresh === l.id ? 'bg-[#f2fbf4]' : ''}`}>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-ink">{l.contact_name ?? tx('קישור כללי')}{!!l.unit_ids?.length && <span className="ms-2 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-normal text-brand">{tx('{0} דירות נבחרות', l.unit_ids.length)}</span>}{!l.show_prices && <span className="ms-2 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-normal text-slate-500">{tx('בלי מחירים')}</span>}</div>
              <div className="text-xs text-slate-500">{l.views ? tx('נפתח {0} פעמים, לאחרונה {1}', l.views, when(l.last_viewed_at!)) : tx('עוד לא נפתח')}</div>
            </div>
            <button type="button" onClick={() => void copy(l)} className="flex items-center gap-1 rounded-md border border-line px-2 py-1 text-xs text-slate-700 hover:border-brand">{copied === l.id ? <><Check size={13} className="text-[#4f8212]" />{tx('הועתק')}</> : <><Copy size={13} />{tx('העתקה')}</>}</button>
            <button type="button" onClick={() => void send(l)} className="flex items-center gap-1 rounded-md bg-[#25d366] px-2 py-1 text-xs font-medium text-white hover:bg-[#1ebe5a]"><MessageCircle size={13} />{tx('וואטסאפ')}</button>
            <a href={shareUrl(l.token)} target="_blank" rel="noreferrer" className="rounded-md p-1.5 text-slate-500 hover:text-brand" aria-label={tx('תצוגה')} title={tx('תצוגה')}><ExternalLink size={15} /></a>
            <button type="button" disabled={revoke.isPending} onClick={() => { if (window.confirm(tx('לבטל את הקישור? מי שיפתח אותו יראה שהוא לא זמין.'))) revoke.mutate(l.id) }} className="rounded-md p-1.5 text-slate-400 hover:text-[#e11d48]" aria-label={tx('ביטול הקישור')} title={tx('ביטול הקישור')}><Trash2 size={15} /></button>
          </li>
        ))}
        {!links.isLoading && !links.data?.length && <li className="px-3 py-3 text-sm text-slate-400">{tx('עוד לא נוצרו קישורים לפרויקט הזה')}</li>}
      </ul>
      {(links.error ?? revoke.error) != null && <div className="mt-2"><ErrorNote error={links.error ?? revoke.error} /></div>}
    </Modal>
  )
}
