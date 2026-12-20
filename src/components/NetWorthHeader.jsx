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

export default function NetWorthHeader({ summary, onOpen, onOpenFuture }) {
  if (!summary) return null

  const holdingCount = summary.holdings?.length || 0
  const owedTotal = summary.debts.total
  const bankTotal = summary.cashTotal - summary.physicalTotal

  // Full-spectrum Apple HIG Dark Mode semantic colors (Emerald, Gold, Cyan, Purple, Pink)
  const cards = [
    { label: 'Bank', value: bankTotal, icon: Wallet, squircle: 'bg-[#30D158] text-black', kpi: 'kpi-mint' },
    { label: 'Physical cash', value: summary.physicalTotal, icon: Banknote, squircle: 'bg-[#FFD60A] text-black', kpi: 'kpi-gold' },
    { label: 'Savings & Deposits', value: summary.savingsTotal, icon: PiggyBank, squircle: 'bg-[#32ADE6] text-black', kpi: 'kpi-cyan' },
    {
      label: 'Investments', value: summary.investmentTotal, icon: BarChart3, squircle: 'bg-[#BF5AF2] text-black', kpi: 'kpi-purple',
      note: `${holdingCount} ${holdingCount === 1 ? 'holding' : 'holdings'}`,
      tab: 'holdings',
    },
    {
      label: 'Owed to friends', value: owedTotal, icon: CreditCard, squircle: 'bg-[#FF375F] text-white', kpi: 'kpi-pink', owed: owedTotal > 0,
      tab: 'debts', wide: true,
    },
  ]

  const totalPnL = (summary.holdings || []).reduce((sum, h) => {
    const pnlSAR = h.currency === 'USD' ? h.pnl * (summary.usdToSar || 3.75) : h.pnl
    return sum + pnlSAR
  }, 0)
  const isPositive = totalPnL >= 0

  const mixParts = [
    { key: 'bank', label: 'Bank', val: Math.max(0, bankTotal), color: '#30D158' },
    { key: 'physical', label: 'Physical', val: Math.max(0, summary.physicalTotal), color: '#FFD60A' },
    { key: 'savings', label: 'Savings', val: Math.max(0, summary.savingsTotal), color: '#32ADE6' },
    { key: 'investments', label: 'Investments', val: Math.max(0, summary.investmentTotal), color: '#BF5AF2' },
  ].filter(p => p.val > 0)
  const mixTotal = mixParts.reduce((s, p) => s + p.val, 0)

  return (
    <div className="space-y-5">
      <div className="hero-oled rounded-2xl p-6 sm:p-8 text-center">
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-[0.16em] mb-2">Gross Assets</p>
        <div className="flex items-center justify-center gap-3.5 animate-count">
          <RiyalSymbol size={34} className="text-slate-500" />
          <span className="text-5xl sm:text-6xl font-bold tracking-tight text-white tabular-nums">
            {fmtMoney(summary.gross)}
          </span>
        </div>

        <div className="mt-3.5 flex justify-center">
          <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs sm:text-sm font-medium ${
            isPositive
              ? 'bg-[#30D158]/15 text-[#30D158]'
              : 'bg-[#FF453A]/15 text-[#FF6961]'
          }`}>
            {isPositive ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
            <span className="tabular-nums">{isPositive ? '+' : ''}{fmtMoney(totalPnL)}</span>
            <span className="text-slate-300/90 font-normal">investments vs cost</span>
          </div>
        </div>

        {mixTotal > 0 && (
          <div className="mt-5 max-w-md mx-auto">
            <div className="h-2 rounded-full overflow-hidden flex gap-0.5 bg-[#1c1c20]" aria-hidden="true">
              {mixParts.map(p => (
                <div
                  key={p.key}
                  className="h-full first:rounded-l-full last:rounded-r-full"
                  style={{ width: `${(p.val / mixTotal) * 100}%`, backgroundColor: p.color }}
                  title={`${p.label}: ${((p.val / mixTotal) * 100).toFixed(1)}%`}
                />
              ))}
            </div>
          </div>
        )}

        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
          {Math.abs(summary.pendingNet) > 0.004 && (
            <button onClick={() => onOpen?.('debts')} className="px-4 py-2 rounded-xl bg-[#FF9F0A]/[0.08] hover:bg-[#FF9F0A]/[0.15] border border-[#FF9F0A]/30 text-left transition-colors">
              <span className="block text-[11px] uppercase tracking-wider text-[#FFB340] font-medium">With pending</span>
              <span className="text-sm font-semibold text-white"><Sar value={summary.afterPending} /></span>
              <span className={`ml-2 text-xs font-medium ${summary.pendingNet >= 0 ? 'text-[#30D158]' : 'text-[#FF6961]'}`}>
                <Sar value={summary.pendingNet} size={9} sign />
              </span>
            </button>
          )}
          <button
            onClick={() => onOpen?.('debts')}
            title="Gross assets + confirmed pending, minus money owed to friends and non-installment card balances, plus refunds due back onto cards"
            className="px-4 py-2 rounded-xl bg-[#FF375F]/[0.08] hover:bg-[#FF375F]/[0.15] border border-[#FF375F]/30 text-left transition-colors"
          >
            <span className="block text-[11px] uppercase tracking-wider text-[#FF6482] font-medium">True Net (incl. pending &amp; debts)</span>
            <span className="text-sm font-semibold text-white"><Sar value={summary.netWorth} /></span>
          </button>
          {onOpenFuture && (
            <button
              type="button"
              onClick={onOpenFuture}
              title="Explore full net worth projections across bank, savings profit, investments, dividends, and installments"
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#5E5CE6]/28 via-[#BF5AF2]/22 to-[#FF375F]/20 hover:from-[#5E5CE6]/40 hover:via-[#BF5AF2]/32 hover:to-[#FF375F]/30 border border-[#BF5AF2]/45 text-left transition-all"
            >
              <span className="flex items-center gap-1 text-[11px] uppercase tracking-wider text-[#D896FF] font-semibold">
                <Sparkles size={11} />
                Future
              </span>
              <span className="inline-flex items-center gap-0.5 text-sm font-semibold text-white">
                Projections <ChevronRight size={14} className="text-[#FF6482]" />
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
              className={`text-left glass ${card.kpi} rounded-xl p-3.5 sm:p-4 xl:p-5 transition-all ${card.wide ? 'col-span-2 lg:col-span-1' : ''}`}
            >
              <div className="flex items-center gap-2.5 mb-2.5">
                <div className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg shrink-0 flex items-center justify-center ${card.squircle}`}>
                  <card.icon size={16} strokeWidth={2.2} />
                </div>
                <span className="text-xs sm:text-sm leading-tight text-slate-300 font-medium">{card.label}</span>
              </div>
              <p className={`text-base sm:text-xl xl:text-2xl font-semibold ${card.owed ? 'text-[#FF6961]' : 'text-white'}`}>
                <SARValue
                  amount={card.value}
                  sign={card.owed ? '−' : ''}
                  symbolClass={card.owed ? 'text-[#FF6961]/75' : 'text-slate-400'}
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
