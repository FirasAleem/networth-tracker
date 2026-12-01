import { useState, useEffect, useMemo } from 'react'
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, Legend } from 'recharts'
import { Plus, X, Check, Pencil, Trash2, CircleCheck, Undo2, AlertTriangle } from 'lucide-react'
import RiyalSymbol from './RiyalSymbol'
import Sar from './Sar'
import Installments from './Installments'
import Section from './Section'
import { fmtMoney, fmtCur, fmtQty } from '../lib/format'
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
  const [adding, setAdding] = useState(false)
  if (!summary) return null
  const owed = summary.debts.total + summary.cardsUsed

  return (
    <div className="space-y-6">
      <div className="glass rounded-2xl p-6 sm:p-8">
        <p className="text-sm text-slate-400 uppercase tracking-widest">Everything you owe</p>
        <div className="mt-2 flex items-center gap-3">
          <RiyalSymbol size={30} className="text-slate-500" />
          <span className="text-4xl sm:text-5xl font-bold tracking-tight text-loss tabular-nums">{fmtMoney(owed)}</span>
        </div>
        <div className="mt-5 grid grid-cols-3 gap-4 text-sm">
          <div><p className="text-xs uppercase tracking-wider text-slate-500">Friends</p><p className="mt-1 text-lg font-semibold text-white"><Sar value={summary.debts.total} size={13} /></p></div>
          <div><p className="text-xs uppercase tracking-wider text-slate-500">On cards</p><p className="mt-1 text-lg font-semibold text-white"><Sar value={summary.cardsUsed} size={13} /></p></div>
          <div title="After pending and debts, minus what's on your cards, plus refunds due back onto them"><p className="text-xs uppercase tracking-wider text-slate-500">After everything</p><p className="mt-1 text-lg font-semibold text-white"><Sar value={summary.afterEverything} size={13} /></p></div>
        </div>
      </div>

      {summary.debts.creditors.map(c => <Creditor key={c.creditor} c={c} fx={summary.fx} onUpdate={onUpdate} />)}
      {adding
        ? <div className="glass rounded-2xl p-5 sm:p-6"><DebtForm initial={{ creditor: '' }} onDone={() => { setAdding(false); onUpdate() }} onCancel={() => setAdding(false)} /></div>
        : <button onClick={() => setAdding(true)} className="flex items-center gap-1 text-xs text-accent hover:text-accent-light"><Plus size={14} />Add a debt to someone else</button>}
      <Cards summary={summary} onUpdate={onUpdate} />
      <PendingItems summary={summary} onUpdate={onUpdate} />
      <Installments summary={summary} onUpdate={onUpdate} />
      <Forecast summary={summary} />
    </div>
  )
}

// One person you owe: folded, just the amount; open, the settlement routes, the rate and each item.
function Creditor({ c, fx, onUpdate }) {
  const [rate, setRate] = useState(fx.source === 'manual' ? String(fx.eurusd) : '')
  const [form, setForm] = useState(null)
  const hasRoutes = c.routes.length > 1
  const sel = c.routes.find(r => r.route === c.route) || c.routes[0]
  const other = c.routes.find(r => r !== sel)
  const cheaper = other && sel.sar < other.sar - 0.005
  const eurSar = fx.sar.EUR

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
  async function remove(r) {
    if (!confirm(`Delete “${r.label}”?`)) return
    const err = await send('DELETE', `/api/debts/${r.id}`)
    if (err) return alert(err)
    onUpdate()
  }

  return (
    <Section id={`debt:${c.creditor}`} title={c.creditor} summary={<Sar value={c.sar} />} defaultOpen={false}>
      <p className="text-sm text-slate-400">
        {nativeText(sel.native)}
        <span className="text-slate-500"> · about {fmtCur(c.sar / eurSar, 'EUR')} or {fmtCur(c.sar / 3.75, 'USD')}</span>
      </p>

      {hasRoutes && (
        <>
          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
            {c.routes.map(r => {
              const best = c.routes.every(o => o === r || r.sar <= o.sar + 0.005)
              return (
                <button key={r.route} onClick={() => choose(r.route)} aria-pressed={r.route === c.route}
                  className={`text-left p-4 rounded-xl border transition-colors ${r.route === c.route ? 'border-accent bg-accent/5' : 'border-dark-500 bg-dark-700 hover:border-dark-400'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-200">Settle in {r.route}</span>
                    {best && <span className="text-[10px] px-1.5 py-0.5 rounded bg-gain/10 text-gain font-medium">cheaper now</span>}
                  </div>
                  <p className="mt-1 text-xs text-slate-400">{nativeText(r.native)}</p>
                  <p className="mt-2 text-xl font-semibold text-white"><Sar value={r.sar} size={14} /></p>
                </button>
              )
            })}
          </div>
          {other && (
            <p className="mt-3 text-sm text-slate-400">
              {cheaper ? 'Saves ' : 'The other way saves '}
              <span className={cheaper ? 'text-gain' : 'text-amber-400'}><Sar value={Math.abs(sel.sar - other.sar)} /></span>
              {c.breakEven && <> · they cost the same at EUR/USD {c.breakEven.toFixed(4)}</>}
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-end gap-3 text-sm">
            <div className="text-slate-400">
              EUR/USD <span className="text-white font-medium tabular-nums">{fx.eurusd.toFixed(4)}</span>{' '}
              <span className="text-xs text-slate-500">
                {fx.source === 'live' ? `live, ${ago(fx.asOf)}` : fx.source === 'manual' ? 'your rate' : 'reference rate (no live quote)'}
              </span>
            </div>
            <form onSubmit={e => { e.preventDefault(); saveRate(rate) }} className="flex items-end gap-2 ml-auto">
              <Field label="Your bank’s rate (blank = live)">
                <input type="number" step="any" min="0" value={rate} onChange={e => setRate(e.target.value)} placeholder={fx.eurusd.toFixed(4)} className={`${INPUT} w-36`} />
              </Field>
              <button type="submit" className="px-3 py-2 bg-accent hover:bg-accent-light text-white rounded-lg text-sm">Use</button>
              {fx.source === 'manual' && <button type="button" onClick={() => { setRate(''); saveRate(null) }} className="px-3 py-2 text-slate-400 hover:text-white text-sm">Live</button>}
            </form>
          </div>
        </>
      )}

      <div className="mt-5 divide-y divide-dark-600 border-t border-dark-600">
        {c.rows.map(r => (
          <div key={r.id} className="flex items-start gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-sm text-slate-200">{r.label}
                {r.route && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-dark-600 text-slate-400">only if settling in {r.route}</span>}
              </p>
              {r.note && <p className="text-xs text-slate-500">{r.note}</p>}
            </div>
            <span className="text-sm text-white whitespace-nowrap">{r.currency === 'SAR' ? <Sar value={r.amount} /> : fmtCur(r.amount, r.currency)}</span>
            <button onClick={() => setForm({ ...r, route: r.route || '', note: r.note || '' })} aria-label={`Edit ${r.label}`} className="p-1 text-slate-500 hover:text-accent"><Pencil size={13} /></button>
            <button onClick={() => remove(r)} aria-label={`Delete ${r.label}`} className="p-1 text-slate-500 hover:text-loss"><Trash2 size={13} /></button>
          </div>
        ))}
      </div>
      {form
        ? <div className="mt-3"><DebtForm initial={form} onDone={() => { setForm(null); onUpdate() }} onCancel={() => setForm(null)} /></div>
        : <button onClick={() => setForm({ creditor: c.creditor })} className="mt-3 flex items-center gap-1 text-xs text-accent hover:text-accent-light"><Plus size={14} />Add an item</button>}
    </Section>
  )
}

function DebtForm({ initial, onDone, onCancel }) {
  const [form, setForm] = useState({ label: '', currency: 'SAR', amount: '', route: '', note: '', ...initial })
  const [error, setError] = useState('')
  const set = patch => setForm(f => ({ ...f, ...patch }))
  async function submit(e) {
    e.preventDefault()
    const body = { ...form, amount: Number(form.amount) }
    const err = form.id ? await send('PUT', `/api/debts/${form.id}`, body) : await send('POST', '/api/debts', body)
    if (err) return setError(err)
    onDone()
  }
  return (
    <form onSubmit={submit} className="p-4 bg-dark-700 rounded-lg grid grid-cols-2 lg:grid-cols-6 gap-3 animate-fade-in">
      <Field label="Owed to"><input value={form.creditor} onChange={e => set({ creditor: e.target.value })} required className={INPUT} /></Field>
      <Field label="What for" className="col-span-2 lg:col-span-2"><input value={form.label} onChange={e => set({ label: e.target.value })} required className={INPUT} /></Field>
      <Field label="Amount"><input type="number" step="any" value={form.amount} onChange={e => set({ amount: e.target.value })} required className={INPUT} /></Field>
      <Field label="Currency">
        <select value={form.currency} onChange={e => set({ currency: e.target.value })} className={INPUT}>{['SAR', 'USD', 'EUR'].map(c => <option key={c}>{c}</option>)}</select>
      </Field>
      <Field label="Only if settling in (optional)"><input value={form.route || ''} onChange={e => set({ route: e.target.value })} placeholder="e.g. EUR" className={INPUT} /></Field>
      <Field label="Note" className="col-span-2 lg:col-span-4"><input value={form.note || ''} onChange={e => set({ note: e.target.value })} className={INPUT} /></Field>
      <div className="col-span-2 flex items-end gap-2">
        <button type="submit" className="flex items-center gap-2 px-4 py-2 bg-accent hover:bg-accent-light text-white rounded-lg text-sm"><Check size={14} />{form.id ? 'Save' : 'Add'}</button>
        <button type="button" onClick={onCancel} className="px-3 py-2 text-slate-400 hover:text-white text-sm">Cancel</button>
      </div>
      {error && <p role="alert" className="col-span-full text-xs text-loss">{error}</p>}
    </form>
  )
}

const asOf = d => (d ? `as of ${fmtDate(d, false)}` : '')

// Credit cards: what's used of each limit (plans and pending authorisations included), refunds due
// onto them, any billed statement, and loyalty points. None of it is bank cash.
function Cards({ summary, onUpdate }) {
  const [adding, setAdding] = useState(null) // 'card' | 'reward'
  const { cards, rewards } = summary
  return (
    <Section
      id="cards" title="Cards"
      summary={cards.length ? <><Sar value={summary.cardsUsed} /> <span className="font-normal text-slate-400">used</span></> : null}
      actions={
        <div className="flex items-center gap-3">
          <button onClick={() => setAdding(adding === 'card' ? null : 'card')} className="flex items-center gap-1 text-xs text-accent hover:text-accent-light"><Plus size={14} />Card</button>
          <button onClick={() => setAdding(adding === 'reward' ? null : 'reward')} className="flex items-center gap-1 text-xs text-accent hover:text-accent-light"><Plus size={14} />Points</button>
        </div>
      }
    >
      {adding === 'card' && <RowForm table="cards" fields={CARD_FIELDS} initial={{ name: '', last4: '', credit_limit: '', available: '', available_as_of: today() }} onDone={() => { setAdding(null); onUpdate() }} onCancel={() => setAdding(null)} />}
      {adding === 'reward' && <RowForm table="rewards" fields={REWARD_FIELDS} initial={{ name: '', unit: 'points', balance: '', value_per_unit: '', as_of: today() }} onDone={() => { setAdding(null); onUpdate() }} onCancel={() => setAdding(null)} />}
      {cards.length === 0 && !adding && <p className="text-sm text-slate-500">No cards yet.</p>}
      <div className="space-y-3">
        {cards.map(c => <CardRow key={c.id} c={c} onUpdate={onUpdate} />)}
      </div>
      {rewards.length > 0 && (
        <div className="mt-4 divide-y divide-dark-600 border-t border-dark-600">
          {rewards.map(r => <RewardRow key={r.id} r={r} onUpdate={onUpdate} />)}
        </div>
      )}
    </Section>
  )
}

const CARD_FIELDS = [
  ['name', 'Name', 'text'], ['last4', 'Last 4', 'text'], ['credit_limit', 'Limit', 'number'], ['available', 'Available', 'number'],
  ['available_as_of', 'Available as of', 'date'], ['statement_due', 'Statement due', 'number'], ['statement_due_date', 'Due date', 'date'], ['annual_fee', 'Annual fee', 'number']
]
const REWARD_FIELDS = [['name', 'Name', 'text'], ['unit', 'Unit', 'text'], ['balance', 'Balance', 'number'], ['value_per_unit', 'SAR per unit', 'number'], ['as_of', 'As of', 'date']]

function RowForm({ table, id, fields, initial, onDone, onCancel }) {
  const [form, setForm] = useState(initial)
  const [error, setError] = useState('')
  async function submit(e) {
    e.preventDefault()
    const body = Object.fromEntries(fields.map(([k, , type]) => [k, form[k] === '' || form[k] == null ? (k === 'statement_due' ? 0 : null) : type === 'number' ? Number(form[k]) : form[k]]))
    // A new available-credit figure without a new date is today's.
    if ('available' in body && String(form.available) !== String(initial.available ?? '') && form.available_as_of === initial.available_as_of) body.available_as_of = today()
    const err = id ? await send('PUT', `/api/rows/${table}/${id}`, body) : await send('POST', `/api/rows/${table}`, body)
    if (err) return setError(err)
    onDone()
  }
  return (
    <form onSubmit={submit} className="mb-3 p-4 bg-dark-700 rounded-lg grid grid-cols-2 lg:grid-cols-4 gap-3 animate-fade-in">
      {fields.map(([k, label, type]) => (
        <Field key={k} label={label}>
          <input type={type} step={type === 'number' ? 'any' : undefined} value={form[k] ?? ''} required={k === 'name'}
            onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} className={`${INPUT} ${type === 'date' ? '[color-scheme:dark]' : ''}`} />
        </Field>
      ))}
      <div className="col-span-2 flex items-end gap-2">
        <button type="submit" className="flex items-center gap-2 px-4 py-2 bg-accent hover:bg-accent-light text-white rounded-lg text-sm"><Check size={14} />{id ? 'Save' : 'Add'}</button>
        <button type="button" onClick={onCancel} className="px-3 py-2 text-slate-400 hover:text-white text-sm">Cancel</button>
      </div>
      {error && <p role="alert" className="col-span-full text-xs text-loss">{error}</p>}
    </form>
  )
}

function CardRow({ c, onUpdate }) {
  const [mode, setMode] = useState(null) // 'edit' | 'refund'
  const [refund, setRefund] = useState({ label: '', amount: '' })
  const pct = c.used == null || !c.credit_limit ? 0 : Math.min(100, Math.max(0, (c.used / c.credit_limit) * 100))
  const done = () => { setMode(null); onUpdate() }

  async function addRefund(e) {
    e.preventDefault()
    const err = await send('POST', '/api/pending', { label: refund.label, amount: Math.abs(Number(refund.amount)), status: 'expected', kind: 'card_credit', card_id: c.id })
    if (err) return alert(err)
    setRefund({ label: '', amount: '' })
    done()
  }
  async function settle(p, status) {
    const err = status === 'delete' ? await send('DELETE', `/api/pending/${p.id}`) : await send('PUT', `/api/pending/${p.id}`, { ...p, status })
    if (err) return alert(err)
    onUpdate()
  }
  async function remove() {
    if (!confirm(`Delete the card “${c.name}”? Its pending refunds go too.`)) return
    const err = await send('DELETE', `/api/rows/cards/${c.id}`)
    if (err) return alert(err)
    onUpdate()
  }

  return (
    <div className="p-4 bg-dark-700 rounded-xl border border-dark-500">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-slate-200">{c.name}{c.last4 && <span className="text-slate-500"> ··{c.last4}</span>}</p>
          <p className="text-xs text-slate-500">
            {c.available == null ? 'Available credit not set' : <>Available <Sar value={c.available} size={8} /> {asOf(c.available_as_of)}</>}
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-lg font-semibold text-white">{c.used == null ? '' : <Sar value={c.used} size={12} />}</p>
          <p className="text-xs text-slate-500">of <Sar value={c.credit_limit} size={8} /></p>
        </div>
        <div className="flex items-center shrink-0 -mr-1">
          <button onClick={() => setMode(mode === 'edit' ? null : 'edit')} aria-label={`Edit ${c.name}`} className="p-1.5 text-slate-500 hover:text-accent"><Pencil size={13} /></button>
          <button onClick={remove} aria-label={`Delete ${c.name}`} className="p-1.5 text-slate-500 hover:text-loss"><Trash2 size={13} /></button>
        </div>
      </div>
      <div role="progressbar" aria-label={`${c.name} used`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} className="mt-3 h-1.5 rounded-full bg-dark-600 overflow-hidden">
        <div className="h-full rounded-full bg-loss/70" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-2 space-y-1 text-xs text-slate-400">
        {c.plans.map(p => <p key={p.id}>Includes the {p.name} plan, <Sar value={p.remaining} size={8} /> left</p>)}
        <p>{c.statement_due > 0
          ? <span className="text-amber-400">Statement <Sar value={c.statement_due} size={8} /> due{c.statement_due_date ? ` ${fmtDate(c.statement_due_date, false)}` : ''}</span>
          : 'No statement due'}</p>
        {c.credits.map(p => (
          <div key={p.id} className="flex items-center gap-2">
            <span className="flex-1 min-w-0">
              Refund due: {p.label} <span className="text-gain">+<Sar value={p.amount} size={8} /></span>
            </span>
            <button onClick={() => settle(p, 'done')} title="Arrived (then update Available)" aria-label={`${p.label} arrived`} className="p-1 text-slate-500 hover:text-gain"><CircleCheck size={14} /></button>
            <button onClick={() => settle(p, 'delete')} aria-label={`Delete ${p.label}`} className="p-1 text-slate-500 hover:text-loss"><Trash2 size={12} /></button>
          </div>
        ))}
        {c.creditsTotal > 0 && c.availableAfter != null && <p className="text-slate-500">Available once refunded: <Sar value={c.availableAfter} size={8} /></p>}
      </div>
      {mode === 'edit' && <div className="mt-3"><RowForm table="cards" id={c.id} fields={CARD_FIELDS} initial={c} onDone={done} onCancel={() => setMode(null)} /></div>}
      {mode === 'refund' ? (
        <form onSubmit={addRefund} className="mt-3 flex flex-wrap items-end gap-2">
          <Field label="Refund for" className="flex-1 min-w-[10rem]"><input value={refund.label} onChange={e => setRefund(r => ({ ...r, label: e.target.value }))} required className={INPUT} /></Field>
          <Field label="Amount (SAR)"><input type="number" step="any" min="0" value={refund.amount} onChange={e => setRefund(r => ({ ...r, amount: e.target.value }))} required className={`${INPUT} w-32`} /></Field>
          <button type="submit" className="px-3 py-2 bg-accent hover:bg-accent-light text-white rounded-lg text-sm">Add</button>
          <button type="button" onClick={() => setMode(null)} className="px-3 py-2 text-slate-400 hover:text-white text-sm">Cancel</button>
        </form>
      ) : mode !== 'edit' && (
        <button onClick={() => setMode('refund')} className="mt-2 flex items-center gap-1 text-xs text-accent hover:text-accent-light"><Plus size={13} />Refund due</button>
      )}
    </div>
  )
}

function RewardRow({ r, onUpdate }) {
  const [edit, setEdit] = useState(false)
  async function remove() {
    if (!confirm(`Delete “${r.name}”?`)) return
    const err = await send('DELETE', `/api/rows/rewards/${r.id}`)
    if (err) return alert(err)
    onUpdate()
  }
  return (
    <div className="py-2.5">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-slate-200">{r.name} <span className="text-slate-400">{fmtQty(r.balance)} {r.unit}</span></p>
          <p className="text-xs text-slate-500">
            {[r.value_per_unit != null && <>worth about <Sar value={r.balance * r.value_per_unit} size={8} /></>, asOf(r.as_of), 'not counted as money'].filter(Boolean).reduce((a, x, i) => [...a, i ? ' · ' : '', x], [])}
          </p>
        </div>
        <button onClick={() => setEdit(e => !e)} aria-label={`Edit ${r.name}`} className="p-1.5 text-slate-500 hover:text-accent"><Pencil size={13} /></button>
        <button onClick={remove} aria-label={`Delete ${r.name}`} className="p-1.5 text-slate-500 hover:text-loss"><Trash2 size={13} /></button>
      </div>
      {edit && <div className="mt-2"><RowForm table="rewards" id={r.id} fields={REWARD_FIELDS} initial={r} onDone={() => { setEdit(false); onUpdate() }} onCancel={() => setEdit(false)} /></div>}
    </div>
  )
}

const STATUS = { confirmed: 'Confirmed', expected: 'Expected', done: 'Done' }
const STATUS_CLS = { confirmed: 'bg-accent/15 text-accent-light', expected: 'bg-amber-500/10 text-amber-400', done: 'bg-gain/10 text-gain' }

function PendingItems({ summary, onUpdate }) {
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const [showDone, setShowDone] = useState(false)
  const items = summary.pending.filter(p => (p.kind || 'cash') === 'cash') // card refunds sit under their card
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
    const sub = [p.date ? fmtDate(p.date) : p.status !== 'done' && 'no date yet', plan && `pays the ${plan.name} installment`, p.note].filter(Boolean)
    return (
      <div key={p.id} className={`flex flex-wrap sm:flex-nowrap items-start gap-x-3 gap-y-1 py-3 ${p.status === 'done' ? 'opacity-60' : ''}`}>
        <div className="min-w-0 flex-1 basis-full sm:basis-auto">
          <p className="text-sm text-slate-200">
            {p.label}
            <span className={`ml-2 text-[10px] px-1.5 py-0.5 rounded font-medium ${STATUS_CLS[p.status]}`}>{STATUS[p.status]}</span>
          </p>
          {sub.length > 0 && <p className="text-xs text-slate-500">{sub.join(' · ')}</p>}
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
    <Section
      id="pending" title="Pending"
      summary={confirmed.length ? <Sar value={summary.pendingNet} sign /> : null}
      actions={
        <button onClick={() => setForm(form ? null : { label: '', dir: 'in', amount: '', date: '', status: 'confirmed', installment_id: '', note: '' })}
          className="flex items-center gap-1 text-xs text-accent hover:text-accent-light">
          {form ? <X size={14} /> : <Plus size={14} />}{form ? 'Cancel' : 'Add'}
        </button>
      }
    >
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
              <option value="">None</option>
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
    </Section>
  )
}

function Forecast({ summary }) {
  const [data, setData] = useState(null)
  const [expected, setExpected] = useState(true)
  // Refetch whenever anything it depends on changes (the summary is refreshed after every edit).
  const key = JSON.stringify([summary.pending, summary.cards, summary.installments.map(p => [p.id, p.paid]), summary.gross.toFixed(0), summary.netWorth.toFixed(0)])
  useEffect(() => { fetch('/api/forecast').then(r => r.json()).then(setData).catch(() => {}) }, [key])

  const rows = useMemo(() => {
    if (!data) return []
    let { cash, savings, net } = data.start
    const fixed = data.start.investments + (data.start.physical || 0)
    return data.events.filter(e => expected || e.status !== 'expected').map(e => {
      cash += e.cash
      savings += e.savings
      net += e.net
      return { ...e, balCash: cash, balLiquid: cash + savings, balGross: cash + savings + fixed, balNet: net }
    })
  }, [data, expected])

  if (!data) return null
  // Two layers: the bank pays the bills; savings can top it up. Only both running out is a shortfall.
  const firstShort = rows.find(r => r.balLiquid < -0.005)
  const firstBankLow = rows.find(r => r.balCash < -0.005)
  const topUp = firstBankLow ? Math.ceil(-Math.min(...rows.map(r => r.balCash)) / 100) * 100 : 0
  const undated = (data.undated || []).filter(u => expected || u.status !== 'expected')
  const end = rows.at(-1)
  const chart = [{ date: today(), gross: data.start.gross, net: data.start.net, cash: data.start.cash, liquid: data.start.cash + data.start.savings },
    ...rows.map(r => ({ date: r.date, gross: r.balGross, net: r.balNet, cash: r.balCash, liquid: r.balLiquid }))]
  // One point per day (the last event of the day wins), so the step line doesn't zig-zag.
  const daily = [...new Map(chart.map(p => [p.date, p])).values()]

  return (
    <div className="glass rounded-2xl p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h3 className="text-sm font-medium text-slate-400 uppercase tracking-wider">Forecast · next 12 months</h3>
        <label className="inline-flex items-center gap-2 text-xs text-slate-400">
          <input type="checkbox" checked={expected} onChange={e => setExpected(e.target.checked)} className="accent-indigo-500" />
          Include expected income
        </label>
      </div>

      {end && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-5 text-sm">
          <div><p className="text-xs text-slate-500">Bank + savings now</p><p className="text-white font-medium"><Sar value={data.start.cash + data.start.savings} /></p></div>
          <div><p className="text-xs text-slate-500">Bank + savings by {fmtDate(end.date)}</p><p className={`font-medium ${end.balLiquid < 0 ? 'text-loss' : 'text-white'}`}><Sar value={end.balLiquid} /></p></div>
          <div><p className="text-xs text-slate-500">Net worth then</p><p className="text-white font-medium"><Sar value={end.balGross} /></p></div>
          <div><p className="text-xs text-slate-500">After debts then</p><p className="text-white font-medium"><Sar value={end.balNet} /></p></div>
        </div>
      )}
      {firstShort ? (
        <p className="mb-4 flex items-start gap-2 text-sm text-amber-400">
          <AlertTriangle size={16} className="shrink-0 mt-0.5" />
          <span>Bank and savings together run short on {fmtDate(firstShort.date)} ({firstShort.label})</span>
        </p>
      ) : firstBankLow && (
        <p className="mb-4 text-sm text-slate-400">
          The bank first dips below zero on {fmtDate(firstBankLow.date)} ({firstBankLow.label}). Over the period it needs about <Sar value={topUp} /> moved in from savings.
        </p>
      )}
      {undated.length > 0 && (
        <p className="mb-4 text-xs text-slate-500">
          No date yet, so not in the timeline: {undated.map((u, i) => <span key={u.id}>{i ? ' · ' : ''}{u.label} <span className={u.amount > 0 ? 'text-gain' : 'text-loss'}><Sar value={u.amount} size={8} sign /></span></span>)}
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
            <Line type="stepAfter" dataKey="gross" name="Net worth" stroke="#6366f1" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line type="stepAfter" dataKey="net" name="After debts" stroke="#22c55e" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line type="stepAfter" dataKey="liquid" name="Bank + savings" stroke="#22d3ee" strokeWidth={1.5} dot={false} isAnimationActive={false} />
            <Line type="stepAfter" dataKey="cash" name="Bank" stroke="#f59e0b" strokeWidth={1.5} dot={false} isAnimationActive={false} />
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
              <th className="text-right font-normal py-2 pr-2 hidden sm:table-cell">Bank</th>
              <th className="text-right font-normal py-2">After debts</th>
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
