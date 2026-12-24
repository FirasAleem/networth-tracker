import { useState } from 'react'
import { ChevronDown } from 'lucide-react'

const read = (key, fallback) => {
  try { const v = localStorage.getItem(key); return v == null ? fallback : v === '1' } catch { return fallback }
}

// A card whose body folds away. Folded, the header still shows `summary` (e.g. what's left to pay).
// Open or closed is remembered per section on this device.
export default function Section({ id, title, summary, defaultOpen = true, children }) {
  const key = `nw_open_${id}`
  const [open, setOpen] = useState(() => read(key, defaultOpen))
  const toggle = () => {
    const next = !open
    setOpen(next)
    try { localStorage.setItem(key, next ? '1' : '0') } catch { /* private mode: just don't remember */ }
  }

  return (
    <div className="glass rounded-2xl">
      <div className="flex items-center px-5 sm:px-6 py-4">
        <button onClick={toggle} aria-expanded={open} className="flex-1 min-w-0 flex items-center gap-2.5 text-left">
          <h3 className="text-sm font-medium text-slate-300 uppercase tracking-wider break-words">{title}</h3>
          {/* After the title, so the title lines up with what is under it. */}
          <ChevronDown size={16} className={`-ml-1 shrink-0 text-slate-500 transition-transform ${open ? '' : '-rotate-90'}`} />
          {summary != null && <span className="ml-auto pl-2 text-sm font-semibold text-white whitespace-nowrap">{summary}</span>}
        </button>
      </div>
      {open && <div className="px-5 sm:px-6 pb-5 sm:pb-6">{children}</div>}
    </div>
  )
}
