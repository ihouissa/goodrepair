import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeApp } from '../server/app.ts'
import { SAMPLE_MANAGER, testSignInFault } from '../server/auth.ts'

const dir = mkdtempSync(join(tmpdir(), 'pa-easy-')); let on = true, a: Awaited<ReturnType<typeof makeApp>>
const ask = (from = '127.0.0.1', headers = {}) => a.app.inject({ url: '/api/me', headers: { ...(from === '127.0.0.1' ? {} : { 'x-forwarded-for': from }), ...headers } })
const enter = (id: unknown, from = '127.0.0.1', headers = {}) => a.app.inject({ method: 'POST', url: '/api/test-signin', payload: { id }, headers: { 'x-forwarded-for': from, ...headers } })
before(async () => { a = await makeApp(dir, { testSignIn: () => on }); a.db.insert('users', { id: 'u1', email: SAMPLE_MANAGER, name: 'Mona', role: 'manager', pass: 'x', active: 1, created_at: '' }); a.db.insert('users', { id: 'u2', email: 'off@example.test', name: 'Off', role: 'manager', pass: 'x', active: 0, created_at: '' }) })
after(async () => { await a.app.close(); rmSync(dir, { recursive: true, force: true }) })

test('test sign-in opens the app without a password, on this computer and over Tailscale', async () => {
  assert.deepEqual((await ask()).json().testPeople.map((p: { id: string }) => p.id), ['u1'])
  for (const from of ['127.0.0.1', '100.64.0.1', 'fd7a:115c:a1e0::1']) { const r = await enter('u1', from); assert.equal(r.statusCode, 200, from); const me = await a.app.inject({ url: '/api/me', headers: { cookie: String(r.headers['set-cookie']).split(';')[0] } }); assert.equal(me.json().user.name, 'Mona') }
})
test('test sign-in is closed to other visitors, wrong people, and when it is off', async () => {
  for (const from of ['203.0.113.9', '192.168.1.5', '100.1.2.3']) { assert.equal((await enter('u1', from)).statusCode, 404, from); assert.equal((await ask(from)).json().testPeople, undefined) }
  assert.equal((await enter('u1', '100.64.0.1', { 'tailscale-funnel-request': '?1' })).statusCode, 404)
  for (const id of ['u2', 'nobody', undefined]) assert.equal((await enter(id)).statusCode, 404)
  on = false; assert.equal((await enter('u1')).statusCode, 404); assert.equal((await ask()).json().testPeople, undefined); on = true
})
test('test sign-in is refused in production, on an open address and without the sample data', () => {
  assert.equal(testSignInFault(a.db, '127.0.0.1', 'development'), null)
  assert.match(testSignInFault(a.db, '127.0.0.1', 'production')!, /production/); assert.match(testSignInFault(a.db, '0.0.0.0', 'development')!, /this computer/)
  a.db.run('UPDATE users SET email = ? WHERE id = ?', 'real@example.test', 'u1'); assert.match(testSignInFault(a.db, '127.0.0.1', 'development')!, /sample data/)
})
test('test sign-in: only under the name of this computer or of Tailscale, and never again after a restore', async () => {
  a.db.run('UPDATE users SET email = ? WHERE id = ?', SAMPLE_MANAGER, 'u1'); for (const host of ['evil.example:4310', 'demo.example.com', 'localhost.evil.example']) assert.equal((await enter('u1', '127.0.0.1', { host })).statusCode, 404, host); assert.equal((await enter('u1', '127.0.0.1', { host: 'localhost', 'x-forwarded-host': 'evil.example' })).statusCode, 404); for (const host of ['localhost:4310', '127.0.0.1:4310', '[::1]:4310', '100.64.0.1:4310', 'my-pc.example.ts.net:4747']) assert.equal((await enter('u1', '127.0.0.1', { host })).statusCode, 200, host)
  a.db.setSetting('restored', 'x'); assert.equal((await enter('u1')).statusCode, 404); assert.match(testSignInFault(a.db, '127.0.0.1', 'development')!, /restored/)
})
