import { useState, useEffect, useMemo } from 'react'
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, Legend } from 'recharts'
import { Plus, X, Check, Pencil, Trash2, CircleCheck, Undo2, AlertTriangle, Info } from 'lucide-react'
import RiyalSymbol from './RiyalSymbol'
import Sar from './Sar'
import Installments from './Installments'
import { fmtMoney, fmtCur } from '../lib/format'
import { fmtDate, today } from '../lib/dates'
import { send } from '../lib/api'

const INPUT = 'w-full px-3 py-2 bg-dark-600 border border-dark-500 rounded-lg text-white text-sm focus:outline-none focus:border-accent'

function Field({ label, className = '', children }) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-xs text-slate-400 mb-1">{label}</span>
      {children}
    </label>
  )
}

const ago = iso => {
  if (!iso) return ''
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000)
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`
}
const nativeText = native => Object.entries(native).filter(([, v]) => Math.abs(v) > 0.004).map(([c, v]) => (c === 'SAR' ? `SAR ${fmtMoney(v)}` : fmtCur(v, c))).join(' + ')

export default function Debts({ summary, onUpdate }) {
  if (!summary) return null
  const pendingOut = summary.pending.filter(p => p.status === 'confirmed' && p.amount < 0).reduce((s, p) => s - p.amount, 0)
  const owed = summary.debts.total + summary.installmentsAfter + pendingOut

  return (
    <div className="space-y-6">
      <div className="glass rounded-2xl p-6 sm:p-8">
        <p className="text-sm text-slate-400 uppercase tracking-widest">Everything you owe</p>
        <div className="mt-2 flex items-center gap-3">
          <RiyalSymbol size={30} className="text-slate-500" />
          <span className="text-4xl sm:text-5xl font-bold tracking-tight text-loss tabular-nums">{fmtMoney(owed)}</span>
        </div>
        <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
          <div><p className="text-xs uppercase tracking-wider text-slate-500">Friends</p><p className="mt-1 text-lg font-semibold text-white"><Sar value={summary.debts.total} size={13} /></p><p className="text-[11px] text-slate-500">chosen route, current rate</p></div>
          <div><p className="text-xs uppercase tracking-wider text-slate-500">Installments</p><p className="mt-1 text-lg font-semibold text-white"><Sar value={summary.installmentsAfter} size={13} /></p><p className="text-[11px] text-slate-500">left after pending payments</p></div>
          <div><p className="text-xs uppercase tracking-wider text-slate-500">Card statements</p><p className="mt-1 text-lg font-semibold text-white"><Sar value={pendingOut} size={13} /></p><p className="text-[11px] text-slate-500">confirmed, not yet paid</p></div>
          <div><p className="text-xs uppercase tracking-wider text-slate-500">Net worth</p><p className="mt-1 text-lg font-semibold text-white"><Sar value={summary.netWorth} size={13} /></p><p className="text-[11px] text-slate-500">after pending & debts</p></div>
        </div>
      </div>

      {summary.debts.creditors.map(c => <FriendDebt key={c.creditor} c={c} fx={summary.fx} onUpdate={onUpdate} />)}
      <DebtRows creditors={summary.debts.creditors} onUpdate={onUpdate} />
      <PendingItems summary={summary} onUpdate={onUpdate} />
      <Installments summary={summary} onUpdate={onUpdate} />
      <Forecast summary={summary} />
    </div>
  )
}

function FriendDebt({ c, fx, onUpdate }) {
  const [rate, setRate] = useState(fx.source === 'manual' ? String(fx.eurusd) : '')
  const hasRoutes = c.routes.length > 1
  const sel = c.routes.find(r => r.route === c.route) || c.routes[0]
  const other = c.routes.find(r => r !== sel)
  const cheaper = other && sel.sar < other.sar - 0.005
  const eurSar = fx.sar.EUR
  const perPip = (sel.native.EUR || 0) * 3.75 * 0.01 // SAR change per 0.01 move in EUR/USD
  const refSar = r => Object.entries(r.native).reduce((s, [cur, v]) => s + v * (cur === 'EUR' ? 3.75 * fx.refEurUsd : cur === 'USD' ? 3.75 : 1), 0)

  async function choose(route) {
    const err = await send('PUT', `/api/settings/${encodeURIComponent(`route:${c.creditor}`)}`, { value: route })
    if (err) return alert(err)
    onUpdate()
  }
  async function saveRate(value) {
    const err = await send('PUT', '/api/settings/eurusd_manual', { value })
    if (err) return alert(err)
    onUpdate()
  }

  return (
    <div className="glass rounded-2xl p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium text-slate-400 uppercase tracking-wider">Owed to {c.creditor}</h3>
          <p className="mt-2 text-3xl font-semibold text-white"><Sar value={c.sar} size={20} /></p>
          <p className="mt-1 text-sm text-slate-400">
            {nativeText(sel.native)}
            <span className="text-slate-500"> · ≈ {fmtCur(c.sar / eurSar, 'EUR')} or {fmtCur(c.sar / 3.75, 'USD')} in one currency</span>
          </p>
        </div>
        {hasRoutes && (
          <div className="flex flex-col items-start sm:items-end gap-1">
            <span className="text-xs text-slate-500">Settle the carried balance in</span>
            <div role="group" aria-label="Settlement currency" className="flex gap-1 p-1 bg-dark-700 rounded-lg">
              {c.routes.map(r => (
                <button key={r.route} onClick={() => choose(r.route)} aria-pressed={r.route === c.route}
                  className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${r.route === c.route ? 'bg-accent text-white' : 'text-slate-400 hover:text-white'}`}>
                  {r.route}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {hasRoutes && (
        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-3">
          {c.routes.map(r => {
            const best = c.routes.every(o => o === r || r.sar <= o.sar + 0.005)
            return (
              <button key={r.route} onClick={() => choose(r.route)}
                className={`text-left p-4 rounded-xl border transition-colors ${r.route === c.route ? 'border-accent bg-accent/5' : 'border-dark-500 bg-dark-700 hover:border-dark-400'}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-200">{r.route} route</span>
                  {best && <span className="text-[10px] px-1.5 py-0.5 rounded bg-gain/10 text-gain font-medium">cheaper now</span>}
                </div>
                <p className="mt-1 text-xs text-slate-400">{nativeText(r.native)}</p>
                <p className="mt-2 text-xl font-semibold text-white"><Sar value={r.sar} size={14} /></p>
                {fx.refEurUsd && <p className="text-[11px] text-slate-500">at the group report rate ({fx.refEurUsd.toFixed(4)}): <Sar value={refSar(r)} size={8} /></p>}
              </button>
            )
          })}
        </div>
      )}

      {hasRoutes && other && (
        <p className="mt-3 text-sm text-slate-400">
          {cheaper ? 'This route saves ' : 'The other route would save '}
          <span className={cheaper ? 'text-gain' : 'text-amber-400'}><Sar value={Math.abs(sel.sar - other.sar)} /></span>
          {c.breakEven && <> · they cost the same at EUR/USD {c.breakEven.toFixed(4)}; below that EUR is cheaper</>}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-end gap-3 text-sm">
        <div className="text-slate-400">
          EUR/USD <span className="text-white font-medium tabular-nums">{fx.eurusd.toFixed(4)}</span>{' '}
          <span className="text-xs text-slate-500">
            {fx.source === 'live' ? `live · ${ago(fx.asOf)}` : fx.source === 'manual' ? 'your rate' : 'reference rate (no live quote)'}
          </span>
          {perPip > 0 && <span className="block text-xs text-slate-500">each 0.01 move changes this by <Sar value={perPip} size={8} /></span>}
        </div>
        <form onSubmit={e => { e.preventDefault(); saveRate(rate) }} className="flex items-end gap-2 ml-auto">
          <Field label="Your bank’s rate (blank = live)">
            <input type="number" step="any" min="0" value={rate} onChange={e => setRate(e.target.value)} placeholder={fx.eurusd.toFixed(4)} className={`${INPUT} w-36`} />
          </Field>
          <button type="submit" className="px-3 py-2 bg-accent hover:bg-accent-light text-white rounded-lg text-sm">Use</button>
          {fx.source === 'manual' && <button type="button" onClick={() => { setRate(''); saveRate(null) }} className="px-3 py-2 text-slate-400 hover:text-white text-sm">Live</button>}
        </form>
      </div>
      <p className="mt-3 flex gap-2 text-xs text-slate-500">
        <Info size={13} className="shrink-0 mt-0.5" />
        The routes are alternatives for one debt — only the chosen one counts. Transfer fees aren’t included; switching only changes the valuation, never the trip costs behind it.
      </p>
    </div>
  )
}

// The rows behind each friend debt: edit amounts when a group balance changes, add or remove rows.
function DebtRows({ creditors, onUpdate }) {
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const rows = creditors.flatMap(c => c.rows)
  const set = patch => setForm(f => ({ ...f, ...patch }))

  async function submit(e) {
    e.preventDefault()
    const body = { ...form, amount: Number(form.amount) }
    const err = form.id ? await send('PUT', `/api/debts/${form.id}`, body) : await send('POST', '/api/debts', body)
    if (err) return setError(err)
    setForm(null)
    setError('')
    onUpdate()
  }
  async function remove(r) {
    if (!confirm(`Delete “${r.label}”?`)) return
    const err = await send('DELETE', `/api/debts/${r.id}`)
    if (err) return alert(err)
    onUpdate()
  }

  return (
    <div className="glass rounded-2xl p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-medium text-slate-400 uppercase tracking-wider">Debt details</h3>
        <button onClick={() => setForm(form ? null : { creditor: creditors[0]?.creditor || '', label: '', currency: 'SAR', amount: '', route: '', note: '' })}
          className="flex items-center gap-1 text-xs text-accent hover:text-accent-light">
          {form ? <X size={14} /> : <Plus size={14} />}{form ? 'Cancel' : 'Add'}
        </button>
      </div>
      {form && (
        <form onSubmit={submit} className="mb-4 p-4 bg-dark-700 rounded-lg grid grid-cols-2 lg:grid-cols-6 gap-3 animate-fade-in">
          <Field label="Owed to"><input value={form.creditor} onChange={e => set({ creditor: e.target.value })} required className={INPUT} /></Field>
          <Field label="What for" className="col-span-2 lg:col-span-2"><input value={form.label} onChange={e => set({ label: e.target.value })} required className={INPUT} /></Field>
          <Field label="Amount"><input type="number" step="any" value={form.amount} onChange={e => set({ amount: e.target.value })} required className={INPUT} /></Field>
          <Field label="Currency">
            <select value={form.currency} onChange={e => set({ currency: e.target.value })} className={INPUT}>{['SAR', 'USD', 'EUR'].map(c => <option key={c}>{c}</option>)}</select>
          </Field>
          <Field label="Only on route (optional)"><input value={form.route || ''} onChange={e => set({ route: e.target.value })} placeholder="e.g. EUR" className={INPUT} /></Field>
          <Field label="Note" className="col-span-2 lg:col-span-5"><input value={form.note || ''} onChange={e => set({ note: e.target.value })} className={INPUT} /></Field>
          <div className="flex items-end gap-3">
            <button type="submit" className="flex items-center gap-2 px-4 py-2 bg-accent hover:bg-accent-light text-white rounded-lg text-sm"><Check size={14} />{form.id ? 'Save' : 'Add'}</button>
          </div>
          {error && <p role="alert" className="col-span-full text-xs text-loss">{error}</p>}
        </form>
      )}
      {rows.length === 0 ? <p className="text-sm text-slate-500">You don’t owe anyone.</p> : (
        <div className="divide-y divide-dark-600">
          {rows.map(r => (
            <div key={r.id} className="flex items-start gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-slate-200">{r.label}
                  {r.route && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-dark-600 text-slate-400">{r.route} route only</span>}
                </p>
                <p className="text-xs text-slate-500">{r.creditor}{r.note ? ` · ${r.note}` : ''}</p>
              </div>
              <span className="text-sm text-white whitespace-nowrap">{r.currency === 'SAR' ? <Sar value={r.amount} /> : fmtCur(r.amount, r.currency)}</span>
              <button onClick={() => setForm({ ...r, route: r.route || '', note: r.note || '' })} aria-label={`Edit ${r.label}`} className="p-1 text-slate-500 hover:text-accent"><Pencil size={13} /></button>
              <button onClick={() => remove(r)} aria-label={`Delete ${r.label}`} className="p-1 text-slate-500 hover:text-loss"><Trash2 size={13} /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

const STATUS = { confirmed: 'Confirmed', expected: 'Expected', done: 'Done' }
const STATUS_CLS = { confirmed: 'bg-accent/15 text-accent-light', expected: 'bg-amber-500/10 text-amber-400', done: 'bg-gain/10 text-gain' }

function PendingItems({ summary, onUpdate }) {
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const [showDone, setShowDone] = useState(false)
  const items = summary.pending
  const open = items.filter(p => p.status !== 'done')
  const done = items.filter(p => p.status === 'done')
  const confirmed = open.filter(p => p.status === 'confirmed')
  const sumIf = f => confirmed.filter(f).reduce((s, p) => s + p.amount, 0)
  const plans = summary.installments
  const set = patch => setForm(f => ({ ...f, ...patch }))

  const body = p => ({ label: p.label, amount: p.amount, date: p.date || null, status: p.status, installment_id: p.installment_id ?? null, note: p.note || null })
  async function save(p, patch) {
    const err = await send('PUT', `/api/pending/${p.id}`, { ...body(p), ...patch })
    if (err) return alert(err)
    onUpdate()
  }
  async function submit(e) {
    e.preventDefault()
    const amount = Math.abs(Number(form.amount)) * (form.dir === 'out' ? -1 : 1)
    const b = { ...body(form), amount, installment_id: form.installment_id || null }
    const err = form.id ? await send('PUT', `/api/pending/${form.id}`, b) : await send('POST', '/api/pending', b)
    if (err) return setError(err)
    setForm(null)
    setError('')
    onUpdate()
  }
  async function remove(p) {
    if (!confirm(`Delete “${p.label}”?`)) return
    const err = await send('DELETE', `/api/pending/${p.id}`)
    if (err) return alert(err)
    onUpdate()
  }

  const row = p => {
    const plan = plans.find(x => x.id === p.installment_id)
    return (
      <div key={p.id} className={`flex flex-wrap sm:flex-nowrap items-start gap-x-3 gap-y-1 py-3 ${p.status === 'done' ? 'opacity-60' : ''}`}>
        <div className="min-w-0 flex-1 basis-full sm:basis-auto">
          <p className="text-sm text-slate-200">
            {p.label}
            <span className={`ml-2 text-[10px] px-1.5 py-0.5 rounded font-medium ${STATUS_CLS[p.status]}`}>{STATUS[p.status]}</span>
          </p>
          <p className="text-xs text-slate-500">
            {[p.date && fmtDate(p.date), plan && `pays the ${plan.name} installment`, p.note].filter(Boolean).join(' · ')}
          </p>
        </div>
        <span className={`text-sm font-medium whitespace-nowrap ${p.amount > 0 ? 'text-gain' : 'text-loss'}`}><Sar value={p.amount} sign /></span>
        <div className="flex items-center gap-0.5 ml-auto sm:ml-0">
          {p.status !== 'done'
            ? <button onClick={() => save(p, { status: 'done' })} title="Mark done (then update the account balance)" aria-label={`Mark ${p.label} done`} className="p-1.5 text-slate-500 hover:text-gain"><CircleCheck size={15} /></button>
            : <button onClick={() => save(p, { status: 'confirmed' })} title="Not done after all" aria-label={`Reopen ${p.label}`} className="p-1.5 text-slate-500 hover:text-white"><Undo2 size={15} /></button>}
          <button onClick={() => setForm({ ...p, dir: p.amount < 0 ? 'out' : 'in', amount: Math.abs(p.amount), date: p.date || '', note: p.note || '', installment_id: p.installment_id ?? '' })} aria-label={`Edit ${p.label}`} className="p-1.5 text-slate-500 hover:text-accent"><Pencil size={13} /></button>
          <button onClick={() => remove(p)} aria-label={`Delete ${p.label}`} className="p-1.5 text-slate-500 hover:text-loss"><Trash2 size={13} /></button>
        </div>
      </div>
    )
  }

  return (
    <div className="glass rounded-2xl p-6">
      <div className="flex items-center justify-between gap-3 mb-1">
        <h3 className="text-sm font-medium text-slate-400 uppercase tracking-wider">Pending</h3>
        <button onClick={() => setForm(form ? null : { label: '', dir: 'in', amount: '', date: '', status: 'confirmed', installment_id: '', note: '' })}
          className="flex items-center gap-1 text-xs text-accent hover:text-accent-light">
          {form ? <X size={14} /> : <Plus size={14} />}{form ? 'Cancel' : 'Add'}
        </button>
      </div>
      <p className="text-xs text-slate-500 mb-4">
        Money you’ve confirmed is coming in or going out. Confirmed items feed “after pending” and net worth; expected ones only the forecast.
        When one happens, mark it done and update the account balance.
      </p>

      {form && (
        <form onSubmit={submit} className="mb-4 p-4 bg-dark-700 rounded-lg grid grid-cols-2 lg:grid-cols-6 gap-3 animate-fade-in">
          <Field label="What" className="col-span-2"><input value={form.label} onChange={e => set({ label: e.target.value })} required className={INPUT} /></Field>
          <Field label="Direction">
            <select value={form.dir} onChange={e => set({ dir: e.target.value })} className={INPUT}><option value="in">Money in</option><option value="out">Money out</option></select>
          </Field>
          <Field label="Amount (SAR)"><input type="number" step="any" min="0" value={form.amount} onChange={e => set({ amount: e.target.value })} required className={INPUT} /></Field>
          <Field label="Date (optional)"><input type="date" value={form.date} onChange={e => set({ date: e.target.value })} className={`${INPUT} [color-scheme:dark]`} /></Field>
          <Field label="Status">
            <select value={form.status} onChange={e => set({ status: e.target.value })} className={INPUT}>{Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </Field>
          <Field label="Also pays an installment" className="col-span-2">
            <select value={form.installment_id} onChange={e => set({ installment_id: e.target.value })} className={INPUT}>
              <option value="">— none —</option>
              {plans.filter(p => !p.paidOff).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="Note" className="col-span-2 lg:col-span-3"><input value={form.note} onChange={e => set({ note: e.target.value })} className={INPUT} /></Field>
          <div className="flex items-end"><button type="submit" className="flex items-center gap-2 px-4 py-2 bg-accent hover:bg-accent-light text-white rounded-lg text-sm"><Check size={14} />{form.id ? 'Save' : 'Add'}</button></div>
          {error && <p role="alert" className="col-span-full text-xs text-loss">{error}</p>}
        </form>
      )}

      {open.length === 0 ? <p className="text-sm text-slate-500">Nothing pending.</p> : <div className="divide-y divide-dark-600">{open.map(row)}</div>}
      {confirmed.length > 0 && (
        <div className="mt-2 pt-3 border-t border-dark-500 grid grid-cols-3 gap-3 text-sm">
          <div><p className="text-xs text-slate-500">Coming in</p><p className="text-gain"><Sar value={sumIf(p => p.amount > 0)} sign /></p></div>
          <div><p className="text-xs text-slate-500">Going out</p><p className="text-loss"><Sar value={sumIf(p => p.amount < 0)} /></p></div>
          <div><p className="text-xs text-slate-500">Net</p><p className="text-white"><Sar value={summary.pendingNet} sign /></p></div>
        </div>
      )}
      {done.length > 0 && (
        <div className="mt-3">
          <button onClick={() => setShowDone(s => !s)} className="text-xs text-slate-500 hover:text-slate-300">{showDone ? 'Hide' : 'Show'} {done.length} done</button>
          {showDone && <div className="divide-y divide-dark-600">{done.map(row)}</div>}
        </div>
      )}
    </div>
  )
}

function Forecast({ summary }) {
  const [data, setData] = useState(null)
  const [expected, setExpected] = useState(true)
  // Refetch whenever anything it depends on changes (the summary is refreshed after every edit).
  const key = JSON.stringify([summary.pending, summary.installments.map(p => [p.id, p.paid]), summary.gross.toFixed(0), summary.netWorth.toFixed(0)])
  useEffect(() => { fetch('/api/forecast').then(r => r.json()).then(setData).catch(() => {}) }, [key])

  const rows = useMemo(() => {
    if (!data) return []
    let { cash, savings, net } = data.start
    const inv = data.start.investments
    return data.events.filter(e => expected || e.status !== 'expected').map(e => {
      cash += e.cash
      savings += e.savings
      net += e.net
      return { ...e, balCash: cash, balGross: cash + savings + inv, balNet: net }
    })
  }, [data, expected])

  if (!data) return null
  const firstShort = rows.find(r => r.balCash < -0.005)
  const end = rows.at(-1)
  const chart = [{ date: today(), gross: data.start.gross, net: data.start.net, cash: data.start.cash },
    ...rows.map(r => ({ date: r.date, gross: r.balGross, net: r.balNet, cash: r.balCash }))]
  // One point per day (the last event of the day wins), so the step line doesn't zig-zag.
  const daily = [...new Map(chart.map(p => [p.date, p])).values()]

  return (
    <div className="glass rounded-2xl p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-1">
        <h3 className="text-sm font-medium text-slate-400 uppercase tracking-wider">Forecast · next 12 months</h3>
        <label className="inline-flex items-center gap-2 text-xs text-slate-400">
          <input type="checkbox" checked={expected} onChange={e => setExpected(e.target.checked)} className="accent-indigo-500" />
          Include expected income (profit, unconfirmed receipts)
        </label>
      </div>
      <p className="text-xs text-slate-500 mb-4">
        Pending items, every scheduled installment and expected profit, at today’s prices. Net worth already counts confirmed items and all debts,
        so paying them moves cash, not net worth.
      </p>

      {end && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-5 text-sm">
          <div><p className="text-xs text-slate-500">Cash now</p><p className="text-white font-medium"><Sar value={data.start.cash} /></p></div>
          <div><p className="text-xs text-slate-500">Cash by {fmtDate(end.date)}</p><p className={`font-medium ${end.balCash < 0 ? 'text-loss' : 'text-white'}`}><Sar value={end.balCash} /></p></div>
          <div><p className="text-xs text-slate-500">Gross assets then</p><p className="text-white font-medium"><Sar value={end.balGross} /></p></div>
          <div><p className="text-xs text-slate-500">Net worth then</p><p className="text-white font-medium"><Sar value={end.balNet} /></p></div>
        </div>
      )}
      {firstShort && (
        <p className="mb-4 flex items-start gap-2 text-sm text-amber-400">
          <AlertTriangle size={16} className="shrink-0 mt-0.5" />
          <span>Your current accounts run short on {fmtDate(firstShort.date)} ({firstShort.label}) — move money from savings before then.</span>
        </p>
      )}

      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={daily} margin={{ top: 5, right: 8, left: 0, bottom: 0 }}>
            <XAxis dataKey="date" tickFormatter={d => fmtDate(d, false)} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} minTickGap={30} />
            <YAxis tickFormatter={v => `${Math.round(v / 1000)}k`} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={40} domain={['auto', 'auto']} />
            <Tooltip
              contentStyle={{ background: 'rgba(18,18,26,0.95)', border: '1px solid rgba(99,102,241,0.2)', borderRadius: 8, fontSize: 12 }}
              labelFormatter={d => fmtDate(d)} formatter={(v, n) => [fmtMoney(v), n]} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Line type="stepAfter" dataKey="gross" name="Gross assets" stroke="#6366f1" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line type="stepAfter" dataKey="net" name="Net worth" stroke="#22c55e" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line type="stepAfter" dataKey="cash" name="Cash" stroke="#f59e0b" strokeWidth={1.5} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="relative mt-5 max-h-[28rem] overflow-y-auto scrollbar-thin">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-dark-800 text-xs text-slate-500">
            <tr>
              <th className="text-left font-normal py-2 pr-2">Date</th>
              <th className="text-left font-normal py-2 pr-2">Item</th>
              <th className="text-right font-normal py-2 pr-2">Change</th>
              <th className="text-right font-normal py-2 pr-2 hidden sm:table-cell">Cash</th>
              <th className="text-right font-normal py-2">Net worth</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-dark-600">
            {rows.map((r, i) => {
              const delta = r.cash + r.savings
              return (
                <tr key={i} className={r.status === 'expected' ? 'text-slate-400' : 'text-slate-200'}>
                  <td className="py-2 pr-2 whitespace-nowrap text-xs text-slate-400">{fmtDate(r.date, r.date.slice(0, 4) !== today().slice(0, 4))}</td>
                  <td className="py-2 pr-2">
                    {r.label}
                    {r.status === 'expected' && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400">expected</span>}
                  </td>
                  <td className={`py-2 pr-2 text-right ${delta >= 0 ? 'text-gain' : 'text-slate-300'}`}><Sar value={delta} sign /></td>
                  <td className={`py-2 pr-2 text-right hidden sm:table-cell ${r.balCash < 0 ? 'text-loss' : ''}`}><Sar value={r.balCash} /></td>
                  <td className="py-2 text-right"><Sar value={r.balNet} /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
