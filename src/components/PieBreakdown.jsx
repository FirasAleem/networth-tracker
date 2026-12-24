import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts'
import RiyalSymbol from './RiyalSymbol'
import { SectionTitle } from './ui'
import { fmtMoney, fmtShort } from '../lib/format'

const PALETTES = {
  physical: ['#FFD60A', '#FF9F0A'],
  bank: ['#30D158', '#63E6E2', '#00C7BE'],
  savings: ['#32ADE6', '#5E5CE6', '#0A84FF', '#64D2FF'],
  investment: ['#BF5AF2', '#FF375F', '#FF9F0A', '#FF6482', '#AC8E68', '#5E5CE6'],
}

export default function PieBreakdown({ summary }) {
  if (!summary) return null

  const counters = { physical: 0, bank: 0, savings: 0, investment: 0 }
  const pickColor = bucket => {
    const arr = PALETTES[bucket] || PALETTES.investment
    const c = arr[counters[bucket] % arr.length]
    counters[bucket] += 1
    return c
  }

  const cashByAccount = (summary.cash || [])
    .filter(c => c.include !== 0)
    .map(c => {
      const value = c.effectiveSAR != null
        ? c.effectiveSAR
        : (c.currency === 'USD' ? c.amount * summary.usdToSar : c.amount)
      const bucket = c.type === 'physical' ? 'physical' : (c.type === 'savings' || c.type === 'deposit') ? 'savings' : 'bank'
      return { name: c.name, value, color: pickColor(bucket) }
    })
    .filter(c => c.value > 0)

  const holdingsByAccount = {}
  ;(summary.holdings || []).forEach(h => {
    const key = h.account || 'Default'
    holdingsByAccount[key] = (holdingsByAccount[key] || 0) + (h.marketValueSAR || 0)
  })

  const investmentSlices = Object.entries(holdingsByAccount)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([name, value]) => ({ name, value, color: pickColor('investment') }))

  const data = [...cashByAccount, ...investmentSlices].filter(d => d.value > 0)
  const totalAssets = data.reduce((sum, d) => sum + d.value, 0)
  const pct = value => ((value / totalAssets) * 100).toFixed(1)

  if (data.length === 0) {
    return (
      <div className="glass rounded-2xl p-6 h-full flex items-center justify-center">
        <p className="text-slate-500 text-sm">Add holdings or cash to see breakdown</p>
      </div>
    )
  }

  const CustomTooltip = ({ active, payload }) => {
    if (!active || !payload?.length) return null
    const d = payload[0]
    return (
      <div className="rounded-lg bg-[#1c1c20] border border-white/15 px-3 py-2 text-sm shadow-xl">
        <p className="text-white font-medium">{d.name}</p>
        <p className="text-slate-200 inline-flex items-center gap-1 tabular-nums">
          <RiyalSymbol size={12} className="opacity-75" /> {fmtMoney(d.value)}
        </p>
        <p className="text-slate-400">{pct(d.value)}%</p>
      </div>
    )
  }

  return (
    <div className="glass kpi-purple rounded-2xl p-6 h-full flex flex-col">
      <SectionTitle color="#BF5AF2">Allocation</SectionTitle>
      <div className="relative h-[220px] mt-3">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              cx="50%"
              cy="50%"
              innerRadius={60}
              outerRadius={90}
              paddingAngle={2.5}
              cornerRadius={4}
              dataKey="value"
              stroke="none"
              isAnimationActive={false}
            >
              {data.map(d => (
                <Cell key={d.name} fill={d.color} />
              ))}
            </Pie>
            <Tooltip content={<CustomTooltip />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[11px] text-slate-400">Gross</span>
          <span className="text-sm font-bold text-white tabular-nums">{fmtShort(totalAssets)}</span>
        </div>
      </div>

      <div className="mt-4 space-y-2.5">
        {data.map(d => (
          <div key={d.name} className="flex items-center gap-2 text-sm">
            <span className="size-2.5 rounded-full shrink-0" style={{ backgroundColor: d.color }} aria-hidden />
            <span className="min-w-0 truncate text-slate-200">{d.name}</span>
            <span className="ml-auto pl-2 text-slate-300 font-medium tabular-nums">{pct(d.value)}%</span>
          </div>
        ))}
      </div>
    </div>
  )
}
