/** הסימן של Avelon בלבן, על אריח בצבע המותג. מתאים לרקע בהיר */
export function MarkTile({ size = 36, className = '' }: { size?: number; className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center justify-center bg-[linear-gradient(180deg,#29abe2,#1787b8)] shadow-[0_1px_2px_rgb(41_171_226/0.4)] ${className}`} style={{ height: size, width: size, borderRadius: size * 0.24 }}>
      <img src="/avelon-mark-white.png" alt="" style={{ height: size * 0.5, width: 'auto' }} />
    </span>
  )
}

/** הלוגו של המוצר: הסימן והשם */
export function Wordmark({ size = 28, className = '' }: { size?: number; className?: string }) {
  return (
    <span dir="ltr" className={`inline-flex items-center gap-2.5 ${className}`} aria-label="Avelon CRM">
      <MarkTile size={size * 1.15} />
      <span style={{ fontFamily: 'var(--font-brand)', fontSize: size * 0.8, lineHeight: 1 }} className="font-bold tracking-[-0.01em] text-[#2f3a43]">
        Avelon <span className="font-medium text-[#7b8a97]" style={{ fontSize: '0.72em' }}>CRM</span>
      </span>
    </span>
  )
}

/** הסימן בלבן בלבד, לרקע כהה (סרגל הניווט) */
export function Mark({ size = 28, className = '' }: { size?: number; className?: string }) {
  return <img src="/avelon-mark-white.png" alt="Avelon CRM" className={className} style={{ height: size, width: 'auto' }} />
}
