import { useState, useEffect, useCallback, useRef } from 'react'
import NetWorthHeader from './components/NetWorthHeader'
import PieBreakdown from './components/PieBreakdown'
import Holdings from './components/Holdings'
import DashboardHoldings from './components/DashboardHoldings'
import HoldingDetail from './components/HoldingDetail'
import CashAccounts from './components/CashAccounts'
import SavingsDeposits from './components/SavingsDeposits'
import HistoryChart from './components/HistoryChart'
import Transactions from './components/Transactions'
import Trips from './components/Trips'
import Debts from './components/Debts'
import { PendingCard } from './components/DashboardCards'
import ToolsMenu from './components/ToolsMenu'
import FutureProjection from './components/FutureProjection'
import { Segmented } from './components/ui'
import { EditContext } from './lib/edit'

const TABS = [
  { id: 'dashboard', label: 'Dashboard', short: 'Home' },
  { id: 'debts', label: 'Debts' },
  { id: 'holdings', label: 'Holdings' },
  { id: 'transactions', label: 'Transactions' },
]
const SUBTABS = [['ledger', 'Bank & Cash'], ['trips', 'Trips']]

// Demo mode lives in a cookie so the server answers every request from its sample database.
const demoOn = () => /(?:^|;\s*)nw_demo=1(?:;|$)/.test(document.cookie)
function setDemo(on) {
  document.cookie = `nw_demo=${on ? 1 : 0}; path=/; max-age=${on ? 31_536_000 : 0}; SameSite=Lax`
  window.location.reload()
}

// Where you are lives in the URL hash (#tab=transactions&sub=trips&year=…&trip=…, &holding=3), so the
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
  const [editing, setEditing] = useState(false)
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

  // The figures the server already has come first, then the same with fresh prices and live feeds, which
  // can take seconds. A newer call makes an older one stop, so a late answer never undoes an edit.
  const latest = useRef(0)
  const load = useCallback(async urls => {
    const call = ++latest.current
    for (const url of urls) {
      try {
        const res = await fetch(url)
        const data = await res.json()
        if (call !== latest.current) return
        setSummary(data)
      } catch (e) {
        console.error('Failed to fetch summary:', e)
      }
      setLoading(false)
    }
  }, [])
  const fetchSummary = useCallback(() => load(['/api/summary?quick=1', '/api/summary']), [load])

  useEffect(() => {
    fetchSummary()
    const interval = setInterval(() => load(['/api/summary']), 60_000)
    return () => clearInterval(interval)
  }, [fetchSummary, load])

  const open = id => { go({ tab: id === 'dashboard' ? null : id, sub: null, year: null, trip: null, holding: null, future: null }); window.scrollTo({ top: 0 }) }
  const openFuture = () => { go({ tab: null, future: '1', holding: null }); window.scrollTo({ top: 0 }) }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <EditContext value={editing}>
    <div className="min-h-screen overflow-x-clip">
      {demo && (
        <div className="bg-amber-500/15 border-b border-amber-500/30 text-amber-300 text-xs sm:text-sm text-center px-4 py-2">
          {guest ? 'Sample data: play around, it resets daily' : 'Demo mode: sample data'}
          {!guest && <button onClick={() => setDemo(false)} className="ml-1 px-2 py-2 -my-2 font-medium underline underline-offset-2 hover:text-white">Exit</button>}
        </div>
      )}
      {editing && (
        <div className="sticky top-0 z-40 flex items-center justify-center gap-4 bg-dark-700 border-b border-white/10 text-sm text-slate-200 px-4 py-2">
          Editing is on
          <button onClick={() => setEditing(false)} className="h-8 px-4 rounded-full bg-accent hover:bg-accent-light text-[13px] font-medium text-white">Done</button>
        </div>
      )}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        {/* The tools share the tabs' line where both fit; on phones and tablets they get their own line above. */}
        <div className="flex flex-col-reverse lg:flex-row lg:items-center gap-2 mb-6 sm:mb-8">
          <nav className="min-w-0 flex items-center gap-0.5 sm:gap-1 p-1 glass rounded-xl overflow-x-auto scrollbar-none">
            {TABS.map(t => (
              <button
                key={t.id}
                onClick={() => open(t.id)}
                aria-current={!showFuture && tab === t.id ? 'page' : undefined}
                className={`flex-auto lg:flex-none px-1.5 max-[359px]:px-1 sm:px-5 py-2 rounded-lg text-sm max-[359px]:text-xs font-medium whitespace-nowrap transition-all ${
                  !showFuture && tab === t.id
                    ? 'bg-[#0070E0] text-white shadow-sm'
                    : 'text-slate-400 hover:text-white hover:bg-dark-600'
                }`}
              >
                <span className="sm:hidden">{t.short || t.label}</span>
                <span className="hidden sm:inline">{t.label}</span>
              </button>
            ))}
          </nav>
          <ToolsMenu summary={summary} guest={guest} demo={demo} onDemo={setDemo} editing={editing} onEditing={setEditing} onApplied={fetchSummary} />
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
            <Segmented label="Transactions view" options={SUBTABS} value={sub} onChange={id => go({ sub: id === 'ledger' ? null : id, year: null, trip: null })} />
            {sub === 'trips' ? <Trips tripId={route.trip || null} year={route.year} onGo={go} onUpdate={fetchSummary} /> : <Transactions />}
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
    </EditContext>
  )
}
