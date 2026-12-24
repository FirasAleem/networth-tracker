import { AlertTriangle } from 'lucide-react'
import Sar from './Sar'
import { SectionTitle } from './ui'
import { fmtCur, fmtQty } from '../lib/format'

// An amount in the holding's own currency: ⃁ or $.
export function Native({ value, currency, size = 9, sign = false }) {
  if (currency === 'SAR') return <Sar value={value} size={size} sign={sign} />
  return <span className="whitespace-nowrap tabular-nums">{sign && value > 0 ? '+' : ''}{fmtCur(value, currency)}</span>
}

export const pctOf = h => `${h.pnlPercent > 0 ? '+' : h.pnlPercent < 0 ? '−' : ''}${Math.abs(h.pnlPercent || 0).toFixed(1)}%`

export function HoldingName({ h }) {
  return (
    <span className="flex items-center gap-1.5 min-w-0">
      <span className="font-medium text-white truncate">{h.name || h.ticker}</span>
      {h.priceMissing && <span title="No live price, valued at cost" className="shrink-0"><AlertTriangle size={12} className="text-amber-400" /></span>}
    </span>
  )
}

export default function DashboardHoldings({ summary, onSelect }) {
  const holdings = [...(summary?.holdings || [])].sort((a, b) => b.marketValueSAR - a.marketValueSAR)
  return (
    <div className="glass kpi-purple rounded-2xl p-6">
      <SectionTitle color="#BF5AF2">Holdings</SectionTitle>
      {holdings.length === 0 && <p className="mt-3 text-slate-500 text-sm">No holdings yet.</p>}
      <div className="mt-2">
        {holdings.map(h => (
          <button key={h.id} onClick={() => onSelect?.(h)}
            className="w-[calc(100%+1rem)] -mx-2 px-2 py-2.5 flex items-center gap-3 rounded-lg text-left hover:bg-white/[0.04] transition-colors">
            <div className="min-w-0 flex-1">
              <HoldingName h={h} />
              <div className="mt-0.5 text-xs text-slate-500 truncate">{fmtQty(h.quantity)} at <Native value={h.currentPrice} currency={h.currency} size={8} /> · {h.account}</div>
            </div>
            <div className="shrink-0 text-right">
              <div className="text-sm text-white"><Sar value={h.marketValueSAR} /></div>
              {h.currency !== 'SAR' && <div className="mt-0.5 text-xs text-slate-500"><Native value={h.marketValue} currency={h.currency} /></div>}
            </div>
            {/* One width for every pill, so the amounts beside them line up. */}
            <span className={`w-[4.25rem] shrink-0 py-1 rounded-full text-center text-xs font-medium tabular-nums ${h.isFree ? 'bg-dark-600/80 text-slate-300' : h.pnl >= 0 ? 'bg-[#30D158]/15 text-[#30D158]' : 'bg-[#FF453A]/15 text-[#FF6961]'}`}>
              {h.isFree ? 'Free' : pctOf(h)}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
