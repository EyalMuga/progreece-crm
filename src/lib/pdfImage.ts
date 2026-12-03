// המרת PDF לתמונה בדפדפן (העמוד הראשון), כדי ששרטוט שמגיע כ-PDF יוצג כתמונה בתוכנית הקומה ובהצעת המחיר.
// pdf.js נטען רק כשבאמת מעלים PDF, כדי לא להכביד על המערכת.
export async function pdfToImage(file: File, maxSide = 2400): Promise<File> {
  const pdfjs = await import('pdfjs-dist')
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const page = await doc.getPage(1)
  const base = page.getViewport({ scale: 1 })
  const scale = Math.min(4, maxSide / Math.max(base.width, base.height))
  const vp = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({ canvasContext: ctx, viewport: vp }).promise
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('PDF render failed'))), 'image/png'))
  void doc.destroy()
  return new File([blob], file.name.replace(/\.pdf$/i, '') + '.png', { type: 'image/png' })
}
export const isPdfFile = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
