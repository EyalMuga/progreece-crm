import { tx, txData, SUBJ_NO_ANSWER } from '../lib/i18n'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Ban, CalendarPlus, Presentation, FileText, KeyRound, ExternalLink, Check, HandCoins, ListPlus, Mail, Maximize2, MessageCircle, MessageSquare, Minimize2, MoreVertical, Pencil, Phone, Pin, Printer, Loader2, Send, Sparkles, StickyNote, Table2, Trash2, X } from 'lucide-react'
import { KindIcon } from './icons'
import WhatsAppChat from './WhatsAppChat'
import { LeadOrigin, LeadOriginButton } from './LeadOrigin'
import { NotRelevantDialog } from './NotRelevant'
import { checkNextStep, nextStepRuleOn, requestNextStep } from '../lib/nextStep'
import ContactDocs from './ContactDocs'
import { ScoreBadge } from './Score'
import { useScore } from '../lib/scores'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { Activity, ActivityKind, Contact, ContactInput, Opportunity } from '../lib/types'
import { contactHref, fmtDate, fmtDateTime, kindLabel, statMeeting, timeAgo, waLink } from '../lib/util'
import { Badge, Btn, DeleteBtn, Empty, ErrorNote, Field, Modal, Spinner } from './ui'
import { money } from './charts'

type Tab = 'file' | 'calls' | 'persons' | 'docs' | 'details' | 'opps' | 'leads' | 'mailing' | 'log' | 'whatsapp'
// סדר הלשוניות כמו בכרטיס המתעניין של Bmby
const tabs: [Tab, string][] = [['file', tx('תיק מתעניין')], ['calls', tx('שיחות')], ['persons', tx('אנשי קשר')], ['docs', tx('מסמכי מתעניין')], ['details', tx('פרטי מתעניין')],
  ['opps', tx('הזדמנויות מכירה')], ['leads', tx('מקורות הגעה')], ['mailing', tx('דיוור ישיר')], ['log', tx('לוג')], ['whatsapp', tx('וואטסאפ')]]
const later: Partial<Record<Tab, [string, string]>> = {
  mailing: [tx('דיוור ישיר'), tx('צירוף לרשימות דיוור ייפתח עם חיבור ספק הדיוור. אישור הדיוור של המתעניין נשמר כבר עכשיו בפרטי מתעניין.')],
}

export default function ContactDrawer({ id, onClose, page = false }: { id: string; onClose: () => void; page?: boolean }) {
  const { lookups, userName, openActivity, openOpportunity, isManager } = useApp()
  const qc = useQueryClient()
  const [tab, setTab] = useState<Tab>('file')
  const [full, setFull] = useState(false)
  const [kebab, setKebab] = useState(false)
  const [askDel, setAskDel] = useState(false)
  const [tpl, setTpl] = useState(false)
  const [askNr, setAskNr] = useState(false)
  const srcs = useQuery({ queryKey: ['leads', 'contact', id], queryFn: () => api.contactLeads(id) })
  const opps = useQuery({ queryKey: ['opportunities', 'contact', id], queryFn: () => api.listOpportunities({ contactId: id }) })
  const q = useQuery({ queryKey: ['contacts', 'one', id], queryFn: () => api.getContact(id) })
  const c = q.data
  useEffect(() => {
    if (page) return
    const h = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('[role=dialog][aria-modal=true]:not([data-drawer])') && onClose()
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [onClose, page])
  useEffect(() => { if (page && c) document.title = tx('{0} · כרטיס מתעניין', c.full_name) }, [page, c])
  const delContact = useMutation({
    mutationFn: () => api.deleteContact(id),
    onSuccess: () => { void qc.invalidateQueries(); if (page) window.close(); onClose() },
  })
  const patch = useMutation({
    mutationFn: (p: ContactInput) => api.updateContact(id, p),
    onSuccess: () => { for (const k of ['contacts', 'leads']) void qc.invalidateQueries({ queryKey: [k] }) },
  })
  const stage = (opps.data ?? []).some((o) => o.status === 'won') ? tx('לקוח') : (opps.data ?? []).some((o) => o.status === 'open') ? tx('הזדמנות מכירה') : tx('מתעניין')
  const sources = [...new Set((srcs.data ?? []).map((l) => lookups.media.find((m) => m.id === l.media_id)?.name).filter(Boolean))] as string[]
  const srcColor = (m: string) => (/face/i.test(m) ? '#3b5998' : /google/i.test(m) ? '#db4437' : /וואטס|whats/i.test(m) ? '#25d366' : /taboola/i.test(m) ? '#1a5dab' : /outbrain/i.test(m) ? '#f58220' : '#7b8a97')
  const icon = (label: string, node: ReactNode, href?: string, onClick?: () => void, color = '#8fa1ae') => href
    ? <a key={label} href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noreferrer" aria-label={label} title={label} className="rounded-full p-1.5 hover:bg-slate-100" style={{ color }}>{node}</a>
    : <button key={label} onClick={onClick} aria-label={label} title={label} className="rounded-full p-1.5 hover:bg-slate-100" style={{ color }}>{node}</button>

  return (
    <div className={page ? 'flex min-h-screen' : 'fixed inset-0 z-40 flex justify-start'} onMouseDown={(e) => !page && e.target === e.currentTarget && onClose()}>
      {!page && <div className="absolute inset-0 bg-ink/40" onClick={onClose} />}
      {/* כרטיס מתעניין במבנה של Bmby: פאנל צד מימין, תוכן משמאל */}
      <aside role="dialog" aria-modal="true" data-drawer aria-label={tx('כרטיס מתעניין')} className={page ? 'relative flex min-h-screen w-full flex-col bg-sand lg:h-screen lg:flex-row' : `anim-drawer relative flex h-full w-full lg:ms-[84px] flex-col bg-sand shadow-pop lg:flex-row ${full ? 'lg:w-[calc(100vw-98px)]' : 'lg:w-[min(1120px,calc(100vw-104px))]'}`}>
        {askDel && c && (
          <Modal title={tx('מחיקת מתעניין')} onClose={() => setAskDel(false)} footer={<><Btn onClick={() => setAskDel(false)}>{tx('ביטול')}</Btn><Btn variant="danger" disabled={delContact.isPending} onClick={() => delContact.mutate()}>{delContact.isPending ? tx('מוחק…') : tx('כן, למחוק')}</Btn></>}>
            <p className="text-sm text-ink">{tx('למחוק את')} <b>{c.full_name || tx('המתעניין')}</b>{tx('? יימחקו איתו הלידים, ההערות, המשימות, הפגישות והזדמנויות המכירה שלו. דירות ששויכו לעסקאות שלו יחזרו למלאי.')}</p>
            <p className="mt-2 text-xs text-slate-500">{tx('המחיקה מסירה אותו מכל המסכים והדוחות. אם זו טעות, אפשר לבקש שחזור.')}</p>
            {delContact.error != null && <div className="mt-3"><ErrorNote error={delContact.error} /></div>}
          </Modal>
        )}
        {askNr && c && <NotRelevantDialog title={tx('למה המתעניין לא רלוונטי?')} onClose={() => setAskNr(false)}
          onConfirm={(reason) => { patch.mutate({ not_relevant: true, objections: mergeReason(c.objections, reason) }); setAskNr(false) }} />}
        {!c ? (q.error ? <div className="p-5"><ErrorNote error={q.error} /></div> : <div className="flex-1"><Spinner /></div>) : (
          <>
            <div className="flex shrink-0 flex-col border-line bg-white lg:w-[270px] lg:border-e lg:shadow-card">
              <div className="relative border-b border-line px-4 pb-3 pt-3" style={{ background: `linear-gradient(180deg, ${lookups.statuses.find((x) => x.id === c.status_id)?.color ?? '#d9c85a'}40 0, ${lookups.statuses.find((x) => x.id === c.status_id)?.color ?? '#d9c85a'}40 92px, #fff 92px)` }}>
                <div className="mb-2 flex items-center gap-0.5 text-muted">
                  <button onClick={onClose} aria-label={tx('סגירה')} title={tx('סגירה')} className="rounded p-1 hover:bg-slate-100"><X size={18} /></button>
                  {!page && <a href={contactHref(id)} target="_blank" rel="noreferrer" aria-label={tx('פתיחה בכרטיסייה חדשה')} title={tx('פתיחה בכרטיסייה חדשה')} className="hidden rounded p-1 hover:bg-slate-100 lg:block"><ExternalLink size={16} /></a>}
                  {!page && <button onClick={() => setFull(!full)} aria-label={full ? tx('חלון צד') : tx('מסך מלא')} title={full ? tx('חלון צד') : tx('מסך מלא')} className="hidden rounded p-1 hover:bg-slate-100 lg:block">{full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>}
                  <span className="flex-1" />
                  <button onClick={() => window.print()} aria-label={tx('הדפסה')} title={tx('הדפסה')} className="rounded p-1 hover:bg-slate-100"><Printer size={17} /></button>
                  <button onClick={() => setTab('details')} aria-label={tx('כל הפרטים')} title={tx('כל הפרטים')} className="rounded p-1 hover:bg-slate-100"><Table2 size={17} /></button>
                  <div className="relative">
                    <button onClick={() => setKebab(!kebab)} aria-label={tx('פעולות נוספות')} aria-haspopup="menu" className="rounded p-1 hover:bg-slate-100"><MoreVertical size={17} /></button>
                    {kebab && (
                      <div role="menu" onMouseLeave={() => setKebab(false)} className="anim-pop absolute end-0 top-full z-30 mt-1 w-48 rounded-[3px] border border-line bg-white py-1 text-sm shadow-pop">
                        {([[tx('עריכת פרטים'), () => setTab('details')], [tx('מסמכי מתעניין'), () => setTab('docs')], [tx('הזדמנות מכירה חדשה'), () => openOpportunity({ contactId: c.id, contactName: c.full_name })],
                          [c.not_relevant ? tx('סימון כרלוונטי') : tx('סימון כלא רלוונטי'), () => c.not_relevant ? patch.mutate({ not_relevant: false }) : setAskNr(true)], [tx('לוג שינויים'), () => setTab('log')]] as [string, () => void][]).map(([l, fn]) => (
                          <button key={l} role="menuitem" onClick={() => { setKebab(false); fn() }} className="block w-full px-3 py-1.5 text-start text-ink hover:bg-[#e9f6fc]">{l}</button>))}
                        {isManager && <button role="menuitem" onClick={() => { setKebab(false); setAskDel(true) }} className="block w-full border-t border-line px-3 py-1.5 text-start text-alert hover:bg-[#fde6f0]">{tx('מחיקת המתעניין')}</button>}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex flex-col items-center text-center">
                  <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#dfe4e8] text-2xl text-muted">{c.full_name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('') || '?'}</span>
                  <div className="mt-2 flex items-center gap-1.5"><h2 className="text-[1.3rem] font-bold leading-tight text-ink">{c.full_name || tx('ללא שם')}</h2>
                    <button onClick={() => setTab('details')} aria-label={tx('עריכת שם ופרטים')} title={tx('עריכה')} className="rounded p-0.5 text-muted hover:text-brand"><Pencil size={14} /></button></div>
                  <div className="mt-0.5 text-[0.95rem] text-muted">{tx('שלב מכירה:')} <b className="font-semibold text-brand">{stage}</b></div>
                  <OwnershipChips opps={opps.data ?? []} />
                </div>
              </div>
              <div className="space-y-2.5 px-4 py-3">
                <div className="flex min-h-6 flex-wrap items-center justify-center gap-1.5">
                  {sources.map((m) => <span key={m} title={m} className="flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[11px] font-bold text-white" style={{ background: srcColor(m) }}>{/[a-z]/i.test(m[0]) ? m[0].toLowerCase() : m.slice(0, 2)}</span>)}
                  {c.is_blocked && <span className="rounded bg-[#fde6f0] px-1.5 py-0.5 text-[11px] font-semibold text-alert">{tx('מספר חסום')}</span>}
                </div>
                <label className="flex items-center gap-2 text-[13px]"><span className="w-16 shrink-0 text-slate-500">{tx('סטטוס:')}</span>
                  <select aria-label={tx('סטטוס')} value={c.status_id ?? ''} onChange={(e) => patch.mutate({ status_id: e.target.value || null })} className="min-w-0 flex-1 rounded-[3px] border border-transparent bg-transparent py-0.5 text-[13px] font-semibold text-ink hover:border-line">
                    {lookups.statuses.filter((x) => x.is_active || x.id === c.status_id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select></label>
                <label className="flex items-center gap-2 text-[13px]"><span className="w-16 shrink-0 text-slate-500">{tx('בטיפול של:')}</span>
                  <select aria-label={tx('בטיפול של')} value={c.owner_id ?? ''} onChange={(e) => patch.mutate({ owner_id: e.target.value || null })} className="min-w-0 flex-1 rounded-[3px] border border-transparent bg-transparent py-0.5 text-[13px] font-semibold text-ink hover:border-line">
                    <option value="">{tx('לא משויך')}</option>{lookups.users.filter((u) => u.is_active).map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
                  </select></label>
                <div className="relative flex items-center justify-between border-y border-line py-1.5">
                  {icon(tx('הוספת משימה'), <ListPlus size={22} />, undefined, () => openActivity({ kind: 'task', contactId: c.id, contactName: c.full_name }))}
                  {icon(tx('הוספת פגישה'), <CalendarPlus size={22} />, undefined, () => openActivity({ kind: 'meeting', contactId: c.id, contactName: c.full_name }))}
                  {c.phone && icon(tx('שיחת וואטסאפ'), <MessageCircle size={22} />, undefined, () => setTab('whatsapp'), '#25d366')}
                  {c.phone && icon(tx('הודעה מוכנה (SMS / וואטסאפ)'), <MessageSquare size={22} />, undefined, () => setTpl(!tpl))}
                  {c.phone && icon(tx('חיוג'), <Phone size={22} />, `tel:${c.phone_e164 ?? c.phone}`)}
                  {c.email && icon(tx('מייל'), <Mail size={22} />, `mailto:${c.email}`)}
                  {icon(c.is_blocked ? tx('ביטול חסימת מספר') : tx('חסימת מספר כליד'), <Ban size={20} />, undefined, () => patch.mutate({ is_blocked: !c.is_blocked }), c.is_blocked ? '#ed1e79' : '#8fa1ae')}
                  {tpl && (
                    <div className="anim-pop absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded border border-line bg-white shadow-pop" onMouseLeave={() => setTpl(false)}>
                      {lookups.templates.filter((t) => t.is_active).map((t) => {
                        const text = encodeURIComponent(t.body.replaceAll('{שם}', c.first_name ?? '').replaceAll('{waze}', ''))
                        return (
                          <div key={t.id} className="flex items-center gap-2 border-b border-line/70 px-3 py-2 last:border-0">
                            <span className="min-w-0 flex-1 truncate text-[13px] text-ink" title={t.body}>{t.name}</span>
                            <a onClick={() => setTpl(false)} href={`${waLink(c.phone_e164)}?text=${text}`} target="_blank" rel="noreferrer" className="rounded bg-[#eff8e2] px-1.5 py-1 text-[11px] font-semibold text-[#5f9a17]">{tx('וואטסאפ')}</a>
                            <a onClick={() => setTpl(false)} href={`sms:${c.phone_e164 ?? c.phone}?&body=${text}`} className="rounded bg-brand-soft px-1.5 py-1 text-[11px] font-semibold text-[#1787b8]">SMS</a>
                          </div>
                        )
                      })}
                      {lookups.templates.length === 0 && <p className="px-3 py-3 text-sm text-slate-500">{tx('אין תבניות. מוסיפים בהגדרות ← תבניות הודעה.')}</p>}
                    </div>
                  )}
                </div>
                {patch.error != null && <ErrorNote error={patch.error} />}
              </div>
              <nav role="tablist" aria-label={tx('לשוניות הכרטיס')} className="flex gap-1 overflow-x-auto border-t border-line px-2 lg:flex-1 lg:flex-col lg:gap-0 lg:overflow-y-auto lg:border-t-0 lg:px-0">
                {tabs.map(([k, l]) => (
                  <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                    className={`whitespace-nowrap px-3 py-2.5 text-start text-[14px] lg:border-s-[3px] lg:px-4 lg:py-2 ${tab === k ? 'border-b-2 border-brand font-semibold text-ink lg:border-b-0 lg:border-s-brand lg:bg-brand-soft lg:text-brand' : 'border-b-2 border-transparent text-slate-600 hover:bg-slate-50 lg:border-b-0 lg:border-s-transparent'}`}>{l}</button>
                ))}
              </nav>
              <footer className="hidden border-t border-line px-4 py-2.5 text-[11px] leading-relaxed text-slate-500 lg:block">
                {tx('תאריך רישום במערכת:')}<br />{fmtDate(c.registered_at)} ({Math.max(0, Math.round((Date.now() - new Date(c.registered_at).getTime()) / 864e5))} {tx('ימים)')}<br />
                {tx('עדכון אחרון:')} {c.updated_by ? `${userName(c.updated_by)} ` : ''}({fmtDateTime(c.updated_at)})
              </footer>
            </div>
            <div className="min-h-0 min-w-0 flex-1 overflow-y-auto p-3 sm:p-4">
              <div className="mb-3 hidden items-center gap-3 border-b border-line pb-2 lg:flex">
                <h3 className="text-[19px] font-bold text-ink">{c.full_name}</h3>
                <button className="text-xs text-brand hover:underline" onClick={() => setTab('details')}>{tx('עריכת פרטים')}</button>
                <button className="ms-auto text-xs text-slate-500 hover:text-brand" onClick={() => openOpportunity({ contactId: c.id, contactName: c.full_name })}>{tx('+ הזדמנות מכירה')}</button>
              </div>
              {tab === 'file' && <FileTab c={c} onPatch={(p) => patch.mutate(p)} />}
              {tab === 'details' && <DetailsTab key={c.updated_at} c={c} saving={patch.isPending} onSave={(p) => patch.mutate(p)} />}
              {tab === 'persons' && <PersonsTab contactId={c.id} />}
              {tab === 'leads' && <LeadsTab contactId={c.id} />}
              {tab === 'whatsapp' && (c.phone_e164 ? <WhatsAppChat contactId={c.id} contactName={c.full_name} height="h-[calc(100vh-140px)] lg:h-[calc(100vh-90px)]" /> : <div className="card"><Empty title={tx('למתעניין אין מספר טלפון')} hint={tx('מוסיפים סלולרי בפרטי מתעניין, ואז אפשר לכתוב לו בוואטסאפ מכאן.')} /></div>)}
              {tab === 'log' && <LogTab contactId={c.id} />}
              {tab === 'calls' && <CallsTab contactId={c.id} />}
              {tab === 'opps' && <OppsTab contactId={c.id} name={c.full_name} />}
              {tab === 'docs' && <ContactDocs c={c} />}
              {later[tab] && <div className="card"><Empty title={later[tab]![0]} hint={later[tab]![1]} /></div>}
            </div>
          </>
        )}
      </aside>
    </div>
  )
}

/* ── תיק מתעניין: פרטים עיקריים + הערות/פגישות/משימות, במבנה של Bmby ── */
function FileTab({ c, onPatch }: { c: Contact; onPatch: (p: ContactInput) => void }) {
  const { userName, openActivity, openOpportunity, openContact, user, lookups, account } = useApp()
  const nav = useNavigate()
  const qc = useQueryClient()
  const [kind, setKind] = useState<ActivityKind | ''>(''); const [rep, setRep] = useState('')
  const [note, setNote] = useState(''); const [menu, setMenu] = useState(false); const [more, setMore] = useState(true)
  const acts = useQuery({ queryKey: ['activities', 'contact', c.id], queryFn: () => api.listActivities({ contactId: c.id }) })
  const leads = useQuery({ queryKey: ['leads', 'contact', c.id], queryFn: () => api.contactLeads(c.id) })
  const refresh = () => { for (const k of ['activities', 'leads', 'contacts', 'summary']) void qc.invalidateQueries({ queryKey: [k] }) }
  const add = useMutation({
    mutationFn: (v: { kind: 'note' | 'call'; subject?: string; body?: string }) => api.createActivity({ kind: v.kind, contact_id: c.id, subject: v.subject ?? null, body: v.body ?? null, owner_id: user.id, status: 'done', start_at: v.kind === 'call' ? new Date().toISOString() : null }),
    onSuccess: () => { setNote(''); refresh(); void checkNextStep(c.id) },
  })
  const upd = useMutation({ mutationFn: ({ id, patch }: { id: string; patch: Partial<Activity> }) => api.updateActivity(id, patch), onSuccess: (_d, v) => { refresh(); if (v.patch.status === 'done') void checkNextStep(c.id) } })
  // משימה מהירה: הטקסט מהשורה (או "חזרה למתעניין") כמשימה לעוד כמה ימים, בשעה שנבחרה
  const [taskTime, setTaskTime] = useState('10:00')
  const [taskDone, setTaskDone] = useState<string | null>(null)
  const quickTask = useMutation({
    mutationFn: (when: Date) => {
      const [h, m] = taskTime.split(':').map(Number)
      const at = new Date(when); at.setHours(h, m, 0, 0)
      return api.createActivity({ kind: 'task', contact_id: c.id, subject: note.trim() || tx('חזרה למתעניין'), body: null, owner_id: user.id, status: 'open', start_at: at.toISOString(), end_at: new Date(at.getTime() + 30 * 6e4).toISOString() })
    },
    onSuccess: (_d, when) => { setNote(''); setTaskDone(tx('נוצרה משימה ל-{0} ב-{1}', fmtDate(when.toISOString()), taskTime)); setTimeout(() => setTaskDone(null), 4000); refresh() },
  })
  const sc = useScore(c.id)
  const delAct = useMutation({ mutationFn: (id: string) => api.deleteActivity(id), onSuccess: refresh })
  const delLead = useMutation({ mutationFn: (id: string) => api.deleteLeads([id]), onSuccess: () => { refresh(); void qc.invalidateQueries({ queryKey: ['leads'] }) } })
  const updLead = useMutation({ mutationFn: ({ id, status }: { id: string; status: 'new' | 'not_relevant' }) => api.updateLead(id, { status }), onSuccess: refresh })
  const [askLead, setAskLead] = useState<string | null>(null)
  const [askContact, setAskContact] = useState(false)
  const nrLead = useMutation({ mutationFn: ({ id, reason }: { id: string; reason: string }) => api.setLeadNotRelevant(id, reason), onSuccess: () => { setAskLead(null); refresh() } })
  const all = acts.data ?? []
  const rows = all.filter((a) => (!kind || a.kind === kind) && (!rep || (a.owner_id ?? a.created_by) === rep))
    .sort((a, b) => Number(!!b.is_pinned) - Number(!!a.is_pinned))
  const last = leads.data?.[0]
  const sources = [...new Set((leads.data ?? []).map((l) => lookups.media.find((m) => m.id === l.media_id)?.name).filter(Boolean))].join(', ')
  const serious = lookups.customFields.find((d) => d.entity === 'contact' && d.key === 'seriousness' && d.is_active)
  const row = (label: string, value: ReactNode) => <div className="flex gap-2 border-b border-dotted border-[#c7c7c7] py-[9px] text-[14px]"><span className="shrink-0 text-muted">{label}:</span><span className="min-w-0 flex-1 text-ink">{value}</span></div>

  const ai = useMutation({ mutationFn: () => api.aiSummary(c.id), onSuccess: () => qc.invalidateQueries({ queryKey: ['contacts', 'one', c.id] }) })
  const opps = useQuery({ queryKey: ['opportunities', 'contact', c.id], queryFn: () => api.listOpportunities({ contactId: c.id }) })
  const [editNotes, setEditNotes] = useState(false)

  // ציר זמן אחד: לידים ופעולות יחד, מהחדש לישן (נעוצים למעלה)
  type Item = { at: string; lead?: NonNullable<typeof leads.data>[number]; act?: Activity }
  const timeline: Item[] = ([...rows.map((a) => ({ at: a.created_at, act: a })), ...(!kind && !rep ? (leads.data ?? []).map((l) => ({ at: l.created_at, lead: l })) : [])] as Item[])
    .sort((a, b) => Number(!!b.act?.is_pinned) - Number(!!a.act?.is_pinned) || (a.at < b.at ? 1 : -1))

  // תקציר: עובדות קצרות על המתעניין, מחושבות מהנתונים
  const now = new Date()
  const openActs = all.filter((a) => (a.kind === 'task' || a.kind === 'meeting') && a.status === 'open' && a.start_at).sort((a, b) => (a.start_at! < b.start_at! ? -1 : 1))
  const next = openActs.find((a) => new Date(a.start_at!) >= now) ?? openActs[0]
  const lastAct = [...all].filter((a) => a.status !== 'open').sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0]
  const meetingsN = all.filter((a) => statMeeting(a, account.settings?.signing_in_stats?.on === true)).length
  const wonOpps = (opps.data ?? []).filter((o) => o.status === 'won')
  const st = lookups.statuses.find((x) => x.id === c.status_id)
  const daysIn = Math.max(0, Math.round((Date.now() - new Date(c.registered_at).getTime()) / 864e5))
  const fact = (label: string, value: ReactNode, tone = '') => <div className="min-w-0 rounded-lg bg-[#f6f7fb] px-3 py-2"><div className="text-[11px] text-slate-500">{label}</div><div className={`truncate text-[13.5px] font-semibold ${tone || 'text-ink'}`}>{value}</div></div>

  return (
    <div className="space-y-4">
      {askLead && <NotRelevantDialog onClose={() => setAskLead(null)} onConfirm={(reason) => nrLead.mutate({ id: askLead, reason })} pending={nrLead.isPending} error={nrLead.error} />}
      {askContact && <NotRelevantDialog title={tx('למה המתעניין לא רלוונטי?')} onClose={() => setAskContact(false)}
        onConfirm={(reason) => { onPatch({ not_relevant: true, objections: mergeReason(c.objections, reason) }); setAskContact(false) }} />}

      {nextStepRuleOn() && !c.not_relevant && !acts.isLoading && openActs.length === 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-alert/40 bg-[#fde6f0] px-4 py-2.5 text-sm text-[#a3144f]">
          <span className="font-semibold">{tx('אין צעד הבא למתעניין הזה.')}</span><span className="text-xs">{tx('כל ליד מסתיים במשימה או בלא רלוונטי.')}</span>
          <Btn size="sm" variant="primary" className="ms-auto" onClick={() => requestNextStep(c.id)}>{tx('קביעת צעד הבא')}</Btn>
        </div>
      )}

      {/* תקציר */}
      <section className="card p-4">
        <div className="mb-3 flex items-center gap-2">
          <h3 className="text-[15px] font-bold text-ink">{tx('תקציר')}</h3>
          {st && <Badge color={st.color}>{st.name}</Badge>}
          {c.not_relevant && <span className="rounded bg-[#fde6f0] px-1.5 py-0.5 text-[12px] text-alert">{tx('לא רלוונטי')}{c.objections ? `: ${c.objections}` : ''}</span>}
          {!c.not_relevant && <ScoreBadge contactId={c.id} showLabel />}
          <Btn size="sm" className="ms-auto" disabled={ai.isPending} onClick={() => ai.mutate()}><Sparkles size={13} className="text-violet" />{ai.isPending ? tx('מסכם…') : c.ai_summary ? tx('רענון תקציר AI') : tx('תקציר AI')}</Btn>
        </div>
        {!c.not_relevant && sc.data?.action_text && sc.data.action_code !== 'waiting' && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-brand-soft px-3 py-2 text-[13px] text-ink">
            <span className="font-semibold text-[#1787b8]">{tx('הצעד המומלץ')}</span><span>{sc.data.action_text}</span>
            {sc.data.suggest_subject && <Btn size="sm" variant="primary" className="ms-auto" onClick={() => openActivity({ kind: 'task', contactId: c.id, contactName: c.full_name, subject: sc.data!.suggest_subject!, start: suggestAt(sc.data!.suggest_days ?? 1) })}>{tx('פתיחת המשימה')}</Btn>}
          </div>
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
          {fact(tx('במערכת'), tx('{0} ימים', daysIn))}
          {fact(tx('לידים'), `${(leads.data ?? []).length}${sources ? ` · ${sources}` : ''}`)}
          {fact(tx('פגישות'), meetingsN || tx('אין'))}
          {fact(tx('פעולה אחרונה'), lastAct ? `${fmtDate(lastAct.created_at)} · ${kindLabel[lastAct.kind]}` : tx('אין'))}
          {fact(tx('הצעד הבא'), next ? `${fmtDate(next.start_at)} · ${txData(next.subject) || kindLabel[next.kind]}` : tx('לא נקבע'), next ? (new Date(next.start_at!) < now ? '!text-alert' : '') : '!text-alert')}
          {wonOpps.length
            ? <div className="min-w-0 rounded-lg bg-emerald-50 px-3 py-2 ring-1 ring-emerald-200"><div className="flex items-center gap-1 text-[11px] text-emerald-700"><KeyRound size={11} />{tx('רכישות')}</div><div className="truncate text-[13.5px] font-bold text-emerald-800">{wonOpps.length} · {money(wonOpps.reduce((t, o) => t + (o.price ?? 0) - (o.discount ?? 0), 0), wonOpps[0].currency)}</div></div>
            : fact(tx('רכישות'), tx('אין'))}
        </div>
        {c.ai_summary && <div className="mt-3 rounded-lg border border-violet/25 bg-[linear-gradient(90deg,rgb(167_99_201/0.07),rgb(41_171_226/0.05))] px-3 py-2.5 text-[13.5px] leading-relaxed text-slate-700">
          <p>{c.ai_summary}</p>
          {c.ai_next_step && <p className="mt-1.5 text-[#4f8212]"><b>{tx('הצעד הבא:')}</b> {c.ai_next_step}</p>}
          <p className="mt-1 text-[11px] text-slate-400">{tx('תקציר AI')}{c.ai_summary_at ? tx(', עודכן {0}', timeAgo(c.ai_summary_at)) : ''}{api.mode === 'demo' ? tx(' (בהדגמה מורכב אוטומטית מהנתונים)') : ''}</p>
        </div>}
        {ai.error != null && <div className="mt-2"><ErrorNote error={ai.error} /></div>}
        <AiAssistant contactId={c.id} contactName={c.full_name} />
      </section>

      {/* פרטי המתעניין, במבנה של Bmby */}
      <section className="card px-5 pb-4 pt-2">
        <div className="grid gap-x-12 sm:grid-cols-2">
          <div className="border-s-[3px] border-brand ps-3">
            {row(tx('טלפון'), <span className="num">{c.phone2}</span>)}
            {row(tx('סלולרי'), c.phone ? <a href={`tel:${c.phone_e164 ?? c.phone}`} className="num inline-flex items-center gap-1.5 rounded-full bg-[#8cc63f] px-3 py-0.5 text-[13px] font-semibold text-white hover:bg-[#7ab317]"><Phone size={13} fill="currentColor" />{c.phone}</a> : '')}
            {row(tx('כתובת'), [c.address, c.city].filter(Boolean).join(', '))}
            {row(tx('לא רלוונטי'), <input type="checkbox" aria-label={tx('לא רלוונטי')} checked={c.not_relevant} onChange={(e) => e.target.checked ? setAskContact(true) : onPatch({ not_relevant: false })} />)}
          </div>
          <div>
            {row(tx('טלפון עבודה'), <span className="num">{c.phone_work}</span>)}
            {row(tx('דוא"ל'), c.email ? <a className="text-brand hover:underline" href={`mailto:${c.email}`}>{c.email}</a> : '')}
            {serious && row(serious.label, (
              <select aria-label={serious.label} className="w-full max-w-56 rounded border border-line bg-white px-1.5 py-0.5 text-sm" value={String(c.custom?.seriousness ?? '')} onChange={(e) => onPatch({ custom: { ...c.custom, seriousness: e.target.value } })}>
                <option value="" />{serious.options.map((o) => <option key={o}>{o}</option>)}
              </select>
            ))}
            {row(tx('איש מכירות'), userName(c.owner_id) || tx('לא משויך'))}
          </div>
        </div>
        <div className="mt-1 border-b border-dotted border-[#c7c7c7] border-s-[3px] border-s-brand py-[9px] ps-3 text-[14px]">
          <div className="flex items-start gap-2">
            <span className="shrink-0 text-muted">{tx('הערות:')}</span>
            {editNotes
              ? <textarea autoFocus rows={5} className="field flex-1" defaultValue={c.notes ?? ''} onBlur={(e) => { const v = e.target.value.trim() || null; if (v !== (c.notes ?? null)) onPatch({ notes: v }); setEditNotes(false) }} />
              : <button title={tx('לחיצה לעריכת ההערות')} onClick={() => setEditNotes(true)} className="min-h-6 flex-1 whitespace-pre-line text-start leading-relaxed text-ink hover:bg-[#f6f7fb]">{c.notes || <span className="text-slate-400">{tx('הוספת הערות…')}</span>}</button>}
          </div>
        </div>
        <button className="mt-2 text-[13px] text-muted hover:text-brand" onClick={() => setMore(!more)}>{more ? tx('▾ סגור פרטים נוספים') : tx('▸ פרטים נוספים')}</button>
        {more && (
          <div className="grid gap-x-12 sm:grid-cols-2">
            <div className="border-s-[3px] border-brand ps-3">{row(tx('מקור הגעה'), sources || String(c.custom?.bmby_media ?? ''))}{row(tx('צורך הנכס'), c.property_need)}</div>
            <div>{row('utm campaign', last?.utm_campaign ?? last?.campaign ?? (c.custom?.utm_campaign as string | undefined))}{row(tx('התנגדויות'), c.objections)}</div>
          </div>
        )}
        <div className="mt-3 flex flex-wrap justify-start gap-2"><Btn variant="primary" onClick={() => openOpportunity({ contactId: c.id, contactName: c.full_name })}><HandCoins size={15} />{tx('צור הזדמנות מכירה')}</Btn>
          {/* פגישה עם הלקוח: מצב פגישה של הפרויקט שהתעניין בו, כשהוא כבר בחור, כך ששריון והצעת מחיר נרשמים אצלו */}
          <Btn onClick={() => { const pid = lookups.projects.find((p) => p.id === last?.project_id && !p.is_workspace)?.id ?? ''; openContact(null); nav('/inventory', { state: { meeting: { projectId: pid, client: { id: c.id, name: c.full_name } } } }) }}><Presentation size={15} />{tx('מצב פגישה עם הלקוח')}</Btn></div>
      </section>

      <DealsTable contactId={c.id} />

      {/* הערות / פגישות / משימות: ציר זמן אחד */}
      <section className="card overflow-hidden">
        <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
          <h3 className="text-[16px] font-bold text-ink">{tx('הערות / פגישות / משימות')}</h3>
          <span className="text-xs text-slate-500">{timeline.length} {tx('רשומות, מהחדש לישן')}</span>
          <span className="ms-auto" />
          <select aria-label={tx('סוג')} className="field !w-auto !py-1.5 text-xs" value={kind} onChange={(e) => setKind(e.target.value as ActivityKind | '')}>
            <option value="">{tx('כל הסוגים')}</option>{[...new Set(all.map((a) => a.kind))].map((k) => <option key={k} value={k}>{kindLabel[k]}</option>)}
          </select>
          <select aria-label={tx('נציג')} className="field !w-auto !py-1.5 text-xs" value={rep} onChange={(e) => setRep(e.target.value)}>
            <option value="">{tx('כל הנציגים')}</option>{[...new Set(all.map((a) => a.owner_id ?? a.created_by).filter(Boolean))].map((u) => <option key={u} value={u!}>{userName(u)}</option>)}
          </select>
          <div className="relative">
            <Btn variant="primary" onClick={() => setMenu(!menu)}>{tx('הוספה ▾')}</Btn>
            {menu && (
              <div role="menu" className="anim-pop absolute end-0 top-full z-20 mt-1 w-48 overflow-hidden rounded-[3px] border border-line bg-white py-1 shadow-pop" onMouseLeave={() => setMenu(false)}>
                {([[tx('הוספת משימה'), 'task', () => openActivity({ kind: 'task', contactId: c.id, contactName: c.full_name })], [tx('הוספת פגישה'), 'meeting', () => openActivity({ kind: 'meeting', contactId: c.id, contactName: c.full_name })],
                  [tx('מפגש חתימה'), 'meeting', () => openActivity({ kind: 'meeting', meetingType: 'signing', contactId: c.id, contactName: c.full_name })],
                  [tx('הוספת הערה'), 'note', () => openActivity({ kind: 'note', contactId: c.id, contactName: c.full_name })], [tx('אין מענה'), 'noanswer', () => add.mutate({ kind: 'call', subject: SUBJ_NO_ANSWER })]] as [string, Parameters<typeof KindIcon>[0]['kind'], () => void][]).map(([l, k, fn]) => (
                  <button key={l} role="menuitem" onClick={() => { setMenu(false); fn() }} className="flex w-full items-center gap-2.5 px-4 py-2 text-start text-sm text-ink hover:bg-[#e9f6fc]"><KindIcon kind={k} size={18} />{l}</button>
                ))}
              </div>
            )}
          </div>
        </header>
        <div className="flex items-center gap-2 border-b border-line bg-[#fafbfd] px-4 py-2">
          <StickyNote size={16} className="shrink-0 text-[#1fb0c9]" />
          <input className="field !border-0 !bg-transparent !py-1 focus:!ring-0" placeholder={tx('הערה או משימה מהירה… (Enter שומר הערה)')} value={note} onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && note.trim()) add.mutate({ kind: 'note', body: note.trim() }) }} />
          <Btn size="sm" disabled={!note.trim() || add.isPending} onClick={() => add.mutate({ kind: 'note', body: note.trim() })}>{tx('הוספת הערה')}</Btn>
        </div>
        <QuickTaskRow time={taskTime} setTime={setTaskTime} busy={quickTask.isPending} done={taskDone} onPick={(d) => quickTask.mutate(d)} />
        {quickTask.error != null && <div className="px-4 pt-2"><ErrorNote error={quickTask.error} /></div>}
        {(add.error ?? delAct.error ?? delLead.error) != null && <div className="px-4 pt-2"><ErrorNote error={add.error ?? delAct.error ?? delLead.error} /></div>}
        {acts.isLoading ? <Spinner /> : timeline.length === 0 ? <Empty title={tx('אין פעילות עדיין')} hint={tx('הערה, משימה או פגישה ראשונה יסמנו את הליד כמטופל.')} /> : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[14px]">
              <thead><tr className="border-b border-[#c7c7c7] bg-[#f7f8fa] text-[13px] text-ink [&>th]:px-3 [&>th]:py-2.5 [&>th]:text-start [&>th]:font-semibold">
                <th className="w-9">#</th><th className="w-9" /><th className="w-24">{tx('תאריך')}</th><th className="w-12">{tx('סוג')}</th><th className="w-36">{tx('נציג')}</th><th>{tx('תוכן')}</th><th className="w-32">{tx('תאריך יעד')}</th><th className="w-8" /><th className="w-9" /></tr></thead>
              <tbody className="[&>tr>td]:px-3 [&>tr>td]:py-3 [&>tr>td]:align-top">
                {timeline.map((it, i) => {
                  if (it.lead) { const l = it.lead; const fresh = l.status === 'new'
                    return (
                      <tr key={'l' + l.id} className={`border-b border-white ${fresh ? 'bg-[#a4cc3f] text-white' : l.status === 'not_relevant' ? 'bg-[#f1f2f4] text-slate-500' : 'bg-[#e6f3c9] text-ink'}`}>
                        <td className="opacity-70">{timeline.length - i}</td>
                        <td>{fresh ? <span title={tx('ממתין לטיפול')}>●</span> : <Check size={16} />}</td>
                        <td className="num whitespace-nowrap">{fmtDate(l.created_at)}</td>
                        <td><KindIcon kind="lead" title={tx('ליד')} /></td>
                        <td>{userName(l.rep_id)}</td>
                        <td><b className="font-semibold">{l.is_returning ? tx('ליד חוזר') : tx('ליד')}</b> · {lookups.media.find((m) => m.id === l.media_id)?.name ?? tx('ללא מדיה')}{l.campaign || l.utm_campaign ? ` · ${l.campaign ?? l.utm_campaign}` : ''}{l.ad ? ` · ${l.ad}` : ''}{l.content ? ` · ${l.content}` : ''} <LeadOriginButton lead={l} label={tx('מודעה ותשובות')} className={`text-xs ${fresh ? '!text-white underline' : ''}`} />
                          <label className="ms-3 inline-flex items-center gap-1 whitespace-nowrap text-[13px]"><input type="checkbox" aria-label={tx('לא רלוונטי')} checked={l.status === 'not_relevant'} onChange={(e) => e.target.checked ? setAskLead(l.id) : updLead.mutate({ id: l.id, status: 'new' })} />{tx('לא רלוונטי')}{l.status === 'not_relevant' && l.custom?.not_relevant_reason ? `: ${l.custom.not_relevant_reason}` : ''}</label></td>
                        <td className="num whitespace-nowrap">{fresh ? <span className="font-semibold" dir="ltr">To Contact</span> : fmtDateTime(l.handled_at ?? l.created_at)}</td>
                        <td />
                        <td><DeleteBtn label={tx('מחיקת הליד')} icon={<Trash2 size={14} />} className="!text-current opacity-60 hover:opacity-100" busy={delLead.isPending} onDelete={() => delLead.mutate(l.id)} /></td>
                      </tr>
                    ) }
                  const a = it.act!
                  const actionable = (a.kind === 'task' || a.kind === 'meeting') && a.status !== 'cancelled'
                  const overdue = actionable && a.status === 'open' && !!a.start_at && new Date(a.start_at) < new Date()
                  return (
                    <tr key={a.id} className={`border-b border-[#dfe3e8] ${overdue ? 'bg-[#fde3ee]' : a.is_pinned ? 'bg-[#f2f9fd]' : 'hover:bg-[#f7f9fb]'}`}>
                      <td className="text-slate-400">{timeline.length - i}</td>
                      <td>{actionable && a.status === 'open'
                        ? <input type="checkbox" aria-label={tx('בוצע')} title={tx('סימון כבוצע')} checked={false} onChange={() => upd.mutate({ id: a.id, patch: { status: 'done' } })} />
                        : <button aria-label={tx('בוצע')} title={actionable ? tx('בוצע (לחיצה מחזירה לפתוח)') : undefined} disabled={!actionable} onClick={() => upd.mutate({ id: a.id, patch: { status: 'open' } })}><Check size={17} strokeWidth={3} className="text-[#8cc63f]" /></button>}</td>
                      <td className="num whitespace-nowrap text-ink">{fmtDate(a.created_at)}</td>
                      <td><KindIcon kind={a.kind === 'call' && a.subject === SUBJ_NO_ANSWER ? 'noanswer' : a.kind} size={19} title={kindLabel[a.kind]} /></td>
                      <td className="text-ink">{userName(a.owner_id ?? a.created_by)}</td>
                      <td className="leading-relaxed text-ink">
                        {actionable ? <button className="whitespace-pre-line text-start hover:text-brand" onClick={() => openActivity({ activity: { ...a, contact_name: c.full_name } })}>{a.subject && a.subject !== a.body && <b className="font-semibold">{a.subject}{a.body ? ' · ' : ''}</b>}{a.body}{a.location ? ` (${a.location})` : ''}</button>
                          : <span className="whitespace-pre-line">{a.subject && a.subject !== a.body && <b className="font-semibold">{a.subject}{a.body ? ' · ' : ''}</b>}{a.body}</span>}
                      </td>
                      <td className={`num whitespace-nowrap ${overdue ? 'font-semibold text-alert' : 'text-ink'}`}>{actionable ? fmtDateTime(a.start_at) : ''}</td>
                      <td><button aria-label={a.is_pinned ? tx('ביטול נעיצה') : tx('נעיצה')} title={a.is_pinned ? tx('ביטול נעיצה') : tx('נעיצה לראש הרשימה')} onClick={() => upd.mutate({ id: a.id, patch: { is_pinned: !a.is_pinned } })}
                        className={a.is_pinned ? 'text-brand' : 'text-slate-300 hover:text-slate-500'}><Pin size={14} /></button></td>
                      <td><DeleteBtn label={tx('מחיקת {0}', kindLabel[a.kind])} icon={<Trash2 size={14} />} busy={delAct.isPending} onDelete={() => delAct.mutate(a.id)} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {upd.error != null && <div className="p-3"><ErrorNote error={upd.error} /></div>}
        {updLead.error != null && <div className="p-3"><ErrorNote error={updLead.error} /></div>}
      </section>
    </div>
  )
}


/* ── פרטי מתעניין: טופס עריכה מלא ── */
function DetailsTab({ c, onSave, saving }: { c: Contact; onSave: (p: ContactInput) => void; saving: boolean }) {
  const { lookups } = useApp()
  const [f, setF] = useState<Contact>(c)
  const txt = (k: keyof Contact, label: string, opts: { ltr?: boolean; span?: boolean } = {}) => (
    <Field label={label} className={opts.span ? 'col-span-2' : ''}>
      <input className="field" dir={opts.ltr ? 'ltr' : undefined} value={(f[k] as string | null) ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </Field>
  )
  const chk = (k: keyof Contact, label: string) => (
    <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={!!f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} />{label}</label>
  )
  const custom = lookups.customFields.filter((d) => d.entity === 'contact' && d.is_active)
  const save = () => {
    const keys: (keyof Contact)[] = ['first_name', 'last_name', 'company', 'phone', 'phone2', 'phone_work', 'email', 'address', 'mailing_address', 'status_id', 'owner_id', 'registered_at', 'waiting_for_project_id', 'notes', 'objections', 'property_need', 'is_blocked', 'country', 'region', 'city', 'neighborhood', 'zip',
      'party_type', 'influencer', 'is_public', 'not_relevant', 'consent_whatsapp', 'consent_sms', 'consent_email', 'custom']
    const p: Record<string, unknown> = {}
    for (const k of keys) { const v = f[k]; p[k] = typeof v === 'string' ? v.trim() || null : v ?? null }
    onSave(p as ContactInput)
  }
  return (
    <div className="card grid grid-cols-2 gap-3 p-4">
      {txt('first_name', tx('שם פרטי'))}{txt('last_name', tx('שם משפחה'))}
      {txt('phone', tx('סלולרי'), { ltr: true })}{txt('phone2', tx('טלפון'), { ltr: true })}
      {txt('phone_work', tx('טלפון עבודה'), { ltr: true })}
      {txt('email', tx('מייל'), { ltr: true, span: true })}
      {txt('company', tx('חברה'))}
      <Field label={tx('קונה / מוכר')}>
        <select className="field" value={f.party_type ?? ''} onChange={(e) => setF({ ...f, party_type: (e.target.value || null) as Contact['party_type'] })}>
          <option value="">{tx('לא הוגדר')}</option><option value="buyer">{tx('קונה')}</option><option value="seller">{tx('מוכר')}</option>
        </select>
      </Field>
      {txt('address', tx('כתובת'), { span: true })}
      {txt('mailing_address', tx('כתובת למכתבים'), { span: true })}
      {txt('city', tx('ישוב'))}{txt('neighborhood', tx('שכונה'))}{txt('region', tx('אזור'))}{txt('country', tx('מדינה'))}{txt('zip', tx('מיקוד'), { ltr: true })}{txt('influencer', tx('משפיען'))}
      <Field label={tx('סטטוס')}>
        <select className="field" value={f.status_id ?? ''} onChange={(e) => setF({ ...f, status_id: e.target.value || null })}>{lookups.statuses.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      </Field>
      <Field label={tx('איש מכירות')}>
        <select className="field" value={f.owner_id ?? ''} onChange={(e) => setF({ ...f, owner_id: e.target.value || null })}><option value="">{tx('לא משויך')}</option>{lookups.users.filter((u) => u.is_active).map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}</select>
      </Field>
      <Field label={tx('תאריך רישום')}><input type="date" className="field" value={f.registered_at.slice(0, 10)} onChange={(e) => e.target.value && setF({ ...f, registered_at: new Date(e.target.value + 'T12:00:00').toISOString() })} /></Field>
      <Field label={tx('ממתין לפרויקט')}>
        <select className="field" value={f.waiting_for_project_id ?? ''} onChange={(e) => setF({ ...f, waiting_for_project_id: e.target.value || null })}><option value="">{tx('לא ממתין')}</option>{lookups.projects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      </Field>
      <Field label={tx('הערות')} className="col-span-2"><textarea className="field" value={f.notes ?? ''} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      <Field label={tx('התנגדויות')}><textarea className="field" value={f.objections ?? ''} onChange={(e) => setF({ ...f, objections: e.target.value })} /></Field>
      <Field label={tx('צורך הנכס')}><textarea className="field" value={f.property_need ?? ''} onChange={(e) => setF({ ...f, property_need: e.target.value })} /></Field>
      {custom.map((d) => (
        <Field key={d.id} label={d.label}>
          {d.field_type === 'select'
            ? <select className="field" value={String(f.custom[d.key] ?? '')} onChange={(e) => setF({ ...f, custom: { ...f.custom, [d.key]: e.target.value } })}><option value="" />{d.options.map((o) => <option key={o}>{o}</option>)}</select>
            : d.field_type === 'checkbox'
              ? <input type="checkbox" checked={!!f.custom[d.key]} onChange={(e) => setF({ ...f, custom: { ...f.custom, [d.key]: e.target.checked } })} />
              : <input className="field" type={d.field_type === 'number' ? 'number' : d.field_type === 'date' ? 'date' : 'text'} value={String(f.custom[d.key] ?? '')} onChange={(e) => setF({ ...f, custom: { ...f.custom, [d.key]: e.target.value } })} />}
        </Field>
      ))}
      <div className="col-span-2 grid grid-cols-2 gap-2 border-t border-line pt-3">
        {chk('consent_whatsapp', tx('אישור לקבלת WhatsApp'))}{chk('consent_sms', tx('אישור לקבלת SMS'))}{chk('consent_email', tx('אישור לדיוור'))}
        {chk('is_public', tx('ציבורי (גלוי לכל הנציגים)'))}{chk('not_relevant', tx('לא רלוונטי'))}{chk('is_blocked', tx('חסימת מספר כליד'))}
      </div>
      <div className="col-span-2 flex justify-end"><Btn variant="primary" disabled={saving} onClick={save}>{saving ? tx('שומר…') : tx('שמירת פרטים')}</Btn></div>
    </div>
  )
}

function CallsTab({ contactId }: { contactId: string }) {
  const { userName } = useApp()
  const q = useQuery({ queryKey: ['activities', 'contact', contactId], queryFn: () => api.listActivities({ contactId }) })
  const calls = (q.data ?? []).filter((a) => a.kind === 'call')
  if (q.isLoading) return <Spinner />
  if (!calls.length) return <div className="card"><Empty title={tx('אין שיחות רשומות')} hint={tx('שיחה נרשמת מ"חדש ← מטלפן" או כפעילות מסוג שיחה. הקלטות ותמלול יופיעו כאן אחרי חיבור המרכזיה.')} /></div>
  return (
    <ol className="card divide-y divide-line">
      {calls.map((a) => (
        <li key={a.id} className="px-4 py-3 text-sm">
          <div className="flex justify-between text-xs text-slate-500"><span>{userName(a.owner_id ?? a.created_by)}</span><span>{fmtDateTime(a.start_at ?? a.created_at)}</span></div>
          <p className="mt-0.5 font-medium text-ink">{txData(a.subject) || tx('שיחה')}</p>{a.body && <p className="mt-0.5 text-slate-700">{a.body}</p>}
        </li>
      ))}
    </ol>
  )
}

/** הוספת סיבה להתנגדויות בלי כפילויות */
/** מועד למשימה מוצעת: היום בעוד שעה, או בעוד N ימים ב-10:00 */
const suggestAt = (days: number) => { const d = new Date(); if (days <= 0) { d.setMinutes(0, 0, 0); d.setHours(d.getHours() + 1); return d } d.setDate(d.getDate() + days); d.setHours(10, 0, 0, 0); return d }
const mergeReason = (cur: string | null | undefined, r: string) => (!r ? cur ?? null : !cur ? r : cur.includes(r) ? cur : `${cur} · ${r}`)
const oppStatus: Record<Opportunity['status'], string> = { open: tx('פתוחה'), won: tx('נסגרה'), lost: tx('הפסד'), cancelled: tx('בוטלה') }
/** עוזר AI בכרטיס: שואלים על המתעניין והוא עונה מתוך כל מה שיש במערכת (לידים, פגישות, הערות, וואטסאפ) */
function AiAssistant({ contactId, contactName }: { contactId: string; contactName: string }) {
  const { openActivity, user } = useApp()
  const qc = useQueryClient()
  const [q, setQ] = useState('')
  const [chat, setChat] = useState<{ role: 'user' | 'assistant'; content: string }[]>([])
  const [saved, setSaved] = useState<number | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  useEffect(() => { setChat([]); setQ('') }, [contactId])
  const askM = useMutation({
    mutationFn: (question: string) => api.aiAsk(contactId, question, chat),
    onMutate: (question) => { setChat((h) => [...h, { role: 'user', content: question }]); setQ('') },
    onSuccess: (r) => setChat((h) => [...h, { role: 'assistant', content: r.answer }]),
    onError: () => setChat((h) => h.slice(0, -1)),
  })
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [chat.length, askM.isPending])
  const saveNote = useMutation({
    mutationFn: (i: number) => api.createActivity({ kind: 'note', contact_id: contactId, subject: tx('מהעוזר AI'), body: chat[i].content.slice(0, 4000), status: 'done', owner_id: user.id }),
    onSuccess: (_d, i) => { setSaved(i); void qc.invalidateQueries({ queryKey: ['activities'] }) },
  })
  const chips = [tx('תקציר קצר: מי הוא ומה הוא מחפש'), tx('מה היו ההתנגדויות?'), tx('מה קרה בפגישה האחרונה?'), tx('מה הצעד הבא?'), tx('נסח לי הודעת וואטסאפ להמשך')]
  const send = (text: string) => { const t = text.trim(); if (t && !askM.isPending) askM.mutate(t) }
  return (
    <div className="mt-3 rounded-lg border border-violet/20 bg-white">
      <div className="flex items-center gap-2 border-b border-violet/10 px-3 py-2 text-[13px] font-semibold text-[#7a3fa0]"><Sparkles size={14} />{tx('העוזר')}
        <span className="font-normal text-slate-400">{tx('שואלים על המתעניין, והוא עונה מתוך כל מה שיש בכרטיס')}</span>
        {chat.length > 0 && <button className="ms-auto text-xs font-normal text-slate-400 hover:text-ink" onClick={() => setChat([])}>{tx('שיחה חדשה')}</button>}
      </div>
      {chat.length > 0 && (
        <div className="max-h-[420px] space-y-2.5 overflow-y-auto px-3 py-3">
          {chat.map((m, i) => m.role === 'user'
            ? <div key={i} className="ms-auto w-fit max-w-[85%] rounded-2xl rounded-se-sm bg-brand-soft px-3 py-1.5 text-[13.5px] text-ink">{m.content}</div>
            : <div key={i} className="max-w-[92%]">
                <div className="whitespace-pre-wrap rounded-2xl rounded-ss-sm bg-[#f6f1fa] px-3 py-2 text-[13.5px] leading-relaxed text-ink">{m.content}</div>
                <div className="mt-1 flex gap-3 ps-1 text-[11.5px] text-slate-400">
                  <button className="hover:text-brand" onClick={() => void navigator.clipboard?.writeText(m.content)}>{tx('העתקה')}</button>
                  <button className="hover:text-brand disabled:opacity-50" disabled={saveNote.isPending || saved === i} onClick={() => saveNote.mutate(i)}>{saved === i ? tx('נשמר כהערה ✓') : tx('שמירה כהערה')}</button>
                  <button className="hover:text-brand" onClick={() => openActivity({ kind: 'task', contactId, contactName, subject: m.content.split('\n')[0].replace(/^[-–•\s]+/, '').slice(0, 120) })}>{tx('פתיחת משימה')}</button>
                </div>
              </div>)}
          {askM.isPending && <div className="flex w-fit items-center gap-2 rounded-2xl bg-[#f6f1fa] px-3 py-2 text-[13px] text-slate-500"><Loader2 size={14} className="animate-spin" />{tx('קורא את הכרטיס…')}</div>}
          <div ref={endRef} />
        </div>
      )}
      {askM.error != null && <div className="px-3 pb-2"><ErrorNote error={askM.error} /></div>}
      {chat.length === 0 && <div className="flex flex-wrap gap-1.5 px-3 pt-2.5">{chips.map((t) => <button key={t} disabled={askM.isPending} onClick={() => send(t)} className="rounded-full border border-violet/25 bg-white px-2.5 py-1 text-[12.5px] text-[#6b3590] hover:bg-[#f6f1fa] disabled:opacity-50">{t}</button>)}</div>}
      <form className="flex items-center gap-2 px-3 py-2.5" onSubmit={(e) => { e.preventDefault(); send(q) }}>
        <input className="field !py-1.5" placeholder={tx('שאלה לעוזר, למשל: כמה תקציב הוא אמר שיש לו?')} value={q} onChange={(e) => setQ(e.target.value)} />
        <Btn size="sm" variant="primary" type="submit" disabled={!q.trim() || askM.isPending}><Send size={14} />{tx('שליחה')}</Btn>
      </form>
    </div>
  )
}

/** עוד n ימי עבודה (ראשון עד חמישי). שבוע = 7 ימים קלנדריים, ואם יוצא שישי או שבת עוברים לראשון */
function workdayIn(n: number) {
  const d = new Date()
  const off = (x: Date) => x.getDay() === 5 || x.getDay() === 6
  if (n >= 7) { d.setDate(d.getDate() + n); while (off(d)) d.setDate(d.getDate() + 1); return d }
  for (let k = 0; k < n;) { d.setDate(d.getDate() + 1); if (!off(d)) k++ }
  return d
}
const dayShort = (d: Date) => [tx("א'"), tx("ב'"), tx("ג'"), tx("ד'"), tx("ה'"), tx("ו'"), tx("ש'")][d.getDay()]

/** שורת משימה מהירה מתחת להערה המהירה: לחיצה אחת יוצרת משימה */
function QuickTaskRow({ time, setTime, busy, done, onPick }: { time: string; setTime: (v: string) => void; busy: boolean; done: string | null; onPick: (d: Date) => void }) {
  const [custom, setCustom] = useState(false)
  const opts: [string, number][] = [[tx('יום העבודה הבא'), 1], [tx('עוד יומיים'), 2], [tx('עוד 3 ימים'), 3], [tx('עוד שבוע'), 7]]
  const chip = 'inline-flex items-center gap-1.5 rounded-full border border-[#f3c6cf] bg-white px-3 py-1 text-[13px] text-ink transition hover:border-[#e0566f] hover:bg-[#fdf1f3] disabled:opacity-50'
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line bg-[#fafbfd] px-4 pb-2.5 pt-0.5">
      <span className="flex items-center gap-1.5 text-[13px] font-semibold text-[#c2334d]"><KindIcon kind="task" size={16} />{tx('משימה ל:')}</span>
      {opts.map(([label, n]) => { const d = workdayIn(n); return (
        <button key={n} type="button" disabled={busy} className={chip} onClick={() => onPick(d)} title={fmtDate(d.toISOString())}>
          {label}<span className="num text-[11.5px] text-slate-400">{dayShort(d)} {d.getDate()}.{d.getMonth() + 1}</span>
        </button>) })}
      {custom
        ? <input type="date" autoFocus className="field !h-8 !w-auto !py-0 text-[13px]" min={new Date().toISOString().slice(0, 10)} onChange={(e) => { if (e.target.value) { onPick(new Date(e.target.value + 'T12:00')); setCustom(false) } }} onBlur={() => setCustom(false)} />
        : <button type="button" disabled={busy} className={chip} onClick={() => setCustom(true)}>{tx('תאריך אחר…')}</button>}
      <label className="flex items-center gap-1 text-[13px] text-muted">{tx('בשעה')}
        <select className="field !h-8 !w-auto !py-0 text-[13px]" value={time} onChange={(e) => setTime(e.target.value)}>
          {['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00'].map((t) => <option key={t}>{t}</option>)}
        </select>
      </label>
      {done && <span role="status" className="anim-pop text-[13px] font-semibold text-emerald-700">✓ {done}</span>}
    </div>
  )
}

/** איך נראית כל הזדמנות: רכישה בירוק, הצעה פתוחה בכתום, הפסד או ביטול באפור */
const oppTone = (o: Opportunity) => o.status === 'won'
  ? { box: 'border-emerald-200 bg-emerald-50/60', bar: 'bg-emerald-500', chip: 'bg-emerald-600 text-white', amount: 'text-emerald-800', Icon: KeyRound, label: tx('רכש דירה') }
  : o.status === 'open'
    ? { box: 'border-amber-200 bg-amber-50/60', bar: 'bg-amber-400', chip: 'bg-amber-500 text-white', amount: 'text-amber-800', Icon: FileText, label: tx('הצעה פתוחה') }
    : { box: 'border-line bg-slate-50 opacity-75', bar: 'bg-slate-300', chip: 'bg-slate-400 text-white', amount: 'text-slate-600', Icon: FileText, label: oppStatus[o.status] }

/** סימון בולט מתחת לשם: כמה דירות רכש ואם יש הצעה פתוחה */
function OwnershipChips({ opps }: { opps: Opportunity[] }) {
  const won = opps.filter((o) => o.status === 'won').length
  const open = opps.filter((o) => o.status === 'open').length
  if (!won && !open) return null
  return (
    <div className="mt-1.5 flex flex-wrap justify-center gap-1.5">
      {won > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-semibold text-white"><KeyRound size={12} />{won === 1 ? tx('בעל דירה') : tx('בעל {0} דירות', won)}</span>}
      {open > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2.5 py-0.5 text-xs font-semibold text-white"><FileText size={12} />{open === 1 ? tx('הצעה פתוחה') : tx('{0} הצעות פתוחות', open)}</span>}
    </div>
  )
}

/** הזדמנויות מכירה בתיק המתעניין: כרטיס לכל דירה או הצעה, צבוע לפי המצב */
function DealsTable({ contactId }: { contactId: string }) {
  const { userName, openOpportunity } = useApp()
  const q = useQuery({ queryKey: ['opportunities', 'contact', contactId], queryFn: () => api.listOpportunities({ contactId }) })
  const rows = [...(q.data ?? [])].sort((a, b) => ({ open: 0, won: 1, lost: 2, cancelled: 3 }[a.status] - { open: 0, won: 1, lost: 2, cancelled: 3 }[b.status]) || (a.created_at < b.created_at ? 1 : -1))
  if (!rows.length) return null
  const won = rows.filter((o) => o.status === 'won')
  const open = rows.filter((o) => o.status === 'open')
  const sum = (list: Opportunity[]) => Object.entries(list.reduce<Record<string, number>>((a, o) => { a[o.currency] = (a[o.currency] ?? 0) + (o.price ?? 0) - (o.discount ?? 0); return a }, {})).map(([cur, n]) => money(n, cur)).join(' + ')
  return (
    <div className="card overflow-hidden">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-4 py-2.5">
        <HandCoins size={16} className="text-brand" /><h3 className="text-sm font-bold text-ink">{tx('הזדמנויות מכירה')}</h3>
        {won.length > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800"><KeyRound size={12} />{won.length === 1 ? tx('דירה אחת') : tx('{0} דירות', won.length)} · {sum(won)}</span>}
        {open.length > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800"><FileText size={12} />{open.length === 1 ? tx('הצעה פתוחה') : tx('{0} הצעות פתוחות', open.length)} · {sum(open)}</span>}
      </header>
      <div className="grid gap-3 p-3 sm:grid-cols-2 2xl:grid-cols-3">
        {rows.map((o) => {
          const cu = o.custom ?? {}
          const t = oppTone(o)
          const items = (cu.items ?? []).map((i) => i.product).filter(Boolean)
          const title = o.project_name || items[0] || cu.products || tx('ללא פרויקט')
          const statusDate = o.closed_at ?? cu.status_date
          return (
            <button key={o.id} onClick={() => openOpportunity({ opp: o })}
              className={`relative overflow-hidden rounded-xl border text-center transition hover:-translate-y-px hover:shadow-pop ${t.box} ${cu.relevant === false ? 'opacity-60' : ''}`}>
              <span className={`absolute inset-x-0 top-0 h-1 ${t.bar}`} />
              <div className="flex flex-col items-center gap-1.5 px-4 pb-3 pt-4">
                <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${t.chip}`}><t.Icon size={12} />{cu.status_label && o.status !== 'won' ? cu.status_label : t.label}</span>
                <div className="text-lg font-extrabold leading-tight text-ink">{title}</div>
                {o.unit_number && <div className="text-sm font-semibold text-slate-600">{tx('דירה {0}', o.unit_number)}</div>}
                {items.length > 1 && <div className="text-xs text-slate-500">{items.join(', ')}</div>}
                <div className={`num text-xl font-bold ${t.amount}`}>{money((o.price ?? 0) - (o.discount ?? 0), o.currency)}</div>
                {cu.paid != null && cu.paid > 0 && <div className="num text-xs text-slate-600">{tx('שולם {0}', money(cu.paid, cu.paid_currency ?? o.currency))}</div>}
              </div>
              <div className="flex items-center justify-center gap-2 border-t border-black/5 bg-white/60 px-3 py-1.5 text-[11.5px] text-slate-500">
                <span>{userName(o.owner_id)}</span><span aria-hidden>|</span>
                <span className="num">{tx('הצעה')} {fmtDate(o.created_at)}</span>
                {statusDate && <><span aria-hidden>|</span><span className="num">{o.status === 'won' ? tx('נרכש') : tx('עדכון')} {fmtDate(statusDate)}</span></>}
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function OppsTab({ contactId, name }: { contactId: string; name: string }) {
  const { lookups, openOpportunity } = useApp()
  const q = useQuery({ queryKey: ['opportunities', 'contact', contactId], queryFn: () => api.listOpportunities({ contactId }) })
  if (q.isLoading) return <Spinner />
  return (
    <div className="space-y-2">
      {(q.data ?? []).map((o) => {
        const st = lookups.stages.find((x) => x.id === o.stage_id)
        return (
          <button key={o.id} onClick={() => openOpportunity({ opp: o })} className="card block w-full p-3 text-start text-sm hover:border-brand">
            <div className="flex items-center justify-between gap-2"><span className="font-semibold text-ink">{[o.project_name, o.unit_number && tx('דירה {0}', o.unit_number)].filter(Boolean).join(' · ') || tx('ללא יחידה')}</span>{st && <Badge color={st.color}>{st.name}</Badge>}</div>
            <div className="mt-1 text-xs text-slate-500">{o.custom?.status_label ? `${o.custom.status_label} · ` : ''}{money((o.price ?? 0) - (o.discount ?? 0), o.currency)}{o.custom?.paid ? tx(' · שולם {0}', money(o.custom.paid, o.custom.paid_currency ?? o.currency)) : ''}{o.closed_at && o.status === 'won' ? ` · ${fmtDate(o.closed_at)}` : ''}{o.expected_close ? tx(' · צפי {0}', fmtDate(o.expected_close)) : ''}{o.status === 'lost' && o.lost_reason ? ` · ${o.lost_reason}` : ''}</div>
            {o.custom?.notes && <div className="mt-1.5 line-clamp-2 whitespace-pre-line text-xs text-slate-700">{o.custom.notes}</div>}
          </button>
        )
      })}
      {q.data?.length === 0 && <p className="text-sm text-slate-500">{tx('אין הזדמנויות מכירה למתעניין הזה.')}</p>}
      <Btn variant="primary" size="sm" onClick={() => openOpportunity({ contactId, contactName: name })}>{tx('הזדמנות מכירה חדשה')}</Btn>
    </div>
  )
}

function PersonsTab({ contactId }: { contactId: string }) {
  const qc = useQueryClient()
  const key = ['contacts', 'persons', contactId]
  const q = useQuery({ queryKey: key, queryFn: () => api.contactPersons(contactId) })
  const [f, setF] = useState({ name: '', phone: '', email: '', relation: '' })
  const add = useMutation({
    mutationFn: () => api.saveContactPerson({ contact_id: contactId, name: f.name.trim(), phone: f.phone || null, email: f.email || null, relation: f.relation || null }),
    onSuccess: () => { setF({ name: '', phone: '', email: '', relation: '' }); void qc.invalidateQueries({ queryKey: key }) },
  })
  const del = useMutation({ mutationFn: (id: string) => api.deleteContactPerson(id), onSuccess: () => qc.invalidateQueries({ queryKey: key }) })
  return (
    <div className="space-y-3">
      {(q.data ?? []).map((p) => (
        <div key={p.id} className="card flex items-center justify-between p-3 text-sm">
          <div><span className="font-medium text-ink">{p.name}</span>{p.relation && <span className="text-slate-500"> · {p.relation}</span>}
            <div className="num pg-start text-xs text-slate-500">{[p.phone, p.email].filter(Boolean).join(' · ')}</div></div>
          <button aria-label={tx('מחיקה')} onClick={() => del.mutate(p.id)} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={15} /></button>
        </div>
      ))}
      {q.data?.length === 0 && <p className="text-sm text-slate-500">{tx('אין אנשי קשר נוספים (בן/בת זוג, עו"ד).')}</p>}
      <div className="card grid grid-cols-2 gap-2 p-3">
        <input className="field" placeholder={tx('שם')} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <input className="field" placeholder={tx('קשר (בן זוג, עו״ד…)')} value={f.relation} onChange={(e) => setF({ ...f, relation: e.target.value })} />
        <input className="field" dir="ltr" placeholder={tx('טלפון')} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        <input className="field" dir="ltr" placeholder={tx('מייל')} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        <div className="col-span-2 flex justify-end"><Btn size="sm" variant="primary" disabled={!f.name.trim() || add.isPending} onClick={() => add.mutate()}>{tx('הוספת איש קשר')}</Btn></div>
        {add.error != null && <div className="col-span-2"><ErrorNote error={add.error} /></div>}
      </div>
    </div>
  )
}

function LeadsTab({ contactId }: { contactId: string }) {
  const q = useQuery({ queryKey: ['leads', 'contact', contactId], queryFn: () => api.contactLeads(contactId) })
  if (q.isLoading) return <Spinner />
  if (!q.data?.length) return <div className="card"><Empty title={tx('אין לידים למתעניין הזה')} /></div>
  // כל ליד: המודעה שממנה הגיע ותשובות לשאלות הסינון שלו
  return <div className="space-y-3">{q.data.map((l) => <div key={l.id} className="card p-3"><LeadOrigin lead={l} /></div>)}</div>
}

const fieldNames: Record<string, string> = {
  first_name: tx('שם פרטי'), last_name: tx('שם משפחה'), phone: tx('נייד'), phone2: tx('טלפון נוסף'), email: tx('מייל'), status_id: tx('סטטוס'), owner_id: tx('בטיפול של'),
  notes: tx('הערות'), objections: tx('התנגדויות'), property_need: tx('צורך הנכס'), city: tx('ישוב'), address: tx('כתובת'), not_relevant: tx('לא רלוונטי'), is_public: tx('ציבורי'),
  consent_whatsapp: tx('אישור WhatsApp'), consent_sms: tx('אישור SMS'), consent_email: tx('אישור דיוור'), status: tx('סטטוס'), rep_id: tx('נציג'), company: tx('חברה'),
  country: tx('מדינה'), region: tx('אזור'), neighborhood: tx('שכונה'), zip: tx('מיקוד'), influencer: tx('משפיען'), party_type: tx('קונה/מוכר'), start_at: tx('מועד'), subject: tx('נושא'), body: tx('תוכן'),
}
const entityNames: Record<string, string> = { contacts: tx('מתעניין'), leads: tx('ליד'), activities: tx('פעילות'), opportunities: tx('הזדמנות') }

function LogTab({ contactId }: { contactId: string }) {
  const { lookups, userName } = useApp()
  const q = useQuery({ queryKey: ['contacts', 'log', contactId], queryFn: () => api.contactLog(contactId) })
  const show = (k: string, v: unknown) => {
    if (v == null || v === '') return tx('ריק')
    if (k === 'status_id') return lookups.statuses.find((s) => s.id === v)?.name ?? String(v)
    if (k === 'owner_id' || k === 'rep_id') return userName(String(v)) || String(v)
    if (typeof v === 'boolean') return v ? tx('כן') : tx('לא')
    return typeof v === 'object' ? JSON.stringify(v) : String(v)
  }
  if (q.isLoading) return <Spinner />
  if (q.error) return <ErrorNote error={q.error} />
  return (
    <ol className="card divide-y divide-line text-sm">
      {(q.data ?? []).map((e) => (
        <li key={e.id} className="px-4 py-2.5">
          <div className="flex justify-between text-xs text-slate-500">
            <span>{userName(e.user_id) || tx('מערכת')} · {e.action === 'create' ? tx('יצירת') : e.action === 'delete' ? tx('מחיקת') : tx('עדכון')} {entityNames[e.entity] ?? e.entity}</span>
            <span>{fmtDateTime(e.created_at)}</span>
          </div>
          {e.after && Object.keys(e.after).map((k) => (
            <div key={k} className="mt-0.5 text-slate-700"><span className="font-medium">{fieldNames[k] ?? k}:</span> <span className="text-slate-500 line-through">{show(k, e.before?.[k])}</span> ← {show(k, e.after![k])}</div>
          ))}
        </li>
      ))}
      {q.data?.length === 0 && <li className="px-4 py-6 text-center text-slate-500">{tx('אין רשומות בלוג')}</li>}
    </ol>
  )
}
