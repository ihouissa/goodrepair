// Hidden details in documents, and an optional virus check on this computer.
import { createReadStream } from 'node:fs'
import { rm } from 'node:fs/promises'
import { connect } from 'node:net'
import { Worker } from 'node:worker_threads'
import { Fault } from './auth.ts'

/** At most `n` at the same time; the others wait. */
export function inTurn(n: number) { const wait: (() => void)[] = []; let on = 0; return async <T>(f: () => Promise<T>): Promise<T> => { if (on >= n) await new Promise<void>(r => wait.push(r)); else on++; try { return await f() } finally { const next = wait.shift(); if (next) next(); else on-- } } }
const one = inTurn(1), LEFT = 'This file could not be cleaned. The name of the author can still be inside.'
/** The work is in clean.worker.ts. Says what stayed in the file, or nothing. */
export const cleanDocument = (path: string, ext: string, limit = 15_000): Promise<string> => !['pdf', 'docx', 'xlsx'].includes(ext) ? Promise.resolve('') : one(async () => {
  const w = new Worker(new URL('./clean.worker.ts', import.meta.url), { workerData: { path, ext }, resourceLimits: { maxOldGenerationSizeMb: 700 }, execArgv: ['--disable-warning=ExperimentalWarning'] })
  try { return await new Promise<string>(ok => { const t = setTimeout(() => ok(LEFT), limit), end = (s: string) => { clearTimeout(t); ok(s) }; w.once('message', end); w.once('error', () => end(LEFT)); w.once('exit', () => end(LEFT)) }) } finally { await w.terminate(); await rm(`${path}.c`, { force: true }) }
})
/** ClamAV on this computer: CLAMD=127.0.0.1:3310, or the path of its socket. When it is set but does not answer, nothing is accepted. */
export async function virusCheck(path: string, at = process.env.CLAMD): Promise<void> {
  if (!at) return; const m = /^([\w.-]+):(\d+)$/.exec(at), answer = await new Promise<string>((ok, no) => {
    const c = m ? connect(Number(m[2]), m[1]) : connect(at); let out = ''; c.setTimeout(120_000, () => c.destroy(new Error('slow'))); c.on('error', no); c.on('data', d => out += d); c.on('close', () => ok(out))
    c.on('connect', async () => { try { c.write('zINSTREAM\0'); for await (const d of createReadStream(path, { highWaterMark: 65536 })) { const n = Buffer.alloc(4); n.writeUInt32BE((d as Buffer).length); c.write(n); if (!c.write(d as Buffer)) await new Promise(r => c.once('drain', r)) } c.write(Buffer.alloc(4)) } catch (e) { c.destroy(e as Error) } })
  }).catch(() => { throw new Fault(503, 'The virus check does not answer, so this file is not saved. Try again later.') })
  if (/FOUND/.test(answer)) throw new Fault(422, 'The virus check found something in this file. It is not saved.'); if (!/OK/.test(answer)) throw new Fault(503, 'The virus check could not read this file, so it is not saved.')
}
