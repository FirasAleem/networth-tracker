import { useEffect, useRef, useState } from 'react'
import { Check, ClipboardCopy, Download, Ellipsis, Eye, FlaskConical, Pencil, Sparkles } from 'lucide-react'
import Handoff from './Handoff'
import { buildNotesText, copyText } from '../lib/notes'

const ITEM = 'w-full flex items-center gap-3 min-h-11 sm:min-h-9 px-3 rounded-lg text-left text-sm text-slate-200 hover:bg-dark-600 hover:text-white transition-colors'

// Everything that isn't reading, behind one button: the editing switch, the AI handoff, the exports,
// Copy to Notes and demo mode.
export default function ToolsMenu({ summary, guest, demo, onDemo, editing, onEditing, onApplied }) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [preview, setPreview] = useState(false)
  const box = useRef(null)
  const button = useRef(null)
  const handoff = useRef(null)
  const notes = summary ? buildNotesText(summary) : ''

  useEffect(() => {
    if (!open) return
    const away = e => { if (!box.current?.contains(e.target)) setOpen(false) }
    const key = e => { if (e.key === 'Escape') { setOpen(false); button.current?.focus() } }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key) }
  }, [open])

  async function copy() {
    if (!(await copyText(notes))) return
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div ref={box} className="relative ml-auto shrink-0">
      <button ref={button} onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label="Edit and tools" title="Edit and tools"
        className={`flex items-center justify-center size-[46px] glass glass-hover rounded-xl transition-colors ${open ? 'text-white' : 'text-slate-400 hover:text-white'}`}>
        <Ellipsis size={20} />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 z-30 w-72 max-w-[calc(100vw-2rem)] p-1.5 rounded-xl bg-dark-700 border border-white/10 shadow-2xl animate-fade-in">
          <button className={ITEM} aria-pressed={editing} onClick={() => { onEditing(!editing); setOpen(false) }}>
            <Pencil size={16} className="shrink-0 text-slate-400" />{editing ? 'Stop editing' : 'Edit by hand'}
          </button>
          {!guest && (
            <>
              <button className={ITEM} onClick={() => { setOpen(false); handoff.current.showModal() }}>
                <Sparkles size={16} className="shrink-0 text-slate-400" />AI handoff
              </button>
              <a className={ITEM} href="/api/export/full.md" download title="Everything as one Markdown file, for an AI" onClick={() => setOpen(false)}>
                <Download size={16} className="shrink-0 text-slate-400" />Export everything
              </a>
            </>
          )}
          <div className="my-1.5 border-t border-white/10" />
          <div className="flex items-center gap-1">
            <button className={ITEM} onClick={copy}>
              {copied ? <Check size={16} className="shrink-0 text-gain" /> : <ClipboardCopy size={16} className="shrink-0 text-slate-400" />}{copied ? 'Copied' : 'Copy to Notes'}
            </button>
            <button onClick={() => setPreview(p => !p)} aria-expanded={preview} aria-label="See what Copy to Notes copies" title="See what is copied"
              className={`shrink-0 flex items-center justify-center size-11 sm:size-9 rounded-lg hover:bg-dark-600 hover:text-white ${preview ? 'text-white' : 'text-slate-400'}`}>
              <Eye size={16} />
            </button>
          </div>
          {preview && <pre className="mx-1.5 mb-1.5 p-3 rounded-lg bg-dark-900 text-[13px] text-slate-200 whitespace-pre-wrap break-words font-mono leading-relaxed">{notes}</pre>}
          {!guest && (
            <button className={ITEM} onClick={() => onDemo(!demo)}>
              <FlaskConical size={16} className="shrink-0 text-slate-400" />{demo ? 'Exit demo mode' : 'Demo mode'}
            </button>
          )}
        </div>
      )}
      {!guest && <Handoff dialog={handoff} demo={demo} onApplied={onApplied} />}
    </div>
  )
}
