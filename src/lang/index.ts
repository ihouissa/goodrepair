// Other languages than English. The screens are written in English; when somebody chooses another language, this file changes the words
// after React has drawn them and before the browser shows them. So every screen, also a new one, can be translated without a change in its code.
export type Rule = [RegExp, (m: RegExpExecArray) => string]
export type Language = { default: Record<string, string>; rules: Rule[] }
export const LANGUAGES = { en: 'English', ar: 'العربية' } as const
export type Lang = keyof typeof LANGUAGES
export const lang = (): Lang => { try { const l = localStorage.getItem('lang'); return l && l in LANGUAGES ? l as Lang : 'en' } catch { return 'en' } }
export const setLang = (l: Lang) => { try { localStorage.setItem('lang', l) } catch { /* private window */ } location.reload() }

const tidy = (s: string) => s.replace(/\s+/g, ' ').trim(), quote = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Gives the translation of a text, or null. "Add 7 rooms" is found under "Add {0} rooms". */
export function translator(l: Language) {
  const known = new Map(Object.entries(l.default)), memory = new Map<string, string | null>()
  // "{0} months ago" takes only a number: "Due 4 months ago" belongs to "Due {0} ago"
  // A pattern needs some real words of its own, or it would fit the names that people write
  const patterns = [...known].filter(([k]) => /\{\d\}/.test(k) && k.replace(/\{\d\}/g, '').replace(/[^A-Za-z]/g, '').length > 3).sort((a, b) => b[0].replace(/\{\d\}/g, '').length - a[0].replace(/\{\d\}/g, '').length).map(([k, v]) => ({ re: new RegExp(`^${k.split(/\{\d\}/).map(quote).join(/^\{0\} (day|week|month|year)s?\b[^{]*$/.test(k) ? '(\\d+)' : '(.*?)')}$`), order: [...k.matchAll(/\{(\d)\}/g)].map(m => m[1]), v }))
  const find = (s: string): string | null => {
    const exact = known.get(s); if (exact !== undefined) return exact; if (!/[A-Za-z]{2}/.test(s) || s.length > 600 || s.includes('\n')) return null
    for (const [re, f] of l.rules) { const m = re.exec(s); if (m) return f(m) }
    for (const p of patterns) { const m = p.re.exec(s); if (m) return p.v.replace(/\{(\d)\}/g, (_, d) => { const x = m[p.order.indexOf(d) + 1] ?? ''; return `\u2068${say(tidy(x)) ?? x}\u2069` }) }
    // Several sentences, all of them known
    const lines = s.split(/(?<=[.?!]) (?=[A-Z0-9])/); if (lines.length > 1) { const t = lines.map(x => say(x)); if (t.every(x => x !== null)) return t.join(' ') }
    // Parts with commas between them: "Heat pump, Lounge". Not what a person wrote, as "One cat, 3 years"
    const parts = s.split(', '); if (parts.length > 1 && parts.length < 8 && s.length < 160) { const t = parts.map(x => say(x)); if (t.some(x => x !== null) && !(t.includes(null) && parts.some((x, i) => /^\d/.test(x) && t[i] !== null))) return t.map((x, i) => `\u2068${x ?? parts[i]}\u2069`).join('، ') } return null
  }
  const say = (s: string): string | null => { const old = memory.get(s); if (old !== undefined) return old; const t = find(s); if (memory.size > 5000) memory.clear(); memory.set(s, t); return t }
  return say
}
/** Signs that nobody sees: they keep the order of numbers and words right, English inside Arabic and the other way round. */
const frame = (s: string) => /[\u0600-\u06ff]/.test(s) ? /[A-Za-z0-9]/.test(s) ? `\u2067${s}\u2069` : s : /[A-Za-z]/.test(s) && /[^A-Za-z]/.test(s) ? `\u2066${s}\u2069` : s
const ATTRIBUTES = ['aria-label', 'title', 'placeholder', 'alt'], RAW = 'textarea, script, style, [data-raw], [contenteditable]'
/** Changes the words on the page now, and again when the page changes. */
export function watch(root: Node, say: (s: string) => string | null) {
  const was = new WeakMap<Node, { from: string; to: string }>()
  const text = (parent: Node) => {
    if (parent instanceof Element && parent.closest(RAW)) return; let run: Text[] = []
    const flush = () => {
      const nodes = run; run = []; if (!nodes.length) return; const from = nodes.map(n => { const w = was.get(n); return w && w.to === n.data ? w.from : n.data }), put = (n: Text, f: string, to: string) => { was.set(n, { from: f, to }); if (n.data !== to) n.data = to }, edge = (s: string, t: string) => `${/^\s/.test(s) ? ' ' : ''}${t}${/\s$/.test(s) ? ' ' : ''}`
      const whole = from.join(''), all = tidy(whole) ? say(tidy(whole)) : null; if (all !== null) return nodes.forEach((n, i) => put(n, from[i], i ? '' : edge(whole, frame(all))))
      nodes.forEach((n, i) => { const t = tidy(from[i]) ? say(tidy(from[i])) : null; put(n, from[i], t === null ? tidy(from[i]) && nodes.length < 2 ? edge(from[i], frame(tidy(from[i]))) : from[i] : edge(from[i], frame(t))) })
    }
    for (const n of parent.childNodes) if (n.nodeType === 3) run.push(n as Text); else flush(); flush()
  }
  const attributes = (e: Element) => { for (const a of ATTRIBUTES) { const v = e.getAttribute(a), t = v && say(tidy(v)); if (t && t !== v) e.setAttribute(a, t) } }
  const tree = (n: Node) => { if (n.nodeType === 3) return n.parentNode && text(n.parentNode); if (!(n instanceof Element)) return; const w = document.createTreeWalker(n, NodeFilter.SHOW_ELEMENT); for (let e: Node | null = n; e; e = w.nextNode()) { attributes(e as Element); text(e) } }
  tree(root); const o = new MutationObserver(l => { for (const m of l) { if (m.type === 'attributes') attributes(m.target as Element); else if (m.type === 'characterData') m.target.parentNode && text(m.target.parentNode); else { text(m.target); m.addedNodes.forEach(tree) } } }); o.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES }); return () => o.disconnect()
}
/** Called one time, before the first screen. */
export async function startLang() { const l = lang(); if (l === 'en') return; const m: Language = await import('./ar.ts'); document.documentElement.lang = l; document.documentElement.dir = 'rtl'; watch(document.documentElement, translator(m)) }
