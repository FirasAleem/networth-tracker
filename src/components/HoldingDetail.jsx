import { useState, useEffect, useMemo, useRef } from 'react'
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts'
import { X, Plus, Trash2 } from 'lucide-react'
import RiyalSymbol from './RiyalSymbol'
import Sar from './Sar'
import { Note, SectionTitle, Segmented } from './ui'
import { Native, pctOf } from './DashboardHoldings'
import { fmtMoney, fmtQty, fmtShort } from '../lib/format'
import { useEditing } from '../lib/edit'
import { RANGES as ALL_RANGES, cutoffFor, fmtDate } from '../lib/dates'

// The detail chart starts at 1M (no 1D / 1W).
const RANGES = ALL_RANGES.filter(r => !r.days || r.days >= 30)

export default function HoldingDetail({ holding, usdToSar = 3.75, onClose, onUpdate }) {
  const [raw, setRaw] = useState([])
  const [mode, setMode] = useState('price') // 'value' | 'price'
  const [range, setRange] = useState('Max')
  const [scope, setScope] = useState('owned') // 'owned' (since bought) | 'all'
  const [loading, setLoading] = useState(true)
  const [lots, setLots] = useState([])
  const [lotForm, setLotForm] = useState({ quantity: '', cost_price: '', purchase_date: '' })
  const [txns, setTxns] = useState([])
  const [allTrades, setAllTrades] = useState(false)
  const box = useRef(null)
  // A real dialog: Escape closes it, the keyboard stays inside, and the page behind holds still.
  useEffect(() => {
    if (!box.current.open) box.current.showModal()
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = overflow }
  }, [])

  const editing = useEditing()
  const hasPurchase = !!holding.purchase_date

  const rate = holding.currency === 'USD' ? usdToSar : 1
  const sar = holding.currency === 'SAR'

  useEffect(() => {
    setLoading(true)
    fetch(`/api/price-history/${encodeURIComponent(holding.ticker)}?from=2019-01-01`)
      .then(r => r.json())
      .then(d => setRaw(Array.isArray(d) ? d : []))
      .catch(() => setRaw([]))
      .finally(() => setLoading(false))
  }, [holding.ticker])

  useEffect(() => {
    fetch(`/api/holdings/${holding.id}/lots`).then(r => r.json())
      .then(d => setLots(Array.isArray(d) ? d : [])).catch(() => setLots([]))
  }, [holding.id])

  useEffect(() => {
    fetch('/api/transactions').then(r => r.json())
      .then(d => setTxns(Array.isArray(d) ? d : [])).catch(() => setTxns([]))
  }, [])

  // Trade history surfaced from existing transactions by keyword match on the
  // ticker + the distinctive last word of the name (e.g. "Aramco", not "Saudi").
  // ponytail: heuristic match, ≥4 chars to avoid junk substrings; misses trades
  // logged under a generic label (e.g. "Abyan — free shares").
  const lastWord = (holding.name || '').trim().split(/\s+/).pop()?.toLowerCase() || ''
  const tradeKw = [holding.ticker.replace(/\..*/, '').toLowerCase(), lastWord]
    .filter(k => k.length >= 4)
    .filter((k, i, a) => a.indexOf(k) === i)
  const trades = txns.filter(t => {
    const s = `${t.description || ''} ${t.category || ''}`.toLowerCase()
    return tradeKw.some(k => s.includes(k))
  })

  async function addLot(e) {
    e.preventDefault()
    const body = { quantity: parseFloat(lotForm.quantity), cost_price: parseFloat(lotForm.cost_price) || 0, purchase_date: lotForm.purchase_date || null }
    if (!(body.quantity > 0)) return
    const r = await fetch(`/api/holdings/${holding.id}/lots`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (r.ok) { setLots(await r.json()); setLotForm({ quantity: '', cost_price: '', purchase_date: '' }); onUpdate?.() }
  }

  async function deleteLot(l) {
    if (!confirm(`Delete the purchase of ${fmtQty(l.quantity)} at ${fmtMoney(l.cost_price)}? This can't be undone.`)) return
    const r = await fetch(`/api/lots/${l.id}`, { method: 'DELETE' })
    if (r.ok) { setLots(await r.json()); onUpdate?.() }
    else alert((await r.json().catch(() => ({}))).error || 'Could not delete lot')
  }

  // Derive from lots so the totals update live (the holding prop is a stale snapshot).
  const lotQty = lots.reduce((s, l) => s + l.quantity, 0)
  const lotAvg = lotQty ? lots.reduce((s, l) => s + l.quantity * l.cost_price, 0) / lotQty : 0

  const { series, change, pct } = useMemo(() => {
    if (raw.length === 0) return { series: [], change: 0, pct: 0 }
    // "Since bought" clamps to the purchase date; "all" shows full history.
    const floor = (scope === 'owned' && holding.purchase_date) ? holding.purchase_date : null
    const owned = floor ? raw.filter(d => d.date >= floor) : raw
    if (owned.length === 0) return { series: [], change: 0, pct: 0 }
    const r = RANGES.find(x => x.key === range)
    const cutoff = cutoffFor(r)
    let start = 0
    if (cutoff) {
      const i = owned.findIndex(d => d.date >= cutoff)
      start = i === -1 ? owned.length - 1 : i
    }
    const slice = owned.slice(start)
    const series = slice.map(d => {
      // With lots, use the quantity held on that date (undated lots count as always held).
      const qty = lots.length
        ? lots.reduce((s, l) => s + (!l.purchase_date || l.purchase_date <= d.date ? l.quantity : 0), 0)
        : holding.quantity
      return {
        date: d.date,
        price: d.close,
        value: d.close * qty * rate, // value always in SAR
      }
    })
    const key = mode === 'value' ? 'value' : 'price'
    const first = series[0]?.[key] ?? 0
    const last = series[series.length - 1]?.[key] ?? 0
    const change = last - first
    const pct = first ? (change / Math.abs(first)) * 100 : null // no % against a zero start
    return { series, change, pct }
  }, [raw, range, mode, scope, holding.quantity, holding.purchase_date, rate, lots])

  const isUp = change >= 0
  // Cost reference: price mode → cost per share (native); value mode → cost value (SAR)
  const costRef = mode === 'price'
    ? (holding.cost_price || null)
    : (holding.isFree ? null : holding.cost_price * holding.quantity * rate)

  const Money = ({ v, native }) => native && !sar
    ? <span>${fmtMoney(v)}</span>
    : <span className="inline-flex items-center gap-1"><RiyalSymbol size={13} className="opacity-70" />{fmtMoney(v)}</span>

  const CustomTooltip = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null
    const v = payload[0].value
    return (
      <div className="glass rounded-lg px-3 py-2 text-sm">
        <p className="text-slate-400">{fmtDate(label)}</p>
        <p className="text-white font-medium">
          {mode === 'price' ? <Money v={v} native /> : <Money v={v} />}
        </p>
      </div>
    )
  }

  return (
    <dialog
      ref={box}
      aria-labelledby="holding-name"
      onCancel={e => { e.preventDefault(); onClose() }}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
      className="m-0 mt-auto sm:m-auto w-full max-w-none sm:max-w-2xl max-h-[92dvh] p-0 overflow-y-auto overscroll-contain scrollbar-thin bg-dark-800 text-inherit border border-dark-600 rounded-t-2xl sm:rounded-2xl backdrop:bg-black/70 animate-fade-in"
    >
      <div className="pb-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 p-6 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 id="holding-name" className="text-xl font-semibold text-white">{holding.name || holding.ticker}</h2>
              {holding.isFree && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-dark-600 text-slate-300">Free</span>
              )}
            </div>
            <p className="text-sm text-slate-500">{holding.ticker} · {holding.account}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-2 -mr-2 -mt-2 text-slate-400 hover:text-white rounded-lg hover:bg-dark-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-dark-600/50 mx-6 rounded-xl overflow-hidden">
          {[
            { label: 'Price', node: <Money v={holding.currentPrice} native /> },
            { label: 'Quantity', node: fmtQty(holding.quantity) },
            { label: 'Value', node: <Money v={holding.marketValue} native /> },
            {
              label: 'Profit',
              node: holding.isFree ? 'Free' : <span className={holding.pnl >= 0 ? 'text-gain' : 'text-loss'}>{pctOf(holding)}</span>
            },
          ].map(s => (
            <div key={s.label} className="bg-dark-800 p-3">
              <p className="text-xs text-slate-500 mb-1">{s.label}</p>
              <p className="text-sm font-medium text-white">{s.node}</p>
            </div>
          ))}
        </div>

        {/* Purchase info */}
        <div className="px-6 pt-4 flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-slate-400">
          {!holding.isFree && (
            <span>Bought at <Native value={holding.cost_price} currency={holding.currency} /> a share</span>
          )}
          {holding.purchase_date && (
            <span>Since {fmtDate(holding.purchase_date)}</span>
          )}
        </div>

        {/* Mode toggle + change */}
        <div className="px-6 pt-5 flex items-center justify-between gap-4 flex-wrap">
          <Segmented label="Chart" options={[['price', 'Share price'], ['value', 'Total value']]} value={mode} onChange={setMode} />
          {series.length >= 2 && (
            <p className="text-sm text-slate-400">
              <span className={`font-medium ${isUp ? 'text-gain' : 'text-loss'}`}><Native value={change} currency={mode === 'price' ? holding.currency : 'SAR'} size={10} sign /></span>
              {pct != null && ` · ${isUp ? '+' : '−'}${Math.abs(pct).toFixed(1)}%`}
            </p>
          )}
        </div>

        {/* Range + scope */}
        <div className="px-6 pt-3 flex items-center justify-between gap-3 flex-wrap">
          <Segmented fill label="Range" options={RANGES.map(r => [r.key, r.key])} value={range} onChange={setRange} />
          {hasPurchase && <Segmented label="History" options={[['owned', 'Since bought'], ['all', 'All history']]} value={scope} onChange={setScope} />}
        </div>

        {/* Chart */}
        <div className="px-6 pt-4">
          {loading ? (
            <div className="h-[260px] flex items-center justify-center text-slate-500 text-sm">Loading…</div>
          ) : series.length < 2 ? (
            <div className="h-[260px] flex items-center justify-center text-slate-500 text-sm">No price history available</div>
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={series} margin={{ top: 4, right: 26, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="hdGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={isUp ? '#30D158' : '#FF453A'} stopOpacity={0.25} />
                    <stop offset="100%" stopColor={isUp ? '#30D158' : '#FF453A'} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="date" axisLine={false} tickLine={false} minTickGap={64}
                  tick={{ fontSize: 11, fill: '#7c8799' }}
                  tickFormatter={d => new Date(d).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}
                />
                <YAxis
                  axisLine={false} tickLine={false} width={48}
                  tick={{ fontSize: 11, fill: '#7c8799' }}
                  domain={['auto', 'auto']}
                  tickFormatter={fmtShort}
                />
                <Tooltip content={<CustomTooltip />} />
                {costRef != null && (
                  <ReferenceLine y={costRef} stroke="#64748b" strokeDasharray="4 4" strokeOpacity={0.6} />
                )}
                <Area
                  type="monotone"
                  dataKey={mode === 'value' ? 'value' : 'price'}
                  stroke={isUp ? '#30D158' : '#FF453A'}
                  strokeWidth={2}
                  fill="url(#hdGrad)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
          {costRef != null && series.length >= 2 && (
            <p className="text-xs text-slate-500 mt-2">The dashed line is what you paid</p>
          )}
        </div>
        {/* Purchase lots */}
        {(lots.length > 0 || editing) && <div className="px-6 pt-5">
          <div className="mb-2"><SectionTitle>Purchases</SectionTitle></div>
          {lots.length > 0 && (
            <div className="space-y-1 mb-3">
              {lots.map(l => (
                <div key={l.id} className="flex items-center justify-between text-sm bg-dark-700/50 rounded-lg px-3 py-2">
                  <span className="text-slate-300">
                    {fmtQty(l.quantity)} at <Native value={l.cost_price} currency={holding.currency} />
                  </span>
                  <span className="inline-flex items-center gap-3">
                    <span className="text-slate-500 text-xs">{l.purchase_date ? fmtDate(l.purchase_date) : ''}</span>
                    {editing && lots.length > 1 && (
                      <button onClick={() => deleteLot(l)} aria-label="Delete this purchase" className="p-1.5 -m-1.5 text-slate-500 hover:text-loss"><Trash2 size={13} /></button>
                    )}
                  </span>
                </div>
              ))}
              <p className="text-xs text-slate-500 pt-1">
                {fmtQty(lotQty)} in all, at <Native value={lotAvg} currency={holding.currency} size={8} /> a share on average
              </p>
            </div>
          )}
          {editing && <form onSubmit={addLot} className="flex flex-wrap items-end gap-2">
            <input type="number" step="any" required value={lotForm.quantity} onChange={e => setLotForm({ ...lotForm, quantity: e.target.value })} placeholder="Qty" className="w-20 px-2 py-1.5 bg-dark-700 border border-dark-500 rounded-lg text-white text-sm focus:outline-none focus:border-accent" />
            <input type="number" step="any" value={lotForm.cost_price} onChange={e => setLotForm({ ...lotForm, cost_price: e.target.value })} placeholder={sar ? 'Price' : '$ Price'} className="w-24 px-2 py-1.5 bg-dark-700 border border-dark-500 rounded-lg text-white text-sm focus:outline-none focus:border-accent" />
            <input type="date" value={lotForm.purchase_date} onChange={e => setLotForm({ ...lotForm, purchase_date: e.target.value })} className="px-2 py-1.5 bg-dark-700 border border-dark-500 rounded-lg text-white text-sm focus:outline-none focus:border-accent" />
            <button type="submit" className="inline-flex items-center gap-1 px-3 py-1.5 bg-accent hover:bg-accent-light text-white rounded-lg text-sm font-medium"><Plus size={14} /> Add purchase</button>
          </form>}
          {editing && lots.length === 0 && (
            <p className="text-xs text-slate-500 mt-2">The first purchase you add keeps the current quantity as an earlier one, then blends in the new buy.</p>
          )}
        </div>}

        {/* Trade history (from transactions) */}
        {trades.length > 0 && (
          <div className="px-6 pt-5">
            <div className="mb-2"><SectionTitle>In Transactions</SectionTitle></div>
            <div className="space-y-1">
              {(allTrades ? trades : trades.slice(0, 5)).map(t => (
                <div key={t.id} className="flex items-center justify-between gap-3 text-sm bg-dark-700/50 rounded-lg px-3 py-2">
                  <div className="min-w-0">
                    <span className="text-slate-300">{t.category || ''}</span>
                    <Note className="text-xs text-slate-500">{(t.description || '').split(' — ').filter(part => part !== t.category).join(', ')}</Note>
                  </div>
                  <span className="inline-flex items-center gap-3 shrink-0">
                    <span className="text-slate-500 text-xs">{fmtDate(t.date)}</span>
                    <span className={t.type === 'income' ? 'text-gain' : 'text-white'}><Sar value={t.type === 'income' ? Math.abs(t.amount) : -Math.abs(t.amount)} size={10} sign /></span>
                  </span>
                </div>
              ))}
            </div>
            {trades.length > 5 && (
              <button type="button" onClick={() => setAllTrades(a => !a)} aria-expanded={allTrades} className="mt-1 py-2 text-sm text-accent-light hover:text-white">{allTrades ? 'Show less' : `Show all ${trades.length}`}</button>
            )}
          </div>
        )}

      </div>
    </dialog>
  )
}
