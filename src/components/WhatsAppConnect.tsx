import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { CheckCircle2, Loader2, QrCode, Smartphone } from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { WaStatus } from '../lib/types'
import { Btn, ErrorNote, Field, Spinner } from './ui'

// QR לדוגמה במצב הדגמה (לא סריק)
function DemoQr() {
  const cells: boolean[] = []
  let s = 7
  for (let i = 0; i < 25 * 25; i++) { s = (s * 1103515245 + 12345) % 2147483648; cells.push(s % 3 === 0) }
  const finder = (x: number, y: number) => [0, 18].some((a) => [0, 18].some((b) => !(a === 18 && b === 18) && x >= a && x < a + 7 && y >= b && y < b + 7 && (x === a || x === a + 6 || y === b || y === b + 6 || (x > a + 1 && x < a + 5 && y > b + 1 && y < b + 5))))
  const inFinder = (x: number, y: number) => [0, 18].some((a) => [0, 18].some((b) => !(a === 18 && b === 18) && x >= a && x < a + 7 && y >= b && y < b + 7))
  return (
    <svg viewBox="0 0 25 25" className="h-56 w-56" role="img" aria-label="קוד QR לדוגמה" shapeRendering="crispEdges">
      <rect width="25" height="25" fill="#fff" />
      {cells.map((on, i) => { const x = i % 25, y = Math.floor(i / 25); return (inFinder(x, y) ? finder(x, y) : on) ? <rect key={i} x={x} y={y} width="1" height="1" fill="#111b21" /> : null })}
    </svg>
  )
}

/** הגדרות ← וואטסאפ: חיבור המספר בסריקת QR, מצב החיבור וניתוק */
export default function WhatsAppConnect() {
  const { user } = useApp()
  const isAdmin = user.role === 'admin'
  const qc = useQueryClient()
  const status = useQuery({ queryKey: ['wa', 'status', 'live'], queryFn: () => api.wa<WaStatus>('status'), refetchInterval: (q) => (q.state.data?.state === 'authorized' ? false : 5000) })
  const st = status.data
  const [f, setF] = useState({ api_url: '', id_instance: '1', api_token: '' })
  const [edit, setEdit] = useState(false)
  const needsScan = !!st?.configured && st.state !== 'authorized'
  // QR מתחלף כל כמה שניות; מבקשים חדש כל 2 שניות עד שהמספר מחובר
  const qr = useQuery({ queryKey: ['wa', 'qr'], queryFn: () => api.wa<{ type?: string; message?: string }>('qr'), enabled: isAdmin && needsScan, refetchInterval: 2000 })
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['wa'] }) }
  useEffect(() => { if (qr.data?.type === 'alreadyLogged') refresh() }, [qr.data?.type]) // eslint-disable-line react-hooks/exhaustive-deps

  const connect = useMutation({ mutationFn: () => api.wa('connect', f), onSuccess: () => { setEdit(false); setF({ ...f, api_token: '' }); refresh() } })
  const act = useMutation({ mutationFn: (a: { action: 'logout' | 'disconnect' | 'settings' | 'qr'; body?: Record<string, unknown> }) => api.wa(a.action, a.body), onSuccess: refresh })

  if (status.isLoading) return <Spinner />
  const showForm = isAdmin && (!st?.configured || edit)
  return (
    <div className="max-w-3xl space-y-4">
      {/* מצב */}
      <div className="card flex flex-wrap items-center gap-3 p-4">
        {st?.state === 'authorized' ? <CheckCircle2 className="text-[#25d366]" /> : <Smartphone className="text-slate-400" />}
        <div className="min-w-0">
          <div className="font-semibold text-[#333c44]">{!st?.configured ? 'לא מחובר' : st.state === 'authorized' ? 'מחובר ופעיל' : st.state === 'starting' ? 'מתחבר…' : st.state === 'blocked' ? 'המספר נחסם על ידי וואטסאפ' : 'ממתין לסריקת QR'}</div>
          <div className="text-xs text-slate-500">{st?.phone ? <>מספר: <span dir="ltr" className="num">+{String(st.phone).replace(/^\+/, '')}</span></> : st?.configured ? 'השרת מחובר, ממתין לסריקה' : 'מריצים את שרת הוואטסאפ, מזינים את הכתובת שלו וסורקים את הקוד מהטלפון.'}</div>
        </div>
        {st?.state === 'authorized' && <Link to="/whatsapp" className="mr-auto rounded-[3px] bg-[#00a884] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#008f72]">לתיבת הוואטסאפ</Link>}
        {status.error != null && <div className="w-full"><ErrorNote error={status.error} /></div>}
      </div>

      {/* QR */}
      {needsScan && isAdmin && !edit && (
        <div className="card grid gap-5 p-5 md:grid-cols-[auto_1fr]">
          <div className="flex h-60 w-60 items-center justify-center rounded-[4px] border border-line bg-white">
            {qr.data?.type === 'qrCode' && qr.data.message ? <img src={`data:image/png;base64,${qr.data.message}`} alt="קוד QR לחיבור וואטסאפ" className="h-56 w-56" />
              : qr.data?.type === 'demo' ? <DemoQr />
              : qr.error ? <p className="p-3 text-center text-xs text-alert">לא הצלחתי לקבל קוד. בודקים את פרטי החיבור.</p>
              : <Loader2 className="animate-spin text-slate-400" />}
          </div>
          <div className="space-y-2 text-sm text-[#333c44]">
            <h3 className="flex items-center gap-2 text-base font-semibold"><QrCode size={18} />סריקה מהטלפון של החברה</h3>
            <ol className="list-decimal space-y-1 pr-5">
              <li>פותחים וואטסאפ בטלפון שהמספר של החברה מחובר אליו.</li>
              <li>הגדרות ← מכשירים מקושרים ← קישור מכשיר.</li>
              <li>מכוונים את המצלמה לקוד. הקוד מתחלף כל כמה שניות, וזה תקין.</li>
            </ol>
            <p className="text-xs text-slate-500">הטלפון ממשיך לעבוד כרגיל. וואטסאפ מאפשר עד 4 מכשירים מקושרים, כך שגם הבוט "נועה" וגם WhatsApp Web יכולים להישאר מחוברים.</p>
            {qr.data?.type === 'demo' && <Btn variant="primary" onClick={() => act.mutate({ action: 'qr', body: { scanned: true } })}>סימולציה: סרקתי (הדגמה)</Btn>}
            {qr.error != null && <ErrorNote error={qr.error} />}
          </div>
        </div>
      )}

      {/* פרטי חיבור לשרת הוואטסאפ שלנו */}
      {showForm && (
        <div className="card space-y-3 p-4">
          <h3 className="text-base font-semibold text-[#333c44]">חיבור לשרת הוואטסאפ שלנו</h3>
          <p className="text-[13px] text-[#5b6770]">השרת רץ אצלנו, כמו הבוט "נועה": מחשב במשרד או שרת בענן. הקוד שלו בתיקייה <span dir="ltr" className="font-mono">wa-bridge</span> במאגר, עם הוראות הרצה.</p>
          <ol className="list-decimal space-y-1 pr-5 text-[13px] text-[#5b6770]">
            <li>מריצים את השרת (במחשב: <span dir="ltr" className="font-mono">start.bat</span>, בשרת: Docker).</li>
            <li>מדביקים כאן את הכתובת שלו (https) ואת הסיסמה מהקובץ <span dir="ltr" className="font-mono">.env</span> (BRIDGE_TOKEN).</li>
            <li>לוחצים "חיבור" וסורקים את הקוד שמופיע מהטלפון של החברה.</li>
          </ol>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="כתובת השרת"><input className="field" dir="ltr" placeholder="https://wa.progreece.co.il" value={f.api_url} onChange={(e) => setF({ ...f, api_url: e.target.value.trim() })} /></Field>
            <Field label="סיסמת השרת (BRIDGE_TOKEN)"><input className="field" dir="ltr" type="password" autoComplete="off" value={f.api_token} onChange={(e) => setF({ ...f, api_token: e.target.value })} /></Field>
          </div>
          <p className="text-xs text-slate-500">הסיסמה נשמרת רק בשרת של ה-CRM ולא מוצגת שוב, גם לא למנהלים.</p>
          {connect.error != null && <ErrorNote error={connect.error} />}
          <div className="flex gap-2">
            <Btn variant="primary" disabled={connect.isPending || (api.mode !== 'demo' && (!/^https:\/\/[a-z0-9.-]+\/?$/i.test(f.api_url) || f.api_token.trim().length < 16))} onClick={() => connect.mutate()}>{connect.isPending ? 'מתחבר…' : 'חיבור'}</Btn>
            {edit && <Btn onClick={() => setEdit(false)}>ביטול</Btn>}
          </div>
        </div>
      )}

      {/* הגדרות וניתוק */}
      {st?.configured && isAdmin && !edit && (
        <div className="card space-y-3 p-4 text-sm">
          <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={st.new_chat_as_lead !== false} onChange={(e) => act.mutate({ action: 'settings', body: { new_chat_as_lead: e.target.checked } })} />
            <span><b className="font-semibold">מספר חדש שכותב נפתח כליד</b><br /><span className="text-xs text-slate-500">נוצר כרטיס מתעניין עם מקור WhatsApp, משויך לנציג לפי כללי החלוקה ונפתחת לו משימת טיפול.</span></span></label>
          <div className="flex flex-wrap gap-2 border-t border-line pt-3">
            {st.state === 'authorized' && <Btn onClick={() => act.mutate({ action: 'logout' })}>ניתוק המספר (סריקה מחדש)</Btn>}
            <Btn onClick={() => setEdit(true)}>החלפת פרטי חיבור</Btn>
            <Btn variant="danger" onClick={() => act.mutate({ action: 'disconnect' })}>הסרת החיבור</Btn>
          </div>
          {act.error != null && <ErrorNote error={act.error} />}
        </div>
      )}
      {!isAdmin && <p className="text-sm text-slate-500">את החיבור מגדיר אדמין המערכת.</p>}

      <div className="rounded-[4px] border border-[#f3d27a] bg-[#fdf6dc] p-3 text-xs leading-relaxed text-[#7a5a10]">
        <b>כדאי לדעת:</b> החיבור בסריקת QR הוא דרך לא רשמית של וואטסאפ (כמו WhatsApp Web והבוט נועה), ולכן יש סיכון שמספר ששולח הרבה הודעות לאנשים שלא פנו אליו ייחסם. לשיחות עם לידים שפנו בעצמם זה עובד טוב. השרת חייב לרוץ כל הזמן: כשהוא כבוי, הודעות לא נכנסות ל-CRM (הן לא הולכות לאיבוד בטלפון).
      </div>
    </div>
  )
}
