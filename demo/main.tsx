import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ClipboardPaste, Github, Layers, Redo2, RotateCcw, Undo2 } from 'lucide-react'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import { PastePatch, usePasteHistory, type Start } from '../src'
import '../src/style.css'
import './app.css'

const original = [
  ['Edition', 'Run ID', 'Owner', 'Stage', 'Note', 'Press'],
  ['Lumen', '0034', '', 'Ready', 'Use draft', 'Offset A'],
  ['Fieldwork', '', 'Marin', '', '', 'Digital B'],
  ['Northbound', '0038', '', 'Prep', '', 'Riso C'],
  ['Oxbow', '0039', 'Robin', 'Proof', 'Cream stock', 'Digital A'],
  ['Pollen', '0040', 'Robin', 'Prep', 'Soft cover', 'Riso B'],
  ['Transit', '0041', 'Vera', 'Ready', 'Rush run', 'Offset B'],
]
const example = [
  ['0036', 'Avery', 'Ready', ''],
  ['0037', 'Sam', 'Proof', 'Ink'],
  ['0038', 'Toni', 'Press', 'Spot blue'],
].map(row => row.join('\t')).join('\n')

function App() {
  const history = usePasteHistory(original, 10)
  const [start, setStart] = useState<Start>([1, 1])
  const [version, setVersion] = useState(0)
  function reset() {
    history.reset()
    setStart([1, 1])
    setVersion(n => n + 1)
  }

  return (
    <>
      <header>
        <div className="brand"><div className="stamp"><ClipboardPaste size={20}/></div>PastePatch</div>
        <a href="https://github.com/XRS0/pastepatch"><Github size={16}/>GitHub</a>
      </header>
      <main>
        <div className="heading">
          <div>
            <h1>Press schedule</h1>
            <p>Review each change before applying it. The header row stays protected.</p>
          </div>
          <div className="history">
            <button type="button" disabled={!history.canUndo} onClick={history.undo} aria-label="Undo paste" title="Undo paste">
              <Undo2 size={16}/> <span>Undo</span>
            </button>
            <button type="button" disabled={!history.canRedo} onClick={history.redo} aria-label="Redo paste" title="Redo paste">
              <Redo2 size={16}/> <span>Redo</span>
            </button>
            <button type="button" onClick={reset} title="Reset the sheet" aria-label="Reset"><RotateCcw size={15}/> <span>Reset</span></button>
          </div>
        </div>
        <PastePatch key={version} rows={history.rows} start={start} onStartChange={setStart} onApply={history.commit}
          isReadOnly={row => row === 0}
          example={example} caption="Press schedule" />
        <footer>
          <span><Layers size={15}/>7 rows × 6 columns</span>
          <span><kbd>Esc</kbd> Cancel preview</span>
        </footer>
      </main>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App/>)
