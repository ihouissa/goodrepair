// Opens the app without signal. The work itself is saved by src/lib/offline.ts.
const VERSION = '%VERSION%', FILES = ['%FILES%'], SHELL = `shell-${VERSION}`, PICTURES = 'pictures'
self.addEventListener('install', e => e.waitUntil((async () => { const c = await caches.open(SHELL); await c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))); await self.skipWaiting() })()))
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('shell-') && k !== SHELL) await caches.delete(k); await self.clients.claim() })()))
const soon = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('slow')), ms))])
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname === '/sw.js') return
  if (e.request.mode === 'navigate') { if (u.pathname.startsWith('/api/')) return; return e.respondWith(soon(fetch(e.request), 4000).catch(async () => (await caches.match('/', { cacheName: SHELL })) ?? Response.error())) }
  // Small pictures only. Signing out removes them.
  if (u.pathname.startsWith('/api/files/') && u.searchParams.get('w') === '240') return e.respondWith((async () => { const c = await caches.open(PICTURES), hit = await c.match(e.request); if (hit) return hit; const r = await fetch(e.request); if (r.ok) await c.put(e.request, r.clone()); return r })())
  if (u.pathname.startsWith('/api/')) return
  e.respondWith((async () => (await caches.match(e.request, { cacheName: SHELL })) ?? fetch(e.request))())
})
