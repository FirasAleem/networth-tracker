import { Fragment, useState } from 'react'
import RiyalSymbol from './RiyalSymbol'
import { ChevronRight } from 'lucide-react'
import { fmtDate } from '../lib/dates'

function MoneyText({value, size=11}) {
  return String(value || '').split('⃁').map((part,i)=><Fragment key={i}>{i>0 && <RiyalSymbol size={size} />}{part}</Fragment>)
}

function Fold({title, children}) {
  return <details className="group border-t border-dark-600">
    <summary className="flex cursor-pointer items-center justify-between gap-3 py-3.5 min-h-11 text-[15px] font-medium text-slate-100 focus-visible:outline-accent-light">
      {title}<ChevronRight size={15} className="shrink-0 text-slate-400 group-open:rotate-90" aria-hidden="true"/>
    </summary>
    <div className="pb-4">{children}</div>
  </details>
}

const tone = 'text-[13px] text-slate-400 leading-relaxed'
export default function TripEvidence({review, asOf}) {
  const [query, setQuery] = useState('')
  if (!review) return null
  const rows = (review.records || []).filter(r => !query.trim() || [r.title,r.date,r.allocation,r.source,r.detail].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  return <section aria-label="Reviewed Trip Evidence" className="glass rounded-2xl">
    <details className="group/review">
      <summary className="flex items-center gap-2.5 min-h-12 w-full px-5 sm:px-6 py-4 rounded-2xl cursor-pointer text-left list-none [&::-webkit-details-marker]:hidden focus-visible:outline-accent-light">
        <span className="text-sm font-medium text-slate-300 uppercase tracking-wider">Reviewed Trip Evidence</span>
        <ChevronRight size={16} className="shrink-0 text-slate-500 transition-transform group-open/review:rotate-90 motion-reduce:transition-none" aria-hidden="true"/>
      </summary>
      <div className="px-5 sm:px-6 pb-5 sm:pb-6">
        <p className="mb-1 text-xs text-slate-400">As of {fmtDate(asOf)} · Whole trip</p>
        <p className="mt-1 mb-4 text-sm text-slate-300 leading-relaxed">{review.scope}</p>
    <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2 pb-4">
      {review.figures.map(f => <div key={f.label} className="rounded-xl bg-dark-700/70 px-3 py-3 min-w-0">
        <p className="text-xs font-medium text-slate-400">{f.label}</p>
        <p className="mt-1 text-lg text-slate-100 font-semibold tabular-nums"><MoneyText value={f.amount} size={14}/></p>
        <p className={'mt-1 '+tone}><MoneyText value={f.note}/></p>
      </div>)}
    </div>
    {review.sections.map(s => <Fold key={s.title} title={s.title}><dl className="space-y-3">
      {s.entries.map(([label, text]) => <div key={label}>
        <dt className="font-medium text-sm text-slate-200">{label}</dt><dd className={'mt-0.5 '+tone}><MoneyText value={text}/></dd>
      </div>)}</dl>
    </Fold>)}
    {review.records?.length > 0 && <Fold title={'Item Evidence ('+review.records.length+')'}>
      <label className="block text-sm text-slate-300">Find an item or beneficiary
        <input className="block mt-2 mb-3 w-full rounded-xl bg-dark-700 border border-dark-500 px-3 py-2 text-slate-100" type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <p className={tone} aria-live="polite">{rows.length} matching items, newest first</p>
      <ol className="divide-y divide-dark-600">{rows.map(r=><li key={r.id} className="py-3 space-y-1">
        <div className="flex gap-2 justify-between items-baseline"><span className="text-slate-100 text-sm font-medium">{r.title}</span><span className="shrink-0 text-sm tabular-nums"><MoneyText value={r.amount}/></span></div>
        <p className="text-sm text-slate-300">{r.date && fmtDate(r.date)+' · '}<MoneyText value={r.allocation}/></p>
        <p className={tone}><MoneyText value={r.detail}/></p>{r.source && <p className={tone}>Evidence: {r.source}</p>}
      </li>)}</ol>
    </Fold>}
      </div>
    </details>
  </section>
}
