import { useState, useEffect, useCallback, useRef } from 'react'
import { FlaskConical, Download } from 'lucide-react'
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
import { PendingCard } from './components/DashboardCards'
import Handoff from './components/Handoff'
import FutureProjection from './components/FutureProjection'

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

// Where you are lives in the URL hash (#tab=transactions&sub=trips&trip=…, &holding=3), so the
// browser's back and forward step through it and a refresh lands on the same view.
const readRoute = () => Object.fromEntries(new URLSearchParams(window.location.hash.slice(1)))
function go(patch) {
  const next = { ...readRoute(), ...patch }
  for (const k of Object.keys(next)) if (next[k] == null || next[k] === '') delete next[k]
  window.location.hash = new URLSearchParams(next).toString()
}

export default function App() {
  const [route, setRoute] = useState(readRoute)
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const openedHolding = useRef(false) // opened by a click here, so closing can just go back
  useEffect(() => {
    const onHash = () => setRoute(readRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const tab = TABS.some(t => t.id === route.tab) ? route.tab : 'dashboard'
  const showFuture = route.future === '1'
  const sub = route.sub === 'trips' ? 'trips' : 'ledger' // Transactions: ledger | trips
  const selected = route.holding ? summary?.holdings.find(h => String(h.id) === route.holding) : null
  const selectHolding = h => { openedHolding.current = true; go({ holding: h.id }) }
  const closeHolding = () => (openedHolding.current ? window.history.back() : go({ holding: null }), (openedHolding.current = false))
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

  const open = id => { go({ tab: id === 'dashboard' ? null : id, sub: null, trip: null, holding: null, future: null }); window.scrollTo({ top: 0 }) }
  const openFuture = () => { go({ tab: null, future: '1', holding: null }); window.scrollTo({ top: 0 }) }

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
          {guest ? 'Sample data: play around, it resets daily' : 'Demo mode: sample data'}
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
                aria-current={!showFuture && tab === t.id ? 'page' : undefined}
                className={`flex-1 sm:flex-none px-2.5 sm:px-5 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${
                  !showFuture && tab === t.id
                    ? 'bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-lg shadow-indigo-500/25'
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
              <a
                href="/api/export/full.md"
                download
                title="Download everything as one Markdown file, for an AI"
                aria-label="Download everything as Markdown"
                className="flex items-center gap-1.5 p-3 glass rounded-xl text-sm text-slate-400 hover:text-white transition-colors"
              >
                <Download size={18} />
                <span className="hidden sm:inline">Export</span>
              </a>
            </>)}
            <CopyToNotes summary={summary} />
          </div>
        </div>

        {showFuture && (
          <FutureProjection summary={summary} onBack={() => open('dashboard')} />
        )}

        {!showFuture && tab === 'dashboard' && (
          <div className="space-y-6 animate-fade-in">
            <NetWorthHeader summary={summary} onOpen={open} onOpenFuture={openFuture} />
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-1">
                <PieBreakdown summary={summary} />
              </div>
              <div className="lg:col-span-2">
                <HistoryChart source="networth" title="Net Worth" fill />
              </div>
            </div>
            <PendingCard summary={summary} onOpen={() => open('debts')} />
            <DashboardHoldings summary={summary} onSelect={selectHolding} />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <CashAccounts summary={summary} onUpdate={fetchSummary} />
              <SavingsDeposits summary={summary} onUpdate={fetchSummary} />
            </div>
          </div>
        )}

        {!showFuture && tab === 'debts' && (
          <div className="animate-fade-in">
            <Debts summary={summary} onUpdate={fetchSummary} />
          </div>
        )}

        {!showFuture && tab === 'holdings' && (
          <div className="animate-fade-in">
            <Holdings summary={summary} onUpdate={fetchSummary} onSelect={selectHolding} />
          </div>
        )}

        {!showFuture && tab === 'transactions' && (
          <div className="animate-fade-in space-y-6">
            <div role="group" aria-label="Transactions view" className="flex gap-1 p-1 glass rounded-xl w-fit">
              {SUBTABS.map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => go({ sub: id === 'ledger' ? null : id, trip: null })}
                  aria-pressed={sub === id}
                  className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                    sub === id ? 'bg-dark-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {sub === 'trips' ? <Trips tripId={route.trip || null} onOpenTrip={id => go({ trip: id })} onUpdate={fetchSummary} /> : <Transactions />}
          </div>
        )}
      </div>

      {selected && (
        <HoldingDetail
          holding={selected}
          usdToSar={summary?.usdToSar}
          onClose={closeHolding}
          onUpdate={fetchSummary}
        />
      )}
    </div>
  )
}
