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
}

type Kind = 'replace' | 'add' | 'clear' | 'same' | 'skip'
type CellChange = { kind: Kind; old: string; next: string }
type Draft = { source: Matrix; row: number; column: number; patch: Matrix }

const names: Record<Kind, string> = {
  replace: 'Replaced', add: 'Added', clear: 'Cleared', same: 'Unchanged', skip: 'Skipped',
}
const signs: Record<Kind, string> = {
  replace: '→', add: '+', clear: '−', same: '=', skip: '↷',
}
const kinds = Object.keys(names) as Kind[]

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

/** A terminal record separator belongs to the clipboard format, not a new row. */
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

function compare(old: string, next: string, skip: boolean): CellChange {
  const kind: Kind = next === '' && skip ? 'skip' : old === next ? 'same' :
    old === '' ? 'add' : next === '' ? 'clear' : 'replace'
  return { kind, old, next: kind === 'skip' ? old : next }
}

function ReviewCell({ change }: { change: CellChange }) {
  const { old, next, kind } = change
  return <div className="pp-change">
    <span className="pp-sign" aria-hidden>{signs[kind]}</span>
    <div>
      <span className="pp-sr">{names[kind]} </span>
      {(kind === 'replace' || kind === 'clear') && <del>{old}</del>}
      {kind !== 'clear' && <span>{next || '—'}</span>}
    </div>
  </div>
}

export function PastePatch({
  rows, start, onApply, onStartChange, example, caption = 'Spreadsheet',
}: PastePatchProps) {
  const [row, column] = start
  const [draft, setDraft] = useState<Draft | null>(null)
  const [skip, setSkip] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const target = useRef<HTMLTableCellElement>(null)
  const applying = useRef(false)
  const preview = draft && draft.source === rows && draft.row === row && draft.column === column ? draft : null
  const valid = rectangular(rows) && Number.isInteger(row) && Number.isInteger(column) &&
    row >= 0 && row < rows.length && column >= 0 && column < rows[0].length
  const anchor = valid ? columnLabel(column) + (row + 1) : '—'

  useEffect(() => {
    if (draft && !preview) {
      setDraft(null)
      setMessage('Selection or data changed. Paste again to review the current cells.')
    }
  }, [draft, preview])
  useEffect(() => {
    if (preview) {
      cancelButton.current?.focus({ preventScroll: true })
      target.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" })
    }
  }, [preview])

  function prepare(text: string) {
    setError('')
    setMessage('')
    setDraft(null)
    if (!valid) return
    try {
      const patch = parseTSV(text)
      if (row + patch.length > rows.length || column + patch[0].length > rows[0].length) {
        throw new Error('The ' + patch.length + ' × ' + patch[0].length + ' selection does not fit at ' + anchor + '. Choose a cell closer to the top left.')
      }
      applying.current = false
      setSkip(false)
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

  const counts: Record<Kind, number> = { replace: 0, add: 0, clear: 0, same: 0, skip: 0 }
  const changes = preview?.patch.map((line, r) => line.map((value, c) => {
    const change = compare(rows[row + r][column + c], value, skip)
    counts[change.kind]++
    return change
  }))
  const edits = counts.replace + counts.add + counts.clear

  function finish(status: string) {
    setDraft(null)
    setError('')
    setMessage(status)
    input.current?.focus({ preventScroll: true })
  }

  function apply() {
    if (!changes || applying.current || !edits) return
    applying.current = true
    const next = rows.map(line => [...line])
    changes.forEach((line, r) => line.forEach((cell, c) => {
      next[row + r][column + c] = cell.next
    }))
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
        {preview && <label className="pp-skip"><input type="checkbox" checked={skip}
          onChange={event => setSkip(event.target.checked)} />Skip blanks</label>}
      </div>
      {!valid ? <p className="pp-error" role="alert">Provide a non-empty rectangular table and a valid start cell.</p> :
        error && <p className="pp-error" role="alert">{error}</p>}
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
                const change = changes?.[r - row]?.[c - column]
                const selected = row === r && column === c
                const label = columnLabel(c) + (r + 1)
                return <td key={c} ref={selected ? target : undefined}
                  data-anchor={selected && !preview} data-kind={change?.kind}>
                  {change ? <ReviewCell change={change} /> :
                    onStartChange && !preview ?
                      <button type="button" aria-label={'Start at ' + label + (value ? ', ' + value : ', empty')}
                        aria-pressed={selected} className="pp-cell" onClick={() => pick(r, c)}>{value}</button> :
                      <span className="pp-cell">{value}</span>}
                </td>
              })}
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div className="pp-footer">
        <div className="pp-result" role="status" aria-live="polite" aria-atomic="true">
          {preview ? kinds.filter(k => counts[k] > 0).map(k =>
            <span key={k} data-kind={k}><b aria-hidden>{signs[k]}</b>{counts[k]} {names[k].toLowerCase()}</span>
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
