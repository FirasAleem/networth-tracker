import { useState, useEffect, useCallback } from 'react'
import { FlaskConical } from 'lucide-react'
import NetWorthHeader from './components/NetWorthHeader'
import PieBreakdown from './components/PieBreakdown'
import Holdings from './components/Holdings'
import DashboardHoldings from './components/DashboardHoldings'
import HoldingDetail from './components/HoldingDetail'
import CopyToNotes from './components/CopyToNotes'
import CashAccounts from './components/CashAccounts'
import SavingsDeposits from './components/SavingsDeposits'
import HistoryChart from './components/HistoryChart'
import Transactions from './components/Transactions'
import Trips from './components/Trips'
import Debts from './components/Debts'
import { TravelCard, PendingCard } from './components/DashboardCards'
import Handoff from './components/Handoff'

const TABS = [
  { id: 'dashboard', label: 'Dashboard', short: 'Home' },
  { id: 'debts', label: 'Debts' },
  { id: 'holdings', label: 'Holdings' },
  { id: 'transactions', label: 'Transactions' },
]
const SUBTABS = [['ledger', 'Ledger'], ['trips', 'Trips']]

// Demo mode lives in a cookie so the server answers every request from its sample database.
const demoOn = () => /(?:^|;\s*)nw_demo=1(?:;|$)/.test(document.cookie)
function setDemo(on) {
  document.cookie = `nw_demo=${on ? 1 : 0}; path=/; max-age=${on ? 31_536_000 : 0}; SameSite=Lax`
  window.location.reload()
}

export default function App() {
  const [tab, setTab] = useState('dashboard')
  const [summary, setSummary] = useState(null)
  const [selected, setSelected] = useState(null)
  const [loading, setLoading] = useState(true)
  const [sub, setSub] = useState('ledger') // Transactions: ledger | trips
  const [trip, setTrip] = useState(null) // trip to open when jumping in from the dashboard
  const guest = !!summary?.guest // someone else on the tailnet: always the read-only sample
  const demo = demoOn() || guest

  const fetchSummary = useCallback(async () => {
    try {
      const res = await fetch('/api/summary')
      const data = await res.json()
      setSummary(data)
    } catch (e) {
      console.error('Failed to fetch summary:', e)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchSummary()
    const interval = setInterval(fetchSummary, 60_000)
    return () => clearInterval(interval)
  }, [fetchSummary])

  const open = id => { setTab(id); window.scrollTo({ top: 0 }) }
  const openTrip = id => { setTrip(id); setSub('trips'); open('transactions') }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="min-h-screen overflow-x-hidden">
      {demo && (
        <div className="bg-amber-500/15 border-b border-amber-500/30 text-amber-300 text-xs sm:text-sm text-center px-4 py-2">
          {guest ? 'Sample data — play around, it resets daily' : 'Demo mode — sample data'}
        </div>
      )}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        {/* Nav */}
        {/* On phones the tabs get their own full-width row under the actions. */}
        <div className="flex flex-wrap items-center gap-2 mb-8">
          <nav className="order-last sm:order-none w-full sm:w-auto min-w-0 flex items-center gap-1 p-1 glass rounded-xl overflow-x-auto scrollbar-none">
            {TABS.map(t => (
              <button
                key={t.id}
                onClick={() => open(t.id)}
                aria-current={tab === t.id ? 'page' : undefined}
                className={`flex-1 sm:flex-none px-2.5 sm:px-5 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${
                  tab === t.id
                    ? 'bg-accent text-white shadow-lg shadow-accent/25'
                    : 'text-slate-400 hover:text-white hover:bg-dark-600'
                }`}
              >
                <span className="sm:hidden">{t.short || t.label}</span>
                <span className="hidden sm:inline">{t.label}</span>
              </button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 shrink-0">
            {!guest && (<>
              <button
                onClick={() => setDemo(!demo)}
                aria-pressed={demo}
                title={demo ? 'Leave demo mode' : 'Demo mode: show sample data instead of yours'}
                className={`flex items-center gap-1.5 p-3 sm:px-3 sm:py-3 glass rounded-xl text-sm transition-colors ${
                  demo ? 'text-amber-300 border-amber-500/40' : 'text-slate-400 hover:text-white'
                }`}
              >
                <FlaskConical size={18} />
                <span className="hidden sm:inline">{demo ? 'Exit demo' : 'Demo'}</span>
              </button>
              <Handoff demo={demo} onApplied={fetchSummary} />
            </>)}
            <CopyToNotes summary={summary} />
          </div>
        </div>

        {tab === 'dashboard' && (
          <div className="space-y-6 animate-fade-in">
            <NetWorthHeader summary={summary} onOpen={open} />
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-1">
                <PieBreakdown summary={summary} />
              </div>
              <div className="lg:col-span-2">
                <HistoryChart source="networth" title="Net Worth" fill />
              </div>
            </div>
            <PendingCard summary={summary} onOpen={() => open('debts')} />
            <DashboardHoldings summary={summary} onSelect={setSelected} />
            <CashAccounts summary={summary} onUpdate={fetchSummary} />
            <SavingsDeposits summary={summary} onUpdate={fetchSummary} />
            <TravelCard summary={summary} onOpenTrip={openTrip} />
          </div>
        )}

        {tab === 'debts' && (
          <div className="animate-fade-in">
            <Debts summary={summary} onUpdate={fetchSummary} />
          </div>
        )}

        {tab === 'holdings' && (
          <div className="animate-fade-in">
            <Holdings summary={summary} onUpdate={fetchSummary} onSelect={setSelected} />
          </div>
        )}

        {tab === 'transactions' && (
          <div className="animate-fade-in space-y-6">
            <div role="group" aria-label="Transactions view" className="flex gap-1 p-1 glass rounded-xl w-fit">
              {SUBTABS.map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => { setTrip(null); setSub(id) }}
                  aria-pressed={sub === id}
                  className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                    sub === id ? 'bg-dark-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {sub === 'trips' ? <Trips initialTrip={trip} onUpdate={fetchSummary} /> : <Transactions />}
          </div>
        )}
      </div>

      {selected && (
        <HoldingDetail
          holding={selected}
          usdToSar={summary?.usdToSar}
          onClose={() => setSelected(null)}
          onUpdate={fetchSummary}
        />
      )}
    </div>
  )
}
