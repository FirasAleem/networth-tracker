import { TrendingUp, TrendingDown, Wallet, Banknote, PiggyBank, BarChart3, CreditCard } from 'lucide-react'
import RiyalSymbol from './RiyalSymbol'
import Sar from './Sar'
import { fmtMoney } from '../lib/format'

// `sign` (e.g. "−") sits right before the glyph. The value wraps instead of
// overflowing in the narrow two-column mobile cards.
function SARValue({ amount, sign = '', symbolClass = 'text-slate-400' }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5">
      <span className="inline-flex items-center gap-0.5">
        {sign}
        <RiyalSymbol size={20} className={`${symbolClass} h-3.5 w-auto sm:h-5`} />
      </span>
      <span>{fmtMoney(amount)}</span>
    </span>
  )
}

// Headline: net worth = what you own today (bank + physical cash + savings + investments; debts not
// taken off). Beside it: after confirmed pending items, after money owed to people, and after that,
// the card balances and the refunds due back onto the cards.
export default function NetWorthHeader({ summary, onOpen }) {
  if (!summary) return null

  const holdingCount = summary.holdings?.length || 0
  const owedTotal = summary.debts.total

  const cards = [
    { label: 'Bank', value: summary.cashTotal - summary.physicalTotal, icon: Wallet, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
    { label: 'Physical cash', value: summary.physicalTotal, icon: Banknote, color: 'text-lime-400', bg: 'bg-lime-500/10' },
    { label: 'Savings & Deposits', value: summary.savingsTotal, icon: PiggyBank, color: 'text-cyan-400', bg: 'bg-cyan-500/10' },
    {
      label: 'Investments', value: summary.investmentTotal, icon: BarChart3, color: 'text-indigo-400', bg: 'bg-indigo-500/10',
      note: `${holdingCount} ${holdingCount === 1 ? 'holding' : 'holdings'}`
    },
    {
      label: 'Owed', value: owedTotal, icon: CreditCard, color: 'text-rose-400', bg: 'bg-rose-500/10', owed: owedTotal > 0,
      tab: 'debts', wide: true
    }
  ]

  const totalPnL = (summary.holdings || []).reduce((sum, h) => {
    const pnlSAR = h.currency === 'USD' ? h.pnl * (summary.usdToSar || 3.75) : h.pnl
    return sum + pnlSAR
  }, 0)
  const isPositive = totalPnL >= 0

  return (
    <div className="space-y-6">
      <div className="glass rounded-2xl p-6 sm:p-8 text-center">
        <p className="text-sm text-slate-400 uppercase tracking-widest mb-2">Net worth</p>
        <div className="flex items-center justify-center gap-4 animate-count">
          <RiyalSymbol size={36} className="text-slate-500" />
          <span className="text-5xl sm:text-6xl font-bold tracking-tight text-white tabular-nums">
            {fmtMoney(summary.gross)}
          </span>
        </div>
        <div className={`flex items-center justify-center gap-1 mt-3 text-sm ${isPositive ? 'text-gain' : 'text-loss'}`}>
          {isPositive ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
          <span className="inline-flex items-center gap-1">
            {isPositive ? '+' : ''}{fmtMoney(totalPnL)}
            <span className="text-slate-500 ml-1">unrealized P&L</span>
          </span>
        </div>
        <div className="mt-5 flex flex-wrap justify-center gap-2 sm:gap-3">
          {Math.abs(summary.pendingNet) > 0.004 && (
            <button onClick={() => onOpen?.('debts')} className="px-4 py-2 rounded-xl bg-dark-700 hover:bg-dark-600 text-left transition-colors">
              <span className="block text-[11px] uppercase tracking-wider text-slate-500">After pending</span>
              <span className="text-sm font-semibold text-white"><Sar value={summary.afterPending} /></span>
              <span className={`ml-2 text-xs ${summary.pendingNet >= 0 ? 'text-gain' : 'text-loss'}`}><Sar value={summary.pendingNet} size={9} sign /></span>
            </button>
          )}
          <button onClick={() => onOpen?.('debts')} className="px-4 py-2 rounded-xl bg-dark-700 hover:bg-dark-600 text-left transition-colors">
            <span className="block text-[11px] uppercase tracking-wider text-slate-500">After debts</span>
            <span className="text-sm font-semibold text-white"><Sar value={summary.netWorth} /></span>
          </button>
          {summary.cards?.length > 0 && (
            <button onClick={() => onOpen?.('debts')} title="After pending and debts, minus what's on your cards, plus refunds due back onto them" className="px-4 py-2 rounded-xl bg-dark-700 hover:bg-dark-600 text-left transition-colors">
              <span className="block text-[11px] uppercase tracking-wider text-slate-500">After everything</span>
              <span className="text-sm font-semibold text-white"><Sar value={summary.afterEverything} /></span>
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
              className={`text-left glass glass-hover rounded-xl p-3 sm:p-5 transition-all ${card.wide ? 'col-span-2 lg:col-span-1' : ''}`}
            >
              <div className="flex items-center gap-2 sm:gap-3 mb-2 sm:mb-3">
                <div className={`p-1.5 sm:p-2 rounded-lg shrink-0 ${card.bg}`}>
                  <card.icon size={18} className={card.color} />
                </div>
                <span className="text-xs sm:text-sm leading-tight text-slate-400">{card.label}</span>
              </div>
              <p className={`text-base sm:text-2xl font-semibold ${card.owed ? 'text-loss' : 'text-white'}`}>
                <SARValue
                  amount={card.value}
                  sign={card.owed ? '−' : ''}
                  symbolClass={card.owed ? 'opacity-70' : 'text-slate-400'}
                />
              </p>
              {card.note && <p className="mt-1 text-xs text-slate-500">{card.note}</p>}
            </Tag>
          )
        })}
      </div>
    </div>
  )
}
