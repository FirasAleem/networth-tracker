import { TrendingUp, TrendingDown, Wallet, Banknote, PiggyBank, BarChart3, CreditCard, Sparkles, ChevronRight } from 'lucide-react'
import RiyalSymbol from './RiyalSymbol'
import Sar from './Sar'
import { fmtMoney } from '../lib/format'

function SARValue({ amount, sign = '', symbolClass = 'text-slate-400' }) {
  return (
    <span className="inline-flex items-center gap-1 tabular-nums">
      {sign}
      <RiyalSymbol size={14} className={`${symbolClass} shrink-0 sm:w-4 sm:h-4`} />
      <span>{fmtMoney(amount)}</span>
    </span>
  )
}

// Headline is gross assets (cash + savings + investments; debts not taken off).
// Beside it: after confirmed pending items, after debts, and the Future projection entry.
export default function NetWorthHeader({ summary, onOpen, onOpenFuture }) {
  if (!summary) return null

  const holdingCount = summary.holdings?.length || 0
  const owedTotal = summary.debts.total
  const bankTotal = summary.cashTotal - summary.physicalTotal

  const cards = [
    { label: 'Bank', value: bankTotal, icon: Wallet, color: 'text-emerald-300', bg: 'bg-emerald-500/15', kpi: 'kpi-emerald' },
    { label: 'Physical cash', value: summary.physicalTotal, icon: Banknote, color: 'text-lime-300', bg: 'bg-lime-500/15', kpi: 'kpi-lime' },
    { label: 'Savings & Deposits', value: summary.savingsTotal, icon: PiggyBank, color: 'text-sky-300', bg: 'bg-sky-500/15', kpi: 'kpi-cyan' },
    {
      label: 'Investments', value: summary.investmentTotal, icon: BarChart3, color: 'text-indigo-300', bg: 'bg-indigo-500/15', kpi: 'kpi-indigo',
      note: `${holdingCount} ${holdingCount === 1 ? 'holding' : 'holdings'}`,
      tab: 'holdings',
    },
    {
      label: 'Owed', value: owedTotal, icon: CreditCard, color: 'text-rose-300', bg: 'bg-rose-500/15', kpi: 'kpi-rose', owed: owedTotal > 0,
      tab: 'debts', wide: true,
    },
  ]

  const totalPnL = (summary.holdings || []).reduce((sum, h) => {
    const pnlSAR = h.currency === 'USD' ? h.pnl * (summary.usdToSar || 3.75) : h.pnl
    return sum + pnlSAR
  }, 0)
  const isPositive = totalPnL >= 0

  // Asset composition segments for subtle visual mix bar inside hero
  const mixParts = [
    { key: 'bank', label: 'Bank', val: Math.max(0, bankTotal), cls: 'bg-emerald-400' },
    { key: 'physical', label: 'Physical', val: Math.max(0, summary.physicalTotal), cls: 'bg-lime-400' },
    { key: 'savings', label: 'Savings', val: Math.max(0, summary.savingsTotal), cls: 'bg-sky-400' },
    { key: 'investments', label: 'Investments', val: Math.max(0, summary.investmentTotal), cls: 'bg-indigo-400' },
  ].filter(p => p.val > 0)
  const mixTotal = mixParts.reduce((s, p) => s + p.val, 0)

  return (
    <div className="space-y-6">
      <div className="hero-glass rounded-2xl p-6 sm:p-8 text-center">
        <p className="text-xs sm:text-sm font-medium text-indigo-200/80 uppercase tracking-[0.18em] mb-2">Net worth</p>
        <div className="flex items-center justify-center gap-4 animate-count">
          <RiyalSymbol size={36} className="text-indigo-300/75" />
          <span className="text-5xl sm:text-6xl font-bold tracking-tight text-white tabular-nums">
            {fmtMoney(summary.gross)}
          </span>
        </div>
        <div className="mt-3.5 flex justify-center">
          <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs sm:text-sm font-medium ${
            isPositive
              ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/25'
              : 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/25'
          }`}>
            {isPositive ? <TrendingUp size={15} /> : <TrendingDown size={15} />}
            <span className="tabular-nums">{isPositive ? '+' : ''}{fmtMoney(totalPnL)}</span>
            <span className="text-slate-300/80 font-normal ml-0.5">unrealized P&amp;L</span>
          </div>
        </div>

        {/* Subtle full-asset mix bar */}
        {mixTotal > 0 && (
          <div className="mt-5 max-w-md mx-auto">
            <div className="h-1.5 rounded-full overflow-hidden flex gap-0.5 bg-dark-700/80" aria-hidden="true">
              {mixParts.map(p => (
                <div
                  key={p.key}
                  className={`${p.cls} h-full first:rounded-l-full last:rounded-r-full`}
                  style={{ width: `${(p.val / mixTotal) * 100}%` }}
                  title={`${p.label}: ${((p.val / mixTotal) * 100).toFixed(1)}%`}
                />
              ))}
            </div>
          </div>
        )}

        <div className="mt-5 flex flex-wrap justify-center gap-2 sm:gap-3">
          {Math.abs(summary.pendingNet) > 0.004 && (
            <button onClick={() => onOpen?.('debts')} className="px-4 py-2 rounded-xl bg-dark-700/85 hover:bg-dark-600 border border-white/[0.06] hover:border-amber-400/30 text-left transition-colors">
              <span className="block text-[11px] uppercase tracking-wider text-slate-400">After pending</span>
              <span className="text-sm font-semibold text-white"><Sar value={summary.afterPending} /></span>
              <span className={`ml-2 text-xs font-medium ${summary.pendingNet >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}><Sar value={summary.pendingNet} size={9} sign /></span>
            </button>
          )}
          <button
            onClick={() => onOpen?.('debts')}
            title="After pending, minus what you owe friends and what's on your cards (not the unbilled rest of 0% installment plans), plus refunds due back onto cards"
            className="px-4 py-2 rounded-xl bg-dark-700/85 hover:bg-dark-600 border border-white/[0.06] hover:border-rose-400/30 text-left transition-colors"
          >
            <span className="block text-[11px] uppercase tracking-wider text-slate-400">After debts</span>
            <span className="text-sm font-semibold text-white"><Sar value={summary.netWorth} /></span>
          </button>
          {onOpenFuture && (
            <button
              type="button"
              onClick={onOpenFuture}
              title="Explore full net worth projections across bank, savings profit, investments, dividends, and installments"
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-500/22 via-sky-500/18 to-emerald-500/16 hover:from-indigo-500/32 hover:to-sky-500/28 border border-indigo-400/35 hover:border-sky-400/50 text-left transition-all"
            >
              <span className="flex items-center gap-1 text-[11px] uppercase tracking-wider text-sky-300 font-medium">
                <Sparkles size={11} />
                Future
              </span>
              <span className="inline-flex items-center gap-0.5 text-sm font-semibold text-white">
                Projections <ChevronRight size={14} className="text-sky-300" />
              </span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        {cards.map(card => {
          const Tag = card.tab ? 'button' : 'div'
          return (
            <Tag
              key={card.label}
              onClick={card.tab ? () => onOpen?.(card.tab) : undefined}
              className={`text-left glass ${card.kpi} rounded-xl p-3 sm:p-4 xl:p-5 transition-all ${card.wide ? 'col-span-2 lg:col-span-1' : ''}`}
            >
              <div className="flex items-center gap-2 sm:gap-3 mb-2 sm:mb-3">
                <div className={`p-1.5 sm:p-2 rounded-lg shrink-0 ${card.bg}`}>
                  <card.icon size={18} className={card.color} />
                </div>
                <span className="text-xs sm:text-sm leading-tight text-slate-300">{card.label}</span>
              </div>
              <p className={`text-base sm:text-xl xl:text-2xl font-semibold ${card.owed ? 'text-rose-300' : 'text-white'}`}>
                <SARValue
                  amount={card.value}
                  sign={card.owed ? '−' : ''}
                  symbolClass={card.owed ? 'text-rose-300/75' : 'text-slate-400'}
                />
              </p>
              {card.note && <p className="mt-1 text-xs text-slate-400">{card.note}</p>}
            </Tag>
          )
        })}
      </div>
    </div>
  )
}
