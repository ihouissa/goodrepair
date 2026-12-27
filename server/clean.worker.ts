// Runs beside the server, one document at a time, and is stopped when it takes too long: a file from a stranger must not stop the app.
import { PDFDocument, PDFName, PDFDict, PDFRawStream } from 'pdf-lib'
import { createWriteStream } from 'node:fs'
import { readFile, rename, stat, writeFile } from 'node:fs/promises'
import { buffer } from 'node:stream/consumers'
import { pipeline } from 'node:stream/promises'
import type { Readable } from 'node:stream'
import { parentPort, workerData } from 'node:worker_threads'
import { inflateSync } from 'node:zlib'
import yauzl from 'yauzl'
import yazl from 'yazl'

const entries = (path: string) => new Promise<{ name: string; data: Buffer }[]>((ok, no) => yauzl.open(path, { lazyEntries: true }, (e, z) => { if (e) return no(e); const out: { name: string; data: Buffer }[] = []; let sum = 0; z.on('error', no); z.on('end', () => ok(out)); z.on('entry', x => { sum += x.uncompressedSize; if (sum > 150e6 || out.length > 5000) { z.close(); return no(new Error('too large')) } if (x.fileName.endsWith('/')) return z.readEntry(); z.openReadStream(x, (e2, r) => e2 ? no(e2) : buffer(r).then(data => { out.push({ name: x.fileName, data }); z.readEntry() }, no)) }); z.readEntry() }))
/** Takes out the name of the author, the company and the program where that is safe. What stays is said in words, for the person who added the file. */
async function clean(path: string, ext: string): Promise<string> {
  try {
    if (ext === 'pdf') {
      if ((await stat(path)).size > 60e6) return 'Large PDF: the name of the author can still be inside.'; const raw = await readFile(path), s = raw.toString('latin1')
      if (/\/ByteRange\s*\[/.test(s)) return 'Signed PDF: not changed, or the signature would break. The name of the author can still be inside.'; if (/\/Encrypt\b/.test(s)) return 'Protected PDF: not changed. Details can still be inside.'
      // Packed parts can grow a thousand times. Look how large they are before the whole file is opened
      let grown = 0; for (const m of s.matchAll(/\/(ObjStm|XRef)\b/g)) { const at = s.indexOf('stream', m.index); if (at < 0 || at - m.index > 4000) continue; const from = at + (s[at + 6] === '\r' ? 8 : 7); try { grown += inflateSync(raw.subarray(from), { maxOutputLength: 100e6 }).length } catch (e) { if ((e as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE') throw e } if (grown > 100e6) throw new Error('too large') }
      const d = await PDFDocument.load(raw, { updateMetadata: false }), info = d.context.trailerInfo.Info, warn: string[] = []; if (info) { const o = d.context.lookup(info); if (o instanceof PDFDict) for (const k of o.keys()) o.delete(k) }
      const meta = d.catalog.get(PDFName.of('Metadata')); if (meta) d.catalog.delete(PDFName.of('Metadata')); for (const p of d.getPages()) if (p.node.get(PDFName.of('Metadata'))) p.node.delete(PDFName.of('Metadata'))
      // Old metadata streams that nothing points to must not stay in the file
      for (const [ref, o] of d.context.enumerateIndirectObjects()) if (o instanceof PDFRawStream && o.dict.get(PDFName.of('Type')) === PDFName.of('Metadata')) d.context.delete(ref)
      const names = d.catalog.lookup(PDFName.of('Names')); if (names instanceof PDFDict && names.get(PDFName.of('EmbeddedFiles'))) warn.push('other files are inside it'); if (d.catalog.get(PDFName.of('OpenAction')) && /\/JavaScript\b/.test(s)) warn.push('it has a script inside'); if (/\/Subtype\s*\/(Text|FreeText|Popup)\b/.test(s)) warn.push('it has notes that people wrote in it')
      await writeFile(`${path}.c`, await d.save({ useObjectStreams: true }), { mode: 0o600 }); await rename(`${path}.c`, path); return warn.length ? `Look at it before you give it away: ${warn.join(', ')}.` : ''
    }
    if (ext === 'docx' || ext === 'xlsx') {
      const all = await entries(path), warn: string[] = [], zip = new yazl.ZipFile(), has = (re: RegExp) => all.some(e => re.test(e.name)), body = all.find(e => e.name === 'word/document.xml')?.data.toString() ?? ''
      if (/<w:(ins|del|moveFrom)\b/.test(body)) warn.push('changes are tracked, with names'); if (has(/comments/i)) warn.push('it has comments, with names'); if (/<sheet [^>]{0,500}state="(hidden|veryHidden)"/.test(all.find(e => e.name === 'xl/workbook.xml')?.data.toString() ?? '')) warn.push('it has hidden sheets')
      if (all.some(e => e.name.startsWith('docProps/') && e.name.endsWith('.xml') && e.data.length > 64_000)) throw new Error('too large')
      for (const e of all) { let data = e.data; if (e.name === 'docProps/core.xml') data = Buffer.from(data.toString().replace(/<(dc:creator|cp:lastModifiedBy|dc:title|dc:subject|dc:description|cp:keywords|cp:category)([^>]*)>[\s\S]*?<\/\1>/g, '<$1$2></$1>')); if (e.name === 'docProps/app.xml') data = Buffer.from(data.toString().replace(/<(Company|Manager|HyperlinkBase|Template)>[\s\S]*?<\/\1>/g, '<$1></$1>')); if (e.name === 'docProps/custom.xml') data = Buffer.from(data.toString().replace(/<property\b[\s\S]*?<\/property>/g, '')); zip.addBuffer(data, e.name) }
      zip.end(); await pipeline(zip.outputStream as Readable, createWriteStream(`${path}.c`, { mode: 0o600 })); await rename(`${path}.c`, path); return warn.length ? `Look at it before you give it away: ${warn.join(', ')}.` : ''
    }
  } catch { return 'This file could not be cleaned. The name of the author can still be inside.' }
  return ''
}
const { path, ext } = workerData as { path: string; ext: string }
parentPort!.postMessage(await clean(path, ext))
