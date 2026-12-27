// Lists every text that the screens can show, as the translation needs it: "Add {0} rooms". Used by tests/language.test.ts.
//   node tools/texts.mjs [lang]    prints the texts without a translation
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseAst } from 'rolldown/parseAst'
const root = join(import.meta.dirname, '..'), files = [...readdirSync(join(root, 'src'), { recursive: true }).map(f => `src/${f}`), 'shared/rules.ts', 'shared/nz.ts', 'shared/rent.ts', 'shared/importing.ts', 'shared/geometry.ts'].map(f => f.replaceAll('\\', '/')).filter(f => /\.tsx?$/.test(f) && !/^src\/(lang|family)\/|worker|offline\.ts/.test(f))
const tidy = t => t.replace(/\s+/g, ' ').trim()
/** Words for people: a capital and small letters, or two words. Not names of styles, paths, keys. */
const human = t => /[A-Z][a-z]|[a-z]{2,} [a-z]{2,}|^[a-z]{3,}$/.test(t) && /[A-Za-z]{2}/.test(t.replace(/\{\d\}/g, '')) && !/^(https?:|\/|\.|#|M\d|[a-z-]+[A-Z]|[a-z-]+:|var\(|Intl|SELECT)|[{};]$|fam-|pa-|=>|\bdata-|^[A-Z][a-z]+\/[A-Z]|^application|^image|^text\//.test(t)
export function texts() {
  const out = new Map(), add = (t, f, strict) => { t = tidy(t); if (human(t) && !(strict && !/[A-Z][a-z]| /.test(t))) out.has(t) || out.set(t, f) }
  const join2 = parts => { let n = 0; return parts.map(p => typeof p === 'string' ? p : `{${n++}}`).join('') }
  for (const f of files) {
    const skip = new Set(['className', 'class', 'key', 'to', 'href', 'd', 'kind', 'tone', 'type', 'id', 'accept', 'role', 'src', 'viewBox', 'rel', 'target', 'autoComplete', 'inputMode', 'remember', 'method'])
    const walk = (x, up) => {
      if (!x || typeof x !== 'object') return; if (Array.isArray(x)) return x.forEach(y => walk(y, up))
      if (x.type === 'JSXElement' || x.type === 'JSXFragment') { // text with numbers between it is one text
        const kids = x.children.map(c => c.type === 'JSXText' ? (/^\s*\n\s*$/.test(c.value) ? '' : c.value.replace(/\s*\n\s*/g, ' ')) : c.type === 'JSXExpressionContainer' ? (c.expression.type === 'JSXEmptyExpression' ? '' : c.expression.type === 'Literal' && typeof c.expression.value === 'string' ? c.expression.value : c.expression) : c), plain = kids.every(k => typeof k === 'string' || !/^JSX/.test(k.type) && !holds(k))
        if (plain && kids.some(k => typeof k !== 'string')) add(join2(kids), f); else for (const k of kids) if (typeof k === 'string') add(k, f)
      }
      if (x.type === 'JSXAttribute' && (skip.has(x.name.name) || /^data-/.test(x.name.name ?? ''))) return
      if (x.type === 'JSXText' || x.type === 'ImportDeclaration' || /^TS/.test(x.type ?? '') && x.type !== 'TSAsExpression' && x.type !== 'TSNonNullExpression' && x.type !== 'TSSatisfiesExpression') return
      if (x.type === 'Literal' && typeof x.value === 'string') add(x.value, f, true)
      if (x.type === 'TemplateLiteral') add(join2(x.quasis.flatMap((q, i) => i < x.quasis.length - 1 ? [q.value.cooked, 0] : [q.value.cooked])), f)
      for (const k in x) if (k !== 'type' && !(k === 'key' && x.type === 'Property' && !x.computed)) walk(x[k], x)
    }
    const holds = x => { let r = false; const w = y => { if (!y || typeof y !== 'object' || r) return; if (Array.isArray(y)) return y.forEach(w); if (/^JSX(Element|Fragment)$/.test(y.type)) { r = true; return } for (const k in y) if (k !== 'type') w(y[k]) }; w(x); return r }
    walk(parseAst(readFileSync(join(root, f), 'utf8'), { lang: f.endsWith('x') ? 'tsx' : 'ts' }, f).body)
  }
  return out
}
if (process.argv[1] === import.meta.filename) { const all = texts(), lang = process.argv[2], have = lang ? (await import(`../src/lang/${lang}.ts`)).default : {}; for (const [t, f] of all) if (!(t in have)) console.log(`${f}\t${t}`) }
