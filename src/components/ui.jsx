import { Fragment } from 'react'
import { Plus, Check, Trash2 } from 'lucide-react'

// Parts of a subtitle joined with " · ", skipping empty ones. Null when nothing is left.
export function dots(parts) {
  const xs = parts.filter(Boolean)
  return xs.length ? xs.map((x, i) => <Fragment key={i}>{i ? ' · ' : ''}{x}</Fragment>) : null
}

// One line of a list: a title and one short subtitle on the left, the amount on the right, and
// optionally something always shown underneath (`below`, e.g. a usage bar). Tapping the line opens
// `children` (notes, actions, the edit form); nothing else shows until then.
export function Row({ title, subtitle, value, valueSub, below, open = false, onToggle, dim, children }) {
  const inner = (
    <>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-[15px] text-slate-100 truncate">{title}</div>
          {subtitle && <div className="mt-0.5 text-[13px] text-slate-400 truncate">{subtitle}</div>}
        </div>
        {(value != null || valueSub) && (
          <div className="shrink-0 text-right">
            <div className="text-[15px] font-medium text-white">{value}</div>
            {valueSub && <div className="mt-0.5 text-[13px] text-slate-500">{valueSub}</div>}
          </div>
        )}
      </div>
      {below}
    </>
  )
  const cls = 'block w-[calc(100%+1rem)] -mx-2 px-2 py-3 rounded-lg text-left'
  return (
    <div className={dim ? 'opacity-60' : ''}>
      {onToggle
        ? <button type="button" onClick={onToggle} aria-expanded={open} className={`${cls} hover:bg-white/[0.03] transition-colors`}>{inner}</button>
        : <div className={cls}>{inner}</div>}
      {open && children && <div className="pb-4 animate-fade-in">{children}</div>}
    </div>
  )
}

export function Pill({ children, primary, ...props }) {
  return (
    <button type="button" {...props}
      className={`inline-flex items-center gap-1.5 h-9 px-4 rounded-full text-[13px] font-medium transition-colors ${primary ? 'bg-accent text-white hover:bg-accent-light' : 'bg-dark-600 text-slate-200 hover:bg-dark-500'}`}>
      {children}
    </button>
  )
}

export function AddButton({ children, ...props }) {
  return (
    <button type="button" {...props} className="inline-flex items-center gap-1.5 py-2 text-sm text-accent-light hover:text-white transition-colors">
      <Plus size={16} />{children}
    </button>
  )
}

// Save / Cancel, and Delete when editing something that exists. Delete lives here, not on the rows.
export function FormButtons({ editing, onCancel, onDelete }) {
  return (
    <div className="col-span-full flex items-center gap-2 pt-1">
      <button type="submit" className="inline-flex items-center gap-2 h-9 px-4 bg-accent hover:bg-accent-light text-white rounded-full text-[13px] font-medium"><Check size={14} />{editing ? 'Save' : 'Add'}</button>
      {onCancel && <button type="button" onClick={onCancel} className="h-9 px-3 text-[13px] text-slate-400 hover:text-white">Cancel</button>}
      {onDelete && <button type="button" onClick={onDelete} className="ml-auto inline-flex items-center gap-1.5 h-9 px-3 text-[13px] text-slate-400 hover:text-loss"><Trash2 size={13} />Delete</button>}
    </div>
  )
}

// An on/off switch (a checkbox underneath, so keyboard and screen readers get the real thing).
export function Toggle({ label, checked, onChange }) {
  return (
    <label className="inline-flex items-center gap-2.5 text-[13px] text-slate-400 cursor-pointer select-none">
      {label}
      <input type="checkbox" role="switch" checked={checked} onChange={e => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className="relative w-9 h-[22px] shrink-0 rounded-full bg-dark-500 transition-colors peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent-light after:absolute after:top-[3px] after:left-[3px] after:size-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-[14px]" />
    </label>
  )
}
