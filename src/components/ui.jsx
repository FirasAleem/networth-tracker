import { Fragment, useState } from 'react'
import { Plus, Check, Trash2 } from 'lucide-react'
import RiyalSymbol from './RiyalSymbol'
import Sar from './Sar'
import { fmtMoney } from '../lib/format'

// Parts of a subtitle joined with " · ", skipping empty ones. Null when nothing is left.
export function dots(parts) {
  const xs = parts.filter(Boolean)
  return xs.length ? xs.map((x, i) => <Fragment key={i}>{i ? ' · ' : ''}{x}</Fragment>) : null
}

export const isLong = text => text.length > 60 || text.includes('\n')

// A note as someone typed it: two lines, and the rest on a tap when there is more.
export function Note({ children, className = '' }) {
  const [open, setOpen] = useState(false)
  const text = String(children || '').trim()
  if (!text) return null
  const cls = `block text-left break-words ${open ? 'whitespace-pre-line' : 'line-clamp-2'} ${className}`
  return isLong(text)
    ? <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className={`${cls} hover:text-slate-300`}>{text}</button>
    : <p className={cls}>{text}</p>
}

// One line of a list: a title and one short subtitle on the left, the amount on the right, and
// optionally something always shown underneath (`below`, e.g. a usage bar). Tapping the line opens
// `children` (notes, actions, the edit form); nothing else shows until then.
export function Row({ title, subtitle, value, valueSub, below, open = false, onToggle, dim, children }) {
  const inner = (
    <>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className={`text-[15px] break-words ${dim ? 'text-slate-400' : 'text-slate-100'}`}>{title}</div>
          {subtitle && <div className="mt-0.5 text-[13px] text-slate-400 break-words">{subtitle}</div>}
        </div>
        {(value != null || valueSub) && (
          <div className="shrink-0 text-right">
            <div className={`text-[15px] font-medium ${dim ? 'text-slate-400' : 'text-white'}`}>{value}</div>
            {valueSub && <div className="mt-0.5 text-[13px] text-slate-500">{valueSub}</div>}
          </div>
        )}
      </div>
      {below}
    </>
  )
  const cls = 'block w-[calc(100%+1rem)] -mx-2 px-2 py-3 rounded-lg text-left'
  return (
    <div>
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

// The heading of every card. `color` adds the dot that ties the card to its tile on the dashboard.
export function SectionTitle({ children, color }) {
  return (
    <h3 className="flex items-center gap-2 text-sm font-medium text-slate-300 uppercase tracking-wider">
      {color && <span className="size-2 shrink-0 rounded-full" style={{ background: color }} aria-hidden />}
      {children}
    </h3>
  )
}

// Pick one of a few views. `options` is [[value, label], …]. `fill` shares a phone's width out between many.
export function Segmented({ label, options, value, onChange, fill = false }) {
  return (
    <div role="group" aria-label={label} className={`flex max-w-full p-1 rounded-xl glass overflow-x-auto scrollbar-none ${fill ? 'w-full sm:w-fit sm:gap-1' : 'w-fit gap-1'}`}>
      {options.map(([v, text]) => (
        <button key={v} type="button" onClick={() => onChange(v)} aria-pressed={value === v}
          className={`h-8 rounded-lg ${fill ? 'flex-1 sm:flex-none px-0 sm:px-3' : 'px-3.5'} text-[13px] font-medium whitespace-nowrap transition-colors ${value === v ? 'bg-dark-500 text-white' : 'text-slate-400 hover:text-white'}`}>
          {text}
        </button>
      ))}
    </div>
  )
}

// The top of a page: one big figure and up to three smaller ones ({ label, value, sub, tone, title };
// a `value` that isn't a number is shown as it is). `heading` goes above the figure, children below.
export function Hero({ heading, label, value, stats = [], tint = '', children }) {
  return (
    <div className={`glass ${tint} rounded-2xl p-5 sm:p-6`}>
      {heading}
      {label && <p className="text-xs font-semibold text-slate-400 uppercase tracking-widest">{label}</p>}
      <div className="mt-2 flex items-center gap-3 text-[clamp(1.75rem,9vw,2.25rem)] sm:text-5xl font-bold tracking-tight text-white tabular-nums">
        {value < 0 && '−'}<RiyalSymbol size={28} className="text-slate-500" />{fmtMoney(Math.abs(value))}
      </div>
      {stats.length > 0 && (
        <dl className="mt-6 grid sm:grid-cols-3 sm:gap-4 divide-y divide-white/[0.08] sm:divide-y-0 border-t border-white/[0.08] sm:border-0">
          {stats.map(s => (
            <div key={s.label} title={s.title} className="flex sm:block items-baseline justify-between gap-3 py-3 sm:py-0">
              <dt className="text-[13px] text-slate-400">{s.label}</dt>
              <dd className="sm:mt-1 text-right sm:text-left">
                <span className={`text-base sm:text-lg font-semibold ${s.tone || 'text-white'}`}>{typeof s.value === 'number' ? <Sar value={s.value} size={13} sign={s.sign} /> : s.value}</span>
                {s.sub && <span className="block mt-0.5 text-[13px] text-slate-400">{s.sub}</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {children}
    </div>
  )
}
