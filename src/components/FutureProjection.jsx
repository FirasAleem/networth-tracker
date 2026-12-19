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
  { key: 'gross', label: 'Total Net Worth', color: '#818cf8' },
  { key: 'net', label: 'After Debts', color: '#fbbf24' },
  { key: 'investments', label: 'Investments', color: '#c084fc' },
  { key: 'liquid', label: 'Bank + Savings', color: '#38bdf8' },
  { key: 'cash', label: 'Bank Only', color: '#34d399' },
]

function CustomTooltip({ active, payload, label, mode }) {
  if (!active || !payload?.length) return null
  const pt = payload[0]?.payload
  if (!pt) return null
  return (
    <div className="glass rounded-xl px-3.5 py-2.5 text-xs shadow-xl border border-indigo-400/25 min-w-[200px]">
      <p className="text-slate-200 font-semibold mb-1.5">{fmtDate(label)}</p>
      <div className="space-y-1">
        {mode === 'stacked' ? (
          <>
            <div className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-slate-300"><span className="size-2 rounded-full bg-indigo-400" />Investments</span>
              <span className="font-medium text-white tabular-nums">{fmtMoney(pt.investments)}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-slate-300"><span className="size-2 rounded-full bg-sky-400" />Savings</span>
              <span className="font-medium text-white tabular-nums">{fmtMoney(pt.rawSavings ?? pt.savings)}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-slate-300"><span className="size-2 rounded-full bg-emerald-400" />Bank &amp; Cash</span>
              <span className={`font-medium tabular-nums ${(pt.rawBankCash ?? pt.bankCash) < 0 ? 'text-rose-300' : 'text-white'}`}>
                {fmtMoney(pt.rawBankCash ?? pt.bankCash)}
              </span>
            </div>
            <div className="pt-1.5 mt-1.5 border-t border-dark-500 flex items-center justify-between gap-4">
              <span className="text-slate-300 font-medium">Gross Total</span>
              <span className="font-semibold text-white tabular-nums">{fmtMoney(pt.gross)}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-amber-300"><span className="size-2 rounded-full bg-amber-400" />After Debts</span>
              <span className="font-semibold text-amber-200 tabular-nums">{fmtMoney(pt.net)}</span>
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
  const [chartMode, setChartMode] = useState('stacked') // stacked | lines
  const [investPct, setInvestPct] = useState(0)
  const [monthlyFlow, setMonthlyFlow] = useState(0)
  const [includeProfit, setIncludeProfit] = useState(true)
  const [includeDividends, setIncludeDividends] = useState(true)
  const [includeExpected, setIncludeExpected] = useState(true)
  const [settleDebts, setSettleDebts] = useState(false)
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
  }), [forecast, summary, months, investPct, monthlyFlow, includeExpected, includeProfit, includeDividends, settleDebts])

  const isModeled = investPct !== 0 || monthlyFlow !== 0 || settleDebts || !includeProfit || !includeDividends || !includeExpected

  const resetModel = () => {
    setInvestPct(0)
    setMonthlyFlow(0)
    setIncludeProfit(true)
    setIncludeDividends(true)
    setIncludeExpected(true)
    setSettleDebts(false)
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
    <div className="space-y-6 animate-fade-in">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl glass hover:border-indigo-400/40 text-sm text-slate-200 hover:text-white transition-colors"
          >
            <ArrowLeft size={15} />
            Dashboard
          </button>
          <div>
            <h1 className="text-lg sm:text-xl font-semibold text-white inline-flex items-center gap-2">
              <Sparkles size={18} className="text-sky-400" />
              Future Projection
            </h1>
            <p className="text-xs text-slate-400">
              Full portfolio: Bank, Cash, Savings, Investments, Dividends &amp; Installments
            </p>
          </div>
        </div>

        {/* Horizon segmented control */}
        <div role="group" aria-label="Projection horizon" className="flex gap-1 p-1 glass rounded-xl">
          {HORIZONS.map(h => (
            <button
              key={h.months}
              type="button"
              onClick={() => setMonths(h.months)}
              aria-pressed={months === h.months}
              className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-all ${
                months === h.months
                  ? 'bg-gradient-to-r from-indigo-500 to-sky-500 text-white shadow-md shadow-indigo-500/25'
                  : 'text-slate-400 hover:text-white hover:bg-dark-600/80'
              }`}
            >
              {h.label}
            </button>
          ))}
        </div>
      </div>

      {loading && !proj ? (
        <div className="glass rounded-2xl p-12 flex items-center justify-center">
          <div className="w-7 h-7 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : proj && (
        <>
          {/* 4 Headline KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="glass kpi-indigo rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-indigo-300 uppercase tracking-wider">Projected Gross ({horizonLabel})</span>
                <TrendingUp size={16} className="text-indigo-300" />
              </div>
              <p className="text-xl xl:text-2xl font-bold text-white tabular-nums">
                <Sar value={proj.end.gross} size={16} />
              </p>
              <p className={`mt-1.5 text-xs font-medium ${proj.deltas.gross >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                <Sar value={proj.deltas.gross} size={10} sign /> ({proj.deltas.grossPct >= 0 ? '+' : ''}{proj.deltas.grossPct.toFixed(1)}%) vs today
              </p>
            </div>

            <div className="glass kpi-amber rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-amber-300 uppercase tracking-wider">After Debts ({horizonLabel})</span>
                <Landmark size={16} className="text-amber-300" />
              </div>
              <p className="text-xl xl:text-2xl font-bold text-white tabular-nums">
                <Sar value={proj.end.net} size={16} />
              </p>
              <p className={`mt-1.5 text-xs font-medium ${proj.deltas.net >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                <Sar value={proj.deltas.net} size={10} sign /> ({proj.deltas.netPct >= 0 ? '+' : ''}{proj.deltas.netPct.toFixed(1)}%) net change
              </p>
            </div>

            <div className="glass kpi-emerald rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-emerald-300 uppercase tracking-wider">Yield &amp; Growth</span>
                <PiggyBank size={16} className="text-emerald-300" />
              </div>
              <p className="text-xl xl:text-2xl font-bold text-emerald-300 tabular-nums">
                <Sar value={passiveGain} size={16} sign />
              </p>
              <p className="mt-1.5 text-xs text-slate-400 leading-snug">
                Savings <Sar value={proj.totals.savingsProfit} size={9} />
                {proj.totals.dividends > 0 && <> · Div <Sar value={proj.totals.dividends} size={9} /></>}
                {proj.totals.investmentGrowth !== 0 && <> · Inv <Sar value={proj.totals.investmentGrowth} size={9} sign /></>}
              </p>
            </div>

            <div className="glass kpi-rose rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-rose-300 uppercase tracking-wider">Scheduled Outflows</span>
                <CalendarClock size={16} className="text-rose-300" />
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

          {/* Main Interactive Projection Chart */}
          <div className="glass rounded-2xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-sm font-medium text-slate-300 uppercase tracking-wider">
                  Projected Portfolio Through {fmtDate(proj.end.date)}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {chartMode === 'stacked'
                    ? 'Stacked Bank & Cash, Savings & Deposits, and Investments with After-Debts trajectory'
                    : 'Compare individual buckets and total net worth lines'}
                </p>
              </div>
              <div role="group" aria-label="Chart style" className="flex gap-1 p-0.5 rounded-lg bg-dark-700/80">
                {[['stacked', 'Stacked Total'], ['lines', 'Lines']].map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setChartMode(id)}
                    aria-pressed={chartMode === id}
                    className={`px-3 h-7 rounded-md text-xs font-medium transition-colors ${
                      chartMode === id ? 'bg-dark-500 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {(proj.alerts.firstShort || proj.alerts.firstBankLow) && (
              <div className={`mb-4 flex items-start gap-3 rounded-xl px-4 py-3 text-sm ${
                proj.alerts.firstShort
                  ? 'bg-amber-500/12 border border-amber-400/25 text-amber-200'
                  : 'bg-sky-500/10 border border-sky-400/20 text-sky-200'
              }`}>
                {proj.alerts.firstShort
                  ? <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-300" />
                  : <Info size={16} className="shrink-0 mt-0.5 text-sky-300" />}
                <p className="leading-relaxed text-xs sm:text-sm">
                  {proj.alerts.firstShort
                    ? <>Bank and savings together run short on {fmtDate(proj.alerts.firstShort.date)} ({proj.alerts.firstShort.label}).</>
                    : <>Bank checking dips below zero on {fmtDate(proj.alerts.firstBankLow.date)} ({proj.alerts.firstBankLow.label}). Moving about <Sar value={proj.alerts.topUpNeeded} /> from savings over this window covers all bills.</>}
                </p>
              </div>
            )}

            <div className="h-64 sm:h-80 -ml-1">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={proj.chartSeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="fpInv" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#818cf8" stopOpacity={0.55} />
                      <stop offset="100%" stopColor="#818cf8" stopOpacity={0.14} />
                    </linearGradient>
                    <linearGradient id="fpSav" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#38bdf8" stopOpacity={0.52} />
                      <stop offset="100%" stopColor="#38bdf8" stopOpacity={0.12} />
                    </linearGradient>
                    <linearGradient id="fpCash" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#34d399" stopOpacity={0.52} />
                      <stop offset="100%" stopColor="#34d399" stopOpacity={0.14} />
                    </linearGradient>
                  </defs>
                  <XAxis
                    dataKey="date"
                    tickFormatter={d => fmtDate(d, months > 12)}
                    tick={{ fontSize: 11, fill: '#8b95ab' }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={42}
                  />
                  <YAxis
                    tickFormatter={v => (v ? `${Math.round(v / 1000)}k` : '0')}
                    tick={{ fontSize: 11, fill: '#8b95ab' }}
                    axisLine={false}
                    tickLine={false}
                    width={44}
                    domain={chartMode === 'stacked' ? [0, 'auto'] : ['auto', 'auto']}
                  />
                  <ReferenceLine y={0} stroke="#31364d" />
                  <Tooltip content={<CustomTooltip mode={chartMode} />} />

                  {chartMode === 'stacked' && (
                    <Area type="monotone" dataKey="bankCash" stackId="a" name="Bank & Cash" stroke="#34d399" strokeWidth={1.6} fill="url(#fpCash)" isAnimationActive={false} />
                  )}
                  {chartMode === 'stacked' && (
                    <Area type="monotone" dataKey="savings" stackId="a" name="Savings" stroke="#38bdf8" strokeWidth={1.6} fill="url(#fpSav)" isAnimationActive={false} />
                  )}
                  {chartMode === 'stacked' && (
                    <Area type="monotone" dataKey="investments" stackId="a" name="Investments" stroke="#818cf8" strokeWidth={1.8} fill="url(#fpInv)" isAnimationActive={false} />
                  )}
                  {chartMode === 'stacked' && (
                    <Line type="monotone" dataKey="net" name="After Debts" stroke="#fbbf24" strokeWidth={2.4} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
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

            {/* Chart Legend */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-slate-300">
              {chartMode === 'stacked' ? (
                <>
                  <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-emerald-400" />Bank &amp; Cash</span>
                  <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-sky-400" />Savings &amp; Deposits</span>
                  <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-indigo-400" />Investments</span>
                  <span className="inline-flex items-center gap-1.5 text-amber-200"><span className="w-3.5 h-0.5 bg-amber-400 rounded-full" />After Debts</span>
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

          {/* What-If Modeling Controls (pure client-side exploration) */}
          <div className="glass rounded-2xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div className="inline-flex items-center gap-2 text-sm font-medium text-slate-200">
                <SlidersHorizontal size={15} className="text-indigo-400" />
                Model Assumptions <span className="text-xs font-normal text-slate-400">(exploration only, never edits your data)</span>
              </div>
              {isModeled && (
                <button
                  type="button"
                  onClick={resetModel}
                  className="inline-flex items-center gap-1 text-xs text-indigo-300 hover:text-white transition-colors"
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
                          ? 'bg-indigo-500 text-white shadow-sm shadow-indigo-500/30'
                          : 'bg-dark-700 text-slate-300 hover:bg-dark-600'
                      }`}
                    >
                      {pct === 0 ? '0% (flat)' : `+${pct}%`}
                    </button>
                  ))}
                  <label className="inline-flex items-center gap-1 bg-dark-700 border border-dark-500 rounded-lg px-2.5 h-8 text-xs">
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
                          ? 'bg-emerald-500/85 text-white shadow-sm shadow-emerald-500/25'
                          : 'bg-dark-700 text-slate-300 hover:bg-dark-600'
                      }`}
                    >
                      {v === 0 ? '0' : `+${v.toLocaleString()}`}
                    </button>
                  ))}
                  <label className="inline-flex items-center gap-1 bg-dark-700 border border-dark-500 rounded-lg px-2.5 h-8 text-xs">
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

            <div className="mt-5 pt-4 border-t border-dark-600/80 flex flex-wrap gap-x-6 gap-y-3">
              <Toggle label="Savings profit & rewards" checked={includeProfit} onChange={setIncludeProfit} />
              <Toggle label="Dividends" checked={includeDividends} onChange={setIncludeDividends} />
              <Toggle label="Expected pending" checked={includeExpected} onChange={setIncludeExpected} />
              {(summary?.debts?.total || 0) > 0 && (
                <Toggle label="Settle friend debts now" checked={settleDebts} onChange={setSettleDebts} />
              )}
            </div>
          </div>

          {/* Lower 2-Column Breakdown: Where Money Earns + Scheduled Timeline */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            {/* Left: Where Your Money Is Sitting & Earning */}
            <div className="glass rounded-2xl p-5 sm:p-6 space-y-5">
              <div>
                <h3 className="text-sm font-medium text-slate-300 uppercase tracking-wider inline-flex items-center gap-2">
                  <BarChart3 size={15} className="text-sky-400" />
                  Where Your Money Earns ({horizonLabel})
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Projected profit, rewards, dividends{investPct !== 0 ? ` and ${investPct}%/yr growth` : ''} by source
                </p>
              </div>

              {proj.yieldSources.length === 0 ? (
                <p className="text-sm text-slate-400">No earning sources enabled under current toggles.</p>
              ) : (
                <div className="divide-y divide-dark-600/70">
                  {proj.yieldSources.map(src => (
                    <div key={`${src.kind}-${src.name}`} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className={`size-2 rounded-full shrink-0 ${
                            src.kind === 'holding' ? 'bg-indigo-400' : src.kind === 'deposit' ? 'bg-amber-400' : 'bg-sky-400'
                          }`} />
                          <span className="text-sm font-medium text-white truncate">{src.name}</span>
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5 pl-4 leading-snug">
                          {src.earningBaseSar
                            ? <>Your share <Sar value={src.balanceSar} size={9} /> (earns on <Sar value={src.earningBaseSar} size={9} />) · {src.rateLabel}</>
                            : <>Now <Sar value={src.balanceSar} size={9} /> · {src.rateLabel}</>}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className={`text-sm font-semibold ${src.projectedSar >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                          <Sar value={src.projectedSar} size={10} sign />
                        </p>
                        <p className="text-xs text-slate-400">
                          → <Sar value={src.projectedEndSar} size={9} />
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Bucket comparison Today -> End */}
              <div className="pt-4 border-t border-dark-600/80">
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider mb-3">Bucket Shift (Today → {horizonLabel})</p>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { label: 'Bank & Cash', start: proj.start.cash + proj.start.physical, end: proj.end.cash + proj.end.physical, dot: 'bg-emerald-400' },
                    { label: 'Savings', start: proj.start.savings, end: proj.end.savings, dot: 'bg-sky-400' },
                    { label: 'Investments', start: proj.start.investments, end: proj.end.investments, dot: 'bg-indigo-400' },
                    { label: 'After Debts', start: proj.start.net, end: proj.end.net, dot: 'bg-amber-400' },
                  ].map(b => {
                    const diff = b.end - b.start
                    return (
                      <div key={b.label} className="rounded-xl bg-dark-700/75 p-3">
                        <div className="flex items-center gap-1.5 text-xs text-slate-400">
                          <span className={`size-2 rounded-full ${b.dot}`} />
                          {b.label}
                        </div>
                        <p className="mt-1 text-sm font-semibold text-white"><Sar value={b.end} size={10} /></p>
                        <p className={`text-xs ${diff > 0.01 ? 'text-emerald-300' : diff < -0.01 ? 'text-rose-300' : 'text-slate-400'}`}>
                          {Math.abs(diff) < 0.01 ? 'No change' : <Sar value={diff} size={9} sign />}
                        </p>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>

            {/* Right: Scheduled & Projected Events Timeline */}
            <div className="glass rounded-2xl p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h3 className="text-sm font-medium text-slate-300 uppercase tracking-wider">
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
                          ? 'bg-indigo-500/25 text-indigo-200 ring-1 ring-indigo-400/40'
                          : 'text-slate-400 hover:text-white bg-dark-700/60'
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
                      r.kind === 'profit' ? 'bg-sky-400'
                      : r.kind === 'dividend' ? 'bg-emerald-400'
                      : r.kind === 'growth' ? 'bg-indigo-400'
                      : r.kind === 'installment' || r.kind === 'card' || r.kind === 'debt' ? 'bg-rose-400'
                      : 'bg-amber-400'
                    return (
                      <Fragment key={`${r.date}-${r.label}-${i}`}>
                        {newMonth && (
                          <p className={`${i ? 'pt-5' : ''} pb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400`}>
                            {fmtMonth(r.date)}
                          </p>
                        )}
                        <div className="flex items-center gap-3 py-2.5 border-b border-dark-600/70">
                          <span className="w-12 shrink-0 text-xs text-slate-400 tabular-nums">{fmtDay(r.date)}</span>
                          <span className={`size-2 rounded-full shrink-0 ${dotColor}`} aria-hidden />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm text-slate-100 truncate">{r.label}</p>
                            <p className="text-xs text-slate-400">
                              Net worth <Sar value={r.balNet} size={8} />
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className={`text-sm font-medium ${r.deltaGross >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                              <Sar value={r.deltaGross} size={10} sign />
                            </p>
                            <p className={`text-xs ${r.balCash < 0 ? 'text-rose-300' : 'text-slate-400'}`}>
                              Bank <Sar value={r.balCash} size={8} />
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
                      className="mt-2 inline-flex items-center gap-1 py-2 text-sm text-indigo-300 hover:text-white"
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
