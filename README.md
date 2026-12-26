![PastePatch previews changes to spreadsheet cells before they are applied](assets/cover.webp)

# PastePatch

Give users a chance to see what a spreadsheet paste will overwrite. PastePatch compares a block of tab-separated text against your React data, previews old and new values, and returns a fresh matrix only after confirmation.

**[Open the live sheet](https://xrs0.github.io/pastepatch/)** · [Source](src/index.tsx) · [Example app](demo/main.tsx)

![Pasting a selection into B2, skipping an empty cell and applying nine changes](assets/demo.gif)

## Try a paste

Choose **Paste example** to preview three rows and four columns starting at B2. The example replaces 3 values, fills 6 empty cells, clears 1 and leaves 2 unchanged. Turn on **Skip blanks** to preserve the note in E2. Choose **Apply 9 changes** or press **Escape** to cancel.

To try your own data, select a cell in the sheet, then paste a selection from Excel or Sheets. On mobile, use the paste field above the table.

## Install

Use the release tarball in a React 18 or 19 app.

```sh
npm install https://github.com/XRS0/pastepatch/releases/download/v0.1.0/xrs0-pastepatch-0.1.0.tgz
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

Replacing `rows` or changing the origin drops the current preview so a pending patch cannot overwrite newer values. Keep changes immutable. The component captures paste only within its controls. You can also import `parseTSV(text)` to read a selection independently.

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
