import { useState, useEffect, useMemo, useCallback } from 'react'
import { ArrowLeft, ChevronDown, ChevronRight, Download, Search, RotateCcw, Link2, Info, AlertTriangle, Plane } from 'lucide-react'
import RiyalSymbol from './RiyalSymbol'
import Sar from './Sar'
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
  'Fees & admin': '#94a3b8', Subscriptions: '#a3e635', Other: '#64748b', Unallocated: '#334155',
  'Rounding vs group balances': '#475569'
}
const EXTRA = ['#f59e0b', '#38bdf8', '#fb7185', '#c084fc', '#facc15', '#2dd4bf']
// Data-defined categories get a stable colour from their name.
const color = c => COLORS[c] || EXTRA[[...String(c)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 0) % EXTRA.length]
const pctText = p => (p > 0 && p < 0.5 ? '<1%' : `${p.toFixed(0)}%`)
const INPUT = 'px-2 py-1.5 bg-dark-600 border border-dark-500 rounded-lg text-white text-xs focus:outline-none focus:border-accent'

const range = t => {
  if (!t.start_date) return ''
  const sameYear = t.start_date.slice(0, 4) === (t.end_date || t.start_date).slice(0, 4)
  return t.end_date && t.end_date !== t.start_date
    ? `${fmtDate(t.start_date, !sameYear)} – ${fmtDate(t.end_date)}`
    : fmtDate(t.start_date)
}

// SAR a row contributes to its category (mirrors server/trips.js itemSar), or what it is worth as evidence.
const sarOf = (it, fx) => (it.kind === 'shared' ? (it.share || 0) * (fx[it.currency] ?? 1) : (it.share ?? it.gross ?? 0))
const counts = it => it.kind === 'shared' || ((it.kind === 'funding' || it.kind === 'card') && it.counts)

function CategoryBar({ categories, total, height = 'h-2.5' }) {
  const parts = categories.filter(c => c.amount > 0)
  const sum = parts.reduce((s, c) => s + c.amount, 0) || total || 1
  return (
    <div className={`flex ${height} rounded-full overflow-hidden bg-dark-600`} aria-hidden="true">
      {parts.map(c => (
        <div key={c.name} style={{ width: `${(c.amount / sum) * 100}%`, backgroundColor: color(c.name) }} title={`${c.name}: ${fmtMoney(c.amount)}`} />
      ))}
    </div>
  )
}

function Stat({ label, value, hint, tone = 'text-white', sign }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] uppercase tracking-wider text-slate-500 leading-tight">{label}</p>
      <p className={`mt-1 text-base sm:text-lg font-semibold ${tone}`}><Sar value={value} size={13} sign={sign} /></p>
      {hint && <p className="text-[11px] text-slate-500 leading-snug">{hint}</p>}
    </div>
  )
}

export default function Trips({ onUpdate, initialTrip }) {
  const [data, setData] = useState(null)
  const [openId, setOpenId] = useState(initialTrip || null)

  const load = useCallback(() => fetch('/api/trips').then(r => r.json()).then(setData).catch(() => {}), [])
  useEffect(() => { load() }, [load])
  useEffect(() => { if (initialTrip) setOpenId(initialTrip) }, [initialTrip])

  async function update(id, patch) {
    const err = await send('PUT', `/api/trip-items/${encodeURIComponent(id)}`, patch)
    if (err) return alert(err)
    await load()
    onUpdate?.()
  }
  async function reset(id) {
    const err = await send('POST', `/api/trip-items/${encodeURIComponent(id)}/reset`)
    if (err) return alert(err)
    await load()
    onUpdate?.()
  }

  if (!data) return <div className="glass rounded-2xl p-6 text-sm text-slate-500">Loading trips…</div>
  if (data.trips.length === 0) {
    return (
      <div className="glass rounded-2xl p-8 text-center text-slate-400">
        <Plane className="mx-auto mb-3 text-slate-600" />
        No trips yet. Trips are imported with their funding, shared expenses and card evidence.
      </div>
    )
  }

  const trip = data.trips.find(t => t.id === openId)
  const categories = [...new Set([...CATEGORIES, ...data.items.map(i => i.category).filter(c => c && c !== 'Funding')])]
  if (trip) return <TripDetail trip={trip} data={data} categories={categories} onBack={() => setOpenId(null)} update={update} reset={reset} />

  const total = data.trips.reduce((s, t) => s + t.total, 0)
  const sumOf = k => data.trips.reduce((s, t) => s + t[k], 0)
  const allCats = new Map()
  for (const t of data.trips) for (const c of t.categories) allCats.set(c.name, { name: c.name, amount: (allCats.get(c.name)?.amount || 0) + c.amount })
  const cats = [...allCats.values()].sort((a, b) => (a.name === 'Unallocated') - (b.name === 'Unallocated') || b.amount - a.amount)

  return (
    <div className="space-y-6">
      <div className="glass rounded-2xl p-6 sm:p-8">
        <p className="text-sm text-slate-400 uppercase tracking-widest">Travel · personal cost</p>
        <div className="mt-2 flex items-center gap-3">
          <RiyalSymbol size={30} className="text-slate-500" />
          <span className="text-4xl sm:text-5xl font-bold tracking-tight text-white tabular-nums">{fmtMoney(total)}</span>
        </div>
        <p className="mt-2 text-sm text-slate-400">
          {data.trips.length} trips · what you funded plus what you still owe the groups — your share only, never friends’ or family’s.
        </p>
        <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Stat label="Funded by you" value={sumOf('funded')} hint="moved from your accounts" />
          <Stat label="Still owed" value={sumOf('owed')} tone="text-loss" hint="to the trip groups" />
          <Stat label="Paid for friends" value={sumOf('paidIn')} hint="inside your funding" />
          <Stat label="Unallocated" value={sumOf('unallocated')} tone="text-slate-300" hint="funded, not yet itemised" />
        </div>
        <div className="mt-5"><CategoryBar categories={cats} total={total} height="h-3" /></div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
          {cats.filter(c => c.name !== 'Rounding vs group balances').map(c => (
            <span key={c.name} className="inline-flex items-center gap-1.5 text-xs text-slate-400">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color(c.name) }} />
              {c.name} <span className="text-slate-500">{pctText((c.amount / total) * 100)}</span>
            </span>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {data.trips.map(t => (
          <button
            key={t.id}
            onClick={() => setOpenId(t.id)}
            className="flex flex-col text-left glass glass-hover rounded-2xl p-5 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-lg font-semibold text-white truncate">{t.name}</h3>
                <p className="text-xs text-slate-400">{range(t)}{t.places ? ` · ${t.places}` : ''}</p>
              </div>
              <ChevronRight size={18} className="shrink-0 text-slate-500 mt-1" />
            </div>
            <p className="mt-4 text-2xl font-semibold text-white"><Sar value={t.total} size={16} /></p>
            <div className="mt-3"><CategoryBar categories={t.categories} total={t.total} /></div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
              <div><p className="text-slate-500">Funded</p><p className="text-slate-200"><Sar value={t.funded} size={9} /></p></div>
              <div><p className="text-slate-500">Owed</p><p className={t.owed > 0 ? 'text-loss' : 'text-slate-200'}><Sar value={t.owed} size={9} /></p></div>
              <div><p className="text-slate-500">Unallocated</p><p className="text-slate-300"><Sar value={t.unallocated} size={9} /></p></div>
            </div>
            {t.legs.length > 0 && (
              <p className="mt-3 text-xs text-slate-500 truncate">{t.legs.map(l => l.name).join(' · ')}</p>
            )}
          </button>
        ))}
      </div>

      <p className="flex gap-2 text-xs text-slate-500 leading-relaxed">
        <Info size={14} className="shrink-0 mt-0.5" />
        <span>
          Group amounts use each group’s own rate (USD {fmtMoney(data.fx.USD)}{data.fx.EUR ? `, EUR ${fmtMoney(data.fx.EUR)}` : ''}),
          not today’s. Totals are funding allocations plus official group balances — an estimate until every funded riyal is tied to a
          purchase, which is what “Unallocated” tracks. Card transactions are evidence and never add to a total on their own.
        </span>
      </p>
    </div>
  )
}

function TripDetail({ trip, data, categories, onBack, update, reset }) {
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
  const byId = Object.fromEntries(data.items.map(i => [i.id, i]))
  const view = leg === 'all' ? trip : trip.legs.find(l => l.id === leg)

  const funding = items.filter(i => i.kind === 'funding' && inLeg(i))
  const transfers = items.filter(i => i.kind === 'transfer')
  const cards = items.filter(i => i.kind === 'card' && inLeg(i))
  const cardCats = [...new Set(cards.map(c => c.category || 'Other'))].sort()
  const q = query.trim().toLowerCase()
  const shownCards = cards.filter(c =>
    (cardCat === 'all' || (c.category || 'Other') === cardCat) &&
    (cardFilter === 'all' || (cardFilter === 'counted' ? c.counts : !c.counts)) &&
    (!q || `${c.title} ${c.note || ''}`.toLowerCase().includes(q)))
  const groups = data.groups.filter(g => (leg === 'all' ? ids.has(g.trip_id) : g.trip_id === leg))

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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={onBack} className="inline-flex items-center gap-1.5 px-3 py-2 glass rounded-xl text-sm text-slate-300 hover:text-white">
          <ArrowLeft size={16} /> All trips
        </button>
        <div className="ml-auto flex gap-2">
          <button onClick={exportCsv} className="inline-flex items-center gap-1.5 px-3 py-2 glass rounded-xl text-xs text-slate-300 hover:text-white"><Download size={14} /> CSV</button>
          <button onClick={exportJson} className="inline-flex items-center gap-1.5 px-3 py-2 glass rounded-xl text-xs text-slate-300 hover:text-white"><Download size={14} /> JSON</button>
        </div>
      </div>

      {/* Hero */}
      <div className="glass rounded-2xl p-6 sm:p-8">
        <h2 className="text-2xl sm:text-3xl font-bold text-white">{trip.name}</h2>
        <p className="text-sm text-slate-400">{range(trip)}{trip.places ? ` · ${trip.places}` : ''}{trip.date_note ? ` · ${trip.date_note}` : ''}</p>
        <div className="mt-5 flex items-center gap-3">
          <RiyalSymbol size={28} className="text-slate-500" />
          <span className="text-4xl sm:text-5xl font-bold tracking-tight text-white tabular-nums">{fmtMoney(trip.total)}</span>
        </div>
        <p className="mt-2 text-sm text-slate-400">
          <Sar value={trip.funded} /> funded + <Sar value={trip.owed} /> still owed = your personal cost
        </p>
        <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          <Stat label="Funded by you" value={trip.funded} />
          <Stat label="Your group share" value={trip.share} hint="your part of shared bills" />
          <Stat label="Paid into groups" value={trip.paidIn} hint="covers friends’ shares" />
          <Stat label="Still owed" value={trip.owed} tone={trip.owed > 0 ? 'text-loss' : 'text-white'} />
          <Stat label="Named items" value={trip.named} hint="funding or card rows you counted" />
          <Stat label="Unallocated" value={trip.unallocated} tone="text-slate-300" hint="funded, not yet itemised" />
        </div>
        {trip.overAllocated && (
          <p className="mt-4 flex items-center gap-2 text-sm text-amber-400">
            <AlertTriangle size={16} /> Named items exceed what you funded by <Sar value={-trip.unallocated} /> — something is probably counted twice.
          </p>
        )}
      </div>

      {/* Legs */}
      {trip.legs.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Trip legs">
          {[{ id: 'all', name: 'Whole trip', total: trip.total }, ...trip.legs].map(l => (
            <button
              key={l.id}
              onClick={() => setLeg(l.id)}
              aria-pressed={leg === l.id}
              className={`px-3 py-2 rounded-xl text-left text-sm transition-colors ${leg === l.id ? 'bg-accent text-white' : 'glass text-slate-300 hover:text-white'}`}
            >
              <span className="block font-medium">{l.name}</span>
              <span className={`block text-xs ${leg === l.id ? 'text-indigo-100' : 'text-slate-500'}`}>
                {l.id === 'all' ? 'all costs' : <>attributable <Sar value={l.total} size={9} /></>}
              </span>
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
        {/* Categories */}
        <div className="xl:col-span-3 glass rounded-2xl p-5 sm:p-6">
          <h3 className="text-sm font-medium text-slate-400 uppercase tracking-wider mb-1">By category</h3>
          <p className="text-xs text-slate-500 mb-4">
            {leg === 'all' ? 'Adds up to the personal cost above.' : 'Only what is attributable to this leg; shared funding stays with the whole trip.'}
          </p>
          <div className="space-y-1">
            {view.categories.map(c => {
              const rows = c.items.map(id => byId[id]).filter(Boolean)
              const isOpen = open.has(c.name)
              const pct = view.total ? (c.amount / view.total) * 100 : 0
              return (
                <div key={c.name} className="rounded-xl hover:bg-dark-700/60">
                  <button onClick={() => rows.length && toggle(c.name)} className="w-full px-2 py-2.5 text-left" aria-expanded={rows.length ? isOpen : undefined}>
                    <div className="flex items-center gap-2">
                      {rows.length ? (isOpen ? <ChevronDown size={14} className="text-slate-500" /> : <ChevronRight size={14} className="text-slate-500" />) : <span className="w-3.5" />}
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color(c.name) }} />
                      <span className="text-sm text-slate-200 truncate">{c.name}</span>
                      {rows.length > 0 && <span className="text-xs text-slate-500">{rows.length}</span>}
                      <span className="ml-auto text-sm text-white"><Sar value={c.amount} /></span>
                      <span className="w-10 text-right text-xs text-slate-500">{pctText(pct)}</span>
                    </div>
                    <div className="mt-1.5 ml-[38px] h-1 rounded-full bg-dark-600 overflow-hidden">
                      <div className="h-full" style={{ width: `${Math.max(0, Math.min(100, pct))}%`, backgroundColor: color(c.name) }} />
                    </div>
                    {c.name === 'Unallocated' && (
                      <p className="mt-1.5 ml-[38px] text-xs text-slate-500">
                        Funded money not yet tied to a named purchase. Count card transactions below to move them into a category.
                      </p>
                    )}
                  </button>
                  {isOpen && (
                    <div className="pb-2 pl-2 sm:pl-9 pr-2 space-y-1">
                      {rows.sort((a, b) => sarOf(b, fx) - sarOf(a, fx)).map(it => (
                        <ItemRow key={it.id} it={it} fx={fx} categories={categories} byId={byId} legName={trip.legs.length ? legName : null} update={update} reset={reset} />
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        {/* Funding + groups */}
        <div className="xl:col-span-2 space-y-6">
          <div className="glass rounded-2xl p-5 sm:p-6">
            <h3 className="text-sm font-medium text-slate-400 uppercase tracking-wider mb-1">Where the money came from</h3>
            <p className="text-xs text-slate-500 mb-4">Transfers out of your personal account for this trip, with the card top-ups behind them.</p>
            {funding.length === 0 ? <p className="text-sm text-slate-500">No funding recorded for this leg.</p> : (
              <div className="space-y-2">
                {funding.map(f => (
                  <div key={f.id}>
                    <ItemRow it={f} fx={fx} categories={categories} byId={byId} legName={trip.legs.length ? legName : null} update={update} reset={reset} />
                    {transfers.filter(t => t.link === f.id).map(t => (
                      <div key={t.id} className="ml-6 mt-1 flex items-center gap-2 text-xs text-slate-500">
                        <Link2 size={12} />
                        <span>{t.title}{t.date ? ` · ${fmtDate(t.date)}` : ''}</span>
                        <span className="ml-auto"><Sar value={t.gross} size={9} /></span>
                      </div>
                    ))}
                  </div>
                ))}
                <div className="flex items-center justify-between pt-2 border-t border-dark-500 text-sm">
                  <span className="text-slate-400">Total funded</span>
                  <span className="text-white"><Sar value={funding.reduce((s, f) => s + (f.gross || 0), 0)} /></span>
                </div>
              </div>
            )}
          </div>

          {groups.length > 0 && (
            <div className="glass rounded-2xl p-5 sm:p-6">
              <h3 className="text-sm font-medium text-slate-400 uppercase tracking-wider mb-4">Shared-expense groups</h3>
              <div className="space-y-3">
                {groups.map(g => (
                  <div key={g.id} className="text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-200">{g.name}</span>
                      <span className={g.net_due > 0 ? 'text-loss' : 'text-gain'}>{g.net_due > 0 ? 'owe ' : 'owed '}{fmtCur(Math.abs(g.net_due), g.currency)}</span>
                    </div>
                    <p className="text-xs text-slate-500">
                      your share {fmtCur(g.personal_share, g.currency)} · you paid {fmtCur(g.user_paid, g.currency)}
                      {trip.legs.length > 0 && legName[g.trip_id] ? ` · ${legName[g.trip_id]}` : ''}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Card evidence */}
      <div className="glass rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-1">
          <h3 className="text-sm font-medium text-slate-400 uppercase tracking-wider">Card transactions</h3>
          <span className="text-xs text-slate-500">{cards.length} posted · <Sar value={cards.reduce((s, c) => s + (c.gross || 0), 0)} size={9} /> gross</span>
        </div>
        <p className="text-xs text-slate-500 mb-4">
          Everything posted on the travel card in the trip window — including friends’ and family purchases, so it is evidence, not a total.
          Tick <span className="text-slate-300">Count</span> to name a purchase as yours (it moves out of Unallocated); set a partial share if only some of it was yours.
        </p>
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <label className="relative flex-1 min-w-[12rem]">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search merchant or note" className={`${INPUT} w-full pl-8 py-2`} aria-label="Search card transactions" />
          </label>
          <select value={cardCat} onChange={e => setCardCat(e.target.value)} className={`${INPUT} py-2`} aria-label="Filter by category">
            <option value="all">All categories</option>
            {cardCats.map(c => <option key={c}>{c}</option>)}
          </select>
          <div className="flex gap-1 p-1 bg-dark-700 rounded-lg" role="group" aria-label="Filter by status">
            {[['all', 'All'], ['counted', 'Counted'], ['evidence', 'Evidence']].map(([k, l]) => (
              <button key={k} onClick={() => setCardFilter(k)} aria-pressed={cardFilter === k}
                className={`px-2.5 py-1 rounded-md text-xs ${cardFilter === k ? 'bg-accent text-white' : 'text-slate-400 hover:text-white'}`}>{l}</button>
            ))}
          </div>
        </div>
        <div className="relative space-y-1 max-h-[36rem] overflow-y-auto scrollbar-thin pr-1">
          {shownCards.length === 0 && <p className="text-sm text-slate-500 py-4 text-center">No card transactions match.</p>}
          {shownCards.map(c => <ItemRow key={c.id} it={c} fx={fx} categories={categories} byId={byId} legName={trip.legs.length ? legName : null} update={update} reset={reset} />)}
        </div>
      </div>
    </div>
  )
}

// One trip line: summary row plus an inline review panel (count / category / partial share / note / reset).
function ItemRow({ it, fx, byId, legName, categories, update, reset }) {
  const [edit, setEdit] = useState(false)
  const [share, setShare] = useState(it.share ?? '')
  const [note, setNote] = useState(it.note ?? '')
  useEffect(() => { setShare(it.share ?? ''); setNote(it.note ?? '') }, [it.share, it.note])

  const sar = sarOf(it, fx)
  const linked = it.link && byId[it.link]
  // A funding pool (not a purchase) only gets a Count box once it's given a real category.
  const checkable = it.kind === 'card' || (it.kind === 'funding' && (it.counts || it.category !== 'Funding'))
  const isCounted = counts(it)
  const sub = [
    it.date ? fmtDate(it.date) : null,
    it.kind === 'shared' ? it.group_name : null,
    it.kind === 'card' && it.posted_date && it.posted_date !== it.date ? `posted ${fmtDate(it.posted_date, false)}` : null,
    legName && legName[it.trip_id] && it.trip_id !== Object.keys(legName)[0] ? legName[it.trip_id] : null
  ].filter(Boolean).join(' · ')

  return (
    <div className={`rounded-lg border ${edit ? 'border-dark-500 bg-dark-700' : 'border-transparent hover:bg-dark-700/70'}`}>
      <div className="flex items-start gap-2 px-2 py-2">
        {checkable && (
          <input
            type="checkbox"
            checked={!!it.counts}
            onChange={e => update(it.id, { counts: e.target.checked })}
            aria-label={`Count ${it.title} as a personal cost`}
            title="Count as a named personal cost"
            className="mt-1 accent-indigo-500 shrink-0"
          />
        )}
        <button onClick={() => setEdit(e => !e)} className="flex-1 min-w-0 text-left" aria-expanded={edit}>
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className={`text-sm truncate ${isCounted ? 'text-slate-100' : 'text-slate-400'}`}>
                {it.title}
                {it.edited_at && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400">edited</span>}
                {linked && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-accent/15 text-accent-light">shared</span>}
              </p>
              <p className="text-xs text-slate-500 truncate">{sub}</p>
            </div>
            <div className="text-right shrink-0">
              {it.kind === 'shared' ? (
                <>
                  <p className="text-sm text-slate-100"><Sar value={sar} /></p>
                  <p className="text-[11px] text-slate-500">
                    {fmtCur(it.share || 0, it.currency)} of {fmtCur(it.gross || 0, it.currency)}
                    {it.paid ? <span className="text-slate-400"> · paid {fmtCur(it.paid, it.currency)}</span> : null}
                  </p>
                </>
              ) : (
                <>
                  <p className={`text-sm ${isCounted ? 'text-slate-100' : 'text-slate-500'}`}><Sar value={it.kind === 'card' && it.counts ? sar : it.gross || 0} /></p>
                  {it.kind === 'card' && !!it.counts && it.share != null && <p className="text-[11px] text-slate-500">of <Sar value={it.gross} size={8} /></p>}
                  {it.kind === 'funding' && <p className="text-[11px] text-slate-500">{it.counts ? it.category : 'pool'}</p>}
                </>
              )}
            </div>
          </div>
        </button>
      </div>

      {edit && (
        <div className="px-3 pb-3 space-y-3 text-xs">
          {(it.note || linked) && (
            <p className="text-slate-400 leading-relaxed">
              {linked && <>Linked to <span className="text-slate-200">{linked.title}</span> ({linked.group_name || linked.kind}). </>}
              {it.note}
            </p>
          )}
          <div className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="block text-slate-500 mb-1">Category</span>
              <select value={it.category || 'Other'} onChange={e => update(it.id, { category: e.target.value })} className={INPUT}>
                {[...new Set([...categories, it.category || 'Other', ...(it.kind === 'funding' ? ['Funding'] : [])])].map(c => <option key={c}>{c}</option>)}
              </select>
            </label>
            {it.kind === 'card' && (
              <label className="block">
                <span className="block text-slate-500 mb-1">Your share (SAR, blank = all)</span>
                <input
                  type="number" step="any" min="0" value={share} onChange={e => setShare(e.target.value)}
                  onBlur={() => String(share) !== String(it.share ?? '') && update(it.id, { share: share === '' ? null : Number(share), counts: true })}
                  className={`${INPUT} w-32`}
                />
              </label>
            )}
            <label className="block flex-1 min-w-[10rem]">
              <span className="block text-slate-500 mb-1">Note</span>
              <input value={note} onChange={e => setNote(e.target.value)} onBlur={() => note !== (it.note ?? '') && update(it.id, { note })} className={`${INPUT} w-full`} />
            </label>
            {it.edited_at && (
              <button onClick={() => reset(it.id)} className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-dark-600">
                <RotateCcw size={12} /> Reset
              </button>
            )}
          </div>
          <p className="text-slate-500">
            {it.source}{it.confidence ? ` · ${it.confidence}` : ''}
            {it.kind === 'card' && <> · posted <Sar value={it.gross || 0} size={8} /></>}
          </p>
        </div>
      )}
    </div>
  )
}
