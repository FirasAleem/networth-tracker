import { useEffect, useRef, useState } from 'react'
import { Check, ClipboardCopy, Download, Ellipsis, Eye, FlaskConical, Pencil, Sparkles } from 'lucide-react'
import Handoff from './Handoff'
import { buildNotesText, copyText } from '../lib/notes'

const ITEM = 'w-full flex items-center gap-3 min-h-11 sm:min-h-9 px-3 rounded-lg text-left text-sm text-slate-200 hover:bg-dark-600 hover:text-white transition-colors'

const BUTTON = 'flex flex-1 sm:flex-none items-center justify-center gap-1.5 max-[359px]:gap-1 h-11 px-2 max-[359px]:px-1 sm:px-3.5 glass glass-hover rounded-xl text-[13px] max-[359px]:text-xs sm:text-sm whitespace-nowrap transition-colors'

// The three everyday tools as small buttons (Copy to Notes, demo mode, the AI handoff), and a menu for the
// rest: the editing switch, the full export and a look at what Copy to Notes copies.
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
    <div className="w-full sm:w-auto sm:ml-auto flex items-center gap-2">
      <button className={`${BUTTON} ${copied ? 'text-gain' : 'text-slate-400 hover:text-white'}`} onClick={copy} aria-label={copied ? 'Copied' : 'Copy to Notes'} title="Copy the figures for Notes">
        {copied ? <Check size={16} className="shrink-0" /> : <ClipboardCopy size={16} className="shrink-0" />}
        <span className="sm:hidden">Notes</span><span className="hidden sm:inline">Copy to Notes</span>
      </button>
      {!guest && (
        <>
          <button className={`${BUTTON} ${demo ? 'text-amber-300' : 'text-slate-400 hover:text-white'}`} onClick={() => onDemo(!demo)} aria-pressed={demo} aria-label="Demo mode" title={demo ? 'Back to your own figures' : 'Show sample figures instead of yours'}>
            <FlaskConical size={16} className="shrink-0" />Demo
          </button>
          <button className={`${BUTTON} text-slate-400 hover:text-white`} onClick={() => handoff.current.showModal()} title="Update the tracker with an AI">
            <Sparkles size={16} className="shrink-0" />AI handoff
          </button>
        </>
      )}
      <div ref={box} className="relative shrink-0">
        <button ref={button} onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label="More" title="More"
          className={`flex items-center justify-center size-11 glass glass-hover rounded-xl transition-colors ${open ? 'text-white' : 'text-slate-400 hover:text-white'}`}>
          <Ellipsis size={20} />
        </button>

        {open && (
          <div className="absolute right-0 mt-2 z-30 w-72 max-w-[calc(100vw-2rem)] p-1.5 rounded-xl bg-dark-700 border border-white/10 shadow-2xl animate-fade-in">
            <button className={ITEM} aria-pressed={editing} onClick={() => { onEditing(!editing); setOpen(false) }}>
              <Pencil size={16} className="shrink-0 text-slate-400" />{editing ? 'Stop editing' : 'Edit by hand'}
            </button>
            {!guest && (
              <a className={ITEM} href="/api/export/full.md" download title="Everything as one Markdown file, for an AI" onClick={() => setOpen(false)}>
                <Download size={16} className="shrink-0 text-slate-400" />Export everything
              </a>
            )}
            <button className={ITEM} onClick={() => setPreview(p => !p)} aria-expanded={preview}>
              <Eye size={16} className="shrink-0 text-slate-400" />See what goes to Notes
            </button>
            {preview && <pre className="mx-1.5 mb-1.5 p-3 rounded-lg bg-dark-900 text-[13px] text-slate-200 whitespace-pre-wrap break-words font-mono leading-relaxed">{notes}</pre>}
          </div>
        )}
      </div>
      {!guest && <Handoff dialog={handoff} demo={demo} onApplied={onApplied} />}
    </div>
  )
}
