import { useState } from 'react'
import { ArrowLeft, ChevronRight, Search } from 'lucide-react'
import { SectionTitle, Segmented } from './ui'
import RiyalSymbol from './RiyalSymbol'
import { fmtDate } from '../lib/dates'

const cardStyle='glass rounded-2xl px-5 sm:px-6 py-5'
const muted='text-[13px] text-slate-400 leading-relaxed'
const KINDS = { expense:'Expense', merchant_refund:'Merchant Refund', insurance:'Insurance', airline:'Airline Compensation', reimbursement:'Reimbursement', other_funding:'Other Funding', voucher:'Voucher', settlement:'Settlement', evidence:'Evidence Only' }
const asLabel = s=>s.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase())

function Amount({a}) {
  if (!a) return <span className="text-slate-400">Not established</span>
  const abs = Math.abs(a.minor)/10**a.scale
  const num = abs.toLocaleString('en-GB',{minimumFractionDigits:a.scale,maximumFractionDigits:a.scale})
  const sign = a.minor<0?'−':''
  return <span className="inline-flex items-baseline gap-1 tabular-nums whitespace-nowrap">{sign}{a.currency==='SAR'?<RiyalSymbol size={14}/>:a.currency}<span>{num}</span></span>
}
function Metrics({metrics}) {
  if(!metrics.length) return null
  return <dl className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{metrics.map(m=><div key={m.label} className="bg-dark-700/70 rounded-xl px-4 py-3 min-w-0">
    <dt className="text-[13px] text-slate-400 font-medium">{m.label}</dt>
    <dd className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-lg text-slate-100 font-semibold">{m.amounts.length?m.amounts.map((a,i)=><Amount key={i} a={a}/>):<span className="text-base text-slate-300">Not established</span>}</dd>
    <dd className={'mt-1 '+muted}>{m.note}</dd>
  </div>)}</dl>
}
function Evidence({flows,cards,onCard,current}) {
  const [query,setQuery]=useState('')
  const [type,setType]=useState('')
  const [segment,setSegment]=useState('')
  const segments=[...new Set(flows.map(f=>f.segment).filter(Boolean))].sort()
  const q = query.trim().toLowerCase()
  const types = [...new Set(flows.map(f=>f.kind))]
  const matches=flows.filter(r=>(!type||r.kind===type)&&(!segment||r.segment===segment)&&[r.title,r.date,r.segment,r.note,r.payer,r.beneficiary,...r.sources].join(' ').toLowerCase().includes(q))
    .sort((a,b)=>(b.date||'').localeCompare(a.date||'')||a.title.localeCompare(b.title))
  return <details className={cardStyle+' group'}>
    <summary className="cursor-pointer min-h-8 list-none flex items-center gap-2 focus-visible:outline-accent-light"><span className="text-sm text-slate-300 uppercase tracking-wider font-medium">Reviewed Trip Evidence</span>
      <span className="text-sm text-slate-400">({flows.length})</span><ChevronRight size={16} aria-hidden="true" className="text-slate-400 group-open:rotate-90"/></summary>
    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
      <label className="flex items-center gap-2 bg-dark-700 border border-dark-500 rounded-xl px-3 grow"><Search size={15} className="text-slate-400 shrink-0"/><input type="search" aria-label="Search evidence" placeholder="Search date, item, payer or source" className="bg-transparent text-sm py-2.5 min-w-0 w-full focus:outline-none" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <select aria-label="Filter by flow" className="px-3 py-2 text-sm rounded-xl bg-dark-700 border border-dark-500" value={type} onChange={e=>setType(e.target.value)}><option value="">All cash flows and evidence</option>{types.map(k=><option key={k} value={k}>{KINDS[k]}</option>)}</select>
      {segments.length>1&&<select aria-label="Filter by leg or event" className="px-3 py-2 text-sm rounded-xl bg-dark-700 border border-dark-500 max-w-full" value={segment} onChange={e=>setSegment(e.target.value)}><option value="">All legs and events</option>{segments.map(s=><option key={s}>{s}</option>)}</select>}
    </div>
    <p className={'mt-3 '+muted} aria-live="polite">{matches.length} matching {matches.length===1?'record':'records'}, newest first</p>
    <ul className="mt-2 divide-y divide-dark-600">{matches.map(r=><li key={r.id} className="py-3.5">
      <div className="flex justify-between items-baseline flex-wrap gap-1.5"><strong className="text-sm font-medium text-slate-100">{r.title}</strong><span className="text-sm font-medium text-slate-200"><Amount a={r.native}/></span></div>
      <p className={'mt-1 '+muted}>{[r.date?fmtDate(r.date):null,r.segment,KINDS[r.kind],asLabel(r.status),asLabel(r.confidence)].filter(Boolean).join(' · ')}</p>
      {r.posted&&<p className={muted}>Posted equivalent: <Amount a={r.posted}/></p>}
      {(r.payer||r.beneficiary)&&<p className="mt-1 text-sm text-slate-300">{[r.payer&&'Paid by '+r.payer,r.beneficiary&&'For '+r.beneficiary].filter(Boolean).join(' · ')}</p>}
      <p className={'mt-1 '+muted}>{r.note}</p><p className={'mt-1 '+muted}>Source: {r.sources.join(' · ')}</p>
      {r.sections.filter(id=>id!==current).map(id=><button key={id} className="mt-1 text-xs text-accent-light underline underline-offset-2 block text-left min-h-8" type="button" onClick={()=>onCard(id)}>Also shown in {cards.find(c=>c.id===id)?.name} · same record</button>)}
    </li>)}</ul>
  </details>
}
export default function ArchivedTrips({years,year,selected,openId,onGo,asOf}) {
  const cardKey=openId?.startsWith('review:')?openId.slice(7):null
  const card=selected.cards.find(c=>c.id===cardKey)
  if (!card) return <div className="space-y-5 sm:space-y-6">
    <Segmented label="Year" options={years.map(y=>[y,y])} value={year} onChange={y=>onGo({year:y,trip:null})}/>
    <section className={cardStyle}><SectionTitle>Trip Costs · {year}</SectionTitle><p className="mt-3 text-base sm:text-lg text-slate-100 leading-relaxed">{selected.intro}</p></section>
    <div className="grid sm:grid-cols-2 gap-3">{selected.cards.map(c=><button key={c.id} type="button" className={cardStyle+' text-left hover:bg-dark-700 focus-visible:outline-accent-light'} onClick={()=>onGo({year,trip:'review:'+c.id})}>
      <div className="flex items-center justify-between gap-2"><h3 className="text-lg font-semibold text-slate-100">{c.name}</h3><ChevronRight size={17} className="text-slate-400 shrink-0" aria-hidden="true"/></div>
      {c.when&&<p className={'mt-1 '+muted}>{c.when}</p>}<p className="mt-3 text-sm text-slate-300 leading-relaxed">{c.verdict}</p>
    </button>)}</div>
  </div>
  const flows = selected.flows.filter(f=>f.sections.includes(card.id))
  return <div className="space-y-5 sm:space-y-6">
    <button type="button" className="inline-flex gap-2 items-center min-h-10 text-sm text-slate-300 hover:text-white" onClick={()=>onGo({year,trip:null})}><ArrowLeft size={16}/> All {year} trips</button>
    <section className={cardStyle}><p className={muted}>{card.when||year}</p><h2 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-tight text-slate-100">{card.name}</h2>
      <p className="mt-3 text-base sm:text-lg leading-relaxed">{card.verdict}</p><p className={'mt-2 '+muted}>{card.scope}</p><div className="mt-5"><Metrics metrics={card.metrics}/></div></section>
    {!!card.notes.length&&<section className={cardStyle}><SectionTitle>What Happened</SectionTitle><dl className="divide-y divide-dark-600 mt-2">{card.notes.map(s=><div key={s.title} className="py-3"><dt className="text-sm font-medium text-slate-100">{s.title}</dt><dd className={'mt-1 '+muted}>{s.text}</dd></div>)}</dl></section>}
    {!!card.open.length&&<section className={cardStyle}><SectionTitle>Still Unresolved</SectionTitle><ul className="mt-3 list-disc pl-5 space-y-2 text-sm text-slate-300">{card.open.map(s=><li key={s}>{s}</li>)}</ul></section>}
    <p className={muted}>Evidence reviewed {fmtDate(asOf)}. These figures explain the trip; they do not create charges or change account balances.</p>
    <Evidence flows={flows} cards={selected.cards} current={card.id} onCard={id=>onGo({year,trip:'review:'+id})}/>
  </div>
}
