import Fastify from 'fastify'
import multipart from '@fastify/multipart'
import files from '@fastify/static'
import { createReadStream, existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { APP } from '../shared/app.ts'
import { api } from './api.ts'
import { Fault } from './auth.ts'
import { openDb } from './db.ts'
import { makeStore } from './files.ts'
import { makeBox } from './second.ts'
import { makeMail } from './mail.ts'
import { summaries } from './messages.ts'

declare module 'fastify' { interface FastifyInstance { dataDir: string } }
export const ROOT = join(import.meta.dirname, '..')
const CSP = "default-src 'self'; img-src 'self' blob: data:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; worker-src 'self' blob:; connect-src 'self' blob: data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"

export async function makeApp(dir: string, o: { log?: boolean; testSignIn?: () => boolean; screens?: string } = {}) {
  const db = openDb(dir), store = makeStore(dir)
  // Only a proxy on this computer may say who the visitor is and that the connection is https
  const app = Fastify({ logger: o.log ? { level: 'warn' } : false, trustProxy: 'loopback', bodyLimit: 6 * 1024 * 1024 })
  app.decorate('dataDir', dir)
  await app.register(multipart)
  app.addHook('onSend', async (req, reply) => { reply.header('x-content-type-options', 'nosniff').header('referrer-policy', 'same-origin').header('x-frame-options', 'DENY'); if (!reply.hasHeader('content-security-policy')) reply.header('content-security-policy', CSP); if ((req.routeOptions.url ?? req.url).startsWith('/api/') && !reply.hasHeader('cache-control')) reply.header('cache-control', 'no-store') })
  app.setErrorHandler((e: Error & { statusCode?: number; code?: string }, req, reply) => {
    if (e instanceof Fault) return reply.code(e.status).send({ error: e.message })
    if (e.code === 'FST_REQ_FILE_TOO_LARGE') return reply.code(413).send({ error: 'This file is too large.' })
    if (e.statusCode && e.statusCode < 500) return reply.code(e.statusCode).send({ error: 'The request is not right.' })
    req.log.error(e); return reply.code(500).send({ error: 'Something went wrong on the server. Your work on this device is still there. Try again.' })
  })
  const box = makeBox(dir), mail = makeMail(db, box); api(app, db, store, o.testSignIn, box, mail, dir)
  const clock = setInterval(() => { void mail.flush(); void summaries(db, mail).catch(e => app.log.error(e)) }, 60_000); clock.unref(); app.addHook('onClose', async () => clearInterval(clock))
  app.get('/manifest.webmanifest', async (_, reply) => reply.type('application/manifest+json').send(JSON.stringify({ name: APP.name, short_name: APP.short, description: APP.about, start_url: '/', display: 'standalone', background_color: '#ffffff', theme_color: '#ffffff', icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] })))
  const builds = join(ROOT, '.builds'), dist = o.screens ?? process.env.SCREENS ?? join(ROOT, 'dist')
  if (existsSync(join(dist, 'index.html'))) {
    await app.register(files, { root: dist, wildcard: false, setHeaders: (r, p) => void r.header('cache-control', p.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache') })
    const page = readFileSync(join(dist, 'index.html'), 'utf8')
    app.setNotFoundHandler((req, reply) => {
      const path = req.url.split('?')[0], part = /^\/assets\/([\w.-]+)$/.exec(path)?.[1]
      // A page that was open before an update still asks for its old parts
      const old = part && existsSync(builds) && readdirSync(builds).map(d => join(builds, d, 'assets', part)).find(f => existsSync(f))
      if (req.method === 'GET' && old) return reply.type({ js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', wasm: 'application/wasm', woff2: 'font/woff2' }[part.split('.').at(-1)!] ?? 'application/octet-stream').send(createReadStream(old))
      return req.method === 'GET' && !path.startsWith('/api/') && !/\.\w+$/.test(path) ? reply.type('text/html').header('cache-control', 'no-cache').send(page) : reply.code(404).send({ error: 'Not found.' })
    })
  }
  app.addHook('onClose', async () => db.close())
  return { app, db, store }
}
