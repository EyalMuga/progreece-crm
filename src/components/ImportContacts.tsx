import { tx, LOCALE } from '../lib/i18n'
import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { Btn, ErrorNote } from './ui'

type Cell = string | number | boolean | Date | null
type FieldKey = 'name' | 'first_name' | 'last_name' | 'phone' | 'phone2' | 'email' | 'city' | 'notes' | 'status' | 'owner' | 'media' | 'project' | 'date'

/** שדות היעד, עם מילים שמזהות את העמודה בקובץ */
const fields: { key: FieldKey; label: string; match: RegExp }[] = [
  { key: 'name', label: tx('שם מלא'), match: /^(שם|שם מלא|שם הלקוח|שם לקוח|name|full ?name|לקוח|מתעניין)$/i },
  { key: 'first_name', label: tx('שם פרטי'), match: /(פרטי|first)/i },
  { key: 'last_name', label: tx('שם משפחה'), match: /(משפחה|last|surname)/i },
  { key: 'phone', label: tx('טלפון'), match: /^(טלפון|נייד|טלפון נייד|סלולרי|פלאפון|phone|mobile|cell|tel|טל)/i },
  { key: 'phone2', label: tx('טלפון נוסף'), match: /(טלפון ?(2|נוסף|בית|עבודה)|phone ?2)/i },
  { key: 'email', label: tx('מייל'), match: /(מייל|דוא"?ל|e-?mail)/i },
  { key: 'city', label: tx('עיר'), match: /(עיר|יישוב|ישוב|city)/i },
  { key: 'notes', label: tx('הערות'), match: /(הערה|הערות|notes?|comments?|תיאור)/i },
  { key: 'status', label: tx('סטטוס'), match: /(סטטוס|status)/i },
  { key: 'owner', label: tx('איש מכירות (שם או מייל)'), match: /(איש מכירות|נציג|בטיפול|סוכן|owner|rep|agent)/i },
  { key: 'media', label: tx('מקור הגעה'), match: /(מקור|מדיה|source|media)/i },
  { key: 'project', label: tx('פרויקט'), match: /(פרויקט|פרוייקט|project)/i },
  { key: 'date', label: tx('תאריך רישום'), match: /(תאריך|נוצר|created|date)/i },
]

/** CSV פשוט: מרכאות, פסיק או נקודה-פסיק או טאב */
function parseCsv(text: string): Cell[][] {
  const t = text.replace(/^﻿/, '')
  const first = t.slice(0, t.indexOf('\n') < 0 ? t.length : t.indexOf('\n'))
  const sep = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0]
  const rows: Cell[][] = []
  let row: string[] = [], cur = '', q = false
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cur += '"'; i++ } else q = false } else cur += ch }
    else if (ch === '"') q = true
    else if (ch === sep) { row.push(cur); cur = '' }
    else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = '' }
    else if (ch !== '\r') cur += ch
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row) }
  return rows
}

const pad = (n: number) => String(n).padStart(2, '0')
/** תאריך לפורמט ISO. תומך בתאריך של אקסל וב-dd/mm/yyyy הנהוג בארץ */
function toDate(v: Cell): string {
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : v.toISOString()
  const s = String(v ?? '').trim()
  const m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})(?:[ ,T]+(\d{1,2}):(\d{2}))?/)
  if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${pad(+m[2])}-${pad(+m[1])}T${pad(+(m[4] ?? 12))}:${m[5] ?? '00'}:00`
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s : ''
}
/** טלפון שנשמר באקסל כמספר מאבד את האפס המוביל */
function toPhone(v: Cell): string {
  const s = String(v ?? '').trim()
  return typeof v === 'number' && /^[1-9]\d{8}$/.test(s) ? '0' + s : s
}

/** ייבוא מתעניינים מקובץ אקסל או CSV: העלאה, התאמת עמודות, ייבוא במנות */
export default function ImportContacts({ onDone }: { onDone?: (created: number) => void }) {
  const qc = useQueryClient()
  const [rows, setRows] = useState<Cell[][] | null>(null)
  const [fileName, setFileName] = useState('')
  const [map, setMap] = useState<Record<number, FieldKey | ''>>({})
  const [error, setError] = useState<unknown>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [result, setResult] = useState<{ created: number; duplicates: number; skipped: number } | null>(null)

  async function pick(file: File | undefined) {
    if (!file) return
    setError(null); setResult(null); setRows(null)
    try {
      let data: Cell[][]
      if (/\.(csv|txt)$/i.test(file.name)) data = parseCsv(await file.text())
      else if (/\.xlsx$/i.test(file.name)) data = (await (await import('read-excel-file/browser')).readSheet(file)) as Cell[][]
      else throw new Error(tx('קובץ לא נתמך. מעלים קובץ ‎.xlsx או ‎.csv (קובץ ‎.xls ישן שומרים מחדש כ-xlsx).'))
      data = data.filter((r) => r.some((c) => c != null && String(c).trim() !== ''))
      if (data.length < 2) throw new Error(tx('בקובץ צריכה להיות שורת כותרות ולפחות שורה אחת של נתונים.'))
      const used = new Set<FieldKey>()
      const m: Record<number, FieldKey | ''> = {}
      data[0].forEach((h, i) => {
        const title = String(h ?? '').trim()
        const f = fields.find((x) => !used.has(x.key) && x.match.test(title))
        m[i] = f?.key ?? ''
        if (f) used.add(f.key)
      })
      setFileName(file.name); setMap(m); setRows(data)
    } catch (e) { setError(e) }
  }

  const body = useMemo(() => (rows ? rows.slice(1) : []), [rows])
  const mapped = Object.values(map).filter(Boolean) as FieldKey[]
  const hasContact = mapped.includes('phone') || mapped.includes('email')
  const hasName = mapped.includes('name') || mapped.includes('first_name')

  async function run() {
    setError(null); setResult(null)
    const out = body.map((r) => {
      const o: Record<string, string> = {}
      r.forEach((c, i) => {
        const k = map[i]
        if (!k || c == null || String(c).trim() === '') return
        o[k] = k === 'date' ? toDate(c) : k === 'phone' || k === 'phone2' ? toPhone(c) : String(c).trim()
      })
      return o
    })
    const total = { created: 0, duplicates: 0, skipped: 0 }
    try {
      for (let i = 0; i < out.length; i += 200) {
        setProgress({ done: i, total: out.length })
        const r = await api.importContacts(out.slice(i, i + 200))
        total.created += r.created; total.duplicates += r.duplicates; total.skipped += r.skipped
      }
      setResult(total); setRows(null)
      void qc.invalidateQueries()
      onDone?.(total.created)
    } catch (e) { setError(e); if (total.created) setResult(total) } finally { setProgress(null) }
  }

  return (
    <div className="space-y-3 text-[13px] text-slate-700">
      <p className="text-xs text-slate-500">{tx('קובץ אקסל (xlsx) או CSV עם שורת כותרות. חובה טלפון או מייל בכל שורה. מתעניין שכבר קיים לפי טלפון או מייל לא נכפל. סטטוס, איש מכירות ופרויקט מזוהים לפי השם שלהם במערכת; מקור הגעה חדש נוצר אוטומטית.')}</p>
      <label className="flex cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-[#d7dbe3] bg-white px-4 py-6 text-sm text-slate-600 hover:border-brand">
        <input type="file" accept=".xlsx,.csv,.txt" className="sr-only" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} />
        {rows ? tx('{0} · {1} שורות. לחיצה מחליפה קובץ.', fileName, body.length.toLocaleString('en-US')) : tx('בחירת קובץ מהמחשב')}
      </label>
      {error != null && <ErrorNote error={error} />}
      {rows && (
        <>
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full text-xs">
              <thead><tr className="bg-sand text-start">{rows[0].map((h, i) => (
                <th key={i} className="min-w-[130px] p-2 align-top font-medium">
                  <div className="mb-1 truncate text-slate-500">{String(h ?? '') || tx('עמודה {0}', i + 1)}</div>
                  <select aria-label={tx('שדה לעמודה {0}', String(h ?? i + 1))} className="field !py-1 text-xs" value={map[i] ?? ''} onChange={(e) => setMap({ ...map, [i]: e.target.value as FieldKey | '' })}>
                    <option value="">{tx('לא לייבא')}</option>
                    {fields.map((f) => <option key={f.key} value={f.key} disabled={mapped.includes(f.key) && map[i] !== f.key}>{f.label}</option>)}
                  </select>
                </th>))}</tr></thead>
              <tbody>{body.slice(0, 4).map((r, ri) => <tr key={ri} className="border-t border-line">{rows[0].map((_, i) => <td key={i} className="max-w-[180px] truncate p-2">{r[i] instanceof Date ? (r[i] as Date).toLocaleDateString(LOCALE) : String(r[i] ?? '')}</td>)}</tr>)}</tbody>
            </table>
          </div>
          {!hasContact && <p className="text-xs text-alert">{tx('צריך לשייך עמודה לטלפון או למייל.')}</p>}
          {hasContact && !hasName && <p className="text-xs text-slate-500">{tx('לא שויכה עמודת שם. המתעניינים ייכנסו בלי שם.')}</p>}
          <Btn variant="primary" disabled={!hasContact || progress != null} onClick={run}>{progress ? tx('מייבא… {0} מתוך {1}', progress.done.toLocaleString('en-US'), progress.total.toLocaleString('en-US')) : tx('ייבוא {0} שורות', body.length.toLocaleString('en-US'))}</Btn>
        </>
      )}
      {result && <p className="rounded-lg bg-[#eff8e2] px-3 py-2 text-xs text-[#5f9a17]">{tx('נוספו')} {result.created.toLocaleString('en-US')} {tx('מתעניינים.')} {result.duplicates > 0 && tx('{0} כבר היו במערכת ולא נכפלו. ', result.duplicates.toLocaleString('en-US'))}{result.skipped > 0 && tx('{0} שורות דולגו כי אין בהן טלפון או מייל.', result.skipped.toLocaleString('en-US'))}</p>}
    </div>
  )
}
