import { tx } from '../lib/i18n'
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { Check, ExternalLink, Film, ImageOff, Megaphone, X } from 'lucide-react'
import { useApp } from '../lib/store'
import type { Lead } from '../lib/types'
import { fmtDateTime, leadStatusLabel } from '../lib/util'
import { Badge, Btn, Modal } from './ui'
import { NotRelevantDialog } from './NotRelevant'

// שדות על הליד שאינם תשובות לשאלות
const meta = new Set(['not_relevant_reason', 'answers', 'ad', 'form_name', 'form_id', 'platform', 'leadgen_id', 'auto', 'page_url', 'referrer'])

/** תשובות לשאלות הסינון: מטופס פייסבוק (עם נוסח השאלה), או משדות נוספים שהגיעו מדף נחיתה */
export function leadAnswers(l: Pick<Lead, 'custom'>): { q: string; a: string }[] {
  const c = l.custom ?? {}
  if (Array.isArray(c.answers) && c.answers.length) return c.answers
  return Object.entries(c).filter(([k, v]) => !meta.has(k) && v != null && v !== '' && typeof v !== 'object')
    .map(([k, v]) => ({ q: k.replace(/_/g, ' ').replace(/\?$/, '') + '?', a: String(v) }))
}

const platformName = (p?: string, src?: string | null) => (p === 'ig' || /insta/i.test(src ?? '') ? tx('אינסטגרם') : p === 'fb' || /face/i.test(src ?? '') ? tx('פייסבוק') : p ?? '')

/** מאיפה הגיע הליד: קמפיין, קבוצת מודעות, המודעה עצמה ותשובות לשאלות הסינון */
export function LeadOrigin({ lead: l, compact = false }: { lead: Lead; compact?: boolean }) {
  const { lookups, userName } = useApp()
  const c = l.custom ?? {}
  const ad = c.ad
  const answers = leadAnswers(l)
  const media = lookups.media.find((m) => m.id === l.media_id)?.name
  const adLink = ad?.preview_url || ad?.permalink || null
  const managerLink = l.ad_id ? `https://www.facebook.com/adsmanager/manage/ads?selected_ad_ids=${encodeURIComponent(l.ad_id)}` : null
  const utm = (['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid'] as const).filter((k) => l[k]).map((k) => [k, l[k]!])
  const row = (k: string, v?: string | null, id?: string | null) => v ? (
    <div className="flex gap-2 py-1"><dt className="w-28 shrink-0 text-muted">{k}:</dt><dd className="min-w-0 flex-1 font-semibold text-ink">{v}{id && <span dir="ltr" className="pg-start block text-[11px] font-normal text-slate-400">ID {id}</span>}</dd></div>
  ) : null

  return (
    <div className="space-y-3 whitespace-normal text-start text-sm font-normal not-italic">
      {!compact && (
        <div className="flex flex-wrap items-center gap-2 text-muted">
          <b className="text-ink">{media ?? tx('ללא מקור')}</b>
          {platformName(c.platform, l.utm_source) && <span>· {platformName(c.platform, l.utm_source)}</span>}
          {c.form_name && <span>{tx('· טופס:')} {c.form_name}</span>}
          <span>· {fmtDateTime(l.created_at)}</span>
          <Badge color={l.status === 'new' ? '#ed1e79' : l.status === 'handled' ? '#8cc63f' : '#94a3b8'}>{leadStatusLabel[l.status]}</Badge>
          {l.is_returning && <Badge color="#a763c9">{tx('ליד חוזר')}</Badge>}
          {l.rep_id && <span className="ms-auto">{tx('נציג:')} {userName(l.rep_id)}</span>}
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        <section className="rounded-[3px] border border-line bg-white">
          <h4 className="flex items-center gap-1.5 border-b border-line bg-[#f5f6f8] px-3 py-1.5 text-[0.95rem] font-semibold text-[#222]"><Megaphone size={15} className="text-brand" />{tx('המודעה')}</h4>
          <div className="p-3">
            {ad || l.ad || l.campaign ? <>
              {(ad?.image_url || ad?.title || ad?.body) && (
                <div className="mb-3 overflow-hidden rounded-[3px] border border-line">
                  {ad?.image_url
                    ? <div className="relative bg-black/5"><img src={ad.image_url} alt={ad.title ?? tx('המודעה')} className="max-h-56 w-full object-contain" loading="lazy" referrerPolicy="no-referrer" />{ad.is_video && <Film size={20} className="absolute end-2 top-2 rounded bg-black/50 p-0.5 text-white" />}</div>
                    : <div className="flex h-20 items-center justify-center gap-2 bg-[#eef0f6] text-xs text-slate-500">{ad?.is_video ? <Film size={18} /> : <ImageOff size={18} />}{ad?.is_video ? tx('מודעת וידאו') : tx('אין תמונה שמורה')}</div>}
                  {(ad?.title || ad?.body) && <div className="space-y-1 p-2.5">{ad?.title && <p className="font-bold text-ink">{ad.title}</p>}{ad?.body && <p className="whitespace-pre-line text-[13px] leading-relaxed text-muted">{ad.body}</p>}</div>}
                </div>
              )}
              <dl>
                {row(tx('קמפיין'), l.campaign, l.campaign_id)}
                {row(tx('קבוצת מודעות'), l.ad_group, l.adgroup_id)}
                {row(tx('מודעה'), l.ad ?? ad?.name, l.ad_id)}
              </dl>
              <div className="mt-2 flex flex-wrap gap-2">
                {adLink && <a href={adLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-[3px] bg-brand px-2.5 py-1 text-xs font-semibold text-white hover:bg-ink-2"><ExternalLink size={13} />{tx('צפייה במודעה')}</a>}
                {managerLink && <a href={managerLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-[3px] border border-[#c7c7c7] px-2.5 py-1 text-xs font-semibold text-[#222] hover:border-brand hover:text-brand"><ExternalLink size={13} />{tx('במנהל המודעות')}</a>}
              </div>
            </> : <p className="text-[13px] text-slate-500">{tx('הליד הגיע בלי פרטי קמפיין. בליד מפייסבוק הם נמשכים לבד; בדף נחיתה צריך לשלוח campaign / ad או utm.')}</p>}
            {utm.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{utm.map(([k, v]) => <span key={k} dir="ltr" className="rounded-[3px] bg-[#eef0f6] px-1.5 py-0.5 text-[11px] text-muted">{k}={v}</span>)}</div>}
          </div>
        </section>

        <section className="rounded-[3px] border border-line bg-white">
          <h4 className="border-b border-line bg-[#f5f6f8] px-3 py-1.5 text-[0.95rem] font-semibold text-[#222]">{tx('תשובות לשאלות הסינון')}</h4>
          {answers.length ? (
            <ol className="divide-y divide-[#eef0f4]">
              {answers.map((x, i) => (
                <li key={i} className="px-3 py-2"><p className="text-[13px] text-muted">{x.q}</p><p className="font-semibold text-ink">{x.a}</p></li>
              ))}
            </ol>
          ) : <p className="p-3 text-[13px] text-slate-500">{tx('לא היו שאלות סינון בטופס של הליד הזה.')}</p>}
          {l.content && <div className="border-t border-line px-3 py-2"><p className="text-[13px] text-muted">{tx('הודעה')}</p><p className="text-ink">{l.content}</p></div>}
        </section>
      </div>
    </div>
  )
}

/** כפתור קטן שפותח את פרטי המקור של ליד בחלון */
export function LeadOriginButton({ lead, label, className = '' }: { lead: Lead; label?: string; className?: string }) {
  const [open, setOpen] = useState(false)
  const n = leadAnswers(lead).length
  return (
    <>
      <button type="button" onClick={(e) => { e.stopPropagation(); setOpen(true) }} title={tx('המודעה ותשובות הסינון')} aria-label={tx('המודעה ותשובות הסינון')}
        className={`inline-flex items-center gap-1 rounded-[3px] px-1 text-brand hover:bg-brand-soft ${className}`}>
        <Megaphone size={14} />{label}{n > 0 && <span className="rounded-full bg-brand px-1.5 text-[10px] font-bold leading-4 text-white">{n}</span>}
      </button>
      {open && <Modal title={tx('מקור הליד')} wide onClose={() => setOpen(false)} footer={<Btn onClick={() => setOpen(false)}>{tx('סגירה')}</Btn>}><LeadOrigin lead={lead} /></Modal>}
    </>
  )
}

/** ✔/✖ של "טופל" או "רלוונטי" ברשימת הלידים, בלחיצה משנה את הסטטוס של הליד (כמו ב-Bmby) */
export function LeadFlag({ lead: l, kind, withLabel = false, showReason = false }: { lead: Pick<Lead, 'id' | 'status' | 'custom'>; kind: 'handled' | 'relevant'; withLabel?: boolean; showReason?: boolean }) {
  const qc = useQueryClient()
  const [ask, setAsk] = useState(false)
  const on = kind === 'handled' ? l.status !== 'new' : l.status !== 'not_relevant'
  // טופל: לא טופל ⇄ טופל. רלוונטי: לא רלוונטי ⇄ טופל (סימון כלא רלוונטי הוא גם טיפול, ושואל למה)
  const next = kind === 'handled' ? (on ? 'new' : 'handled') : (on ? 'not_relevant' : 'handled')
  const done = () => { setAsk(false); for (const k of ['leads', 'summary', 'contacts']) void qc.invalidateQueries({ queryKey: [k] }) }
  const m = useMutation({ mutationFn: () => api.updateLead(l.id, { status: next }), onSuccess: done })
  const nr = useMutation({ mutationFn: (reason: string) => api.setLeadNotRelevant(l.id, reason), onSuccess: done })
  const label = kind === 'handled' ? tx('טופל') : tx('רלוונטי')
  const reason = l.custom?.not_relevant_reason
  const err = m.error ?? nr.error
  return (
    <>
      <button type="button" disabled={m.isPending || nr.isPending} onClick={(e) => { e.stopPropagation(); if (next === 'not_relevant') setAsk(true); else m.mutate() }}
        aria-pressed={on} aria-label={tx('{0}: {1}. לחיצה משנה', label, on ? tx('כן') : tx('לא'))}
        title={err ? (err as Error).message : tx('{0}: {1}{2} (לחיצה משנה)', label, on ? tx('כן') : tx('לא'), !on && reason && kind === 'relevant' ? ` (${reason})` : '')}
        className={`inline-flex items-center gap-1 rounded-[3px] px-1.5 py-0.5 hover:bg-black/5 disabled:opacity-50 ${err ? 'ring-1 ring-alert' : ''}`}>
        {withLabel && <span className="text-[12px] text-muted">{label}</span>}
        {/* אייקון ולא תו: באייפון ✔/✖ מוצגים כאימוג'י שחור ומתעלמים מהצבע */}
        {on ? <Check size={17} strokeWidth={3.2} className="text-[#6fae2a]" aria-hidden /> : <X size={17} strokeWidth={3.2} className="text-[#e5245e]" aria-hidden />}
        {showReason && kind === 'relevant' && !on && reason && <span className="max-w-36 truncate text-[11.5px] text-slate-500">{reason}</span>}
      </button>
      {ask && <span className="whitespace-normal text-start" onClick={(e) => e.stopPropagation()}><NotRelevantDialog onClose={() => setAsk(false)} onConfirm={(r) => nr.mutate(r)} pending={nr.isPending} error={nr.error} /></span>}
    </>
  )
}
