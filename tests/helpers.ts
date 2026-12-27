import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { makeApp } from '../server/app.ts'

export const PASS = 'long-enough-1'
export type Client = ((method: string, path: string, body?: unknown, headers?: Record<string, string>) => Promise<{ status: number; body: any; res: Response }>) & { upload: (q: Record<string, string>, data: Uint8Array | string) => Promise<{ status: number; body: any }>; cookie: () => string }
export async function start() {
  const dir = mkdtempSync(join(tmpdir(), 'pa-test-')), { app, db, store } = await makeApp(dir); await app.listen({ port: 0, host: '127.0.0.1' })
  const base = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`
  const client = (): Client => {
    let cookie = ''
    const send = async (path: string, init: RequestInit) => { const res = await fetch(base + path, { ...init, headers: { ...(cookie ? { cookie } : {}), ...init.headers } }); const c = res.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; const json = res.headers.get('content-type')?.includes('json'); return { status: res.status, body: json ? await res.json() : null, res } }
    const f = ((method, path, body, headers = {}) => send(path, { method, headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) })) as Client
    f.upload = (q, data) => { const form = new FormData(); form.append('file', new Blob([data as BlobPart]), 'x'); return send(`/api/files?${new URLSearchParams(q)}`, { method: 'POST', body: form }) }
    f.cookie = () => cookie; return f
  }
  const boss = client(); await boss('POST', '/api/setup', { name: 'Mona Manager', email: 'boss@example.test', password: PASS, currency: 'AED', zone: 'Asia/Dubai' })
  const join2 = async (name: string, properties: string[] = []) => { const email = `${name.toLowerCase()}@example.test`, r = await boss('POST', '/api/people', { name, email, role: 'inspector', password: PASS, properties }), c = client(); await c('POST', '/api/signin', { email, password: PASS }); return Object.assign(c, { id: r.body.id as string }) }
  const place = async (name = 'Palm House') => {
    const id = async (path: string, b: object) => { const r = await boss('POST', path, b); if (r.status !== 200) throw new Error(JSON.stringify(r.body)); return r.body.id as string }
    const property = await id('/api/properties', { name }), building = await id('/api/buildings', { property_id: property, name: 'Main' }), floor = await id('/api/floors', { property_id: property, building_id: building, name: 'Level 1', level: 1, scale: .01 })
    const room = await id('/api/rooms', { property_id: property, floor_id: floor, name: 'Flat 101', points: [[0, 0], [500, 0], [500, 400], [0, 400]] }), item = await id('/api/items', { property_id: property, room_id: room, name: 'Air conditioner', install_date: '2015-05-01', life_years: 12, cost: 450000 })
    return { property, building, floor, room, item }
  }
  return { base, boss, client, person: join2, place, db, store, dir, stop: async () => { await app.close(); rmSync(dir, { recursive: true, force: true }) } }
}
export const uuid = randomUUID
export const photo = () => sharp({ create: { width: 60, height: 40, channels: 3, background: '#887766' } }).jpeg().toBuffer()
