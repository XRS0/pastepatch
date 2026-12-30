# PastePatch recipes

## Import a price list by SKU

A supplier may send rows in a different order from your inventory. Match the first column by SKU, copy only the price, and reject the entire batch if one row is ambiguous. Both inputs below contain data rows without headers. Inventory can have extra columns.

```ts
import { applyEdits, parseTSV, planPaste, type Matrix } from '@xrs0/pastepatch'

export function preparePrices(inventory: Matrix, clipboard: string) {
  const index = new Map<string, number>()
  inventory.forEach(([sku], row) => {
    if (!sku || index.has(sku)) throw new Error('Inventory needs unique SKUs.')
    index.set(sku, row)
  })

  const seen = new Set<string>()
  const edits = parseTSV(clipboard).flatMap(line => {
    const [sku, price] = line
    const row = index.get(sku)
    if (line.length !== 2 || row === undefined || seen.has(sku)) {
      throw new Error('Check the SKU and column count for ' + sku)
    }
    if (!/^\d+(?:\.\d{1,2})?$/.test(price)) {
      throw new Error('Invalid price for ' + sku)
    }
    seen.add(sku)
    return planPaste(inventory, [row, 1], [[price]]).edits
  })

  return {
    edits,
    confirm: () => applyEdits(inventory, edits),
  }
}
```

Show the SKU, old price and proposed price from each edit before calling `confirm()`. Treat this preview as an immutable snapshot. Discard it when the source inventory changes. Strings preserve leading zeros in SKUs. The example accepts unsigned decimal prices with a period and rejects currency symbols and blank prices.

## Undo an approved batch after a background refresh

A live grid may receive unrelated updates after a paste. Reverse just the approved cells against the latest matrix. Check row identity as well as value, since a sort can move an identical price to the old address.

```ts
import { applyEdits, type Matrix, type PastePlan } from '@xrs0/pastepatch'

export function undoImport(before: Matrix, latest: Matrix, plan: PastePlan) {
  for (const { row, column } of plan.edits) {
    if (column === 0 || !before[row]?.[0] || before[row][0] !== latest[row]?.[0]) {
      throw new Error('Inventory order changed. Review the current sheet.')
    }
  }
  return applyEdits(latest, plan.edits, true)
}
```

Use a unique, immutable first column and a stable column order. Protect column zero when planning the paste. A changed destination makes reversal throw before any cells are restored. An unrelated change survives. If a server owns the sheet, check the revision there too.

Keep the review open on failure. Announce the reason with `role="alert"` and leave keyboard focus on the action that can resolve it.
