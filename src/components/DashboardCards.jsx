import { ChevronRight, Plane, CalendarClock } from 'lucide-react'
import Sar from './Sar'
import { fmtDate } from '../lib/dates'

// Dashboard teaser for Trips: this year's personal travel cost, the trips by size, travel debt.
export function TravelCard({ summary, onOpenTrip }) {
  const t = summary?.travel
  if (!t || t.trips.length === 0) return null
  const max = Math.max(...t.trips.map(x => x.total), 1)
  const byCost = [...t.trips].sort((a, b) => b.total - a.total)
  return (
    <div className="glass rounded-2xl p-6 h-full">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-medium text-slate-400 uppercase tracking-wider inline-flex items-center gap-2"><Plane size={15} /> Travel</h3>
        <button onClick={() => onOpenTrip(null)} className="text-xs text-accent hover:text-accent-light inline-flex items-center gap-0.5">All trips <ChevronRight size={14} /></button>
      </div>
      <p className="text-2xl font-semibold text-white"><Sar value={t.total} size={16} /></p>
      <p className="text-xs text-slate-500">personal cost · <span className="text-loss"><Sar value={t.owed} size={8} /></span> of it still owed</p>
      <div className="mt-4 space-y-2.5">
        {byCost.map(x => (
          <button key={x.id} onClick={() => onOpenTrip(x.id)} className="w-full text-left group">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-300 group-hover:text-white truncate">{x.name}</span>
              <span className="text-slate-200"><Sar value={x.total} /></span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-dark-600 overflow-hidden flex">
              <div className="h-full bg-accent" style={{ width: `${((x.total - x.owed) / max) * 100}%` }} />
              <div className="h-full bg-loss/70" style={{ width: `${(Math.max(0, x.owed) / max) * 100}%` }} />
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

// Dashboard teaser for Debts: the confirmed money still to move, soonest first.
export function PendingCard({ summary, onOpen }) {
  const open = (summary?.pending || []).filter(p => p.status === 'confirmed')
  if (open.length === 0) return null
  return (
    <div className="glass rounded-2xl p-6 h-full">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-medium text-slate-400 uppercase tracking-wider inline-flex items-center gap-2"><CalendarClock size={15} /> Pending</h3>
        <button onClick={onOpen} className="text-xs text-accent hover:text-accent-light inline-flex items-center gap-0.5">Debts & forecast <ChevronRight size={14} /></button>
      </div>
      <p className="text-2xl font-semibold text-white"><Sar value={summary.pendingNet} size={16} sign /></p>
      <p className="text-xs text-slate-500">net once these go through</p>
      <div className="mt-4 divide-y divide-dark-600">
        {open.slice(0, 7).map(p => (
          <div key={p.id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
            <span className="text-slate-300 truncate">{p.label}{p.date && <span className="text-slate-500"> · {fmtDate(p.date, false)}</span>}</span>
            <span className={p.amount > 0 ? 'text-gain' : 'text-loss'}><Sar value={p.amount} sign /></span>
          </div>
        ))}
      </div>
    </div>
  )
}
