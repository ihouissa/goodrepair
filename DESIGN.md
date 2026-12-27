# Design

This app uses the shared look of All Hands Build, in `src/family`: small, thin, sharp, quiet. Behaviour: Base UI. Movement: CSS with the pack's values. Style: the pack's tokens. Do not edit `src/family` here.

## What is special here
- **Accent:** teal `#0e7490`, `#4db6d0` in dark. In the logo and on the open menu item. On the plan and in 3D it means "chosen".
- **Grade colours** are colours of this subject, `--pa-g1` to `--pa-g5` in `src/app.css`: blue, light blue, sand, orange, red. Blue to red, not green to red, for people who see less red or green. A grade always has a number, and a word for screen readers. Never use these colours for a button or a state.
- **States** (late, soon, done) come from the pack: an icon and a word.
- **The name** is text from `shared/app.ts`, not a picture, because it is not final. So `Frame` in `src/parts.tsx` replaces the pack's `Shell`.
- **Plan paper stays white** in dark mode: plans are drawn for white paper.
- **On site:** one room on one screen; grades are 64 px high; the way to the next room is always at the bottom.
- `TimeChart` in `src/parts.tsx` replaces the pack's `ColumnChart`. On a narrow screen the pack's chart hides the last column, and that is the present month. This one changes to one line for each month.
- `LongText` in `src/parts.tsx` replaces the pack's `TextArea`, which does not report a change of its text.

## Raw values
Allowed only in `src/app.css`: the grade colours, the plan and 3D colours, and sizes of drawings. `src/lib/scene.ts` has light and edge colours for 3D.
