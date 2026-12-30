import Papa from 'papaparse'
import { useEffect, useRef, useState } from 'react'
import type { ClipboardEvent, KeyboardEvent } from 'react'

export type Matrix = readonly (readonly string[])[]
export type Start = readonly [row: number, column: number]
export type PastePatchProps = {
  rows: Matrix
  start: Start
  onApply: (next: string[][]) => void
  onStartChange?: (start: Start) => void
  example?: string
  caption?: string
  isReadOnly?: (row: number, column: number) => boolean
  defaultSkipBlanks?: boolean
  defaultFillEmptyOnly?: boolean
}

export type EditKind = 'replace' | 'add' | 'clear'
export type ReviewKind = EditKind | 'same' | 'skip' | 'locked'
export type PasteCell = {
  row: number
  column: number
  address: string
  kind: ReviewKind
  old: string
  proposed: string
  included: boolean
  reason?: 'blank' | 'occupied' | 'protected' | 'manual'
}
export type PastePlan = {
  cells: PasteCell[][]
  edits: PasteCell[]
  counts: Record<ReviewKind, number>
}
export type PasteRules = {
  skipBlanks?: boolean
  fillEmptyOnly?: boolean
  isReadOnly?: PastePatchProps['isReadOnly']
  /** Absolute A1 addresses withheld from this paste. */
  exclude?: ReadonlySet<string>
}
type Draft = { source: Matrix; row: number; column: number; patch: Matrix }

const names: Record<ReviewKind, string> = {
  replace: 'Replaced', add: 'Added', clear: 'Cleared', same: 'Unchanged', skip: 'Skipped', locked: 'Protected',
}
const signs: Record<ReviewKind, string> = {
  replace: '→', add: '+', clear: '−', same: '=', skip: '↷', locked: '·',
}
const kinds = Object.keys(names) as ReviewKind[]

function addressOf(row: number, column: number) {
  return columnLabel(column) + (row + 1)
}

function columnLabel(index: number) {
  let label = ''
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    label = String.fromCharCode(65 + (n - 1) % 26) + label
  }
  return label
}

function rectangular(rows: Matrix) {
  return Boolean(rows[0]?.length) && rows.every(row => row.length === rows[0].length)
}

function validTable(rows: Matrix, [row, column]: Start) {
  return rectangular(rows) && Number.isInteger(row) && Number.isInteger(column) &&
    row >= 0 && row < rows.length && column >= 0 && column < rows[0].length
}

function checkBounds(rows: Matrix, origin: Start, patch: Matrix) {
  if (!validTable(rows, origin)) throw new Error('Provide a non-empty rectangular table and a valid start cell.')
  if (!rectangular(patch)) throw new Error('Every pasted row must contain the same number of columns.')
  const [row, column] = origin
  if (row + patch.length > rows.length || column + patch[0].length > rows[0].length) {
    throw new Error('The ' + patch.length + ' × ' + patch[0].length + ' selection does not fit at ' +
      addressOf(row, column) + '. Choose a cell closer to the top left.')
  }
}

/** A terminal record separator belongs to the clipboard format. */
export function parseTSV(text: string): string[][] {
  if (!text.length) throw new Error('Paste a tab-separated range from a spreadsheet.')
  const input = text.replace(/\r\n?/g, '\n').replace(/\n$/, '')
  if (input === '') return [['']]
  const parsed = Papa.parse<string[]>(input, {
    delimiter: '\t', newline: '\n', dynamicTyping: false, skipEmptyLines: false,
  })
  if (parsed.errors.length) throw new Error('Check the quoted cells in the pasted text.')
  if (!rectangular(parsed.data)) throw new Error('Every pasted row must contain the same number of columns.')
  return parsed.data
}

/** Compute absolute coordinates once. The UI and headless API use the same decisions. */
export function planPaste(rows: Matrix, start: Start, patch: Matrix, rules: PasteRules = {}): PastePlan {
  checkBounds(rows, start, patch)
  const counts: PastePlan['counts'] = { replace: 0, add: 0, clear: 0, same: 0, skip: 0, locked: 0 }
  const edits: PasteCell[] = []
  const cells = patch.map((line, r) => line.map((proposed, c) => {
    const row = start[0] + r
    const column = start[1] + c
    const address = addressOf(row, column)
    const old = rows[row][column]
    const reason = rules.isReadOnly?.(row, column) ? 'protected' :
      old === proposed ? undefined :
      rules.skipBlanks && proposed === '' ? 'blank' :
      rules.fillEmptyOnly && old !== '' ? 'occupied' :
      rules.exclude?.has(address) ? 'manual' : undefined
    const kind = reason === 'protected' ? 'locked' : reason ? 'skip' :
      old === proposed ? 'same' : old === '' ? 'add' : proposed === '' ? 'clear' : 'replace'
    const cell: PasteCell = {
      row, column, address, old, proposed, reason, kind,
      included: kind === 'replace' || kind === 'add' || kind === 'clear',
    }
    counts[kind]++
    if (cell.included) edits.push(cell)
    return cell
  }))
  return { cells, edits, counts }
}

/** Apply an approved edit set atomically. Reversal checks the proposed value first. */
export function applyEdits(rows: Matrix, edits: readonly PasteCell[], reverse = false): string[][] {
  if (!rectangular(rows)) throw new Error('Provide a non-empty rectangular table.')
  const seen = new Set<string>()
  for (const cell of edits) {
    const { row, column, proposed, old, included, kind } = cell
    if (!included || (kind !== 'add' && kind !== 'clear' && kind !== 'replace')) continue
    if (!Number.isInteger(row) || !Number.isInteger(column) || row < 0 || column < 0 ||
      row >= rows.length || column >= rows[0].length) throw new Error('Edit outside the current table.')
    const key = addressOf(row, column)
    if (seen.has(key)) throw new Error('Duplicate edit at ' + key + '.')
    if (rows[row][column] !== (reverse ? proposed : old)) {
      throw new Error('The value at ' + key + ' changed. Review the current table before applying edits.')
    }
    seen.add(key)
  }
  const next = rows.map(line => [...line])
  for (const cell of edits) {
    if (cell.included && ['replace','clear','add'].includes(cell.kind)) {
      next[cell.row][cell.column] = reverse ? cell.old : cell.proposed
    }
  }
  return next
}

type History = { past: string[][][]; present: string[][]; future: string[][][] }

/** Manage a client-side editing session, keeping at most limit earlier matrices. */
export function usePasteHistory(initial: Matrix, limit = 20) {
  const size = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 20
  const fresh = (rows: Matrix): History => ({ past: [], present: rows.map(line => [...line]), future: [] })
  const [history, setHistory] = useState<History>(() => fresh(initial))
  return {
    rows: history.present,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    commit: (next: string[][]) => setHistory(state => ({
      past: size ? [...state.past, state.present].slice(-size) : [],
      present: next,
      future: [],
    })),
    undo: () => setHistory(({ past, present, future }) => past.length
      ? { past: past.slice(0, -1), present: past[past.length - 1], future: [present, ...future] }
      : { past, present, future }),
    redo: () => setHistory(({ past, present, future }) => future.length
      ? { past: size ? [...past, present].slice(-size) : [], present: future[0], future: future.slice(1) }
      : { past, present, future }),
    reset: (next: Matrix = initial) => setHistory(fresh(next)),
  }
}

function ReviewCell({ cell, toggle }: { cell: PasteCell; toggle: () => void }) {
  const { address, old, proposed, included, reason, kind } = cell
  const editable = included || reason === 'manual'
  const details = address + ' · ' + (old || 'empty') + ' → ' + (proposed || 'empty')
  if (!editable) {
    const note = reason === 'blank' ? 'Blank skipped' : reason === 'occupied' ? 'Existing value kept' : names[kind]
    return <span className="pp-change" title={note + ' · ' + details}>
      <span className="pp-sign" aria-hidden>{signs[kind]}</span>
      <span><span className="pp-sr">{note} </span>{old || '—'}</span>
    </span>
  }
  return <button type="button" className="pp-change" onClick={toggle} aria-pressed={included}
    aria-label={'Include ' + address + ', change ' + (old || 'empty') + ' to ' + (proposed || 'empty')} title={details}>
    <span className="pp-mark" aria-hidden>
      {included && <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m3.5 8 3 3 6-6"/></svg>}
    </span>
    <span>
      {included && old !== '' && <del>{old}</del>}
      {included ? <span>{proposed || 'Clear'}</span> : <span>{old || 'Empty'}<small>Keep original</small></span>}
    </span>
  </button>
}

export function PastePatch({
  rows, start, onApply, onStartChange, example, caption = 'Spreadsheet',
  isReadOnly, defaultSkipBlanks = false, defaultFillEmptyOnly = false,
}: PastePatchProps) {
  const [row, column] = start
  const [draft, setDraft] = useState<Draft | null>(null)
  const [skip, setSkip] = useState(defaultSkipBlanks)
  const [fill, setFill] = useState(defaultFillEmptyOnly)
  const [excluded, setExcluded] = useState(new Set<string>())
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const target = useRef<HTMLTableCellElement>(null)
  const applying = useRef(false)
  const appliedRows = useRef<Matrix | null>(null)
  const preview = draft && draft.source === rows && draft.row === row && draft.column === column ? draft : null
  const valid = validTable(rows, start)
  const anchor = valid ? addressOf(row, column) : '—'

  useEffect(() => {
    if (draft && !preview) {
      setDraft(null)
      setMessage('Selection or data changed. Paste again to review the current cells.')
    }
  }, [draft, preview])
  useEffect(() => {
    if (preview) {
      cancelButton.current?.focus({ preventScroll: true })
      target.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    }
  }, [preview])
  useEffect(() => {
    if (!draft && appliedRows.current !== rows) setMessage('')
    appliedRows.current = null
  }, [rows, row, column])

  function prepare(text: string) {
    setError('')
    setMessage('')
    setDraft(null)
    if (!valid) return
    try {
      const patch = parseTSV(text)
      checkBounds(rows, start, patch)
      applying.current = false
      setSkip(defaultSkipBlanks)
      setFill(defaultFillEmptyOnly)
      setExcluded(new Set())
      setDraft({ source: rows, row, column, patch })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not read the selection.')
    }
  }

  function paste(event: ClipboardEvent<HTMLElement>) {
    if (!event.currentTarget.contains(event.target as Node) || event.defaultPrevented) return
    event.preventDefault()
    event.stopPropagation()
    prepare(event.clipboardData.getData('text/plain'))
  }

  const plan = preview && planPaste(rows, start, preview.patch, {
    skipBlanks: skip, fillEmptyOnly: fill, isReadOnly, exclude: excluded,
  })
  const edits = plan?.edits.length ?? 0

  function toggle(address: string) {
    setExcluded(previous => {
      const next = new Set(previous)
      if (previous.has(address)) next.delete(address)
      else next.add(address)
      return next
    })
  }

  function finish(status: string) {
    setDraft(null)
    setError('')
    setMessage(status)
    input.current?.focus({ preventScroll: true })
  }

  function apply() {
    if (!plan || applying.current || !edits) return
    let next: string[][]
    try { next = applyEdits(rows, plan.edits) }
    catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Review your selection again.')
      setDraft(null)
      return
    }
    applying.current = true
    appliedRows.current = next
    finish(edits + (edits === 1 ? ' cell updated.' : ' cells updated.'))
    onApply(next)
  }

  function keys(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && (preview || error)) {
      event.preventDefault()
      event.stopPropagation()
      finish('Paste cancelled.')
    }
  }

  function pick(r: number, c: number) {
    if (!onStartChange || preview) return
    setError('')
    setMessage('')
    onStartChange([r, c])
    input.current?.focus({ preventScroll: true })
  }

  const showExample = example !== undefined && !preview
  return (
    <section className="pp" aria-label={caption} onPaste={paste} onKeyDown={keys}>
      <div className="pp-bar">
        <div className="pp-entry">
          <span className="pp-coordinate">{anchor}</span>
          <input ref={input} value="" onChange={() => {}} autoComplete="off"
            aria-label={'Paste spreadsheet data at ' + anchor}
            placeholder={preview ? 'Paste again to replace this preview' : 'Paste cells here from Excel or Sheets'} />
        </div>
        {showExample && <button className="pp-primary" type="button" disabled={!valid}
          onClick={() => prepare(example)}>Paste example</button>}
        {preview && <div className="pp-settings">
          <label className="pp-skip"><input type="checkbox" checked={skip}
            onChange={event => setSkip(event.target.checked)} />Skip blanks</label>
          <label className="pp-skip"><input type="checkbox" checked={fill}
            onChange={event => setFill(event.target.checked)} />Fill empty only</label>
        </div>}
      </div>
      {!valid ? <p className="pp-error" role="alert">Provide a non-empty rectangular table and a valid start cell.</p> :
        error && <p className="pp-error" role="alert">{error}</p>}
      {preview && <div className="pp-instructions">
        <span>Toggle a change to keep its original value.</span>
        {excluded.size > 0 && <button type="button" onClick={() => setExcluded(new Set())}>Reset choices</button>}
      </div>}
      <div className="pp-scroll" role="region" aria-label="Table preview" tabIndex={0}>
        <table>
          <caption className="pp-sr">{caption}</caption>
          <thead><tr><th aria-label="Row" />
            {rows[0]?.map((_, c) => <th key={c} scope="col" data-selected={c === column}>{columnLabel(c)}</th>)}
          </tr></thead>
          <tbody>{rows.map((line, r) => (
            <tr key={r}>
              <th scope="row" data-selected={r === row}>{r + 1}</th>
              {line.map((value, c) => {
                const change = plan?.cells[r - row]?.[c - column]
                const selected = row === r && column === c
                const label = addressOf(r, c)
                const locked = isReadOnly?.(r, c)
                return <td key={c} ref={selected ? target : undefined}
                  data-anchor={selected && !preview} data-kind={change?.kind} data-protected={locked}>
                  {change ? <ReviewCell cell={change} toggle={() => toggle(change.address)} /> :
                    onStartChange && !preview && !locked ?
                      <button type="button" aria-label={'Start at ' + label + (value ? ', ' + value : ', empty')}
                        aria-pressed={selected} className="pp-cell" onClick={() => pick(r, c)}>{value}</button> :
                      <span className="pp-cell" title={locked ? 'Protected cell' : undefined}>
                        {locked && <span className="pp-sr">Protected </span>}{value}
                      </span>}
                </td>
              })}
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div className="pp-footer">
        <div className="pp-result" role="status" aria-live="polite" aria-atomic="true">
          {plan ? kinds.filter(k => plan.counts[k] > 0).map(k =>
            <span key={k} data-kind={k}><b aria-hidden>{signs[k]}</b>{plan.counts[k]} {names[k].toLowerCase()}</span>
          ) : message || (onStartChange ? 'Choose a cell to set the paste origin.' : 'Paste a selection to review changes.')}
        </div>
        {preview && <div className="pp-actions">
          <button ref={cancelButton} type="button" onClick={() => finish('Paste cancelled.')}>Cancel</button>
          <button type="button" className="pp-primary" disabled={edits === 0} onClick={apply}>
            Apply {edits} {edits === 1 ? 'change' : 'changes'}
          </button>
        </div>}
      </div>
    </section>
  )
}
