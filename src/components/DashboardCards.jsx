import { ChevronRight } from 'lucide-react'
import Sar from './Sar'
import { SectionTitle } from './ui'
import { fmtDate } from '../lib/dates'

// Dashboard teaser for Debts: the confirmed money still to move, soonest first.
export function PendingCard({ summary, onOpen }) {
  const open = (summary?.pending || []).filter(p => p.status === 'confirmed' && (p.kind || 'cash') === 'cash')
  if (open.length === 0) return null
  return (
    <div className="glass kpi-orange rounded-2xl p-6 h-full">
      <div className="flex items-center justify-between mb-3">
        <SectionTitle color="#FF9F0A">Pending</SectionTitle>
        <button onClick={onOpen} className="py-2 -my-2 text-[13px] text-accent-light hover:text-white inline-flex items-center gap-0.5">Debts and forecast <ChevronRight size={14} /></button>
      </div>
      <p className="text-2xl font-semibold text-white"><Sar value={summary.pendingNet} size={16} sign /></p>
      <div className={`mt-3 grid grid-cols-1 gap-x-10 ${open.length > 1 ? 'lg:grid-cols-2' : ''}`}>
        {open.slice(0, 8).map(p => (
          <div key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm border-t border-white/[0.07]">
            <span className="min-w-0 text-slate-300 inline-flex flex-wrap items-center gap-x-1.5">
              <span className="break-words">{p.label}</span>
              {summary.dadClearingSync?.synced && summary.dadClearingSync.pendingItemId === p.id && (
                <span className="shrink-0 text-[11px] font-semibold px-1.5 py-0.5 rounded-full bg-[#30D158]/15 text-[#30D158] border border-[#30D158]/30">Live</span>
              )}
              {p.date && <span className="text-slate-500">{fmtDate(p.date, false)}</span>}
            </span>
            <span className={`shrink-0 ${p.amount > 0 ? 'text-gain' : 'text-loss'}`}><Sar value={p.amount} sign /></span>
          </div>
        ))}
      </div>
    </div>
  )
}
