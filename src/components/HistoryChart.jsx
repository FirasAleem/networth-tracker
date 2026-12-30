import { useState, useEffect, useMemo } from 'react'
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { TrendingUp, TrendingDown } from 'lucide-react'
import RiyalSymbol from './RiyalSymbol'
import { SectionTitle } from './ui'
import { fmtMoney, fmtShort } from '../lib/format'
import { RANGES, cutoffFor, fmtDate } from '../lib/dates'

export default function HistoryChart({ account = 'all', title = 'Balance History', height = 220, fill = false, bare = false, source = 'transactions' }) {
  const [data, setData] = useState([])
  const [range, setRange] = useState('Max')

  useEffect(() => {
    if (source === 'networth') {
      // Daily net worth (assets, no debts): live snapshots (with `net` in the breakdown) and the history
      // rebuilt from the ledgers and bank statements (`backfilled`). Older stale rows would draw a cliff.
      fetch('/api/snapshots').then(r => r.json())
        .then(rows => setData(rows.filter(s => s.breakdown?.net != null || s.breakdown?.backfilled)
          .map(s => ({ date: s.date, balance: s.total })))).catch(() => {})
      return
    }
    const q = account && account !== 'all' ? `?account=${encodeURIComponent(account)}` : ''
    fetch(`/api/history${q}`).then(r => r.json()).then(setData).catch(() => {})
  }, [account, source])

  // Slice to the selected range and compute the change over that window.
  const { series, change, pct, hasData } = useMemo(() => {
    if (data.length === 0) return { series: [], change: 0, pct: 0, hasData: false }
    const r = RANGES.find(x => x.key === range)
    const cutoff = cutoffFor(r)
    let startIdx = 0
    if (cutoff) {
      const i = data.findIndex(d => d.date >= cutoff)
      startIdx = i === -1 ? data.length - 1 : i
    }
    const series = data.slice(startIdx)
    // Baseline = the balance on the first day of the range, or the last one before it when that day has none
    // (and for the year so far, which starts from the last day of the old year).
    const baseline = startIdx > 0 && (r.ytd || data[startIdx].date > cutoff) ? data[startIdx - 1].balance : (series[0]?.balance ?? 0)
    const end = series.length ? series[series.length - 1].balance : baseline
    const change = end - baseline
    // % is only meaningful against a real prior balance — not the first-ever
    // transaction (Max), where the baseline is ~0 and the % explodes.
    const showPct = !r.all && Math.abs(baseline) >= 1000
    const pct = showPct ? (change / Math.abs(baseline)) * 100 : null
    return { series, change, pct, hasData: series.length >= 1 }
  }, [data, range])

  const isUp = change >= 0
  // Up to about four months the axis names days; months would repeat.
  const shortSpan = series.length > 1 && new Date(series.at(-1).date) - new Date(series[0].date) < 125 * 86_400_000

  const CustomTooltip = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null
    return (
      <div className="glass rounded-lg px-3 py-2 text-sm">
        <p className="text-slate-400">{fmtDate(label)}</p>
        <p className="text-white font-medium inline-flex items-center gap-1">
          <RiyalSymbol size={12} className="opacity-70" /> {fmtMoney(payload[0].value)}
        </p>
      </div>
    )
  }

  return (
    <div className={`flex flex-col ${bare ? '' : 'glass kpi-indigo rounded-2xl p-6'} ${fill ? 'h-full' : ''}`}>
      {/* Header: title + change for the selected range */}
      <div className="flex items-start justify-between gap-4 mb-3 flex-wrap">
        <div>
          {!bare && <SectionTitle color="#5E5CE6">{title}</SectionTitle>}
          {hasData && series.length > 1 && (
            <div className={`mt-1 flex items-center gap-1.5 text-sm ${isUp ? 'text-gain' : 'text-loss'}`}>
              {isUp ? <TrendingUp size={15} /> : <TrendingDown size={15} />}
              <span className="inline-flex items-center gap-1 font-medium">
                {isUp ? '+' : '−'}<RiyalSymbol size={12} className="opacity-70" /> {fmtMoney(Math.abs(change))}
              </span>
              <span className="text-slate-500">
                ({pct != null ? `${isUp ? '+' : ''}${pct.toFixed(1)}% · ` : ''}{range})
              </span>
            </div>
          )}
        </div>
      </div>

      {/* One line at every width: a segmented control that shares the width out on phones. */}
      <div role="group" aria-label="Range" className="flex gap-0.5 p-0.5 mb-4 rounded-lg bg-dark-700/70 sm:w-fit">
        {RANGES.map(r => (
          <button
            key={r.key}
            onClick={() => setRange(r.key)}
            aria-pressed={range === r.key}
            className={`flex-1 sm:flex-none min-w-0 px-0 sm:px-2.5 h-9 sm:h-7 rounded-md text-xs max-[359px]:text-[11px] font-medium transition-colors ${
              range === r.key ? 'bg-[#5E5CE6] text-white shadow-sm' : 'text-slate-400 hover:text-white'
            }`}
          >
            {r.key}
          </button>
        ))}
      </div>

      {/* Chart */}
      {!hasData || series.length < 2 ? (
        <div className={`flex items-center justify-center text-slate-500 text-sm ${fill ? 'flex-1' : ''}`} style={fill ? { minHeight: height } : { height }}>
          <p>{data.length === 1 ? `Starts ${fmtDate(data[0].date)}` : 'Not enough data in this range'}</p>
        </div>
      ) : (
        <div className={fill ? 'flex-1 min-h-0' : ''} style={fill ? { minHeight: height } : { height }}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ top: 4, right: 26, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="nwStroke" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor={isUp ? '#BF5AF2' : '#FF375F'} />
                  <stop offset="55%" stopColor={isUp ? '#5E5CE6' : '#FF453A'} />
                  <stop offset="100%" stopColor={isUp ? '#32ADE6' : '#FF9F0A'} />
                </linearGradient>
                <linearGradient id="nwGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={isUp ? '#5E5CE6' : '#FF453A'} stopOpacity={0.28} />
                  <stop offset="100%" stopColor={isUp ? '#32ADE6' : '#FF453A'} stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis
                dataKey="date"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: '#9898a6' }}
                minTickGap={64}
                tickFormatter={d => new Date(d).toLocaleDateString('en-GB', shortSpan ? { day: 'numeric', month: 'short' } : { month: 'short', year: 'numeric' })}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: '#9898a6' }}
                tickFormatter={fmtShort}
                width={45}
              />
              <Tooltip content={<CustomTooltip />} />
              <Area type="monotone" dataKey="balance" stroke="url(#nwStroke)" strokeWidth={2.5} fill="url(#nwGrad)" isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}
