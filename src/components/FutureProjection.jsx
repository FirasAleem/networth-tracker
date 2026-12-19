import { useState, useEffect, useMemo, Fragment } from 'react'
import {
  ComposedChart, Area, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine,
} from 'recharts'
import {
  ArrowLeft, Sparkles, TrendingUp, PiggyBank, CalendarClock, SlidersHorizontal,
  AlertTriangle, Info, ChevronRight, RotateCcw, Landmark, BarChart3,
} from 'lucide-react'
import Sar from './Sar'
import RiyalSymbol from './RiyalSymbol'
import { Toggle } from './ui'
import { fmtMoney } from '../lib/format'
import { fmtDate, today } from '../lib/dates'
import { buildFutureProjection } from '../lib/projection'

const HORIZONS = [
  { months: 6, label: '6M' },
  { months: 12, label: '1Y' },
  { months: 24, label: '2Y' },
  { months: 36, label: '3Y' },
]

const RETURN_PRESETS = [0, 5, 7, 10]
const FLOW_PRESETS = [0, 2500, 5000]

const KIND_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'outflows', label: 'Installments & Cards' },
  { id: 'yield', label: 'Yield & Dividends' },
  { id: 'pending', label: 'Pending' },
]

const LINE_SERIES = [
  { key: 'gross', label: 'Gross Assets', color: '#FFD60A' },
  { key: 'net', label: 'True Net', color: '#FF375F' },
  { key: 'investments', label: 'Investments', color: '#FF9F0A' },
  { key: 'liquid', label: 'Bank + Savings', color: '#32ADE6' },
  { key: 'cash', label: 'Bank Only', color: '#30D158' },
]

function CustomTooltip({ active, payload, label, mode }) {
  if (!active || !payload?.length) return null
  const pt = payload[0]?.payload
  if (!pt) return null
  return (
    <div className="rounded-xl bg-[#1c1c20] border border-white/15 px-3.5 py-2.5 text-xs shadow-2xl min-w-[205px]">
      <p className="text-white font-semibold mb-1.5">{fmtDate(label)}</p>
      <div className="space-y-1">
        {mode === 'stacked' ? (
          <>
            <div className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-slate-300"><span className="size-2 rounded-full bg-[#FF9F0A]" />Investments</span>
              <span className="font-medium text-white tabular-nums">{fmtMoney(pt.investments)}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-slate-300"><span className="size-2 rounded-full bg-[#32ADE6]" />Savings</span>
              <span className="font-medium text-white tabular-nums">{fmtMoney(pt.rawSavings ?? pt.savings)}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-slate-300"><span className="size-2 rounded-full bg-[#30D158]" />Bank &amp; Cash</span>
              <span className="font-medium text-white tabular-nums">{fmtMoney(pt.rawBankCash ?? pt.bankCash)}</span>
            </div>
            <div className="pt-1.5 mt-1.5 border-t border-white/10 flex items-center justify-between gap-4">
              <span className="text-slate-300 font-medium">Gross Assets</span>
              <span className="font-semibold text-white tabular-nums">{fmtMoney(pt.gross)}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-[#FF6482]"><span className="size-2 rounded-full bg-[#FF375F]" />True Net</span>
              <span className="font-semibold text-[#FF6482] tabular-nums">{fmtMoney(pt.net)}</span>
            </div>
          </>
        ) : (
          payload.map(entry => (
            <div key={entry.dataKey} className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-slate-300">
                <span className="size-2 rounded-full" style={{ background: entry.color }} />
                {entry.name}
              </span>
              <span className="font-medium text-white tabular-nums">{fmtMoney(entry.value)}</span>
            </div>
          ))
        )}
      </div>
    </div>
  )
}

export default function FutureProjection({ summary, onBack }) {
  const [months, setMonths] = useState(12)
  const [forecast, setForecast] = useState(null)
  const [loading, setLoading] = useState(true)
  const [chartMode, setChartMode] = useState('stacked')
  const [investPct, setInvestPct] = useState(0)
  const [monthlyFlow, setMonthlyFlow] = useState(0)
  const [includeProfit, setIncludeProfit] = useState(true)
  const [includeDividends, setIncludeDividends] = useState(true)
  const [includeExpected, setIncludeExpected] = useState(true)
  const [settleDebts, setSettleDebts] = useState(false)
  const [accountOverrides, setAccountOverrides] = useState({})
  const [kindFilter, setKindFilter] = useState('all')
  const [showAllEvents, setShowAllEvents] = useState(false)

  const summaryKey = JSON.stringify([
    summary?.gross?.toFixed(0),
    summary?.netWorth?.toFixed(0),
    summary?.pending?.length,
    summary?.installments?.map(p => [p.id, p.paid]),
  ])

  useEffect(() => {
    let alive = true
    setLoading(true)
    fetch(`/api/forecast?months=${months}`)
      .then(r => r.json())
      .then(d => { if (alive) { setForecast(d); setLoading(false) } })
      .catch(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [months, summaryKey])

  const proj = useMemo(() => buildFutureProjection({
    forecast,
    summary,
    today: today(),
    months,
    investAnnualPct: Number(investPct) || 0,
    monthlyContribution: Number(monthlyFlow) || 0,
    includeExpected,
    includeProfit,
    includeDividends,
    settleDebts,
    autoSweep: true,
    accountOverrides,
  }), [forecast, summary, months, investPct, monthlyFlow, includeExpected, includeProfit, includeDividends, settleDebts, accountOverrides])

  const hasAccountChanges = Object.keys(accountOverrides).length > 0
  const isModeled = investPct !== 0 || monthlyFlow !== 0 || settleDebts || !includeProfit || !includeDividends || !includeExpected || hasAccountChanges

  const resetModel = () => {
    setInvestPct(0)
    setMonthlyFlow(0)
    setIncludeProfit(true)
    setIncludeDividends(true)
    setIncludeExpected(true)
    setSettleDebts(false)
    setAccountOverrides({})
  }

  const toggleAccount = (name, enabled) => {
    setAccountOverrides(prev => {
      const next = { ...prev }
      const cur = { ...(next[name] || {}), enabled }
      if (cur.enabled !== false && cur.balance == null && cur.rate == null) delete next[name]
      else next[name] = cur
      return next
    })
  }

  const setAccountBalance = (name, valStr) => {
    setAccountOverrides(prev => {
      const next = { ...prev }
      const bal = valStr === '' ? null : Math.max(0, Number(valStr) || 0)
      const cur = { ...(next[name] || {}), balance: bal }
      if (cur.enabled !== false && cur.balance == null && cur.rate == null) delete next[name]
      else next[name] = cur
      return next
    })
  }

  const filteredEvents = useMemo(() => {
    if (!proj) return []
    return proj.events.filter(e => {
      if (kindFilter === 'outflows') return e.kind === 'installment' || e.kind === 'card' || e.kind === 'debt'
      if (kindFilter === 'yield') return e.kind === 'profit' || e.kind === 'dividend' || e.kind === 'growth'
      if (kindFilter === 'pending') return e.kind === 'pending' || e.kind === 'contribution'
      return true
    })
  }, [proj, kindFilter])

  const SHOWN = 14
  const visibleEvents = showAllEvents ? filteredEvents : filteredEvents.slice(0, SHOWN)

  const thisYear = today().slice(0, 4)
  const fmtMonth = d => new Date(`${d}T12:00`).toLocaleDateString('en-GB', {
    month: 'long',
    ...(d.slice(0, 4) !== thisYear && { year: 'numeric' }),
  })
  const fmtDay = d => new Date(`${d}T12:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })

  const horizonLabel = HORIZONS.find(h => h.months === months)?.label || `${months}M`
  const passiveGain = proj ? proj.totals.savingsProfit + proj.totals.dividends + proj.totals.investmentGrowth : 0
  const totalOutflows = proj ? proj.totals.installmentsOut + proj.totals.cardsOut + proj.totals.debtSettlement : 0

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl glass glass-hover text-sm text-slate-200 hover:text-white transition-colors"
          >
            <ArrowLeft size={15} />
            Dashboard
          </button>
          <div>
            <h1 className="text-lg sm:text-xl font-semibold text-white inline-flex items-center gap-2">
              <Sparkles size={18} className="text-[#409CFF]" />
              Future Projection
            </h1>
            <p className="text-xs text-slate-400">
              Full portfolio: Bank, Cash, Savings, Investments, Dividends &amp; Installments
            </p>
          </div>
        </div>

        <div role="group" aria-label="Projection horizon" className="flex gap-1 p-1 glass rounded-xl">
          {HORIZONS.map(h => (
            <button
              key={h.months}
              type="button"
              onClick={() => setMonths(h.months)}
              aria-pressed={months === h.months}
              className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
                months === h.months
                  ? 'bg-[#0A84FF] text-white'
                  : 'text-slate-400 hover:text-white hover:bg-[#1c1c20]'
              }`}
            >
              {h.label}
            </button>
          ))}
        </div>
      </div>

      {loading && !proj ? (
        <div className="glass rounded-2xl p-12 flex items-center justify-center">
          <div className="w-7 h-7 border-2 border-[#0A84FF] border-t-transparent rounded-full animate-spin" />
        </div>
      ) : proj && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="glass rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-[#FFD60A] uppercase tracking-wider">Projected Gross ({horizonLabel})</span>
                <TrendingUp size={16} className="text-[#FFD60A]" />
              </div>
              <p className="text-xl xl:text-2xl font-bold text-white tabular-nums">
                <Sar value={proj.end.gross} size={16} />
              </p>
              <p className={`mt-1.5 text-xs font-medium leading-snug ${proj.deltas.gross >= 0 ? 'text-[#30D158]' : 'text-[#FF6961]'}`}>
                <Sar value={proj.deltas.gross} size={10} sign /> ({proj.deltas.grossPct >= 0 ? '+' : ''}{proj.deltas.grossPct.toFixed(1)}%) vs today
              </p>
            </div>

            <div className="glass rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-[#FF6482] uppercase tracking-wider">True Net ({horizonLabel})</span>
                <Landmark size={16} className="text-[#FF6482]" />
              </div>
              <p className="text-xl xl:text-2xl font-bold text-white tabular-nums">
                <Sar value={proj.end.net} size={16} />
              </p>
              <p className={`mt-1.5 text-xs font-medium leading-snug ${proj.deltas.net >= 0 ? 'text-[#30D158]' : 'text-[#FF6961]'}`}>
                <Sar value={proj.deltas.net} size={10} sign /> ({proj.deltas.netPct >= 0 ? '+' : ''}{proj.deltas.netPct.toFixed(1)}%) net change
              </p>
            </div>

            <div className="glass rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-[#30D158] uppercase tracking-wider">Yield &amp; Growth</span>
                <PiggyBank size={16} className="text-[#30D158]" />
              </div>
              <p className="text-xl xl:text-2xl font-bold text-[#30D158] tabular-nums">
                <Sar value={passiveGain} size={16} sign />
              </p>
              <p className="mt-1.5 text-xs text-slate-400 leading-snug">
                Savings <Sar value={proj.totals.savingsProfit} size={9} />
                {proj.totals.dividends > 0 && <> · Div <Sar value={proj.totals.dividends} size={9} /></>}
                {proj.totals.investmentGrowth !== 0 && <> · Inv <Sar value={proj.totals.investmentGrowth} size={9} sign /></>}
              </p>
            </div>

            <div className="glass rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-[#FF6961] uppercase tracking-wider">Scheduled Outflows</span>
                <CalendarClock size={16} className="text-[#FF6961]" />
              </div>
              <p className="text-xl xl:text-2xl font-bold text-white tabular-nums">
                <Sar value={totalOutflows} size={16} />
              </p>
              <p className="mt-1.5 text-xs text-slate-400 leading-snug">
                Installments <Sar value={proj.totals.installmentsOut} size={9} />
                {proj.totals.cardsOut > 0 && <> · Cards <Sar value={proj.totals.cardsOut} size={9} /></>}
              </p>
            </div>
          </div>

          <div className="glass rounded-2xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  Projected Portfolio Through {fmtDate(proj.end.date)}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {chartMode === 'stacked'
                    ? 'Stacked Bank & Cash, Savings, and Investments with True Net line (card bills auto-swept from savings)'
                    : 'Compare individual buckets and total net worth lines'}
                </p>
              </div>
              <div role="group" aria-label="Chart style" className="flex gap-1 p-0.5 rounded-lg bg-[#1c1c20]">
                {[['stacked', 'Stacked Total'], ['lines', 'Lines']].map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setChartMode(id)}
                    aria-pressed={chartMode === id}
                    className={`px-3 h-7 rounded-md text-xs font-medium transition-colors ${
                      chartMode === id ? 'bg-[#2c2c32] text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {(proj.alerts.firstShort || proj.alerts.topUpNeeded > 0.01) && (
              <div className={`mb-4 flex items-start gap-3 rounded-xl px-4 py-3 text-xs sm:text-sm ${
                proj.alerts.firstShort
                  ? 'bg-[#FF9F0A]/12 border border-[#FF9F0A]/30 text-[#FFD60A]'
                  : 'bg-[#1c1c20] border border-white/[0.08] text-slate-300'
              }`}>
                {proj.alerts.firstShort
                  ? <AlertTriangle size={16} className="shrink-0 mt-0.5 text-[#FF9F0A]" />
                  : <Info size={16} className="shrink-0 mt-0.5 text-[#32ADE6]" />}
                <p className="leading-relaxed">
                  {proj.alerts.firstShort
                    ? <>Bank and savings together run short on {fmtDate(proj.alerts.firstShort.date)} ({proj.alerts.firstShort.label}).</>
                    : <>Bills exceed checking starting {fmtDate(proj.alerts.firstBankLow.date)} ({proj.alerts.firstBankLow.label}). About <Sar value={proj.alerts.topUpNeeded} /> auto-sweeps from savings across {horizonLabel} to cover them.</>}
                </p>
              </div>
            )}

            <div className="h-64 sm:h-80 -ml-1">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={proj.chartSeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="fpInv" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#FF9F0A" stopOpacity={0.50} />
                      <stop offset="100%" stopColor="#FF9F0A" stopOpacity={0.14} />
                    </linearGradient>
                    <linearGradient id="fpSav" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#32ADE6" stopOpacity={0.48} />
                      <stop offset="100%" stopColor="#32ADE6" stopOpacity={0.12} />
                    </linearGradient>
                    <linearGradient id="fpCash" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#30D158" stopOpacity={0.48} />
                      <stop offset="100%" stopColor="#30D158" stopOpacity={0.14} />
                    </linearGradient>
                  </defs>
                  <XAxis
                    dataKey="date"
                    tickFormatter={d => fmtDate(d, months > 12)}
                    tick={{ fontSize: 11, fill: '#9898a6' }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={42}
                  />
                  <YAxis
                    tickFormatter={v => (v ? `${Math.round(v / 1000)}k` : '0')}
                    tick={{ fontSize: 11, fill: '#9898a6' }}
                    axisLine={false}
                    tickLine={false}
                    width={44}
                    domain={chartMode === 'stacked' ? [0, 'auto'] : ['auto', 'auto']}
                  />
                  <ReferenceLine y={0} stroke="#2c2c32" />
                  <Tooltip content={<CustomTooltip mode={chartMode} />} />

                  {chartMode === 'stacked' && (
                    <Area type="monotone" dataKey="bankCash" stackId="a" name="Bank & Cash" stroke="#30D158" strokeWidth={1.6} fill="url(#fpCash)" isAnimationActive={false} />
                  )}
                  {chartMode === 'stacked' && (
                    <Area type="monotone" dataKey="savings" stackId="a" name="Savings" stroke="#32ADE6" strokeWidth={1.6} fill="url(#fpSav)" isAnimationActive={false} />
                  )}
                  {chartMode === 'stacked' && (
                    <Area type="monotone" dataKey="investments" stackId="a" name="Investments" stroke="#FF9F0A" strokeWidth={1.8} fill="url(#fpInv)" isAnimationActive={false} />
                  )}
                  {chartMode === 'stacked' && (
                    <Line type="monotone" dataKey="net" name="True Net" stroke="#FF375F" strokeWidth={2.4} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
                  )}
                  {chartMode === 'lines' && LINE_SERIES.map(s => (
                    <Line
                      key={s.key}
                      type="monotone"
                      dataKey={s.key}
                      name={s.label}
                      stroke={s.color}
                      strokeWidth={s.key === 'gross' || s.key === 'net' ? 2.2 : 1.7}
                      strokeDasharray={s.key === 'net' ? '5 4' : undefined}
                      dot={false}
                      isAnimationActive={false}
                    />
                  ))}
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-slate-300">
              {chartMode === 'stacked' ? (
                <>
                  <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-[#30D158]" />Bank &amp; Cash</span>
                  <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-[#32ADE6]" />Savings &amp; Deposits</span>
                  <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-[#FF9F0A]" />Investments</span>
                  <span className="inline-flex items-center gap-1.5 text-[#FF6482]"><span className="w-3.5 h-0.5 bg-[#FF375F] rounded-full" />True Net</span>
                </>
              ) : (
                LINE_SERIES.map(s => (
                  <span key={s.key} className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full" style={{ background: s.color }} />
                    {s.label}
                  </span>
                ))
              )}
            </div>
          </div>

          <div className="glass rounded-2xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div className="inline-flex items-center gap-2 text-sm font-medium text-white">
                <SlidersHorizontal size={15} className="text-[#409CFF]" />
                Model Assumptions <span className="text-xs font-normal text-slate-400">(exploration only, never edits your data)</span>
              </div>
              {isModeled && (
                <button
                  type="button"
                  onClick={resetModel}
                  className="inline-flex items-center gap-1 text-xs text-[#409CFF] hover:text-white transition-colors"
                >
                  <RotateCcw size={13} /> Reset to baseline
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <span className="block text-xs text-slate-400 mb-2">Expected annual investment return</span>
                <div className="flex flex-wrap items-center gap-2">
                  {RETURN_PRESETS.map(pct => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setInvestPct(pct)}
                      aria-pressed={investPct === pct}
                      className={`px-3 h-8 rounded-lg text-xs font-medium transition-colors ${
                        investPct === pct
                          ? 'bg-[#FF9F0A] text-black font-semibold'
                          : 'bg-[#1c1c20] text-slate-300 hover:bg-[#27272d]'
                      }`}
                    >
                      {pct === 0 ? '0% (flat)' : `+${pct}%`}
                    </button>
                  ))}
                  <label className="inline-flex items-center gap-1 bg-[#1c1c20] border border-white/10 rounded-lg px-2.5 h-8 text-xs">
                    <input
                      type="number"
                      step="0.5"
                      min="-50"
                      max="50"
                      value={investPct}
                      onChange={e => setInvestPct(Number(e.target.value) || 0)}
                      aria-label="Custom annual investment return percent"
                      className="w-12 bg-transparent text-white text-right focus:outline-none tabular-nums"
                    />
                    <span className="text-slate-400">%/yr</span>
                  </label>
                </div>
              </div>

              <div>
                <span className="block text-xs text-slate-400 mb-2">Monthly net savings / cashflow</span>
                <div className="flex flex-wrap items-center gap-2">
                  {FLOW_PRESETS.map(v => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setMonthlyFlow(v)}
                      aria-pressed={monthlyFlow === v}
                      className={`px-3 h-8 rounded-lg text-xs font-medium transition-colors ${
                        monthlyFlow === v
                          ? 'bg-[#30D158] text-black font-semibold'
                          : 'bg-[#1c1c20] text-slate-300 hover:bg-[#27272d]'
                      }`}
                    >
                      {v === 0 ? '0' : `+${v.toLocaleString()}`}
                    </button>
                  ))}
                  <label className="inline-flex items-center gap-1 bg-[#1c1c20] border border-white/10 rounded-lg px-2.5 h-8 text-xs">
                    <RiyalSymbol size={10} className="text-slate-400" />
                    <input
                      type="number"
                      step="250"
                      value={monthlyFlow}
                      onChange={e => setMonthlyFlow(Number(e.target.value) || 0)}
                      aria-label="Custom monthly cashflow in SAR"
                      className="w-20 bg-transparent text-white text-right focus:outline-none tabular-nums"
                    />
                    <span className="text-slate-400">/mo</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-white/[0.08] flex flex-wrap gap-x-6 gap-y-3">
              <Toggle label="Savings profit & rewards" checked={includeProfit} onChange={setIncludeProfit} />
              <Toggle label="Dividends" checked={includeDividends} onChange={setIncludeDividends} />
              <Toggle label="Expected pending" checked={includeExpected} onChange={setIncludeExpected} />
              {(summary?.debts?.total || 0) > 0 && (
                <Toggle label="Settle friend debts now" checked={settleDebts} onChange={setSettleDebts} />
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <div className="glass rounded-2xl p-5 sm:p-6 space-y-5">
              <div>
                <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider inline-flex items-center gap-2">
                  <BarChart3 size={15} className="text-[#32ADE6]" />
                  Where Your Money Earns ({horizonLabel})
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Toggle any savings account off or change its earning balance to test what-if scenarios
                </p>
              </div>

              {proj.yieldSources.length === 0 ? (
                <p className="text-sm text-slate-400">No earning sources enabled under current toggles.</p>
              ) : (
                <div className="divide-y divide-white/[0.08]">
                  {proj.yieldSources.map(src => {
                    const ov = accountOverrides[src.name] || {}
                    return (
                      <div key={`${src.kind}-${src.name}`} className={`py-3.5 ${src.enabled ? '' : 'opacity-50'}`}>
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className={`size-2.5 rounded-full shrink-0 ${
                                src.kind === 'holding' ? 'bg-[#FF9F0A]' : src.kind === 'deposit' ? 'bg-[#FFD60A]' : 'bg-[#32ADE6]'
                              }`} />
                              <span className="text-sm font-medium text-white truncate">{src.name}</span>
                              {src.interactive && (
                                <button
                                  type="button"
                                  onClick={() => toggleAccount(src.name, !src.enabled)}
                                  aria-pressed={src.enabled}
                                  className={`text-[11px] px-2 py-0.5 rounded-full font-medium transition-colors ${
                                    src.enabled
                                      ? 'bg-[#30D158]/15 text-[#30D158] hover:bg-[#30D158]/25'
                                      : 'bg-[#27272d] text-slate-300 hover:bg-[#383840]'
                                  }`}
                                >
                                  {src.enabled ? 'Active' : 'Paused'}
                                </button>
                              )}
                            </div>
                            <p className="text-xs text-slate-400 mt-1 pl-4 leading-snug">
                              {src.earningBaseSar != null
                                ? <>Your share <Sar value={src.balanceSar} size={9} /> (earns on <Sar value={src.earningBaseSar} size={9} />) · {src.rateLabel}</>
                                : <>Now <Sar value={src.balanceSar} size={9} /> · {src.rateLabel}</>}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className={`text-sm font-semibold ${src.projectedSar >= 0 ? 'text-[#30D158]' : 'text-[#FF6961]'}`}>
                              <Sar value={src.projectedSar} size={10} sign />
                            </p>
                            <p className="text-xs text-slate-400">
                              → <Sar value={src.projectedEndSar} size={9} />
                            </p>
                          </div>
                        </div>

                        {src.interactive && src.enabled && (
                          <div className="mt-2.5 pl-4 flex flex-wrap items-center gap-2 text-xs">
                            <span className="text-slate-400">What-if earning balance:</span>
                            <label className="inline-flex items-center gap-1 bg-[#1c1c20] border border-white/10 rounded-lg px-2 h-7">
                              <RiyalSymbol size={9} className="text-slate-400" />
                              <input
                                type="number"
                                step="5000"
                                min="0"
                                placeholder={Math.round(src.defaultEarningBaseSar || 0).toString()}
                                value={ov.balance ?? ''}
                                onChange={e => setAccountBalance(src.name, e.target.value)}
                                aria-label={`What-if earning balance for ${src.name}`}
                                className="w-24 bg-transparent text-white text-right focus:outline-none tabular-nums"
                              />
                            </label>
                            {ov.balance != null && (
                              <button
                                type="button"
                                onClick={() => setAccountBalance(src.name, '')}
                                className="text-[#409CFF] hover:text-white"
                              >
                                Reset
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}

              <div className="pt-4 border-t border-white/[0.08]">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                  Where Everything Ends Up (Today → {horizonLabel})
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { label: 'Bank & Cash', start: proj.start.cash + proj.start.physical, end: proj.end.cash + proj.end.physical, color: '#30D158' },
                    { label: 'Savings (after bills)', start: proj.start.savings, end: proj.end.savings, color: '#32ADE6' },
                    { label: 'Investments', start: proj.start.investments, end: proj.end.investments, color: '#FF9F0A' },
                    { label: 'True Net', start: proj.start.net, end: proj.end.net, color: '#FF375F' },
                  ].map(b => {
                    const diff = b.end - b.start
                    return (
                      <div key={b.label} className="rounded-xl bg-[#1c1c20] border border-white/[0.06] p-3">
                        <div className="flex items-center gap-1.5 text-xs text-slate-400">
                          <span className="size-2 rounded-full" style={{ backgroundColor: b.color }} />
                          {b.label}
                        </div>
                        <p className="mt-1 text-sm font-semibold text-white"><Sar value={b.end} size={10} /></p>
                        <p className={`text-xs ${diff > 0.01 ? 'text-[#30D158]' : diff < -0.01 ? 'text-[#FF6961]' : 'text-slate-400'}`}>
                          {Math.abs(diff) < 0.01 ? 'Unchanged' : <Sar value={diff} size={9} sign />}
                        </p>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>

            <div className="glass rounded-2xl p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  Timeline ({filteredEvents.length})
                </h3>
                <div role="group" aria-label="Filter timeline" className="flex flex-wrap gap-1">
                  {KIND_FILTERS.map(f => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => { setKindFilter(f.id); setShowAllEvents(false) }}
                      aria-pressed={kindFilter === f.id}
                      className={`px-2.5 h-7 rounded-full text-xs font-medium transition-colors ${
                        kindFilter === f.id
                          ? 'bg-[#0A84FF]/20 text-[#409CFF] ring-1 ring-[#0A84FF]/40'
                          : 'text-slate-400 hover:text-white bg-[#1c1c20]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {visibleEvents.length === 0 ? (
                <p className="text-sm text-slate-400 py-4">No events match this filter in the selected window.</p>
              ) : (
                <div>
                  {visibleEvents.map((r, i) => {
                    const newMonth = i === 0 || visibleEvents[i - 1].date.slice(0, 7) !== r.date.slice(0, 7)
                    const dotColor =
                      r.kind === 'profit' ? '#32ADE6'
                      : r.kind === 'dividend' ? '#30D158'
                      : r.kind === 'growth' ? '#FF9F0A'
                      : r.kind === 'installment' || r.kind === 'card' || r.kind === 'debt' ? '#FF453A'
                      : '#FFD60A'
                    return (
                      <Fragment key={`${r.date}-${r.label}-${i}`}>
                        {newMonth && (
                          <p className={`${i ? 'pt-5' : ''} pb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400`}>
                            {fmtMonth(r.date)}
                          </p>
                        )}
                        <div className="flex items-center gap-3 py-2.5 border-b border-white/[0.06]">
                          <span className="w-12 shrink-0 text-xs text-slate-400 tabular-nums">{fmtDay(r.date)}</span>
                          <span className="size-2 rounded-full shrink-0" style={{ backgroundColor: dotColor }} aria-hidden />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm text-slate-100 truncate">{r.label}</p>
                            <p className="text-xs text-slate-400">
                              True net <Sar value={r.balNet} size={8} />
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className={`text-sm font-medium ${r.deltaGross >= 0 ? 'text-[#30D158]' : 'text-[#FF6961]'}`}>
                              <Sar value={r.deltaGross} size={10} sign />
                            </p>
                            <p className="text-xs text-slate-400">
                              Liquid <Sar value={r.balLiquid} size={8} />
                            </p>
                          </div>
                        </div>
                      </Fragment>
                    )
                  })}
                  {filteredEvents.length > SHOWN && (
                    <button
                      type="button"
                      onClick={() => setShowAllEvents(s => !s)}
                      aria-expanded={showAllEvents}
                      className="mt-2 inline-flex items-center gap-1 py-2 text-sm text-[#409CFF] hover:text-white"
                    >
                      {showAllEvents ? 'Show less' : `Show all ${filteredEvents.length}`}
                      <ChevronRight size={15} className={`transition-transform ${showAllEvents ? '-rotate-90' : 'rotate-90'}`} />
                    </button>
                  )}
                </div>
              )}

              {proj.undated.length > 0 && (
                <p className="mt-4 text-xs text-slate-400">
                  Undated pending items excluded until dated: {proj.undated.map(u => u.label).join(', ')}.
                </p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
