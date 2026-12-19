import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts'
import RiyalSymbol from './RiyalSymbol'
import { fmtMoney } from '../lib/format'

// Semantic Apple-HIG-inspired palette grouped by bucket:
// Bank = emerald/teal, Physical = lime, Savings/Deposits = sky/cyan/blue, Investments = indigo/violet/fuchsia/amber
const PALETTES = {
  bank: ['#34d399', '#14b8a6', '#10b981'],
  physical: ['#a3e635', '#84cc16'],
  savings: ['#38bdf8', '#06b6d4', '#60a5fa', '#2dd4bf'],
  investment: ['#818cf8', '#a78bfa', '#e879f9', '#fbbf24', '#f472b6', '#c084fc'],
}

export default function PieBreakdown({ summary }) {
  if (!summary) return null

  const counters = { bank: 0, physical: 0, savings: 0, investment: 0 }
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
      <div className="glass rounded-lg px-3 py-2 text-sm shadow-lg border border-indigo-400/20">
        <p className="text-white font-medium">{d.name}</p>
        <p className="text-slate-300 inline-flex items-center gap-1 tabular-nums">
          <RiyalSymbol size={12} className="opacity-70" /> {fmtMoney(d.value)}
        </p>
        <p className="text-slate-400">{pct(d.value)}%</p>
      </div>
    )
  }

  return (
    <div className="glass rounded-2xl p-6 h-full flex flex-col">
      <h3 className="text-sm font-medium text-slate-300 uppercase tracking-wider mb-3 flex items-center gap-2">
        <span className="size-2 rounded-full bg-gradient-to-r from-indigo-400 to-sky-400" aria-hidden />
        Allocation
      </h3>
      <div className="relative h-[220px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              cx="50%"
              cy="50%"
              innerRadius={60}
              outerRadius={90}
              paddingAngle={3}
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
          <span className="text-[10px] uppercase tracking-wider text-slate-400">Gross</span>
          <span className="text-sm font-bold text-white tabular-nums">{Math.round(totalAssets / 1000)}k</span>
        </div>
      </div>

      <div className="space-y-2.5 mt-4">
        {data.map(d => {
          const share = (d.value / totalAssets) * 100
          return (
            <div key={d.name}>
              <div className="flex items-center justify-between text-sm">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: d.color }} />
                  <span className="text-slate-200 truncate">{d.name}</span>
                </div>
                <span className="text-slate-300 font-medium tabular-nums ml-2">{share.toFixed(1)}%</span>
              </div>
              <div className="mt-1 h-1 rounded-full bg-dark-700 overflow-hidden">
                <div className="h-full rounded-full opacity-80" style={{ width: `${Math.max(2, share)}%`, backgroundColor: d.color }} />
              </div>
            </div>
          )
        })}
      </div>

      {summary.debts.total > 0 && (
        <div className="flex items-center justify-between mt-auto pt-4 border-t border-dark-600 text-sm text-rose-300/90">
          <span>Owed</span>
          <span className="inline-flex items-center gap-1 font-medium tabular-nums">
            −<RiyalSymbol size={11} />{fmtMoney(summary.debts.total)}
          </span>
        </div>
      )}
    </div>
  )
}
