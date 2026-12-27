# Contributing

You can help without code: tell us how you work, report a fault, improve the words or a guide. We follow a short [code of conduct](CODE_OF_CONDUCT.md).

## Set up
You need Node 22.18 or newer.

```bash
npm install
npm run demo          # sample data in data-sample/, http://localhost:4310
```

To change the screens and see it at once: `npm run demo` in one terminal, `npm run dev` in a second one, then http://localhost:4311. For the server: `DATA=data-sample npm run dev:server` in place of `npm run demo`.

## Tests
```bash
npx playwright install chromium-headless-shell   # one time
npm run verify        # types, rules and server, build, browser
```
`npm test` needs no browser. The tests make their own data and never touch yours.

## Where things are
| Folder | What |
|---|---|
| `shared/` | The rules, for server and screens: grades, dates, money, looking ahead, CSV, shapes. `app.ts` has the name of the app |
| `server/` | `api.ts` requests and who may do what; `office.ts` rent, owners, letting, the day; `portal.ts` private pages; `db.ts` tables; `files.ts` uploads; `sample.ts` sample data |
| `src/pages`, `src/parts.tsx`, `src/forms.tsx` | Screens, shared parts, shared forms |
| `src/lib/offline.ts`, `public/sw.js` | Work without signal |
| `src/family/` | The look of the family. Do not edit it here |
| `tests/` | Rules, access, work; `tests/browser` the screens |

[How it works](docs/how-it-works.md) explains the ideas. Read [DESIGN.md](DESIGN.md) before you change a screen.

## Rules for a change
1. A new request checks on the server who asks, and has a test for a person who may not.
2. The database: never edit an old step in `db.ts`. Add a new one.
3. A change that people see works in light and dark, with a keyboard, and at 390 px wide.
4. Texts: short sentences, common words.
5. No service that needs an account or money. No real names, addresses or photos of real homes.

Say in your pull request what changes for the person who uses the app, and what you did not test. By sending it, you agree that it is under the MIT licence.
