import test from 'node:test'
import assert from 'node:assert/strict'
import * as ar from '../src/lang/ar.ts'
import { translator } from '../src/lang/index.ts'
// @ts-expect-error: plain JavaScript
import { texts } from '../tools/texts.mjs'

// English on purpose: words of keys, column names that we search for in files, letters, names of provinces
const ENGLISH = [/\|/, /^property type$/, /^(Escape|Enter|Backspace)$/, /^three\//, /^jan feb/, /^(Taranaki|Hawke's Bay|Marlborough|Nelson|Canterbury|South Canterbury|Westland|Otago|Southland|Chatham Islands|Auckland, .*|Wellington, .*)$/, /^Kia ora \{name\}/, /^Drawn on a screen in/, /^(check the work that we agreed on|inspect the property)$/, /^Earlier notices/]
test('Arabic: every text on the screens has a translation', () => { const have = new Set(Object.keys(ar.default)), missing = [...texts()].filter(([t]) => !have.has(t) && !ENGLISH.some(e => e.test(t))); assert.deepEqual(missing.map(([t, f]) => `${f}: ${t}`), []) })
test('Arabic: the numbers and names stay in the text', () => { for (const [k, v] of Object.entries(ar.default)) if (!/\{0\} (day|room|item|job|person)\b/.test(k)) assert.deepEqual([...new Set(v.match(/\{\d\}/g) ?? [])].sort(), [...new Set(k.match(/\{\d\}/g) ?? [])].sort(), k) })
test('a translation finds patterns, dates and lists, and leaves the words of people alone', () => {
  const all = translator(ar), say = (s: string) => all(s)?.replace(/[\u2066-\u2069]/g, '') ?? null; assert.equal(say('Save'), 'حفظ'); assert.equal(say('Add 7 rooms'), 'إضافة 7 غرف'); assert.equal(say('3 Jan 2027'), '3 يناير 2027'); assert.equal(say('Wednesday 30 December 2026, 5:30 pm'), 'الأربعاء 30 ديسمبر 2026، 5:30 مساءً'); assert.equal(say('in 31 days'), 'خلال 31 يوم'); assert.equal(say('3 of 5'), '3 من 5'); assert.equal(say('Notice given: 3 Jan 2027.'), 'أُعطي الإشعار: 3 يناير 2027.')
  for (const x of ['12 Rimu Lane', 'Wash it, then paint it', 'Sam and Jo Example', 'The tap in the kitchen drips since Monday', 'RIMU12', '640']) assert.equal(say(x), null, x)
})
test('a time does not swallow the word before it, and the words of a person stay whole', async () => {
  const say = translator(await import('../src/lang/ar.ts')), plain = (s: string) => say(s)?.replace(/[\u2066-\u2069]/g, '') ?? null
  assert.equal(plain('4 months ago'), 'قبل 4 شهر')
  for (const s of ['Due 4 months ago', 'Due 2 years ago', 'Back 3 months ago', 'Repeating work due 6 days ago', 'Job due 2 months ago']) { assert.ok(plain(s), s); assert.doesNotMatch(plain(s)!, /[A-Za-z]/, s) }
  assert.equal(plain('One cat, 3 years'), null)
})
