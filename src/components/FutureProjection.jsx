import { useState, useEffect, useMemo, Fragment } from 'react'
import {
  ComposedChart, Area, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine,
} from 'recharts'
import { ArrowLeft, AlertTriangle, Info, RotateCcw } from 'lucide-react'
import Sar from './Sar'
import RiyalSymbol from './RiyalSymbol'
import Section from './Section'
import { Hero, SectionTitle, Segmented, Toggle, dots } from './ui'
import { fmtMoney, fmtShort } from '../lib/format'
import { fmtDate, today } from '../lib/dates'
import { buildFutureProjection } from '../lib/projection'

const HORIZONS = [[6, '6 months'], [12, '1 year'], [24, '2 years'], [36, '3 years']]
const RETURN_PRESETS = [0, 5, 7, 10]
const FLOW_PRESETS = [0, 2500, 5000]
const KIND_FILTERS = [['all', 'All'], ['outflows', 'Bills'], ['yield', 'Earnings'], ['pending', 'Pending']]
const BOX = 'inline-flex items-center gap-1.5 h-10 px-3 rounded-xl bg-dark-700 border border-white/10 text-[13px]'
const SHOWN = 8 // events listed before "Show all"

const LINE_SERIES = [
  { key: 'gross', label: 'Gross Assets', color: '#FFD60A' },
  { key: 'net', label: 'True Net', color: '#FF375F' },
  { key: 'investments', label: 'Investments', color: '#BF5AF2' },
  { key: 'liquid', label: 'Bank and Savings', color: '#32ADE6' },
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
              <span className="inline-flex items-center gap-1.5 text-slate-300"><span className="size-2 rounded-full bg-[#BF5AF2]" />Investments</span>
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

  const visibleEvents = showAllEvents ? filteredEvents : filteredEvents.slice(0, SHOWN)

  const thisYear = today().slice(0, 4)
  const fmtMonth = d => new Date(`${d}T12:00`).toLocaleDateString('en-GB', {
    month: 'long',
    ...(d.slice(0, 4) !== thisYear && { year: 'numeric' }),
  })
  const fmtDay = d => new Date(`${d}T12:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })

  const horizon = HORIZONS.find(([m]) => m === months)[1]
  const pct = v => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)}%`
  const passiveGain = proj ? proj.totals.savingsProfit + proj.totals.dividends + proj.totals.investmentGrowth : 0
  const totalOutflows = proj ? proj.totals.installmentsOut + proj.totals.cardsOut + proj.totals.debtSettlement : 0

  return (
    <div className="space-y-5 sm:space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 rounded-xl glass glass-hover text-sm text-slate-200 hover:text-white transition-colors"
        >
          <ArrowLeft size={16} aria-hidden /> Dashboard
        </button>
        <Segmented label="How far ahead" options={HORIZONS} value={months} onChange={setMonths} />
      </div>

      {loading && !proj ? (
        <div className="glass rounded-2xl p-12 flex items-center justify-center">
          <div className="w-7 h-7 border-2 border-[#0A84FF] border-t-transparent rounded-full animate-spin" />
        </div>
      ) : proj && (
        <>
          <Hero
            label={`Gross Assets in ${horizon}`}
            value={proj.end.gross}
            tint="kpi-indigo"
            stats={[
              { label: 'True Net', value: proj.end.net, sub: <><Sar value={proj.deltas.net} size={9} sign /> from today</> },
              { label: 'Earned by Then', value: passiveGain, sign: true, tone: passiveGain < 0 ? 'text-[#FF6961]' : 'text-gain', sub: 'profit, dividends and growth' },
              { label: 'Bills to Pay', value: totalOutflows, sub: 'installments, cards and debts' }
            ]}
          >
            <p className="mt-4 text-[13px] text-slate-400">
              Gross assets change by <Sar value={proj.deltas.gross} size={9} sign /> ({pct(proj.deltas.grossPct)}) between now and {fmtDate(proj.end.date)}.
              {isModeled && <span className="text-[#FFB340]"> This includes your what-if changes.</span>}
            </p>
          </Hero>

          <div className="glass rounded-2xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <SectionTitle>Projection</SectionTitle>
              <Segmented label="Chart style" options={[['stacked', 'Stacked'], ['lines', 'Lines']]} value={chartMode} onChange={setChartMode} />
            </div>

            <div className="h-64 sm:h-80 -ml-1">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={proj.chartSeries} margin={{ top: 8, right: 26, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="fpInv" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#BF5AF2" stopOpacity={0.50} />
                      <stop offset="100%" stopColor="#BF5AF2" stopOpacity={0.14} />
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
                    tickFormatter={fmtShort}
                    tick={{ fontSize: 11, fill: '#9898a6' }}
                    axisLine={false}
                    tickLine={false}
                    width={46}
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
                    <Area type="monotone" dataKey="investments" stackId="a" name="Investments" stroke="#BF5AF2" strokeWidth={1.8} fill="url(#fpInv)" isAnimationActive={false} />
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
              {(chartMode === 'stacked'
                ? [['Bank & Cash', '#30D158'], ['Savings & Deposits', '#32ADE6'], ['Investments', '#BF5AF2'], ['True Net', '#FF375F', true]]
                : LINE_SERIES.map(l => [l.label, l.color])
              ).map(([name, color, line]) => (
                <span key={name} className="inline-flex items-center gap-1.5">
                  <span className={`rounded-full ${line ? 'w-3.5 h-0.5' : 'size-2.5'}`} style={{ background: color }} />{name}
                </span>
              ))}
            </div>

            {(proj.alerts.firstShort || proj.alerts.topUpNeeded > 0.01) && (
              <div className={`mt-5 flex items-start gap-3 rounded-xl px-4 py-3 text-[13px] ${proj.alerts.firstShort ? 'bg-[#FF9F0A]/12 text-[#FFD60A]' : 'bg-dark-700/70 text-slate-300'}`}>
                {proj.alerts.firstShort
                  ? <AlertTriangle size={16} className="shrink-0 mt-0.5 text-[#FF9F0A]" />
                  : <Info size={16} className="shrink-0 mt-0.5 text-slate-400" />}
                <p className="leading-relaxed">
                  {proj.alerts.firstShort
                    ? <>Bank and savings together run short on {fmtDate(proj.alerts.firstShort.date)} ({proj.alerts.firstShort.label}).</>
                    : <>Bills pass what is in the bank from {fmtDate(proj.alerts.firstBankLow.date)} ({proj.alerts.firstBankLow.label}). About <Sar value={proj.alerts.topUpNeeded} size={9} /> comes out of savings to cover them.</>}
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6 items-start">
            <div className="space-y-5 sm:space-y-6">
              <div className="glass rounded-2xl p-5 sm:p-6">
                <SectionTitle>Where It Ends Up</SectionTitle>
                <div className="mt-2 divide-y divide-dark-600/70">
                  {[
                    ['Bank & Cash', proj.start.cash + proj.start.physical, proj.end.cash + proj.end.physical, '#30D158'],
                    ['Savings After Bills', proj.start.savings, proj.end.savings, '#32ADE6'],
                    ['Investments', proj.start.investments, proj.end.investments, '#BF5AF2']
                  ].map(([name, start, end, color]) => (
                    <div key={name} className="flex items-center gap-2.5 py-3">
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
                      <span className="min-w-0 flex-1 text-sm text-slate-100">{name}</span>
                      <div className="shrink-0 text-right">
                        <p className="text-sm font-medium text-white"><Sar value={end} size={10} /></p>
                        <p className="mt-0.5 text-xs text-slate-400">{Math.abs(end - start) < 0.01 ? 'Unchanged' : <Sar value={end - start} size={8} sign />}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="glass rounded-2xl p-5 sm:p-6">
                <SectionTitle>What Earns</SectionTitle>
                {proj.yieldSources.length === 0 && <p className="mt-3 text-sm text-slate-400">Nothing earns with these what-if settings.</p>}
                <div className="mt-2 divide-y divide-dark-600/70">
                  {proj.yieldSources.map(src => (
                    <div key={`${src.kind}-${src.name}`} className={`flex items-center gap-3 py-3 ${src.enabled ? '' : 'opacity-50'}`}>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-slate-100">{src.name}</p>
                        <p className="mt-0.5 text-xs text-slate-400">
                          {dots([src.enabled ? src.rateLabel : 'Paused', <Sar key="b" value={src.earningBaseSar ?? src.balanceSar} size={8} />])}
                        </p>
                      </div>
                      <span className={`shrink-0 text-sm font-medium ${src.projectedSar >= 0 ? 'text-gain' : 'text-[#FF6961]'}`}><Sar value={src.projectedSar} size={10} sign /></span>
                    </div>
                  ))}
                </div>
              </div>

              <Section id="future_whatif" title="What If" defaultOpen={false} summary={isModeled ? <span className="font-normal text-[#FFB340]">Changed</span> : null}>
                <div className="flex items-start justify-between gap-4">
                  <p className="text-[13px] text-slate-400">Try different numbers. Nothing here changes your data.</p>
                  {isModeled && (
                    <button type="button" onClick={resetModel} className="shrink-0 py-2 -my-2 inline-flex items-center gap-1.5 text-[13px] text-accent-light hover:text-white">
                      <RotateCcw size={13} /> Reset
                    </button>
                  )}
                </div>

                <div className="mt-5 space-y-5">
                  <div>
                    <p className="mb-2 text-[13px] text-slate-300">Investments grow each year by</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Segmented label="Yearly growth" options={RETURN_PRESETS.map(p => [p, `${p}%`])} value={investPct} onChange={setInvestPct} />
                      <label className={BOX}>
                        <input type="number" step="0.5" min="-50" max="50" value={investPct} onChange={e => setInvestPct(Number(e.target.value) || 0)}
                          aria-label="Yearly growth of investments, percent" className="h-full w-8 sm:w-12 bg-transparent text-white text-right focus:outline-none tabular-nums" />
                        <span className="text-slate-400">%</span>
                      </label>
                    </div>
                  </div>
                  <div>
                    <p className="mb-2 text-[13px] text-slate-300">Money added each month</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Segmented label="Added each month" options={FLOW_PRESETS.map(v => [v, v.toLocaleString('en-US')])} value={monthlyFlow} onChange={setMonthlyFlow} />
                      <label className={BOX}>
                        <RiyalSymbol size={10} className="text-slate-400" />
                        <input type="number" step="250" value={monthlyFlow} onChange={e => setMonthlyFlow(Number(e.target.value) || 0)}
                          aria-label="Money added each month, in riyals" className="h-full w-20 bg-transparent text-white text-right focus:outline-none tabular-nums" />
                      </label>
                    </div>
                  </div>
                  <div>
                    <p className="mb-1 text-[13px] text-slate-300">Count</p>
                    <div className="divide-y divide-dark-600/70 [&>label]:flex [&>label]:justify-between [&>label]:py-2.5">
                      <Toggle label="Savings profit and rewards" checked={includeProfit} onChange={setIncludeProfit} />
                      <Toggle label="Dividends" checked={includeDividends} onChange={setIncludeDividends} />
                      <Toggle label="Pending money that is only expected" checked={includeExpected} onChange={setIncludeExpected} />
                      {(summary?.debts?.total || 0) > 0 && <Toggle label="Paying friends back now" checked={settleDebts} onChange={setSettleDebts} />}
                    </div>
                  </div>
                  {proj.yieldSources.some(src => src.interactive) && (
                    <div>
                      <p className="mb-1 text-[13px] text-slate-300">Balance that earns in each account</p>
                      <div className="divide-y divide-dark-600/70">
                        {proj.yieldSources.filter(src => src.interactive).map(src => {
                          const balance = accountOverrides[src.name]?.balance
                          return (
                            <div key={src.name} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
                              <span className="min-w-0 flex-1 basis-20 text-[13px] text-slate-400">{src.name}</span>
                              {balance != null && <button type="button" onClick={() => setAccountBalance(src.name, '')} className="text-[13px] text-accent-light hover:text-white">Reset</button>}
                              {src.enabled && (
                                <label className={BOX}>
                                  <RiyalSymbol size={9} className="text-slate-400" />
                                  <input type="number" step="5000" min="0" placeholder={Math.round(src.defaultEarningBaseSar || 0).toString()} value={balance ?? ''}
                                    onChange={e => setAccountBalance(src.name, e.target.value)} aria-label={`Balance that earns in ${src.name}`}
                                    className="h-full w-24 bg-transparent text-white text-right focus:outline-none tabular-nums" />
                                </label>
                              )}
                              <Toggle label={<span className="sr-only">{src.name} earns</span>} checked={src.enabled} onChange={on => toggleAccount(src.name, on)} />
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </Section>
            </div>

            <div className="glass rounded-2xl p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <SectionTitle>Timeline</SectionTitle>
                <Segmented label="Show" options={KIND_FILTERS} value={kindFilter} onChange={v => { setKindFilter(v); setShowAllEvents(false) }} />
              </div>

              {visibleEvents.length > 0 && <p className="mt-2 text-xs text-slate-500">Balance is bank and savings together, after each one.</p>}
              {visibleEvents.length === 0 && <p className="mt-4 text-sm text-slate-400">Nothing of this kind in the next {horizon}.</p>}
              {visibleEvents.map((r, i) => {
                const newMonth = i === 0 || visibleEvents[i - 1].date.slice(0, 7) !== r.date.slice(0, 7)
                return (
                  <Fragment key={`${r.date}-${r.label}-${i}`}>
                    {newMonth && <h4 className="pt-5 pb-1.5 text-[13px] font-semibold text-white">{fmtMonth(r.date)}</h4>}
                    <div className="flex items-center gap-3 py-2.5 border-t border-dark-600/70">
                      <span className="w-12 shrink-0 text-[13px] text-slate-500 tabular-nums">{fmtDay(r.date)}</span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-slate-100">{r.label}</p>
                        <p className="mt-0.5 text-xs text-slate-500">Balance <Sar value={r.balLiquid} size={8} /></p>
                      </div>
                      <span className={`shrink-0 text-sm font-medium ${r.deltaGross >= 0 ? 'text-gain' : 'text-white'}`}><Sar value={r.deltaGross} size={10} sign /></span>
                    </div>
                  </Fragment>
                )
              })}
              {filteredEvents.length > SHOWN && (
                <button type="button" onClick={() => setShowAllEvents(a => !a)} aria-expanded={showAllEvents} className="mt-3 py-2 text-sm text-accent-light hover:text-white">
                  {showAllEvents ? 'Show less' : `Show all ${filteredEvents.length}`}
                </button>
              )}
              {proj.undated.length > 0 && <p className="mt-4 text-xs text-slate-400">Left out until they have a date: {proj.undated.map(u => u.label).join(', ')}.</p>}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
