import { makeApp, ROOT } from './app.ts'
import { resolve } from 'node:path'
import { APP } from '../shared/app.ts'
import { testSignInFault } from './auth.ts'

const dir = resolve(process.env.DATA ?? `${ROOT}/data`), host = process.env.HOST ?? '127.0.0.1', port = Number(process.env.PORT ?? 4310)
let easy = false
const { app, db } = await makeApp(dir, { log: true, testSignIn: () => easy })
if (process.env.SAMPLE && !db.one('SELECT 1 FROM users')) { const { fill } = process.env.SAMPLE === 'gulf' ? await import('./sample.ts') : await import('./sample-nz.ts'); console.log('Making the sample data …'); await fill(app, db) }
if (process.env.TEST_SIGN_IN === 'on') { const fault = testSignInFault(db, host); if (fault) { console.error(`TEST_SIGN_IN is on, but ${fault}. The server did not start.`); process.exit(1) } easy = true; console.log('Test sign-in is on: the app opens without a password.') }
await app.listen({ host, port })
console.log(`${APP.name}: http://${host === '0.0.0.0' ? 'localhost' : host}:${port}\nData: ${dir}`)
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => void app.close().then(() => process.exit(0)))
