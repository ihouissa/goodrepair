import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import { APP } from './shared/app.ts'

const out = process.env.OUT ?? join(import.meta.dirname, 'dist') // tools/build.mjs gives each build its own folder
/** The name comes from shared/app.ts. The service worker gets a list of the files, so that the app opens without signal after the first visit. */
const own = (): Plugin => ({
  name: 'own',
  transformIndexHtml: html => html.replaceAll('%APP_NAME%', APP.name).replaceAll('%APP_ABOUT%', APP.about),
  closeBundle() {
    // The reader for words on a plan. It is loaded only when somebody uses it, and always from this server
    const to = join(out, 'assets/reader'), from = (f: string) => join(import.meta.dirname, 'node_modules', f); mkdirSync(to, { recursive: true }); for (const [a, b] of [['tesseract.js/dist/worker.min.js', 'worker.min.js'], ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'core.js'], ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'eng.traineddata.gz']]) copyFileSync(from(a), join(to, b))
    const dir = out, keep = readdirSync(dir, { recursive: true }).map(String).map(f => f.replaceAll('\\', '/')).filter(f => statSync(join(dir, f)).isFile() && !/^sw\.js$|\.wasm$|pdf|ifc|reader|tesseract|arabic|cyrillic|greek|vietnamese/i.test(f) && f !== 'index.html').sort()
    const h = createHash('sha256').update(readFileSync(join(dir, 'index.html'))); for (const f of keep) h.update(f)
    const sw = readFileSync(join(dir, 'sw.js'), 'utf8').replace("'%VERSION%'", JSON.stringify(h.digest('hex').slice(0, 12))).replace("['%FILES%']", JSON.stringify(['/', ...keep.map(f => `/${f}`)]))
    writeFileSync(join(dir, 'sw.js'), sw)
  },
})
const to = `http://127.0.0.1:${process.env.PORT ?? 4310}`
export default defineConfig({ plugins: [react(), own()], cacheDir: process.env.OUT ? `${process.env.OUT}.cache` : undefined, build: { outDir: out, emptyOutDir: true, target: 'es2023', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0 }, worker: { format: 'es' }, server: { port: 4311, proxy: { '/api': to, '/manifest.webmanifest': to } } })
