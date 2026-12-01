/** הלוגו של המוצר: הסימן של Avelon והשם. dark = על רקע כהה */
export function Wordmark({ size = 28, dark = false, className = '' }: { size?: number; dark?: boolean; className?: string }) {
  return (
    <span dir="ltr" className={`inline-flex items-center gap-2 ${className}`} aria-label="Avelon CRM">
      <img src="/avelon-mark.png" alt="" style={{ height: size, width: 'auto' }} />
      <span style={{ fontFamily: 'var(--font-brand)', fontSize: size * 0.82, lineHeight: 1 }} className={`font-bold tracking-[-0.01em] ${dark ? 'text-white' : 'text-[#0b0f24]'}`}>
        Avelon <span className={`font-medium ${dark ? 'text-white/55' : 'text-[#7b7f88]'}`} style={{ fontSize: '0.72em' }}>CRM</span>
      </span>
    </span>
  )
}

export function Mark({ size = 28, className = '' }: { size?: number; className?: string }) {
  return <img src="/avelon-mark.png" alt="Avelon CRM" className={className} style={{ height: size, width: 'auto' }} />
}
