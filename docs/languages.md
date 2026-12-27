# Other languages

The screens are written in English. **Settings > You > Language** changes them to Arabic, from right to left. The choice is for one device.

**The Arabic was written by a computer. No native reader has checked it.** Please correct it. These stay in English: letters and notices, the PDF for the Tribunal, emails, and the names that people type.

## Correct a word
Open `src/lang/ar.ts`. The English text is on the left, the translation on the right. `{0}` is a number or a name and must stay.

## Add a language
1. Copy `src/lang/ar.ts`, for example to `src/lang/mi.ts` for te reo Māori, and translate the right side.
2. Add the language in `src/lang/index.ts`: in `LANGUAGES` and in `startLang`.
3. `node tools/texts.mjs mi` lists every text that is missing. `npm test` stops when Arabic misses one.
