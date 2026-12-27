// Reads an IFC file in a worker.
import wasm from 'web-ifc/web-ifc.wasm?url'
export type Group = { colour: number[]; space: boolean; position: Float32Array; normal: Float32Array; index: Uint32Array; parts: { id: string; start: number; count: number }[] }
export type Model = { groups: Group[]; names: [string, string][]; spaces: [string, string][] }
export const readIfc = (data: ArrayBuffer, stop: AbortSignal) => new Promise<Model>((yes, no) => {
  const w = new Worker(new URL('./ifc.worker.ts', import.meta.url), { type: 'module' }), end = () => w.terminate()
  stop.addEventListener('abort', () => { end(); no(new Error('Stopped.')) }); w.onerror = e => { end(); no(new Error(e.message || 'This browser ran out of memory, or the file is damaged.')) }
  w.onmessage = e => { end(); if (e.data.error) no(new Error(e.data.error)); else yes(e.data) }; w.postMessage({ data, wasm: new URL(wasm, location.href).href }, [data])
})
