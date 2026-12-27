// Reads words in a picture, in this browser. Nothing leaves the computer.
import type { Word } from '../../shared/roomnames.ts'
export async function readWords(picture: HTMLCanvasElement | Blob, layout: 'sparse' | 'page' = 'sparse'): Promise<{ words: Word[]; lines: string[] }> {
  const { createWorker, PSM } = await import('tesseract.js'), at = `${location.origin}/assets/reader`
  const w = await createWorker('eng', 1, { workerPath: `${at}/worker.min.js`, corePath: `${at}/core.js`, langPath: at, workerBlobURL: false, cacheMethod: 'none', gzip: true })
  try {
    await w.setParameters({ tessedit_pageseg_mode: layout === 'sparse' ? PSM.SPARSE_TEXT : PSM.AUTO }); const { data } = await w.recognize(picture, {}, { blocks: true, text: true }), lines = (data.blocks ?? []).flatMap(b => b.paragraphs.flatMap(p => p.lines))
    return { lines: lines.filter(l => l.confidence > 30).map(l => l.text.trim()), words: lines.flatMap(l => l.words).filter(x => x.confidence > 35).map(x => ({ text: x.text, x: (x.bbox.x0 + x.bbox.x1) / 2, y: (x.bbox.y0 + x.bbox.y1) / 2, h: x.bbox.y1 - x.bbox.y0 })) }
  } finally { await w.terminate() }
}
