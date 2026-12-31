import { useState, useEffect, useMemo, useCallback } from 'react'
import { ArrowLeft, ChevronDown, ChevronRight, Search, RotateCcw, Plane, X, AlertCircle, MapPin, ExternalLink, Route } from 'lucide-react'
import RiyalSymbol from './RiyalSymbol'
import Sar from './Sar'
import TripEvidence from './TripEvidence'
import { archiveTripView } from '../lib/tripArchivePresentation'
import { historicalRoute } from '../lib/tripArchiveRoute'
import { newestFirst } from '../lib/tripOrder'
import { withTripMetadata, uniqueTripContext, fundingHeadline } from '../lib/tripMetadata'
import { mapHref, placeLabel } from '../lib/tripPlaces'
import { groupItems, itemDay, payerOf, peopleIn, matchesPerson } from '../lib/tripGroups'
import Section from './Section'
import { Hero, SectionTitle, Segmented, dots } from './ui'
import { fmtMoney, fmtCur, downloadCsv } from '../lib/format'
import { fmtDate, toLocalDate } from '../lib/dates'
import { tripYear, tripsByYear } from '../lib/tripYears'
import { send } from '../lib/api'
import { useEditing } from '../lib/edit'

// Base categories; any others already used in the data are offered too (see `categories` below).
const CATEGORIES = [
  'Flights', 'Rail & ground transport', 'Accommodation', 'Activities', 'Food & dining', 'Groceries',
  'Shopping & gifts', 'Health', 'Fees & admin', 'Subscriptions', 'Other'
]
const COLORS = {
  Flights: '#FF9F0A', 'Rail & ground transport': '#32ADE6', Accommodation: '#BF5AF2', Activities: '#FF375F',
  'Food & dining': '#30D158', Groceries: '#00C7BE', 'Shopping & gifts': '#FFD60A', Health: '#FF6961',
  'Fees & admin': '#AC8E68', Subscriptions: '#5E5CE6', Other: '#8E8E93', 'Not itemised': '#48484A',
  'Paid from other money': '#48484A', 'Rounding vs group balances': '#48484A'
}
const EXTRA = ['#f59e0b', '#38bdf8', '#fb7185', '#c084fc', '#facc15', '#2dd4bf']
const color = c => COLORS[c] || EXTRA[[...String(c)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 0) % EXTRA.length]
const pctText = p => (p > 0 && p < 0.5 ? '<1%' : `${Math.round(p)}%`)
const INPUT = 'px-3 py-2 bg-dark-600 border border-dark-500 rounded-xl text-white text-sm placeholder:text-slate-400 focus:border-accent-light'

const range = t => {
  if (!t.start_date) return ''
  const sameYear = t.start_date.slice(0, 4) === (t.end_date || t.start_date).slice(0, 4)
  return t.end_date && t.end_date !== t.start_date
    ? `${fmtDate(t.start_date, !sameYear)} to ${fmtDate(t.end_date)}`
    : fmtDate(t.start_date)
}

// SAR a row contributes to its category (mirrors server/trips.js itemSar), or what it is worth as evidence.
const sarOf = (it, fx) => (it.kind === 'shared' ? (it.share || 0) * (fx[it.currency] ?? 1) : (it.share ?? it.gross ?? 0))
const counts = it => it.kind === 'shared' || ((it.kind === 'funding' || it.kind === 'card') && it.counts)

const isLoose = name => name === 'Not itemised' || name === 'Paid from other money'
const isAdjustment = c => isLoose(c.name) || c.name === 'Rounding vs group balances' || c.amount < 0
const looseLabel = v => (v < 0 ? 'Paid from Other Money' : 'Not Itemised')
const looseHint = v => v < 0
  ? 'The items add up to more than the money you put in, so other money paid for this part. It is not in the total.'
  : 'Money you put in that no item explains yet.'
// Shown on a phone in one line: what happened when.
const dayHeading = d => d ? `${toLocalDate(d).toLocaleDateString('en-GB', { weekday: 'short' })} ${fmtDate(d, false)}` : 'No Date'
const ORDERS = [['newest', 'Newest First'], ['oldest', 'Oldest First'], ['amount', 'Largest First']]

function CategoryBar({ categories, height = 'h-2' }) {
  const parts = categories.filter(c => !isAdjustment(c) && c.amount > 0)
  const sum = parts.reduce((s, c) => s + c.amount, 0) || 1
  return (
    <div className={`flex ${height} rounded-full overflow-hidden bg-dark-600 gap-px`} aria-hidden="true">
      {parts.map(c => (
        <div
          key={c.name}
          style={{ width: `${(c.amount / sum) * 100}%`, backgroundColor: color(c.name) }}
          title={`${c.name}: ${fmtMoney(c.amount)}`}
        />
      ))}
    </div>
  )
}

function ErrorBanner({ message, onDismiss }) {
  if (!message) return null
  return (
    <div role="alert" className="flex items-start gap-3 px-4 py-3 rounded-xl bg-loss/15 border border-loss/30 text-sm text-slate-100">
      <AlertCircle size={18} className="text-loss shrink-0 mt-0.5" aria-hidden="true" />
      <p className="flex-1">{message}</p>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss error"
        className="p-1 -mr-1 text-slate-300 hover:text-white rounded-lg"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  )
}

// The open trip and the year live in the URL (App's route), so back and refresh keep them.
// What you owe the others on a trip; below zero they owe you.
const owedTone = v => v > 0.004 ? 'text-loss' : v < -0.004 ? 'text-gain' : 'text-slate-400'

export default function Trips({ onUpdate, tripId: openId, year: wantedYear, onGo }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  const load = useCallback(() => fetch('/api/trips').then(r => r.json()).then(setData).catch(() => setError('Unable to load trips.')), [])
  useEffect(() => { load() }, [load])

  async function update(id, patch) {
    setError(null)
    const err = await send('PUT', `/api/trip-items/${encodeURIComponent(id)}`, patch)
    if (err) return setError(err)
    await load()
    onUpdate?.()
  }
  async function reset(id) {
    setError(null)
    const err = await send('POST', `/api/trip-items/${encodeURIComponent(id)}/reset`)
    if (err) return setError(err)
    await load()
    onUpdate?.()
  }

  if (!data) return <div className="glass rounded-2xl p-6 text-sm text-slate-400">Loading trips…</div>
  const routing = historicalRoute(data.trips, data.archive, wantedYear, openId)
  if (routing.selected) {
    const history = archiveTripView(routing.selected, data.archive.asOf)
    if (!history) return <div className="space-y-5">
      <Segmented label="Year" options={routing.years.map(y=>[y,y])} value={routing.year} onChange={y=>onGo({year:y,trip:null})}/>
      <div className="glass rounded-2xl p-6 text-sm text-slate-400">The historical cost breakdown is unavailable.</div>
    </div>
    return <TripViews key={'archive/'+routing.year} data={history} years={routing.years} wantedYear={routing.year} openId={openId} onGo={onGo} error={error} clearError={()=>setError(null)}/>
  }
  return <TripViews data={data} years={routing.years} wantedYear={wantedYear} openId={openId} onGo={onGo} error={error} clearError={()=>setError(null)} update={update} reset={reset}/>
}

// Both accounting and audited historic years use this exact overview and detail.
function TripViews({data, years, wantedYear, openId, onGo, error, clearError, update, reset}) {
  if (data.trips.length === 0) {
    return (
      <div className="glass rounded-2xl p-8 text-center text-slate-400">
        <Plane className="mx-auto mb-3 text-slate-500" aria-hidden="true" />
        No trips yet. Trips are imported with their funding, shared expenses, and card transactions.
      </div>
    )
  }

  const alias = data.aliases?.[openId]
  const trip = data.trips.find(t => t.id === (alias?.trip || openId))
  const categories = [...new Set([...CATEGORIES, ...data.items.map(i => i.category).filter(c => c && c !== 'Funding')])]
  if (trip) {
    return (
      <TripDetail
        key={openId || trip.id}
        initialLeg={alias?.leg}
        trip={trip}
        data={data}
        categories={categories}
        error={error}
        clearError={clearError}
        onBack={() => onGo({ trip: null, year: tripYear(trip) })}
        update={update}
        reset={reset}
        onGo={onGo}
      />
    )
  }

  const { year, shown } = tripsByYear(data.trips, wantedYear)
  const historical = data.archiveHistory
  const included = historical ? shown.filter(t=>t.history.inYearTotal) : shown
  const total = included.reduce((s, t) => s + t.total, 0)
  const sumOf = k => included.reduce((s, t) => s + t[k], 0)
  const historicSum = k => included.reduce((s,t)=>s+t.history[k],0)

  // Roll up positive spending categories for a calm, legible legend (top 6 + Other).
  const spendMap = new Map()
  // Where someone else paid for part of a trip, each of its categories counts by the part that was yours.
  for (const t of included) {
    const parts = t.categories.filter(c => !isAdjustment(c) && c.amount > 0)
    const yours = historical ? 1 : Math.min(1, Math.max(0, t.total / (parts.reduce((s, c) => s + c.amount, 0) || 1)))
    for (const c of parts) spendMap.set(c.name, (spendMap.get(c.name) || 0) + c.amount * yours)
  }
  const spendCats = [...spendMap.entries()]
    .map(([name, amount]) => ({ name, amount }))
    .sort((a, b) => b.amount - a.amount)
  const spendTotal = spendCats.reduce((s, c) => s + c.amount, 0) || 1
  const legendCats = spendCats.length <= 7
    ? spendCats
    : [
        ...spendCats.slice(0, 6),
        { name: `${spendCats.length - 6} more`, amount: spendCats.slice(6).reduce((s, c) => s + c.amount, 0), isRollup: true }
      ]

  return (
    <div className="space-y-5 sm:space-y-6">
      <ErrorBanner message={error} onDismiss={clearError} />

      {years.length > 0 && <Segmented label="Year" options={years.map(y => [y, y])} value={year} onChange={y => onGo({ year: y })} />}

      <Hero label={dots(['Trip Costs', year])} value={total} stats={historical ? [
        { label: 'Gross Recorded Costs', value: historicSum('gross') },
        { label: 'Refunds & Repayments', value: historicSum('returns'), tone: 'text-gain' },
        { label: 'Compensation Received', value: historicSum('compensation'), tone: 'text-gain' }
      ] : [
        { label: 'Money Put In', value: sumOf('funded') },
        { label: 'Still Owed', value: sumOf('owed'), tone: sumOf('owed') > 0 ? 'text-loss' : 'text-white' },
        { label: 'Paid for Friends', value: sumOf('paidIn') }
      ]}>
        <p className="mt-4 text-[13px] text-slate-400">{historical ? 'Recorded expenses and your allocated share, after refunds and payouts. The bars show costs before money came back.' : 'What you put in, plus what you still owe the groups. The category shares are estimates.'}</p>
        <div className="mt-5"><CategoryBar categories={spendCats} height="h-2.5" /></div>
        <div className="mt-3.5 flex flex-wrap gap-x-5 gap-y-2">
          {legendCats.map(c => (
            <span key={c.name} className="inline-flex items-center gap-2 text-[13px] text-slate-300">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: c.isRollup ? '#64748b' : color(c.name) }} aria-hidden="true" />
              <span>{c.name}</span>
              <span className="text-slate-400 tabular-nums">{pctText((c.amount / spendTotal) * 100)}</span>
            </span>
          ))}
        </div>
      </Hero>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
        {shown.map(t => (
          <button
            type="button"
            key={t.id}
            onClick={() => onGo({ trip: t.id })}
            className="flex flex-col h-full text-left glass glass-hover rounded-2xl p-5 sm:p-6 transition-colors"
          >
            <div className="flex items-start justify-between gap-3 w-full">
              <div className="min-w-0">
                <h3 className="text-lg font-semibold text-white">{t.name}</h3>
                <p className="mt-0.5 text-[13px] text-slate-400 leading-snug">{dots([range(t), t.places])}</p>
              </div>
              <ChevronRight size={18} className="shrink-0 text-slate-400 mt-1" aria-hidden="true" />
            </div>

            <p className="mt-4 text-2xl sm:text-[26px] font-semibold text-white tabular-nums">
              <Sar value={t.total} size={16} />
            </p>

            {historical && <p className="mt-1 text-[13px] text-slate-400">{t.history.nativeNet}</p>}
            <div className="mt-3 w-full"><CategoryBar categories={t.categories} height="h-2" /></div>

            <dl className="mt-4 pt-3.5 border-t border-dark-600 grid grid-cols-2 gap-4 w-full">
              <div>
                <dt className="text-xs text-slate-400">{historical ? 'Gross Costs' : 'Money Put In'}</dt>
                <dd className="mt-0.5 text-sm font-medium text-slate-100"><Sar value={t.funded} size={10} /></dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">{historical ? 'Recovered' : t.owed < -0.004 ? 'Owed to You' : 'Still Owed'}</dt>
                <dd className={`mt-0.5 text-sm font-medium ${historical ? 'text-gain' : owedTone(t.owed)}`}>
                  {historical ? (t.history.returns+t.history.compensation>0 ? <Sar value={t.history.returns+t.history.compensation} size={10}/> : 'None identified') : Math.abs(t.owed) > 0.004 ? <Sar value={Math.abs(t.owed)} size={10} /> : 'Settled'}
                </dd>
              </div>
            </dl>

            {historical && !t.history.inYearTotal && <p className="pt-2 text-[13px] text-slate-400">Included in the season total, not added twice</p>}
            {t.legs.length > 0 && (
              <p className="mt-auto pt-3 text-[13px] text-slate-400 w-full">
                {[...t.legs].sort(newestFirst).map(l => l.name).join(' · ')}
              </p>
            )}
          </button>
        ))}
      </div>
    </div>
  )
}

function TripDetail({ initialLeg, trip, data, categories, error, clearError, onBack, update, reset, onGo }) {
  const { fx } = data
  const [leg, setLeg] = useState(initialLeg || 'all')
  const [by, setBy] = useState('category') // day | place | category
  const [open, setOpen] = useState(() => new Set())
  const [query, setQuery] = useState('')
  const [person, setPerson] = useState('all')
  const [unknownOnly, setUnknownOnly] = useState(false)
  const [order, setOrder] = useState('newest')

  const ids = useMemo(() => new Set([trip.id, ...trip.legs.map(l => l.id)]), [trip])
  const legName = useMemo(() => Object.fromEntries([[trip.id, 'Whole trip'], ...trip.legs.map(l => [l.id, l.name])]), [trip])
  const labels = data.review?.trips?.[trip.id]?.labels
  const metadata = data.rowMetadata?.rows
  // Display metadata is private and source-guarded; original accounting fields survive untouched.
  const displayItems = useMemo(() => data.items.map(i=>withTripMetadata(i,metadata?.[i.id],labels?.[i.id])), [data.items, labels, metadata])
  const items = displayItems.filter(i => ids.has(i.trip_id)).sort(newestFirst)
  const inLeg = i => leg === 'all' || i.trip_id === leg
  const byId = useMemo(() => Object.fromEntries(displayItems.map(i => [i.id, i])), [displayItems])
  const view = leg === 'all' ? trip : trip.legs.find(l => l.id === leg)
  const historic = !!trip.history
  const history = view.history

  const funding = items.filter(i => i.kind === 'funding' && inLeg(i))
  const fundingTotal = funding.reduce((s, f) => s + (f.gross || 0), 0)
  const transfers = items.filter(i => i.kind === 'transfer')
  const amountOf = i => counts(i) ? sarOf(i, fx) : 0
  // Everything that happened on the trip: card payments, group costs and what was paid straight from an account (not money that came back).
  const costs = items.filter(i => inLeg(i) && (!historic || i.counts) && (i.kind === 'card' || i.kind === 'shared' || (i.kind === 'funding' && i.counts && i.gross > 0)))
  const unknown = i => i.tripMetadata?.confidence === 'unresolved'
  const unknownCount = costs.filter(unknown).length
  const people = peopleIn(costs)
  const q = query.trim().toLowerCase()
  const filtered = Boolean(q) || person !== 'all' || unknownOnly
  const shown = costs.filter(i =>
    matchesPerson(i, person) && (!unknownOnly || unknown(i)) &&
    (!q || [i.title, i.displayTitle, i.note, i.category, i.group_name, i.tripMetadata?.location, i.tripMetadata?.town, i.tripMetadata?.merchant, i.tripMetadata?.detail]
      .join(' ').toLowerCase().includes(q)))
  const itemGroups = groupItems(shown, by, amountOf, order)
  const shownTotal = shown.reduce((sum, i) => sum + amountOf(i), 0)
  const groups = data.groups.filter(g => (leg === 'all' ? ids.has(g.trip_id) : g.trip_id === leg))
  const outside = leg === 'all' ? data.rowMetadata?.outside?.[trip.id] || [] : []

  const spendingCats = view.categories.filter(c => !isAdjustment(c) && c.amount > 0)
  // Zero-contribution card records are still records. Do not hide them when
  // Category is the default, or add their gross amounts to the economic costs.
  const groupedIds = new Set(view.categories.flatMap(c => c.items || []))
  const notInCategoryTotals = costs.filter(it => !groupedIds.has(it.id))
  const adjustmentCats = view.categories.filter(c => isAdjustment(c) || c.amount <= 0)
  const spendingSubtotal = spendingCats.reduce((s, c) => s + c.amount, 0) || 1

  const toggle = name => setOpen(s => { const n = new Set(s); n.has(name) ? n.delete(name) : n.add(name); return n })
  const clearFilters = () => { setQuery(''); setPerson('all'); setUnknownOnly(false) }
  const row = it => <ItemRow key={it.id} it={it} by={by} fx={fx} categories={categories} byId={byId} legName={trip.legs.length ? legName : null} update={update} reset={reset} />
  // The money rows have their date in the line, whichever way the items are grouped.
  const moneyRow = it => <ItemRow key={it.id} it={it} by="money" fx={fx} categories={categories} byId={byId} legName={trip.legs.length ? legName : null} update={update} reset={reset} />

  function exportCsv() {
    downloadCsv(`${trip.id}-items.csv`, items.map(i => ({
      id: i.id, trip: legName[i.trip_id], kind: i.kind, category: i.category, original_category: i.original_category ?? i.category, title: i.title, date: i.date, posted_date: i.posted_date,
      currency: i.currency, group: i.group_name, group_bill: i.gross, your_share: i.kind === 'shared' ? i.share : i.share ?? '',
      you_paid: i.paid, sar_counted: counts(i) ? sarOf(i, fx).toFixed(2) : 0, counts: counts(i) ? 'yes' : 'no',
      link: i.link, confidence: i.confidence, source: i.source, note: i.note, edited: i.edited_at || '',
      display_title: i.displayTitle || i.title, merchant: i.tripMetadata?.merchant || '', location: i.tripMetadata?.location || '',
      happened_on: i.tripMetadata?.day || i.date || '', town: i.tripMetadata?.town || '', place: placeLabel(i.tripMetadata)?.text || '',
      map: mapHref(i.tripMetadata) || '', paid_by: i.kind === 'transfer' ? '' : payerOf(i), bought_for: i.tripMetadata?.for || '',
      review_confidence: i.tripMetadata?.confidence || '', review_note: i.tripMetadata?.detail || '',
      review_sources: i.tripMetadata?.sources?.join(' | ') || '',
      ...(historic ? { canonical_id:i.archiveId, native:i.archiveNative, accounting_status:i.archiveStatus, reference_basis:i.archiveBasis, audit_role:i.archiveRole } : {})
    })))
  }
  function exportJson() {
    const blob = new Blob([JSON.stringify({ trip, fx, groups: data.groups.filter(g => ids.has(g.trip_id)), items }, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${trip.id}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const hasReconciliation = historic || trip.paidIn > 0 || Math.abs(trip.unallocated) >= 0.005 || Boolean(trip.date_note)
  const headline = historic ? {
    label:trip.history.costBasis==='allocated'?'Your Allocated Cost':'Paid After Money Back',
    stats:[
      {label:'Gross Costs',value:trip.history.gross},
      {label:trip.history.costBasis==='allocated'?'Additional Refunds & Repayments':'Refunds & Repayments',value:trip.history.returns || 'None identified',tone:trip.history.returns?'text-gain':'text-slate-400'},
      {label:'Compensation Received',value:trip.history.compensation || 'None identified',tone:trip.history.compensation?'text-gain':'text-slate-400'},
    ],
    beneficiaries:trip.history.beneficiaries,
  } : fundingHeadline(data.rowMetadata?.headlines?.[trip.id],trip,data.items)

  return (
    <div className="space-y-5 sm:space-y-6">
      <ErrorBanner message={error} onDismiss={clearError} />

      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 glass glass-hover rounded-xl text-sm text-slate-200 hover:text-white transition-colors"
      >
        <ArrowLeft size={16} aria-hidden="true" /> All trips
      </button>

      <Hero
        label={headline?.label || 'Trip Total'}
        value={trip.total}
        heading={<div className="mb-4">
          <h2 className="text-2xl sm:text-3xl font-bold text-white">{trip.name}</h2>
          <p className="mt-1 text-[13px] sm:text-sm text-slate-400">{dots([range(trip), trip.places])}</p>
        </div>}
        stats={headline?.stats || [
          { label: 'Money Put In', value: trip.funded },
          { label: trip.owed < -0.004 ? 'Owed to You' : 'Still Owed', value: Math.abs(trip.owed) > 0.004 ? Math.abs(trip.owed) : 'Settled', tone: owedTone(trip.owed) },
          trip.share > 0 ? { label: 'Your Share of Group Costs', value: trip.share } : { label: 'Itemised', value: trip.named }
        ]}
      >
        {historic && <div className="mt-4 text-[13px] text-slate-300"><p>{trip.history.nativeNet}</p>{trip.history.coverage && <p className="mt-1 text-slate-400">{trip.history.coverage}</p>}</div>}
        {headline && <div aria-label="Who It Was For" className="mt-4 pt-4 border-t border-white/[0.08] space-y-3">
          <div>
            <h3 className="text-xs font-medium text-slate-400 uppercase tracking-wider">{historic ? 'Who It Was For · Gross Costs' : 'Who It Was For'}</h3>
            <dl className="mt-2 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {headline.beneficiaries.map(b=><div key={b.label} className="rounded-xl bg-dark-700/70 px-3 py-2.5 min-w-0">
                <dt className="text-xs text-slate-400">{b.label}</dt>
                <dd className="font-medium text-sm mt-1 text-slate-100"><Sar value={b.value} size={10}/></dd>
              </div>)}
            </dl>
          </div>
        </div>}
        {(hasReconciliation || headline) && (
          <details className="mt-5 pt-4 border-t border-dark-600 group">
            <summary className="list-none cursor-pointer inline-flex items-center gap-1.5 text-[13px] text-slate-400 hover:text-slate-200 py-2 -my-1 select-none">
              <ChevronRight size={15} className="transition-transform group-open:rotate-90" aria-hidden="true" />
              <span>How this adds up</span>
            </summary>
            <div className="mt-3 space-y-3">
              {historic ? <>
                <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[13px]">
                  {[
                    ['Gross Costs',trip.history.gross],
                    [trip.history.costBasis==='allocated'?'Additional Refunds & Repayments':'Refunds & Repayments',-trip.history.returns],
                    ['Compensation Received',-trip.history.compensation],
                    [trip.history.costBasis==='allocated'?'Your Allocated Cost':'Paid After Money Back',trip.total]
                  ].map(([label,v])=><div key={label} className="rounded-xl bg-dark-700/70 px-3 py-2.5"><dt className="text-slate-400">{label}</dt><dd className="mt-0.5 font-medium text-slate-100"><Sar value={v} size={10}/></dd></div>)}
                </dl>
                <p className="text-[13px] text-slate-400 leading-relaxed">{trip.history.scope}</p>
                <p className="text-[13px] text-slate-400 leading-relaxed">{trip.history.fxNote}</p>
                <p className="text-[13px] text-slate-400 leading-relaxed">Payments between friends are counted once. Where someone else covered part of a bill, look under funding for the split.</p>
              </> : <>
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[13px]">
                <div className="rounded-xl bg-dark-700/70 px-3 py-2.5">
                  <dt className="text-slate-400">Paid and Still Owed</dt>
                  <dd className="mt-0.5 font-medium text-white"><Sar value={trip.total} size={10} /></dd>
                </div>
                <div className="rounded-xl bg-dark-700/70 px-3 py-2.5">
                  <dt className="text-slate-400">Paid into Groups</dt>
                  <dd className="mt-0.5 font-medium text-slate-100"><Sar value={trip.paidIn} size={10} /></dd>
                </div>
                <div className="rounded-xl bg-dark-700/70 px-3 py-2.5">
                  <dt className="text-slate-400">Itemised on Its Own</dt>
                  <dd className="mt-0.5 font-medium text-slate-100"><Sar value={trip.named} size={10} /></dd>
                </div>
                <div className="rounded-xl bg-dark-700/70 px-3 py-2.5">
                  <dt className="text-slate-400">{looseLabel(trip.unallocated)}</dt>
                  <dd className="mt-0.5 font-medium text-slate-200"><Sar value={trip.unallocated} size={10} /></dd>
                </div>
              </dl>
              {Math.abs(trip.unallocated) >= 0.005 && (
                <p className="text-[13px] text-slate-400 leading-relaxed">{looseHint(trip.unallocated)}</p>
              )}
              {[trip.date_note, headline?.allocationNote, headline?.beneficiaryNote].filter(Boolean).map(t => <p key={t} className="text-[13px] text-slate-400 leading-relaxed">{t}</p>)}
              </>}
            </div>
          </details>
        )}
      </Hero>

      {/* Legs */}
      {trip.legs.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Trip legs">
          {[{ id: 'all', name: 'Whole trip', total: trip.total }, ...[...trip.legs].sort(newestFirst)].map(l => {
            const active = leg === l.id
            return (
              <button
                type="button"
                key={l.id}
                onClick={() => setLeg(l.id)}
                aria-pressed={active}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-left text-sm transition-colors ${
                  active
                    ? 'bg-dark-500 border border-white/20 text-white'
                    : 'glass glass-hover text-slate-300 hover:text-white'
                }`}
              >
                <span className="block font-medium leading-tight">{l.name}</span>
                <span className={`block mt-0.5 text-xs ${active ? 'text-slate-200' : 'text-slate-400'}`}>
                  {l.id === 'all' ? 'All costs' : <Sar value={l.total} size={9} />}
                </span>
              </button>
            )
          })}
        </div>
      )}

      {historic && leg !== 'all' && view.nativeNet && <p className="px-1 text-[13px] text-slate-400">{view.nativeNet}</p>}

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-5 sm:gap-6 items-start">
        {/* Everything that happened, cut by day, by place or by category */}
        <div className="xl:col-span-3 glass rounded-2xl p-5 sm:p-6">
          <div className="flex items-baseline justify-between gap-3 mb-3">
            <SectionTitle>Items</SectionTitle>
            <span className="text-[13px] text-slate-400">{filtered ? <>{shown.length} of {costs.length} · <Sar value={shownTotal} size={10} /></> : `${costs.length} items`}</span>
          </div>
          <Segmented fill label="Group items" options={[['day', 'By Day'], ['place', 'By Place'], ['category', 'By Category']]} value={by} onChange={v => { setBy(v); setOpen(new Set()) }} />
          <div className="mt-3 grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
            <div className="relative col-span-2 sm:flex-1 sm:min-w-[12rem]">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" aria-hidden="true" />
              <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search items and places" aria-label="Search items and places"
                className={`${INPUT} w-full min-h-[44px] sm:min-h-[38px] pl-9 pr-10`} />
              {query && (
                <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="absolute right-0 inset-y-0 w-10 grid place-items-center text-slate-400 hover:text-white rounded">
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>
            <select value={person} onChange={e => setPerson(e.target.value)} aria-label="Filter by person" className={`${INPUT} min-w-0 min-h-[44px] sm:min-h-[38px]`}>
              <option value="all">Everyone</option>
              {people.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <select value={order} onChange={e => setOrder(e.target.value)} aria-label="Sort items" className={`${INPUT} min-w-0 min-h-[44px] sm:min-h-[38px]`}>
              {ORDERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4">
            {unknownCount > 0
              ? <button type="button" onClick={() => setUnknownOnly(u => !u)} aria-pressed={unknownOnly}
                  className={`min-h-[44px] sm:min-h-[34px] text-[13px] ${unknownOnly ? 'text-white font-medium' : 'text-slate-400 hover:text-white'}`}>
                  {unknownOnly ? `Only the ${unknownCount} not identified` : `${unknownCount} not identified`}
                </button>
              : <span className="text-[13px] text-slate-400 min-h-[34px] inline-flex items-center">{historic&&trip.history.costBasis==='allocated'?'Includes mixed group bills; open a line for what is known.':'Every item is identified'}</span>}
            {filtered
              ? <button type="button" onClick={clearFilters} className="min-h-[44px] sm:min-h-[34px] text-[13px] text-accent-light hover:text-white">Show everything</button>
              : by !== 'category' && (
                <button type="button" onClick={() => setOpen(open.size ? new Set() : new Set(itemGroups.map(g => g.key)))} className="min-h-[44px] sm:min-h-[34px] text-[13px] text-accent-light hover:text-white">
                  {open.size ? 'Close all' : 'Open all'}
                </button>
              )}
          </div>

          {(filtered || by !== 'category') && (
            <div className="divide-y divide-dark-600/60">
              {itemGroups.length === 0 && <p className="py-6 text-center text-sm text-slate-400">Nothing matches.</p>}
              {itemGroups.map(g => {
                const isOpen = filtered || open.has(g.key)
                const days = g.rows.map(itemDay).filter(Boolean).sort()
                const when = days.length === 0 ? null : days[0] === days.at(-1) ? fmtDate(days[0], false) : `${fmtDate(days[0], false)} to ${fmtDate(days.at(-1), false)}`
                const Chevron = isOpen ? ChevronDown : ChevronRight
                // A day of card payments that count nowhere shows what was paid, in the grey of its rows.
                const counted = g.rows.some(counts)
                const sum = counted ? g.amount : g.rows.reduce((t, i) => t + (i.gross || 0), 0)
                return (
                  <div key={g.key} className="py-0.5">
                    <h4>
                      <button type="button" onClick={() => toggle(g.key)} disabled={filtered} aria-expanded={isOpen}
                        className="w-[calc(100%+1rem)] -mx-2 px-2 py-3 rounded-xl text-left flex items-start gap-2.5 enabled:hover:bg-white/[0.03] transition-colors">
                        <Chevron size={15} className={`shrink-0 mt-1 text-slate-400 ${filtered ? 'invisible' : ''}`} aria-hidden="true" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] font-medium text-slate-100">{by === 'day' ? dayHeading(g.key) : g.key}</span>
                          <span className="block mt-0.5 text-[13px] text-slate-400">{dots([by === 'day' ? g.towns.join(', ') : when, `${g.rows.length} ${g.rows.length === 1 ? 'item' : 'items'}`])}</span>
                        </span>
                        <span className={`shrink-0 text-[15px] font-medium tabular-nums ${counted ? 'text-white' : 'text-slate-400'}`}><Sar value={sum} size={11} /></span>
                      </button>
                    </h4>
                    {isOpen && <div className="mb-2.5 sm:ml-[25px] divide-y divide-dark-600/60 border-t border-dark-600/60">{g.rows.map(row)}</div>}
                  </div>
                )
              })}
            </div>
          )}

          {!filtered && by === 'category' && <>
          <div className="divide-y divide-dark-600/60">
            {spendingCats.map(c => {
              const rows = c.items.map(id => byId[id]).filter(Boolean)
              const isOpen = open.has(c.name)
              const pct = (c.amount / spendingSubtotal) * 100
              return (
                <div key={c.name} className="py-0.5">
                  <button
                    type="button"
                    onClick={() => rows.length && toggle(c.name)}
                    aria-expanded={rows.length ? isOpen : undefined}
                    className="w-[calc(100%+1rem)] -mx-2 px-2 py-3 rounded-xl text-left hover:bg-white/[0.03] transition-colors"
                  >
                    <div className="flex items-center gap-2.5">
                      {rows.length > 0
                        ? (isOpen
                            ? <ChevronDown size={15} className="shrink-0 text-slate-400" aria-hidden="true" />
                            : <ChevronRight size={15} className="shrink-0 text-slate-400" aria-hidden="true" />)
                        : <span className="w-[15px] shrink-0" />}
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color(c.name) }} aria-hidden="true" />
                      <span className="min-w-0 text-[15px] text-slate-100">{c.name}</span>
                      {rows.length > 0 && <span className="hidden sm:inline text-[13px] text-slate-400">{rows.length}</span>}
                      <span className="ml-auto shrink-0 text-[15px] font-medium text-white tabular-nums"><Sar value={c.amount} size={11} /></span>
                    </div>
                    <div className="mt-1 ml-[25px] flex items-center gap-2.5">
                      <div className="flex-1 h-1.5 rounded-full bg-dark-600/80 overflow-hidden" aria-hidden="true">
                        <div className="h-full rounded-full" style={{ width: `${Math.max(1, Math.min(100, pct))}%`, backgroundColor: color(c.name) }} />
                      </div>
                      <span className="w-9 shrink-0 text-right text-[13px] text-slate-400 tabular-nums">{pctText(pct)}</span>
                    </div>
                  </button>
                  {isOpen && (
                    <div className="mt-1 mb-2.5 ml-2 sm:ml-7 pl-3 border-l border-dark-600 divide-y divide-dark-600/60">
                      {groupItems(rows, 'all', amountOf, order)[0].rows.map(row)}
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {adjustmentCats.length > 0 && (
            <div className="mt-4 pt-4 border-t border-dark-600">
              <p className="text-[13px] text-slate-400 mb-1">Everything else</p>
              <div className="divide-y divide-dark-600/50">
                {adjustmentCats.map(c => {
                  const rows = c.items.map(id => byId[id]).filter(Boolean)
                  const isOpen = open.has(c.name)
                  const rowBody = (
                    <div className="flex items-center gap-2.5">
                      {rows.length > 0
                        ? (isOpen
                            ? <ChevronDown size={15} className="shrink-0 text-slate-400" aria-hidden="true" />
                            : <ChevronRight size={15} className="shrink-0 text-slate-400" aria-hidden="true" />)
                        : <span className="w-[15px] shrink-0" />}
                      <span className="min-w-0 text-sm text-slate-300">{c.name}</span>
                      <span className="ml-auto shrink-0 text-sm font-medium text-slate-200 tabular-nums"><Sar value={c.amount} size={10} /></span>
                    </div>
                  )
                  return (
                    <div key={c.name}>
                      {rows.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => toggle(c.name)}
                          aria-expanded={isOpen}
                          className="w-[calc(100%+1rem)] -mx-2 px-2 py-2.5 rounded-xl text-left hover:bg-white/[0.03] transition-colors"
                        >
                          {rowBody}
                        </button>
                      ) : (
                        <div className="py-2.5">
                          {rowBody}
                          {isLoose(c.name) && (
                            <p className="mt-1 ml-[25px] text-xs text-slate-400 leading-relaxed">{looseHint(c.amount)}</p>
                          )}
                        </div>
                      )}
                      {isOpen && (
                        <div className="mt-1 mb-2 ml-2 sm:ml-7 pl-3 border-l border-dark-600 divide-y divide-dark-600/60">
                          {groupItems(rows, 'all', amountOf, order)[0].rows.map(row)}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
          {notInCategoryTotals.length > 0 && (
            <details className={"mt-4 border-t border-dark-600 pt-3"}>
              <summary className={"cursor-pointer min-h-[44px] py-3 text-sm text-slate-300"}>Other payment records ({notInCategoryTotals.length})</summary>
              <p className={"pb-2 text-[13px] text-slate-400"}>These records do not add to the category totals above.</p>
              <div className={"divide-y divide-dark-600/60"}>{groupItems(notInCategoryTotals, 'all', amountOf, order)[0].rows.map(row)}</div>
            </details>
          )}
          </>}
        </div>

        {/* Side column: Shared groups + Funding (collapsible Sections matching Debts.jsx) */}
        <div className="xl:col-span-2 space-y-5 sm:space-y-6">
          {historic ? <HistoricMoneySections history={history} whole={trip.history} moneyRow={moneyRow} onGo={onGo} year={tripYear(trip)} /> : <>
          {groups.length > 0 && (
            <Section
              id="trip_groups"
              title="Group Costs"
              summary={view.owed > 0 ? <Sar value={view.owed} size={11} /> : null}
              defaultOpen
            >
              <div className="divide-y divide-dark-600 -my-1">
                {groups.map(g => (
                  <div key={g.id} className="py-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[15px] text-slate-100">{g.name}</span>
                      <span className={`text-[15px] font-medium tabular-nums shrink-0 ${g.net_due > 0.004 ? 'text-loss' : g.net_due < -0.004 ? 'text-gain' : 'text-slate-400'}`}>
                        {Math.abs(g.net_due) <= 0.004 ? 'Settled' : <>{g.net_due > 0 ? 'You owe ' : 'Owed to you '}{fmtCur(Math.abs(g.net_due), g.currency)}</>}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[13px] text-slate-400">
                      {dots([
                        `Your share ${fmtCur(g.personal_share, g.currency)}`,
                        `You paid ${fmtCur(g.user_paid, g.currency)}`,
                        trip.legs.length > 0 && legName[g.trip_id] ? uniqueTripContext(g.name,legName[g.trip_id]).slice(1).join(' · ') : null
                      ])}
                    </p>
                  </div>
                ))}
              </div>
            </Section>
          )}

          <Section
            id="trip_funding"
            title="Money Put In"
            summary={funding.length > 0 ? <Sar value={fundingTotal} size={11} /> : null}
            defaultOpen
          >
            {funding.length === 0 ? (
              <p className="text-sm text-slate-400">Paid from the whole trip’s money.</p>
            ) : (
              <div className="divide-y divide-dark-600 -my-1">
                {funding.map(f => {
                  const linkedTransfers = transfers.filter(t => t.link === f.id)
                  return (
                    <div key={f.id} className="py-1">
                      {moneyRow(f)}
                      {linkedTransfers.length > 0 && (
                        <details className="group mb-2">
                          <summary className="list-none cursor-pointer select-none inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[34px] text-[13px] text-slate-400 hover:text-slate-200">
                            <ChevronRight size={14} className="transition-transform group-open:rotate-90" aria-hidden="true" />
                            {linkedTransfers.length === 1 ? 'The transfer behind it' : `The ${linkedTransfers.length} transfers behind it`}
                          </summary>
                          <div className="ml-1.5 pl-3 border-l border-dark-500 divide-y divide-dark-600/60">{linkedTransfers.map(moneyRow)}</div>
                        </details>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </Section>
          </>}
        </div>
      </div>

      {outside.length > 0 && (
        <Section id="trip_outside" title="Paid from Daily Money" summary={<span className="text-[13px] font-normal text-slate-400">Not in the total</span>} defaultOpen={false}>
          <p className="mb-2 text-[13px] text-slate-400">Everyday card payments from these days. You keep them out of the trip, so they change no figure here.</p>
          <ul className="divide-y divide-dark-600/60">
            {outside.map(o => (
              <li key={`${o.date}${o.title}`} className="flex items-baseline justify-between gap-3 py-2.5">
                <span className="min-w-0">
                  <span className="block text-[15px] text-slate-100 break-words">{o.title}</span>
                  <span className="block mt-0.5 text-[13px] text-slate-400">{fmtDate(o.date)}</span>
                </span>
                <span className="shrink-0 text-[15px] text-slate-200 tabular-nums">{o.currency === 'SAR' ? <Sar value={o.amount} size={10} /> : fmtCur(o.amount, o.currency)}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <p className="px-1 text-[13px] text-slate-400">
        Download this trip as <button type="button" onClick={exportCsv} className="p-2 -mx-1 text-accent-light hover:text-white">CSV</button> or <button type="button" onClick={exportJson} className="p-2 -mx-1 text-accent-light hover:text-white">JSON</button>
      </p>

      <TripEvidence key={trip.id} review={data.review?.trips?.[trip.id]} asOf={data.review?.asOf} />
    </div>
  )
}

function HistoricMoneySections({history,whole,moneyRow,onGo,year}) {
  const sections = [
    ['trip_historic_returns','Refunds & Repayments',history.recoveries.filter(i=>i.archiveRole==='return'),history.returns],
    ['trip_historic_comp','Compensation Received',history.recoveries.filter(i=>i.archiveRole==='compensation'),history.compensation],
    ['trip_historic_approved','Refund Issued, Receipt Untraced',history.approved,history.pending]
  ]
  return <>
    {(history.settlements.length>0 || history.groupRefs.length>0) && <Section id="trip_groups" title="Group Costs" defaultOpen
      summary={whole.costBasis==='allocated'?<span className="text-[13px] text-slate-300">Settled, included once</span>:<Sar value={history.settlements.reduce((n,i)=>n+i.gross,0)} size={11}/>}>
      <p className="mb-2 text-[13px] text-slate-400">{whole.costBasis==='allocated'?'The costs above include your allocated shares. Group advances and their settlements are shown for context, not added or deducted again.':'Actual payments to others, already in the item total. Final group share and amount owed not established.'}</p>
      <div className="divide-y divide-dark-600 -my-1">{history.settlements.map(moneyRow)}</div>
      {history.groupRefs.length>0 && <details className="group mt-2">
        <summary className="cursor-pointer min-h-[38px] flex gap-2 items-center text-[13px] text-slate-400"><ChevronRight size={14} className="group-open:rotate-90"/>Group allocations & bills · not additional cash</summary>
        <div className="ml-2 pl-3 border-l border-dark-600 divide-y divide-dark-600/60">{history.groupRefs.map(moneyRow)}</div>
      </details>}
    </Section>}
    <Section id="trip_funding" title={whole.costBasis==='allocated'?'Cost & Funding':'Money Put In'} summary={<Sar value={history.gross} size={11}/>} defaultOpen>
      <p className="text-[13px] text-slate-400 mb-2">{whole.costBasis==='allocated'?'The cost amounts are amounts allocated to you, not proof that you paid from your own money. Your recorded funding contribution is noted separately below.':'Recorded gross outlays by account or funding tag. Not a statement of whose money ultimately paid.'}</p>
      <div className="divide-y divide-dark-600 -my-1">
        {history.funding.map(f=><details className="group py-1" key={f.label}>
          <summary className="cursor-pointer list-none flex items-baseline justify-between gap-3 py-2.5 text-[15px]">
            <span className="inline-flex min-w-0 gap-2 items-center text-slate-100"><ChevronRight size={14} className="shrink-0 text-slate-400 group-open:rotate-90"/>{f.label}</span>
            <span className="shrink-0 text-white font-medium"><Sar value={f.value} size={10}/></span>
          </summary>
          <div className="ml-2 pl-3 border-l border-dark-600 divide-y divide-dark-600/60">{f.rows.map(moneyRow)}</div>
        </details>)}
      </div>
      {whole.fundingNote && <p className="mt-3 text-[13px] text-slate-400 leading-relaxed">{whole.fundingNote}</p>}
    </Section>
    {sections.filter(([,,rows])=>rows.length).map(([id,title,rows,total])=><Section key={id} id={id} title={title}
      summary={<span className={id==='trip_historic_approved'?'text-slate-300':'text-gain'}><Sar value={total} size={11}/></span>} defaultOpen>
      {id==='trip_historic_approved' && <p className="text-[13px] text-slate-400 mb-2">Not yet deducted from the headline cost.</p>}
      <div className="divide-y divide-dark-600 -my-1">{rows.map(moneyRow)}</div>
    </Section>)}
    {history.related.length>0 && <Section id="trip_historic_related" title="Separate Related Costs" defaultOpen={false}
      summary={<span className="text-[13px] text-slate-400">Outside trip total</span>}>
      <div className="divide-y divide-dark-600 -my-1">{history.related.map(moneyRow)}</div>
    </Section>}
    {whole.relatedViews?.length>0 && <Section id="trip_historic_overlap" title="Related Trip Views" defaultOpen={false}>
      <p className="text-[13px] text-slate-400">These views share expense records; the year total counts them once.</p>
      {whole.relatedViews.map(v=><button key={v.id} type="button" onClick={()=>onGo({year,trip:v.id})} className="mt-2 block text-sm text-accent-light hover:text-white min-h-[38px]">{v.name} <ChevronRight size={14} className="inline"/></button>)}
    </Section>}
  </>
}

function EvidenceSource({value}) {
  if (!String(value).startsWith('https://')) return value
  try {
    const u=new URL(value)
    const host=u.hostname.replace(/^www\./,'')
    const home=location.hostname.split('.').slice(1).join('.') // this app's own domain is private too
    const privateHost=(home&&host.endsWith('.'+home))||/^(mail|accounts)\.google\.com$/.test(host)
    if (privateHost||u.username||u.password||/token|key|auth|email|password|signature/i.test(u.search)) return value
    return <a href={u.href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="inline-flex items-center gap-1 text-accent-light hover:text-white underline underline-offset-2" aria-label={`Open source from ${host}`}>{host}<ExternalLink size={10} aria-hidden="true"/></a>
  } catch { return value }
}

// One trip line. Tapping it shows its details, and the controls to change them when editing is on.
function ItemRow({ it, by, fx, byId, legName, categories, update, reset }) {
  const [edit, setEdit] = useState(false)
  const editMode = useEditing()
  const historic = !!it.archiveId
  const editing = editMode && !historic
  const [share, setShare] = useState(it.share ?? '')
  const [note, setNote] = useState(it.note ?? '')
  useEffect(() => { setShare(it.share ?? ''); setNote(it.note ?? '') }, [it.share, it.note])

  const sar = sarOf(it, fx)
  const linked = it.link && byId[it.link]
  const isCardCheck = it.kind === 'card'
  const isFundingToggle = it.kind === 'funding' && (it.counts || it.category !== 'Funding')
  const isCounted = counts(it)
  const meta = it.tripMetadata
  const group = it.kind === 'shared' ? it.group_name : null
  const leg = legName && legName[it.trip_id] && it.trip_id !== Object.keys(legName)[0] ? legName[it.trip_id] : null
  const day = itemDay(it)
  const payer = payerOf(it)
  const href = mapHref(meta)
  const place = by === 'money' && !href ? null : placeLabel(meta) // money that only moved has no place to tell
  const PlaceIcon = it.category === 'Flights' ? Plane : meta?.place?.kind === 'route' ? Route : MapPin

  // What stands behind the amount: who paid, and your part of a shared bill.
  const part = it.kind === 'shared'
    ? it.share ? it.gross == null || it.share === it.gross ? null : `your part of ${fmtCur(it.gross, it.currency)}` : 'nothing of it is yours'
    : it.kind === 'card' && it.counts && it.share != null ? <>your part of <Sar value={it.gross} size={9} /></> : null
  const sub = dots([
    historic ? it.archiveNative : null,
    historic && payer !== 'Not Established' ? (payer === 'You' ? 'You paid' : 'Paid by '+payer) : null,
    historic && it.archiveRole==='pending' ? 'Issued · receipt untraced' : null,
    historic && (it.archiveRole==='return'||it.archiveRole==='compensation') ? 'Received' : null,
    historic && it.archiveRole==='related' ? 'Outside trip total' : null,
    historic && it.archiveRole==='group_evidence' ? 'Reference only' : null,
    by !== 'day' && day ? fmtDate(day, by === 'money') : null,
    it.kind === 'shared' && payer !== 'You' && `${payer === 'the group' ? 'The group' : payer} paid`,
    it.kind === 'shared' && payer === 'You' && 'You paid',
    part,
    !historic && it.kind === 'card' && !it.counts && (linked?.kind === 'shared' ? 'In the group costs' : 'Not counted')
  ])
  const recorded = dots([
    it.date && it.date !== day ? `Recorded on ${fmtDate(it.date)}` : null,
    it.kind === 'card' && it.posted_date && it.posted_date !== it.date ? `Posted ${fmtDate(it.posted_date)}` : null,
    ...uniqueTripContext(group, leg), it.category
  ])

  const shareId = `share-${it.id}`
  const noteId = `note-${it.id}`
  const catId = `cat-${it.id}`

  return (
    <div className="py-0.5" data-trip-row={it.id} data-review-confidence={meta?.confidence || undefined}>
      <div className="py-2.5 -mx-2 px-2 rounded-xl hover:bg-white/[0.03]">

        <button
          type="button"
          onClick={() => setEdit(e => !e)}
          aria-expanded={edit}
          className="block w-full min-w-0 text-left py-0.5 rounded-md focus-visible:outline-accent-light"
        >
          <div className="flex items-baseline justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                <span className={`min-w-0 break-words text-[14px] sm:text-[15px] ${isCounted ? 'text-slate-100' : 'text-slate-400'}`}>
                  {it.displayTitle || it.title}
                </span>
                {meta?.confidence === 'unresolved' && <span className="shrink-0 text-[11px] px-1.5 py-0.5 rounded-md bg-dark-600 text-slate-300 whitespace-nowrap">Not Identified</span>}
                {meta?.confidence === 'inferred' && <span className="shrink-0 text-[11px] px-1.5 py-0.5 rounded-md bg-dark-600 text-slate-300 whitespace-nowrap">Likely</span>}
                {it.edited_at && (
                  <span className="shrink-0 text-[11px] px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-300">Edited</span>
                )}
              </div>
            </div>

            <div className="text-right shrink-0">
              {it.kind === 'shared' ? (
                <>
                  <p className="text-[14px] sm:text-[15px] font-medium text-slate-100 tabular-nums"><Sar value={sar} size={10} /></p>
                </>
              ) : (
                <>
                  <p className={`text-[14px] sm:text-[15px] font-medium tabular-nums ${isCounted ? 'text-slate-100' : 'text-slate-400'}`}>
                    {historic && it.gross==null ? it.archiveNative : <Sar value={it.kind === 'card' && it.counts ? sar : it.gross || 0} size={10} />}
                  </p>
                </>
              )}
            </div>
          </div>
          {sub && <p className="mt-0.5 text-[13px] text-slate-400">{sub}</p>}
        </button>
        {place && (
          <div className="flex min-w-0 text-[13px] leading-snug text-slate-400">
            {href
              ? <a href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
                  aria-label={`Open in Google Maps: ${place.text}`}
                  className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[32px] max-w-full rounded-md text-accent-light hover:text-slate-100 focus-visible:outline-accent-light">
                  <PlaceIcon size={13} aria-hidden="true" className="shrink-0" />
                  <span className="break-words min-w-0">{place.text}{place.note && <span className="text-slate-400"> · {place.note}</span>}</span>
                </a>
              : <p className="mt-0.5 break-words min-w-0">{place.text}</p>}
          </div>
        )}
      </div>

      {edit && (
        <div className="mb-2.5 p-3.5 sm:p-4 rounded-xl bg-dark-700/80 border border-dark-600 space-y-3.5 text-[13px] animate-fade-in">
          {meta?.detail && <p className="text-slate-200 leading-relaxed">{meta.detail}</p>}

          {it.note && <p className="text-slate-300 leading-relaxed break-words">{meta && <span className="text-slate-400">Your note: </span>}{it.note}</p>}
          {linked && <p className="text-slate-300 leading-relaxed">Goes with <span className="text-white font-medium">{linked.displayTitle || linked.title}</span> ({linked.group_name || linked.kind}).</p>}
          <p className="text-xs text-slate-400">{recorded}</p>
          {meta && (
            <details className="group">
              <summary className="list-none cursor-pointer select-none inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[32px] text-slate-400 hover:text-slate-200">
                <ChevronRight size={14} className="transition-transform group-open:rotate-90" aria-hidden="true" />Where this comes from
              </summary>
              <div className="mt-1 space-y-2 text-xs text-slate-400 leading-relaxed">
                <p>In the records: <span className="text-slate-200 break-words">{it.title}</span></p>
                {meta.merchant && meta.merchant !== meta.title && <p>Paid to: <span className="text-slate-200">{meta.merchant}</span></p>}
                {meta.sources?.length > 0 && <ul className="list-disc pl-4 space-y-1 break-words" aria-label="Sources">{meta.sources.map((s, i) => <li key={i}><EvidenceSource value={s} /></li>)}</ul>}
                {meta.flags?.length > 0 && <ul className="list-disc pl-4 space-y-1 break-words" aria-label="Limits">{meta.flags.map((s, i) => <li key={i}>{s}</li>)}</ul>}
                {it.original_category && <p>Originally filed under {it.original_category}.</p>}
                {meta.suggested_category && meta.suggested_category !== it.category && <p>Suggested category: {meta.suggested_category}.</p>}
                <p>{dots([it.source, it.kind === 'card' ? <span key="p">Charged <Sar value={it.gross || 0} size={9} /></span> : null])}</p>
              </div>
            </details>
          )}
          {editing && it.kind !== 'transfer' && <div className="flex flex-wrap items-end gap-3">
            {(isCardCheck || isFundingToggle) && (
              <label className="inline-flex items-center gap-2 min-h-[40px] sm:min-h-[36px] px-3 rounded-xl bg-dark-600 border border-dark-500 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!!it.counts}
                  onChange={e => update(it.id, { counts: e.target.checked })}
                  className="accent-[#0A84FF]"
                />
                Count in category
              </label>
            )}
            <div>
              <label htmlFor={catId} className="block text-xs text-slate-300 mb-1">Category</label>
              <select
                id={catId}
                value={it.category || 'Other'}
                onChange={e => update(it.id, { category: e.target.value })}
                className={`${INPUT} min-h-[40px] sm:min-h-[36px]`}
              >
                {[...new Set([...categories, it.category || 'Other', ...(it.kind === 'funding' ? ['Funding'] : [])])].map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            {it.kind === 'card' && (
              <div>
                <label htmlFor={shareId} className="block text-xs text-slate-300 mb-1">Your share, in <RiyalSymbol size={9} className="inline" /></label>
                <input
                  id={shareId}
                  type="number"
                  step="any"
                  min="0"
                  placeholder="Full amount"
                  value={share}
                  onChange={e => setShare(e.target.value)}
                  onBlur={() => String(share) !== String(it.share ?? '') && update(it.id, { share: share === '' ? null : Number(share), counts: true })}
                  className={`${INPUT} w-36 min-h-[40px] sm:min-h-[36px]`}
                />
              </div>
            )}
            <div className="flex-1 min-w-[12rem]">
              <label htmlFor={noteId} className="block text-xs text-slate-300 mb-1">Note</label>
              <input
                id={noteId}
                value={note}
                onChange={e => setNote(e.target.value)}
                onBlur={() => note !== (it.note ?? '') && update(it.id, { note })}
                className={`${INPUT} w-full min-h-[40px] sm:min-h-[36px]`}
              />
            </div>
            {it.edited_at && (
              <button
                type="button"
                onClick={() => reset(it.id)}
                className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[36px] px-3 rounded-xl bg-dark-600 text-slate-200 hover:text-white hover:bg-dark-500 transition-colors"
              >
                <RotateCcw size={13} aria-hidden="true" /> Reset
              </button>
            )}
          </div>}
          {!meta && <p className="text-xs text-slate-400">{dots([it.source, it.kind === 'card' ? <span key="p">Charged <Sar value={it.gross || 0} size={9} /></span> : null])}</p>}
        </div>
      )}
    </div>
  )
}
