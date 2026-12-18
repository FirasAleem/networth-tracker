import { useState, useEffect, useMemo, useCallback } from 'react'
import { ArrowLeft, ChevronDown, ChevronRight, Download, Search, RotateCcw, Link2, Plane, Check, X, AlertCircle } from 'lucide-react'
import RiyalSymbol from './RiyalSymbol'
import Sar from './Sar'
import Section from './Section'
import { dots } from './ui'
import { fmtMoney, fmtCur, downloadCsv } from '../lib/format'
import { fmtDate } from '../lib/dates'
import { send } from '../lib/api'

// Base categories; any others already used in the data are offered too (see `categories` below).
const CATEGORIES = [
  'Flights', 'Rail & ground transport', 'Accommodation', 'Activities', 'Food & dining', 'Groceries',
  'Shopping & gifts', 'Health', 'Fees & admin', 'Subscriptions', 'Other'
]
const COLORS = {
  Flights: '#6366f1', 'Rail & ground transport': '#06b6d4', Accommodation: '#8b5cf6', Activities: '#ec4899',
  'Food & dining': '#22c55e', Groceries: '#14b8a6', 'Shopping & gifts': '#f97316', Health: '#e879f9',
  'Fees & admin': '#94a3b8', Subscriptions: '#a3e635', Other: '#64748b', 'Not itemised': '#475569',
  'Paid from other money': '#475569', 'Rounding vs group balances': '#475569'
}
const EXTRA = ['#f59e0b', '#38bdf8', '#fb7185', '#c084fc', '#facc15', '#2dd4bf']
const color = c => COLORS[c] || EXTRA[[...String(c)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 0) % EXTRA.length]
const pctText = p => (p > 0 && p < 0.5 ? '<1%' : `${Math.round(p)}%`)
const INPUT = 'px-3 py-2 bg-dark-600 border border-dark-500 rounded-xl text-white text-sm placeholder:text-slate-400 focus:border-accent-light'

const range = t => {
  if (!t.start_date) return ''
  const sameYear = t.start_date.slice(0, 4) === (t.end_date || t.start_date).slice(0, 4)
  return t.end_date && t.end_date !== t.start_date
    ? `${fmtDate(t.start_date, !sameYear)} - ${fmtDate(t.end_date)}`
    : fmtDate(t.start_date)
}

// SAR a row contributes to its category (mirrors server/trips.js itemSar), or what it is worth as evidence.
const sarOf = (it, fx) => (it.kind === 'shared' ? (it.share || 0) * (fx[it.currency] ?? 1) : (it.share ?? it.gross ?? 0))
const counts = it => it.kind === 'shared' || ((it.kind === 'funding' || it.kind === 'card') && it.counts)

const isLoose = name => name === 'Not itemised' || name === 'Paid from other money'
const isAdjustment = c => isLoose(c.name) || c.name === 'Rounding vs group balances' || c.amount < 0
const looseLabel = v => (v < 0 ? 'Paid from other money' : 'Not itemised')
const looseHint = v => v < 0
  ? "Itemised costs paid outside this trip's recorded funding (daily spending, Chase, or authorisations that never posted). The trip total excludes them."
  : 'Funded trip money not yet tied to a specific item. Count card charges below to break it down.'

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

// Accessible custom checkbox wrapping native input inside a generous hit region.
function CountCheckbox({ checked, onChange, label }) {
  return (
    <label className="relative flex items-center justify-center w-10 h-10 -ml-2 -my-1.5 shrink-0 cursor-pointer">
      <input
        type="checkbox"
        checked={checked}
        onChange={e => onChange(e.target.checked)}
        aria-label={label}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={`flex items-center justify-center w-5 h-5 rounded-md border transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-accent-light peer-focus-visible:outline-offset-2 ${
          checked
            ? 'bg-indigo-600 border-indigo-500 text-white'
            : 'bg-dark-800 border-slate-500 hover:border-slate-300 text-transparent'
        }`}
      >
        <Check size={13} strokeWidth={3} />
      </span>
    </label>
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

// The open trip lives in the URL (App's route), so back and refresh keep it.
export default function Trips({ onUpdate, tripId: openId, onOpenTrip: setOpenId }) {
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
  if (data.trips.length === 0) {
    return (
      <div className="glass rounded-2xl p-8 text-center text-slate-400">
        <Plane className="mx-auto mb-3 text-slate-500" aria-hidden="true" />
        No trips yet. Trips are imported with their funding, shared expenses, and card transactions.
      </div>
    )
  }

  const trip = data.trips.find(t => t.id === openId)
  const categories = [...new Set([...CATEGORIES, ...data.items.map(i => i.category).filter(c => c && c !== 'Funding')])]
  if (trip) {
    return (
      <TripDetail
        trip={trip}
        data={data}
        categories={categories}
        error={error}
        clearError={() => setError(null)}
        onBack={() => setOpenId(null)}
        update={update}
        reset={reset}
      />
    )
  }

  const total = data.trips.reduce((s, t) => s + t.total, 0)
  const sumOf = k => data.trips.reduce((s, t) => s + t[k], 0)

  // Roll up positive spending categories for a calm, legible legend (top 6 + Other).
  const spendMap = new Map()
  for (const t of data.trips) {
    for (const c of t.categories) {
      if (isAdjustment(c) || c.amount <= 0) continue
      spendMap.set(c.name, (spendMap.get(c.name) || 0) + c.amount)
    }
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

  const stats = [
    ['Funded by you', sumOf('funded'), 'text-white'],
    ['Still owed', sumOf('owed'), sumOf('owed') > 0 ? 'text-loss' : 'text-white'],
    ['Paid for friends', sumOf('paidIn'), 'text-white']
  ]

  return (
    <div className="space-y-5 sm:space-y-6">
      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      <div className="glass rounded-2xl p-6 sm:p-8">
        <p className="text-xs sm:text-sm text-slate-400 uppercase tracking-widest">Travel · personal cost</p>
        <div className="mt-2 flex items-center gap-3">
          <RiyalSymbol size={30} className="text-slate-500" />
          <span className="text-4xl sm:text-5xl font-bold tracking-tight text-white tabular-nums">{fmtMoney(total)}</span>
        </div>

        <dl className="mt-6 grid sm:grid-cols-3 sm:gap-4 divide-y divide-dark-600 sm:divide-y-0 border-t border-dark-600 sm:border-0">
          {stats.map(([label, value, tone]) => (
            <div key={label} className="flex sm:block items-baseline justify-between gap-3 py-3 sm:py-0">
              <dt className="text-[13px] sm:text-xs sm:uppercase sm:tracking-wider text-slate-400">{label}</dt>
              <dd className={`sm:mt-1 text-base sm:text-lg font-semibold ${tone}`}><Sar value={value} size={13} /></dd>
            </div>
          ))}
        </dl>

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
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
        {data.trips.map(t => (
          <button
            type="button"
            key={t.id}
            onClick={() => setOpenId(t.id)}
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

            <div className="mt-3 w-full"><CategoryBar categories={t.categories} height="h-2" /></div>

            <dl className="mt-4 pt-3.5 border-t border-dark-600 grid grid-cols-2 gap-4 w-full">
              <div>
                <dt className="text-xs text-slate-400">Funded</dt>
                <dd className="mt-0.5 text-sm font-medium text-slate-100"><Sar value={t.funded} size={10} /></dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">Still owed</dt>
                <dd className={`mt-0.5 text-sm font-medium ${t.owed > 0 ? 'text-loss' : 'text-slate-400'}`}>
                  {t.owed > 0 ? <Sar value={t.owed} size={10} /> : 'Settled'}
                </dd>
              </div>
            </dl>

            {t.legs.length > 0 && (
              <p className="mt-auto pt-3 text-[13px] text-slate-400 truncate w-full">
                {t.legs.map(l => l.name).join(' · ')}
              </p>
            )}
          </button>
        ))}
      </div>
    </div>
  )
}

function TripDetail({ trip, data, categories, error, clearError, onBack, update, reset }) {
  const { fx } = data
  const [leg, setLeg] = useState('all')
  const [open, setOpen] = useState(() => new Set())
  const [query, setQuery] = useState('')
  const [cardCat, setCardCat] = useState('all')
  const [cardFilter, setCardFilter] = useState('all') // all | counted | evidence

  const ids = useMemo(() => new Set([trip.id, ...trip.legs.map(l => l.id)]), [trip])
  const legName = useMemo(() => Object.fromEntries([[trip.id, 'Whole trip'], ...trip.legs.map(l => [l.id, l.name])]), [trip])
  const items = data.items.filter(i => ids.has(i.trip_id))
  const inLeg = i => leg === 'all' || i.trip_id === leg
  const byId = useMemo(() => Object.fromEntries(data.items.map(i => [i.id, i])), [data.items])
  const view = leg === 'all' ? trip : trip.legs.find(l => l.id === leg)

  const funding = items.filter(i => i.kind === 'funding' && inLeg(i))
  const fundingTotal = funding.reduce((s, f) => s + (f.gross || 0), 0)
  const transfers = items.filter(i => i.kind === 'transfer')
  const cards = items.filter(i => i.kind === 'card' && inLeg(i))
  const countedCards = cards.filter(c => c.counts).length
  const cardCats = [...new Set(cards.map(c => c.category || 'Other'))].sort()
  const q = query.trim().toLowerCase()
  const shownCards = cards.filter(c =>
    (cardCat === 'all' || (c.category || 'Other') === cardCat) &&
    (cardFilter === 'all' || (cardFilter === 'counted' ? c.counts : !c.counts)) &&
    (!q || `${c.title} ${c.note || ''}`.toLowerCase().includes(q)))
  const groups = data.groups.filter(g => (leg === 'all' ? ids.has(g.trip_id) : g.trip_id === leg))

  const spendingCats = view.categories.filter(c => !isAdjustment(c) && c.amount > 0)
  const adjustmentCats = view.categories.filter(c => isAdjustment(c) || c.amount <= 0)
  const spendingSubtotal = spendingCats.reduce((s, c) => s + c.amount, 0) || 1

  const toggle = name => setOpen(s => { const n = new Set(s); n.has(name) ? n.delete(name) : n.add(name); return n })

  function exportCsv() {
    downloadCsv(`${trip.id}-items.csv`, items.map(i => ({
      id: i.id, trip: legName[i.trip_id], kind: i.kind, category: i.category, title: i.title, date: i.date, posted_date: i.posted_date,
      currency: i.currency, group: i.group_name, group_bill: i.gross, your_share: i.kind === 'shared' ? i.share : i.share ?? '',
      you_paid: i.paid, sar_counted: counts(i) ? sarOf(i, fx).toFixed(2) : 0, counts: counts(i) ? 'yes' : 'no',
      link: i.link, confidence: i.confidence, source: i.source, note: i.note, edited: i.edited_at || ''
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

  const heroStats = [
    ['Funded by you', trip.funded, 'text-white'],
    ['Still owed', trip.owed, trip.owed > 0 ? 'text-loss' : 'text-slate-300'],
    trip.share > 0
      ? ['Group share', trip.share, 'text-white']
      : ['Itemised', trip.named, 'text-white']
  ]
  const hasReconciliation = trip.paidIn > 0 || Math.abs(trip.unallocated) >= 0.005 || Boolean(trip.date_note)

  return (
    <div className="space-y-5 sm:space-y-6">
      <ErrorBanner message={error} onDismiss={clearError} />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 glass glass-hover rounded-xl text-sm text-slate-200 hover:text-white transition-colors"
        >
          <ArrowLeft size={16} aria-hidden="true" /> All trips
        </button>
        <div className="ml-auto flex gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 glass glass-hover rounded-xl text-[13px] text-slate-200 hover:text-white transition-colors"
          >
            <Download size={14} aria-hidden="true" /> CSV
          </button>
          <button
            type="button"
            onClick={exportJson}
            className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 glass glass-hover rounded-xl text-[13px] text-slate-200 hover:text-white transition-colors"
          >
            <Download size={14} aria-hidden="true" /> JSON
          </button>
        </div>
      </div>

      {/* Hero: calm total + 3 primary figures + collapsible reconciliation details */}
      <div className="glass rounded-2xl p-6 sm:p-8">
        <h2 className="text-2xl sm:text-3xl font-bold text-white">{trip.name}</h2>
        <p className="mt-1 text-[13px] sm:text-sm text-slate-400">{dots([range(trip), trip.places])}</p>

        <div className="mt-5 flex items-center gap-3">
          <RiyalSymbol size={28} className="text-slate-500" />
          <span className="text-4xl sm:text-5xl font-bold tracking-tight text-white tabular-nums">{fmtMoney(trip.total)}</span>
        </div>

        <dl className="mt-6 grid sm:grid-cols-3 sm:gap-4 divide-y divide-dark-600 sm:divide-y-0 border-t border-dark-600 sm:border-0">
          {heroStats.map(([label, value, tone]) => (
            <div key={label} className="flex sm:block items-baseline justify-between gap-3 py-3 sm:py-0">
              <dt className="text-[13px] sm:text-xs sm:uppercase sm:tracking-wider text-slate-400">{label}</dt>
              <dd className={`sm:mt-1 text-base sm:text-lg font-semibold ${tone}`}>
                {label === 'Still owed' && value === 0 ? 'Settled' : <Sar value={value} size={13} />}
              </dd>
            </div>
          ))}
        </dl>

        {hasReconciliation && (
          <details className="mt-5 pt-4 border-t border-dark-600 group">
            <summary className="list-none cursor-pointer inline-flex items-center gap-1.5 text-[13px] text-slate-400 hover:text-slate-200 py-1 select-none">
              <ChevronRight size={15} className="transition-transform group-open:rotate-90" aria-hidden="true" />
              <span>How this adds up</span>
            </summary>
            <div className="mt-3 space-y-3">
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[13px]">
                <div className="rounded-xl bg-dark-700/70 px-3 py-2.5">
                  <dt className="text-slate-400">Funded + owed</dt>
                  <dd className="mt-0.5 font-medium text-white"><Sar value={trip.total} size={10} /></dd>
                </div>
                <div className="rounded-xl bg-dark-700/70 px-3 py-2.5">
                  <dt className="text-slate-400">Paid into groups</dt>
                  <dd className="mt-0.5 font-medium text-slate-100"><Sar value={trip.paidIn} size={10} /></dd>
                </div>
                <div className="rounded-xl bg-dark-700/70 px-3 py-2.5">
                  <dt className="text-slate-400">Standalone itemised</dt>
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
              {trip.date_note && <p className="text-[13px] text-slate-400">{trip.date_note}</p>}
            </div>
          </details>
        )}
      </div>

      {/* Legs */}
      {trip.legs.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Trip legs">
          {[{ id: 'all', name: 'Whole trip', total: trip.total }, ...trip.legs].map(l => {
            const active = leg === l.id
            return (
              <button
                type="button"
                key={l.id}
                onClick={() => setLeg(l.id)}
                aria-pressed={active}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-left text-sm transition-colors ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'glass glass-hover text-slate-200 hover:text-white'
                }`}
              >
                <span className="block font-medium leading-tight">{l.name}</span>
                <span className={`block mt-0.5 text-xs ${active ? 'text-indigo-100' : 'text-slate-400'}`}>
                  {l.id === 'all' ? 'All costs' : <Sar value={l.total} size={9} />}
                </span>
              </button>
            )
          })}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-5 sm:gap-6 items-start">
        {/* Categories */}
        <div className="xl:col-span-3 glass rounded-2xl p-5 sm:p-6">
          <div className="flex items-baseline justify-between gap-2 mb-3">
            <h3 className="text-sm font-medium text-slate-300 uppercase tracking-wider">Spending by category</h3>
            {leg !== 'all' && <span className="text-[13px] text-slate-400">{view.name}</span>}
          </div>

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
                      <span className="text-[15px] text-slate-100 truncate">{c.name}</span>
                      {rows.length > 0 && <span className="text-[13px] text-slate-400">{rows.length}</span>}
                      <span className="ml-auto text-[15px] font-medium text-white tabular-nums"><Sar value={c.amount} size={11} /></span>
                      <span className="w-10 text-right text-[13px] text-slate-400 tabular-nums">{pctText(pct)}</span>
                    </div>
                    <div className="mt-2 ml-[34px] h-1.5 rounded-full bg-dark-600/80 overflow-hidden" aria-hidden="true">
                      <div className="h-full rounded-full" style={{ width: `${Math.max(1, Math.min(100, pct))}%`, backgroundColor: color(c.name) }} />
                    </div>
                  </button>
                  {isOpen && (
                    <div className="mt-1 mb-2.5 ml-2 sm:ml-7 pl-3 border-l border-dark-600 divide-y divide-dark-600/60">
                      {rows.sort((a, b) => sarOf(b, fx) - sarOf(a, fx)).map(it => (
                        <ItemRow key={it.id} it={it} fx={fx} categories={categories} byId={byId} legName={trip.legs.length ? legName : null} update={update} reset={reset} />
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {adjustmentCats.length > 0 && (
            <div className="mt-4 pt-4 border-t border-dark-600">
              <p className="text-xs font-medium text-slate-400 uppercase tracking-wider mb-1.5">Adjustments & reconciliation</p>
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
                      <span className="text-sm text-slate-300 truncate">{c.name}</span>
                      <span className="ml-auto text-sm font-medium text-slate-200 tabular-nums"><Sar value={c.amount} size={10} /></span>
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
                          {rows.map(it => (
                            <ItemRow key={it.id} it={it} fx={fx} categories={categories} byId={byId} legName={trip.legs.length ? legName : null} update={update} reset={reset} />
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        {/* Side column: Shared groups + Funding (collapsible Sections matching Debts.jsx) */}
        <div className="xl:col-span-2 space-y-5 sm:space-y-6">
          {groups.length > 0 && (
            <Section
              id="trip_groups"
              title="Shared groups"
              summary={view.owed > 0 ? <Sar value={view.owed} size={11} /> : null}
              defaultOpen
            >
              <div className="divide-y divide-dark-600 -my-1">
                {groups.map(g => (
                  <div key={g.id} className="py-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[15px] text-slate-100">{g.name}</span>
                      <span className={`text-[15px] font-medium tabular-nums shrink-0 ${g.net_due > 0 ? 'text-loss' : 'text-gain'}`}>
                        {g.net_due > 0 ? 'owe ' : 'owed '}{fmtCur(Math.abs(g.net_due), g.currency)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[13px] text-slate-400">
                      {dots([
                        `Share ${fmtCur(g.personal_share, g.currency)}`,
                        `Paid ${fmtCur(g.user_paid, g.currency)}`,
                        trip.legs.length > 0 && legName[g.trip_id] ? legName[g.trip_id] : null
                      ])}
                    </p>
                  </div>
                ))}
              </div>
            </Section>
          )}

          <Section
            id="trip_funding"
            title="Funding"
            summary={funding.length > 0 ? <Sar value={fundingTotal} size={11} /> : null}
            defaultOpen
          >
            {funding.length === 0 ? (
              <p className="text-sm text-slate-400">Funded from the main trip pool.</p>
            ) : (
              <div className="divide-y divide-dark-600 -my-1">
                {funding.map(f => {
                  const linkedTransfers = transfers.filter(t => t.link === f.id)
                  return (
                    <div key={f.id} className="py-1">
                      <ItemRow it={f} fx={fx} categories={categories} byId={byId} legName={trip.legs.length ? legName : null} update={update} reset={reset} />
                      {linkedTransfers.length > 0 && (
                        <div className="ml-8 pb-2 space-y-1">
                          {linkedTransfers.map(t => (
                            <div key={t.id} className="flex items-center gap-2 text-xs text-slate-400">
                              <Link2 size={12} className="shrink-0 text-slate-500" aria-hidden="true" />
                              <span className="truncate">{dots([t.title, t.date ? fmtDate(t.date) : null])}</span>
                              <span className="ml-auto shrink-0 tabular-nums"><Sar value={t.gross} size={9} /></span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </Section>
        </div>
      </div>

      {/* Card transactions: folded by default; matches shot.cjs button text */}
      <Section
        id="trip_cards"
        title="Card transactions"
        summary={
          <span className="text-[13px] font-normal text-slate-400">
            {countedCards} of {cards.length} counted
          </span>
        }
        defaultOpen={false}
      >
        <p className="mb-4 text-[13px] text-slate-400">
          Counted charges appear in the categories above. Tap any row to change its category, share, or note.
        </p>

        <div className="flex flex-wrap items-center gap-2.5 mb-4">
          <div className="relative flex-1 min-w-[13rem]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" aria-hidden="true" />
            <input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search merchant or note"
              aria-label="Search card transactions"
              className={`${INPUT} w-full min-h-[42px] sm:min-h-[38px] pl-9 pr-8`}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white rounded"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>

          <select
            value={cardCat}
            onChange={e => setCardCat(e.target.value)}
            aria-label="Filter by category"
            className={`${INPUT} min-h-[42px] sm:min-h-[38px]`}
          >
            <option value="all">All categories</option>
            {cardCats.map(c => <option key={c} value={c}>{c}</option>)}
          </select>

          <div className="flex gap-1 p-1 bg-dark-700 border border-dark-600 rounded-xl" role="group" aria-label="Filter by status">
            {[['all', 'All'], ['counted', 'Counted'], ['evidence', 'Excluded']].map(([k, l]) => (
              <button
                type="button"
                key={k}
                onClick={() => setCardFilter(k)}
                aria-pressed={cardFilter === k}
                className={`min-h-[36px] sm:min-h-[30px] px-3 rounded-lg text-[13px] font-medium transition-colors ${
                  cardFilter === k ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-dark-600/60 max-h-[36rem] overflow-y-auto scrollbar-thin pr-1">
          {shownCards.length === 0 && (
            <p className="text-sm text-slate-400 py-6 text-center">No card transactions match your filters.</p>
          )}
          {shownCards.map(c => (
            <ItemRow key={c.id} it={c} fx={fx} categories={categories} byId={byId} legName={trip.legs.length ? legName : null} update={update} reset={reset} />
          ))}
        </div>
      </Section>
    </div>
  )
}

// One trip line: calm summary row plus an inline detail & edit drawer opened on tap.
function ItemRow({ it, fx, byId, legName, categories, update, reset }) {
  const [edit, setEdit] = useState(false)
  const [share, setShare] = useState(it.share ?? '')
  const [note, setNote] = useState(it.note ?? '')
  useEffect(() => { setShare(it.share ?? ''); setNote(it.note ?? '') }, [it.share, it.note])

  const sar = sarOf(it, fx)
  const linked = it.link && byId[it.link]
  const isCardCheck = it.kind === 'card'
  const isFundingToggle = it.kind === 'funding' && (it.counts || it.category !== 'Funding')
  const isCounted = counts(it)
  const sub = dots([
    it.date ? fmtDate(it.date) : null,
    it.kind === 'shared' ? it.group_name : null,
    it.kind === 'card' && it.posted_date && it.posted_date !== it.date ? `Posted ${fmtDate(it.posted_date, false)}` : null,
    legName && legName[it.trip_id] && it.trip_id !== Object.keys(legName)[0] ? legName[it.trip_id] : null
  ])

  const shareId = `share-${it.id}`
  const noteId = `note-${it.id}`
  const catId = `cat-${it.id}`

  return (
    <div className="py-0.5">
      <div className="flex items-center gap-1.5 py-2.5 px-1 rounded-xl hover:bg-white/[0.03] transition-colors">
        {isCardCheck && (
          <CountCheckbox
            checked={!!it.counts}
            onChange={v => update(it.id, { counts: v })}
            label={`Count ${it.title}`}
          />
        )}
        <button
          type="button"
          onClick={() => setEdit(e => !e)}
          aria-expanded={edit}
          className="flex-1 min-w-0 text-left py-0.5"
        >
          <div className="flex items-baseline justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 min-w-0">
                <span className={`text-[14px] sm:text-[15px] truncate ${isCounted ? 'text-slate-100' : 'text-slate-400'}`}>
                  {it.title}
                </span>
                {it.edited_at && (
                  <span className="shrink-0 text-[11px] px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-300">Edited</span>
                )}
                {linked && (
                  <span className="shrink-0 text-[11px] px-1.5 py-0.5 rounded-md bg-indigo-500/20 text-indigo-200">Shared</span>
                )}
              </div>
              {sub && <p className="mt-0.5 text-[13px] text-slate-400 truncate">{sub}</p>}
            </div>

            <div className="text-right shrink-0">
              {it.kind === 'shared' ? (
                <>
                  <p className="text-[14px] sm:text-[15px] font-medium text-slate-100 tabular-nums"><Sar value={sar} size={10} /></p>
                  <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                    {fmtCur(it.share || 0, it.currency)} of {fmtCur(it.gross || 0, it.currency)}
                    {it.paid ? ` · paid ${fmtCur(it.paid, it.currency)}` : ''}
                  </p>
                </>
              ) : (
                <>
                  <p className={`text-[14px] sm:text-[15px] font-medium tabular-nums ${isCounted ? 'text-slate-100' : 'text-slate-400'}`}>
                    <Sar value={it.kind === 'card' && it.counts ? sar : it.gross || 0} size={10} />
                  </p>
                  {it.kind === 'card' && !!it.counts && it.share != null && (
                    <p className="mt-0.5 text-xs text-slate-400 tabular-nums">of <Sar value={it.gross} size={9} /></p>
                  )}
                  {it.kind === 'funding' && (
                    <p className="mt-0.5 text-xs text-slate-400">{it.counts ? it.category : 'Pool'}</p>
                  )}
                </>
              )}
            </div>
          </div>
        </button>
      </div>

      {edit && (
        <div className="mb-2.5 p-3.5 sm:p-4 rounded-xl bg-dark-700/80 border border-dark-600 space-y-3.5 text-[13px] animate-fade-in">
          {(it.note || linked) && (
            <p className="text-slate-300 leading-relaxed">
              {linked && <>Linked to <span className="text-white font-medium">{linked.title}</span> ({linked.group_name || linked.kind}). </>}
              {it.note}
            </p>
          )}
          <div className="flex flex-wrap items-end gap-3">
            {isFundingToggle && (
              <label className="inline-flex items-center gap-2 min-h-[40px] sm:min-h-[36px] px-3 rounded-xl bg-dark-600 border border-dark-500 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!!it.counts}
                  onChange={e => update(it.id, { counts: e.target.checked })}
                  className="accent-indigo-500"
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
                <label htmlFor={shareId} className="block text-xs text-slate-300 mb-1">Your share (SAR)</label>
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
          </div>
          <p className="text-xs text-slate-400">
            {dots([
              it.source,
              it.kind === 'card' ? <span key="p">Posted <Sar value={it.gross || 0} size={9} /></span> : null
            ])}
          </p>
        </div>
      )}
    </div>
  )
}
