import { ChevronRight, CalendarClock } from 'lucide-react'
import Sar from './Sar'
import { fmtDate } from '../lib/dates'

// Dashboard teaser for Debts: the confirmed money still to move, soonest first.
export function PendingCard({ summary, onOpen }) {
  const open = (summary?.pending || []).filter(p => p.status === 'confirmed' && (p.kind || 'cash') === 'cash')
  if (open.length === 0) return null
  return (
    <div className="glass kpi-amber rounded-2xl p-6 h-full">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-medium text-amber-300 uppercase tracking-wider inline-flex items-center gap-2"><CalendarClock size={15} className="text-amber-300" /> Pending</h3>
        <button onClick={onOpen} className="text-xs text-accent-light hover:text-white inline-flex items-center gap-0.5">Debts & forecast <ChevronRight size={14} /></button>
      </div>
      <p className="text-2xl font-semibold text-white"><Sar value={summary.pendingNet} size={16} sign /></p>
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-x-8">
        {open.slice(0, 8).map(p => (
          <div key={p.id} className="flex items-center justify-between gap-3 py-1.5 text-sm border-b border-dark-600">
            <span className="text-slate-300 truncate">{p.label}{p.date && <span className="text-slate-500"> · {fmtDate(p.date, false)}</span>}</span>
            <span className={p.amount > 0 ? 'text-gain' : 'text-loss'}><Sar value={p.amount} sign /></span>
          </div>
        ))}
      </div>
    </div>
  )
}
