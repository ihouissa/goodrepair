// Turns one page of a PDF into a picture, on this device.
import * as pdfjs from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
pdfjs.GlobalWorkerOptions.workerSrc = worker
export async function openPdf(file: File) {
  const d = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
  return { pages: d.numPages, close: () => void d.loadingTask.destroy(), async picture(n: number, side = 2600) {
    const p = await d.getPage(n), v = p.getViewport({ scale: 1 }), view = p.getViewport({ scale: side / Math.max(v.width, v.height) }), c = document.createElement('canvas'); c.width = Math.round(view.width); c.height = Math.round(view.height)
    await p.render({ canvas: c, viewport: view, background: '#ffffff' }).promise
    return new Promise<File>((ok, no) => c.toBlob(b => b ? ok(new File([b], `${file.name.replace(/\.pdf$/i, '')}-page-${n}.png`, { type: 'image/png' })) : no(new Error('This page cannot be drawn.')), 'image/png'))
  } }
}
