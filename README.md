[![PastePatch — An astronaut fits a glowing patch into an orbital solar panel](assets/cover.webp)](https://xrs0.github.io/pastepatch/)

<h3 align="center">See what a paste will overwrite.</h3>

<p align="center"><strong><a href="https://xrs0.github.io/pastepatch/">Live demo</a></strong> &nbsp; · &nbsp; <a href="https://github.com/XRS0/pastepatch/releases/download/v0.2.0/pastepatch.html">Offline HTML</a> &nbsp; · &nbsp; <a href="#install">Install</a> &nbsp; · &nbsp; <a href="docs/recipes.md">Recipes</a> &nbsp; · &nbsp; <a href="demo/main.tsx">Example app</a> &nbsp; · &nbsp; <a href="https://github.com/XRS0/pastepatch/releases/tag/v0.2.0">v0.2.0</a></p>

Preview spreadsheet edits in React. Protect cells, skip blanks and choose individual changes before committing the new matrix.

[![Skip blank cells, exclude C3, apply eight changes, undo the paste and redo it.](assets/preview.gif)](https://xrs0.github.io/pastepatch/)

## Try a paste

Choose **Paste example** to preview three rows and four columns starting at B2. The example replaces 3 values, fills 6 empty cells, clears 1 and leaves 2 unchanged. Turn on **Skip blanks** to preserve the note in E2. Choose **Apply 9 changes** or press **Escape** to cancel.

Want to keep the current owner? During review, turn off **C3** to keep Marin. With **Skip blanks** still on, eight cells will change. **Reset choices** restores manually excluded cells while respecting the current rules. **Fill empty only** keeps every occupied cell. After a paste, use **Undo** and **Redo** to inspect both snapshots.

To try your own data, select a cell in the sheet, then paste a selection from Excel or Sheets. On mobile, use the paste field above the table.

## Integration recipes

Match a pasted price list by SKU or roll back selected cells after a background refresh. [Open both recipes](docs/recipes.md) or inspect the [component source](src/index.tsx).

## Install

Use the release tarball in a React 18 or 19 app.

```sh
npm install https://github.com/XRS0/pastepatch/releases/download/v0.2.0/xrs0-pastepatch-0.2.0.tgz
```

## Quick start

```tsx
import { useState } from 'react'
import { PastePatch, type Start } from '@xrs0/pastepatch'
import '@xrs0/pastepatch/style.css'

export function Inventory() {
  const [rows, setRows] = useState([
    ['Edition', 'Run ID', 'Owner'],
    ['Lumen', '0034', ''],
    ['Fieldwork', '', 'Marin'],
  ])
  const [start, setStart] = useState<Start>([1, 1])

  return <PastePatch
    rows={rows}
    start={start}
    onStartChange={setStart}
    onApply={setRows}
    example={'0036\tAvery\n0037\tSam'}
    caption="Inventory"
  />
}
```

## Props

| Prop | Meaning |
| --- | --- |
| `rows` | A nonempty rectangle of strings. Keep the same array reference until data changes. |
| `start` | Zero-based `[row, column]`. For example, `[1, 1]` means B2. |
| `onApply(nextRows)` | Receives the complete updated matrix once per confirmation. The input remains untouched. |
| `onStartChange(nextStart)` | Optional. Enable selection buttons and pass the new coordinates back as `start`. |
| `example` | Optional TSV string for the built-in example button. |
| `caption` | Optional accessible title for the table. |
| `isReadOnly(row, column)` | Prevent changes at matching zero-based coordinates, including cells covered by a larger selection. |
| `defaultSkipBlanks` | Start each review with empty source values skipped. Defaults to `false`. |
| `defaultFillEmptyOnly` | Start each review by allowing only additions to empty destinations. Defaults to `false`. |

Replacing `rows` or changing the origin drops the current preview so a pending patch cannot overwrite newer values. Keep changes immutable. The component captures paste only within its controls. You can also import `parseTSV(text)` to read a selection independently.

## Undo and redo

```tsx
import { PastePatch, usePasteHistory, type Matrix } from '@xrs0/pastepatch'

export function PriceList({ initial }: { initial: Matrix }) {
  const history = usePasteHistory(initial, 10)
  return <>
    <button type="button" disabled={!history.canUndo} onClick={history.undo}>Undo</button>
    <button type="button" disabled={!history.canRedo} onClick={history.redo}>Redo</button>
    <PastePatch rows={history.rows} start={[1, 0]}
      isReadOnly={(row, col) => row === 0 || col === 2}
      defaultSkipBlanks onApply={history.commit} />
  </>
}
```

The example requires a header and at least one data row. It protects the header and column C. Keyboard users can move between proposed edits with Tab and toggle the focused change with Space. A manual exclusion persists if you switch rules during the same review.

History keeps up to 20 previous matrices by default. Each call to `commit(nextRows)` creates an undo step and clears redo history. Treat all snapshots as immutable. To load another document, call `history.reset(newRows)`. Changing the initial prop alone leaves the editing session intact. For very large matrices, use the smaller edit sets below.

## Use your own table

```ts
import { applyEdits, parseTSV, planPaste } from '@xrs0/pastepatch'

const rows = [['SKU', 'Name', 'Note'], ['004', 'Birch', 'Reserved']]
const patch = parseTSV('005\t"Birch, white"\t')
const plan = planPaste(rows, [1, 0], patch, {
  skipBlanks: true,
  exclude: new Set(['A2']),
})
// Only B2 remains in plan.edits
const updated = applyEdits(rows, plan.edits)
// [['SKU', 'Name', 'Note'], ['004', 'Birch, white', 'Reserved']]
const restored = applyEdits(updated, plan.edits, true)
```

`planPaste` returns the full comparison as `cells`, the included edits as `edits` and totals in `counts`. Each cell has absolute `row`, `column`, `address`, `old`, `proposed`, `kind`, `included` and an optional exclusion `reason`. Coordinates in `exclude` use uppercase A1 notation. Protection wins over all rules. Other skipped values record `blank`, `occupied` or `manual` as appropriate.

`applyEdits` throws before applying any change when an included edit is out of bounds, duplicated or based on a stale value. In reverse mode it expects the proposed value and restores the original. Other cells remain intact. Always enforce authorization again in your persistence layer.

## Clipboard rules

- PastePatch reads `text/plain` with tabs between columns. [Papa Parse](https://github.com/mholt/PapaParse) handles quoted cells, embedded line breaks and escaped quotes. Line endings are normalized to LF.
- Codes such as `0036` remain strings. Formulas display as ordinary text. The component never executes formulas or renders clipboard HTML.
- Ragged rows and blocks that extend beyond the grid are rejected. The table keeps its existing dimensions.
- Blank cells normally clear their destination. Skip blanks preserves the previous value. Cancel leaves all data intact.

The example targets modest editable matrices. The component renders all supplied cells. It does not import XLSX files, reproduce spreadsheet formatting or infer merged spans.

## Develop locally

Use Node.js 22.12+ and npm.

```sh
git clone https://github.com/XRS0/pastepatch.git
cd pastepatch
npm install
npm run dev
```

`npm run build` writes JavaScript, TypeScript declarations and CSS to `dist/`. `npm run build:demo` writes the example to `site/`. To use a local change, build the library, run `npm pack` and install the generated tarball in your consuming app.
