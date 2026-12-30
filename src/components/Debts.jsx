import { useState, useEffect, useMemo, Fragment } from 'react'
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, ReferenceLine } from 'recharts'
import { AlertTriangle, ChevronRight, Info } from 'lucide-react'
import RiyalSymbol from './RiyalSymbol'
import Sar from './Sar'
import Installments from './Installments'
import Section from './Section'
import RewardHistory from './RewardHistory'
import { Row, Pill, AddButton, FormButtons, Toggle, Hero, dots } from './ui'
import { fmtMoney, fmtCur, fmtQty, fmtShort } from '../lib/format'
import { fmtDate, today } from '../lib/dates'
import { send } from '../lib/api'
import { useEditing } from '../lib/edit'
import { isOwed, owedByPerson, waitedText, waitingSince } from '../lib/owed'

const INPUT = 'w-full px-3 py-2 bg-dark-600 border border-dark-500 rounded-lg text-white text-sm focus:outline-none focus:border-accent'
const FORM = 'p-4 bg-dark-700 rounded-xl grid grid-cols-2 gap-3 animate-fade-in'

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
// "$40.00 + ⃁15.00": what is owed in each currency.
const nativeText = native => Object.entries(native).filter(([, v]) => Math.abs(v) > 0.004)
  .map(([c, v], i) => <Fragment key={c}>{i ? ' + ' : ''}{c === 'SAR' ? <Sar value={v} size={9} /> : fmtCur(v, c)}</Fragment>)

export default function Debts({ summary, onUpdate }) {
  const [adding, setAdding] = useState(false)
  const editing = useEditing()
  if (!summary) return null
  const owed = summary.debts.total + summary.cardsUsed
  const statementDue = (summary.cards || []).reduce((s, c) => s + (Number(c.statement_due) || 0), 0)
  const nextDueDates = (summary.cards || []).filter(c => c.statement_due > 0 && c.statement_due_date).map(c => c.statement_due_date).sort()
  const nextDueDate = nextDueDates[0] || null
  const activePlans = (summary.installments || []).filter(p => !p.paidOff)
  const monthlyPlans = activePlans.reduce((s, p) => s + (Number(p.perInstallment) || 0), 0)
  const remainingPlans = activePlans.reduce((s, p) => s + (Number(p.remaining) || 0), 0)

  return (
    <div className="space-y-5 sm:space-y-6">
      <Hero label={`Due Next Statement${nextDueDate ? ` · ${fmtDate(nextDueDate, false)}` : ''}`} value={statementDue} tint="kpi-pink" stats={[
        { label: 'Owed to Friends', value: summary.debts.total },
        { label: 'Monthly Plans', value: monthlyPlans, title: 'Monthly installment payments across active 0% plans', sub: remainingPlans > 0 && <><Sar value={remainingPlans} size={9} /> left to pay</> },
        { label: 'Everything Owed', value: owed, title: 'Friends and full card balances, unbilled 0% installments included', sub: <><Sar value={summary.afterEverything} size={9} /> left after paying it</> }
      ]} />

      <PendingItems owed summary={summary} onUpdate={onUpdate} />

      {summary.debts.creditors.map(c => <Creditor key={c.creditor} c={c} fx={summary.fx} onUpdate={onUpdate} />)}
      {editing && adding
        ? <div className="glass rounded-2xl p-5 sm:p-6"><DebtForm initial={{ creditor: '' }} onDone={() => { setAdding(false); onUpdate() }} onCancel={() => setAdding(false)} /></div>
        : editing && <div className="px-1 -mt-2"><AddButton onClick={() => setAdding(true)}>Add a debt to someone else</AddButton></div>}
      {/* Two columns once there's room (iPad, Mac); one on phones. */}
      <div className="grid grid-cols-1 gap-5 sm:gap-6 lg:grid-cols-2 lg:items-start">
        <Cards summary={summary} onUpdate={onUpdate} />
        <div className="space-y-5 sm:space-y-6">
          <PendingItems summary={summary} onUpdate={onUpdate} />
          <Installments summary={summary} onUpdate={onUpdate} />
        </div>
      </div>
      <Forecast summary={summary} />
    </div>
  )
}

// One person you owe: folded, just the amount; open, the settlement routes, the rate and each item.
function Creditor({ c, fx, onUpdate }) {
  const [rate, setRate] = useState(fx.source === 'manual' ? String(fx.eurusd) : '')
  const [editRate, setEditRate] = useState(false)
  const [form, setForm] = useState(null)
  const editing = useEditing()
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
    setEditRate(false)
    onUpdate()
  }
  async function remove(r) {
    if (!confirm(`Delete “${r.label}”?`)) return
    const err = await send('DELETE', `/api/debts/${r.id}`)
    if (err) return alert(err)
    setForm(null)
    onUpdate()
  }
  const done = () => { setForm(null); onUpdate() }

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
              const savings = other ? Math.abs(sel.sar - other.sar) : 0
              const chosen = r.route === c.route
              const Tag = editing ? 'button' : 'div'
              return (
                <Tag key={r.route} {...(editing && { type: 'button', onClick: () => choose(r.route), 'aria-pressed': chosen })}
                  className={`text-left p-4 rounded-xl border transition-colors ${chosen ? 'border-[#0A84FF] bg-[#0A84FF]/10' : `border-white/[0.06] bg-dark-700 ${editing ? 'hover:border-white/20' : ''}`}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-100">{chosen && !editing ? 'Settling' : 'Settle'} in {r.route}</span>
                    {best && savings > 0.01 && (
                      <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-[#30D158]/15 text-[#30D158]">
                        Saves <Sar value={savings} size={9} />
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[13px] text-slate-400">{nativeText(r.native)}</p>
                  <p className="mt-2 text-xl font-semibold text-white"><Sar value={r.sar} size={14} /></p>
                </Tag>
              )
            })}
          </div>
          {editing && editRate ? (
            <form onSubmit={e => { e.preventDefault(); saveRate(rate || null) }} className="mt-3 flex flex-wrap items-center gap-2">
              <input aria-label="Your bank’s EUR/USD rate" autoFocus type="number" step="any" min="0" value={rate} onChange={e => setRate(e.target.value)} placeholder={fx.eurusd.toFixed(4)} className={`${INPUT} w-32`} />
              <Pill primary type="submit">Use this rate</Pill>
              <button type="button" onClick={() => setEditRate(false)} className="h-9 px-3 text-[13px] text-slate-400 hover:text-white">Cancel</button>
            </form>
          ) : (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <div className="flex flex-wrap items-center gap-3">
                <span title={fx.source === 'live' ? `Live rate updated ${ago(fx.asOf)}` : 'Manual/reference FX rate'}>
                  EUR/USD <strong className="text-slate-200 font-medium tabular-nums">{fx.eurusd.toFixed(4)}</strong>
                  {fx.source === 'manual' ? ' (custom)' : ''}
                </span>
                {c.breakEven && (
                  <span>Break-even <strong className="text-slate-200 font-medium tabular-nums">{c.breakEven.toFixed(4)}</strong></span>
                )}
              </div>
              {editing && (fx.source === 'manual'
                ? <button onClick={() => { setRate(''); saveRate(null) }} className="text-[#409CFF] hover:text-white font-medium">Use live rate</button>
                : <button onClick={() => setEditRate(true)} className="text-[#409CFF] hover:text-white font-medium">Set bank rate</button>)}
            </div>
          )}
        </>
      )}

      <div className="mt-4 divide-y divide-dark-600 border-t border-dark-600">
        {c.rows.map(r => (
          <Row key={r.id} title={r.label}
            subtitle={dots([r.route && `Only if settling in ${r.route}`, r.note])}
            value={r.currency === 'SAR' ? <Sar value={r.amount} /> : fmtCur(r.amount, r.currency)}
            open={editing && form?.id === r.id}
            onToggle={editing ? () => setForm(form?.id === r.id ? null : { ...r, route: r.route || '', note: r.note || '' }) : undefined}>
            {form?.id === r.id && <DebtForm initial={form} onDone={done} onCancel={() => setForm(null)} onDelete={() => remove(r)} />}
          </Row>
        ))}
      </div>
      {editing && form && !form.id
        ? <div className="mt-3"><DebtForm initial={form} onDone={done} onCancel={() => setForm(null)} /></div>
        : editing && <AddButton onClick={() => setForm({ creditor: c.creditor })}>Add an item</AddButton>}
    </Section>
  )
}

function DebtForm({ initial, onDone, onCancel, onDelete }) {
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
    <form onSubmit={submit} className={`${FORM} lg:grid-cols-6`}>
      <Field label="Owed to"><input value={form.creditor} onChange={e => set({ creditor: e.target.value })} required className={INPUT} /></Field>
      <Field label="What for" className="col-span-2 lg:col-span-2"><input value={form.label} onChange={e => set({ label: e.target.value })} required className={INPUT} /></Field>
      <Field label="Amount"><input type="number" step="any" value={form.amount} onChange={e => set({ amount: e.target.value })} required className={INPUT} /></Field>
      <Field label="Currency">
        <select value={form.currency} onChange={e => set({ currency: e.target.value })} className={INPUT}>{['SAR', 'USD', 'EUR'].map(c => <option key={c}>{c}</option>)}</select>
      </Field>
      <Field label="Only if settling in"><input value={form.route || ''} onChange={e => set({ route: e.target.value })} placeholder="e.g. EUR" className={INPUT} /></Field>
      <Field label="Note" className="col-span-full"><input value={form.note || ''} onChange={e => set({ note: e.target.value })} className={INPUT} /></Field>
      <FormButtons editing={!!form.id} onCancel={onCancel} onDelete={onDelete} />
      {error && <p role="alert" className="col-span-full text-xs text-loss">{error}</p>}
    </form>
  )
}

// Credit cards: what's used of each limit (plans and pending authorisations included), refunds due
// onto them, any billed statement, and loyalty points. None of it is bank cash.
function Cards({ summary, onUpdate }) {
  const [adding, setAdding] = useState(null) // 'card' | 'reward'
  const editing = useEditing()
  const { cards, rewards } = summary
  const added = () => { setAdding(null); onUpdate() }
  return (
    <Section id="cards" title="Cards" summary={cards.length ? <><Sar value={summary.cardsUsed} /> <span className="font-normal text-slate-400">used</span></> : null}>
      {cards.length === 0 && !adding && <p className="text-sm text-slate-500">No cards yet.</p>}
      <div className="divide-y divide-dark-600">
        {cards.map(c => <CardRow key={c.id} c={c} onUpdate={onUpdate} live={summary.cardsSync?.cardIds?.includes(c.id) ? (summary.cardsSync.synced ? 'live' : 'offline') : null} />)}
        {rewards.map(r => <RewardRow key={r.id} r={r} onUpdate={onUpdate} />)}
      </div>
      {editing && adding === 'card' && <RowForm table="cards" fields={CARD_FIELDS} initial={{ name: '', last4: '', credit_limit: '', available: '', available_as_of: today() }} onDone={added} onCancel={() => setAdding(null)} />}
      {editing && adding === 'reward' && <RowForm table="rewards" fields={REWARD_FIELDS} initial={{ name: '', unit: 'points', balance: '', value_per_unit: '', as_of: today() }} onDone={added} onCancel={() => setAdding(null)} />}
      {editing && !adding && (
        <div className="mt-1 flex gap-6">
          <AddButton onClick={() => setAdding('card')}>Add card</AddButton>
          <AddButton onClick={() => setAdding('reward')}>Add points</AddButton>
        </div>
      )}
    </Section>
  )
}

const CARD_FIELDS = [
  ['name', 'Name', 'text'], ['last4', 'Last 4', 'text'], ['credit_limit', 'Limit', 'number'], ['available', 'Available', 'number'],
  ['available_as_of', 'Available as of', 'date'], ['statement_due', 'Statement due', 'number'], ['statement_due_date', 'Due date', 'date'], ['annual_fee', 'Annual fee', 'number']
]
const REWARD_FIELDS = [['name', 'Name', 'text'], ['unit', 'Unit', 'text'], ['balance', 'Balance', 'number'], ['value_per_unit', <>Worth of one, in <RiyalSymbol size={9} className="inline" /></>, 'number'], ['as_of', 'As of', 'date']]

function RowForm({ table, id, fields, initial, onDone, onCancel, onDelete, note }) {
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
    <form onSubmit={submit} className={`mt-2 ${FORM} lg:grid-cols-4`}>
      {note && <p className="col-span-full text-[13px] leading-relaxed text-slate-400">{note}</p>}
      {fields.map(([k, label, type]) => (
        <Field key={k} label={label}>
          <input type={type} step={type === 'number' ? 'any' : undefined} value={form[k] ?? ''} required={k === 'name'}
            onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} className={`${INPUT} ${type === 'date' ? '[color-scheme:dark]' : ''}`} />
        </Field>
      ))}
      <FormButtons editing={!!id} onCancel={onCancel} onDelete={onDelete} />
      {error && <p role="alert" className="col-span-full text-xs text-loss">{error}</p>}
    </form>
  )
}

// Folded: the card, what's used of its limit, and only what needs attention (a statement due,
// refunds coming back). Open: the plans and refunds behind it, and the actions.
function CardRow({ c, onUpdate, live }) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState(null) // 'edit' | 'refund'
  const [refund, setRefund] = useState({ label: '', amount: '' })
  const editing = useEditing()
  const pct = c.used == null || !c.credit_limit ? 0 : Math.min(100, Math.max(0, (c.used / c.credit_limit) * 100))
  // Red only when the limit is reached, amber when it's close.
  const bar = pct >= 99.5 || c.available < 0 ? 'bg-loss' : pct >= 85 ? 'bg-amber-400' : 'bg-accent-light'
  const done = () => { setMode(null); onUpdate() }

  async function addRefund(e) {
    e.preventDefault()
    const err = await send('POST', '/api/pending', { label: refund.label, amount: Math.abs(Number(refund.amount)), status: 'expected', kind: 'card_credit', card_id: c.id })
    if (err) return alert(err)
    setRefund({ label: '', amount: '' })
    done()
  }
  async function settle(p, status) {
    if (status === 'delete' && !confirm(`Remove “${p.label}”?`)) return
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

  const details = c.plans.length > 0 || c.credits.length > 0
  const attention = [
    c.statement_due > 0 && <span key="s" className="text-amber-400">Statement <Sar value={c.statement_due} size={9} /> due{c.statement_due_date ? ` ${fmtDate(c.statement_due_date, false)}` : ''}</span>,
    c.creditsTotal > 0 && <span key="r" className="text-gain"><Sar value={c.creditsTotal} size={9} sign /> refund{c.credits.length > 1 ? 's' : ''} due</span>
  ].filter(Boolean)

  return (
    <Row
      title={<span className="inline-flex items-center gap-x-2 flex-wrap">
        <span>{c.name}{c.last4 && <span className="text-slate-500"> ··{c.last4}</span>}</span>
        {live && (
          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${live === 'live' ? 'bg-[#30D158]/15 text-[#30D158] border-[#30D158]/30' : 'bg-[#FF9F0A]/15 text-[#FF9F0A] border-[#FF9F0A]/30'}`}>
            {live === 'live' ? 'Live' : 'Sync offline'}
          </span>
        )}
      </span>}
      subtitle={c.available == null ? 'Available credit not set' : dots([<>Available <Sar value={c.available} size={9} /></>, c.available_as_of && fmtDate(c.available_as_of, false)])}
      value={c.used == null ? null : <Sar value={c.used} size={12} />}
      valueSub={<>of <Sar value={c.credit_limit} size={9} /></>}
      open={open && (details || editing)} onToggle={details || editing ? () => { setOpen(o => !o); setMode(null) } : undefined}
      below={<>
        <div role="progressbar" aria-label={`${c.name} used`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} className="mt-3 h-1.5 rounded-full bg-dark-600 overflow-hidden">
          <div className={`h-full rounded-full ${bar}`} style={{ width: `${pct}%` }} />
        </div>
        {attention.length > 0 && <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">{attention}</div>}
      </>}
    >
      <div className="space-y-3">
        {details && (
          <div className="rounded-xl bg-dark-700/70 px-3.5 divide-y divide-dark-600 text-[13px]">
            {c.plans.map(p => (
              <div key={p.id} className="flex justify-between gap-3 py-2.5">
                <span className="text-slate-400">Includes the {p.name} plan</span>
                <span className="text-slate-200"><Sar value={p.remaining} size={9} /> left</span>
              </div>
            ))}
            {c.credits.map(p => (
              <div key={p.id} className="py-2.5">
                <div className="flex justify-between gap-3">
                  <span className="text-slate-300 min-w-0">{p.label}</span>
                  <span className="text-gain"><Sar value={p.amount} size={9} sign /></span>
                </div>
                {p.source_ref && <p className="mt-0.5 text-slate-400">Closes by itself when the bank texts</p>}
                {editing && <div className="mt-1 flex gap-4">
                  <button onClick={() => settle(p, 'done')} title="Then update Available" className="text-accent-light hover:text-white">It arrived</button>
                  <button onClick={() => settle(p, 'delete')} className="text-slate-400 hover:text-loss">Remove</button>
                </div>}
              </div>
            ))}
            {c.creditsTotal > 0 && c.availableAfter != null && (
              <div className="flex justify-between gap-3 py-2.5">
                <span className="text-slate-400">Available once refunded</span>
                <span className="text-slate-200"><Sar value={c.availableAfter} size={9} /></span>
              </div>
            )}
          </div>
        )}
        {editing && mode === 'edit' && <RowForm table="cards" id={c.id} fields={CARD_FIELDS} initial={c} onDone={done} onCancel={() => setMode(null)} onDelete={remove}
          note={live ? 'Available credit and the statement follow the bank texts. What you type here holds until the next text about this card.' : null} />}
        {editing && mode === 'refund' && (
          <form onSubmit={addRefund} className={`${FORM} sm:grid-cols-3`}>
            <Field label="Refund for" className="col-span-2"><input autoFocus value={refund.label} onChange={e => setRefund(r => ({ ...r, label: e.target.value }))} required className={INPUT} /></Field>
            <Field label={<>Amount in <RiyalSymbol size={9} className="inline" /></>} className="col-span-2 sm:col-span-1"><input type="number" step="any" min="0" value={refund.amount} onChange={e => setRefund(r => ({ ...r, amount: e.target.value }))} required className={INPUT} /></Field>
            <FormButtons onCancel={() => setMode(null)} />
          </form>
        )}
        {editing && !mode && (
          <div className="flex flex-wrap gap-2">
            <Pill onClick={() => setMode('edit')}>Edit card</Pill>
            <Pill onClick={() => setMode('refund')}>Add a refund due</Pill>
          </div>
        )}
      </div>
    </Row>
  )
}

function RewardRow({ r, onUpdate }) {
  const [edit, setEdit] = useState(false)
  const editing = useEditing()
  async function remove() {
    if (!confirm(`Delete “${r.name}”?`)) return
    const err = await send('DELETE', `/api/rows/rewards/${r.id}`)
    if (err) return alert(err)
    onUpdate()
  }
  return (
    <Row
      title={r.name}
      subtitle={dots([r.value_per_unit != null && <>Worth about <Sar value={r.balance * r.value_per_unit} size={9} /></>, r.as_of && fmtDate(r.as_of, false)])}
      value={<span className="tabular-nums">{fmtQty(r.balance)}</span>}
      valueSub={r.unit}
      open={edit} onToggle={() => setEdit(e => !e)}
    >
      <p className="text-[13px] text-slate-400">Points aren't counted as money anywhere.</p>
      <RewardHistory history={r.history} />
      {editing && <RowForm table="rewards" id={r.id} fields={REWARD_FIELDS} initial={r} onDone={() => { setEdit(false); onUpdate() }} onCancel={() => setEdit(false)} onDelete={remove} />}
    </Row>
  )
}

const STATUS = { confirmed: 'Confirmed', expected: 'Expected', done: 'Done' }

// Bank money still to move, as two lists of the same rows: `owed` is "Who owes me", money in from a
// named person, grouped by person; without it, everything else.
function PendingItems({ summary, onUpdate, owed = false }) {
  const [form, setForm] = useState(null)
  const [openId, setOpenId] = useState(null)
  const [error, setError] = useState('')
  const [showDone, setShowDone] = useState(false)
  const editing = useEditing()
  const [syncingDad, setSyncingDad] = useState(false)
  const items = summary.pending.filter(p => (p.kind || 'cash') === 'cash' && isOwed(p) === owed) // card refunds sit under their card
  const people = owedByPerson(summary.pending)
  const open = items.filter(p => p.status !== 'done')
  const done = items.filter(p => p.status === 'done')
  const confirmed = open.filter(p => p.status === 'confirmed')
  const sumIf = f => confirmed.filter(f).reduce((s, p) => s + p.amount, 0)
  const net = sumIf(() => true)
  const both = confirmed.some(p => p.amount > 0) && confirmed.some(p => p.amount < 0)
  const plans = summary.installments
  const set = patch => setForm(f => ({ ...f, ...patch }))

  const body = p => ({ label: p.label, amount: p.amount, date: p.date || null, status: p.status, installment_id: p.installment_id ?? null, note: p.note || null, person: p.person?.trim() || null, since_date: p.since_date || null, agreed: p.agreed === 0 ? 0 : 1 })
  const toForm = p => ({ ...p, dir: p.amount < 0 ? 'out' : 'in', amount: Math.abs(p.amount), date: p.date || '', note: p.note || '', installment_id: p.installment_id ?? '', person: p.person || '', since_date: p.since_date || '' })
  const close = () => { setForm(null); setError('') }
  async function save(p, patch) {
    const err = await send('PUT', `/api/pending/${p.id}`, { ...body(p), ...patch })
    if (err) return alert(err)
    setOpenId(null)
    onUpdate()
  }
  async function submit(e) {
    e.preventDefault()
    const amount = Math.abs(Number(form.amount)) * (form.dir === 'out' ? -1 : 1)
    const b = { ...body(form), amount, installment_id: form.installment_id || null }
    if (form.dir === 'out' || !b.person) Object.assign(b, { person: null, since_date: null, agreed: 1 }) // only money someone owes you has these
    const err = form.id ? await send('PUT', `/api/pending/${form.id}`, b) : await send('POST', '/api/pending', b)
    if (err) return setError(err)
    close()
    onUpdate()
  }
  async function remove(p) {
    if (!confirm(`Delete “${p.label}”?`)) return
    const err = await send('DELETE', `/api/pending/${p.id}`)
    if (err) return alert(err)
    close()
    onUpdate()
  }

  const formEl = (
    form && (
      <form onSubmit={submit} className={`${FORM} lg:grid-cols-6`}>
        {form.dir === 'in' && (
          <Field label={owed ? 'Who' : 'Owed by (optional)'} className="col-span-2">
            <input value={form.person} onChange={e => set({ person: e.target.value })} required={owed} list={`people-${owed}`} autoComplete="off" className={INPUT} />
            <datalist id={`people-${owed}`}>{people.groups.map(g => <option key={g.person} value={g.person} />)}</datalist>
          </Field>
        )}
        <Field label={owed ? 'What for' : 'What'} className="col-span-2"><input value={form.label} onChange={e => set({ label: e.target.value })} required className={INPUT} /></Field>
        {!owed && (
          <Field label="Direction">
            <select value={form.dir} onChange={e => set({ dir: e.target.value })} className={INPUT}><option value="in">Money in</option><option value="out">Money out</option></select>
          </Field>
        )}
        <Field label={<>Amount in <RiyalSymbol size={9} className="inline" /></>}><input type="number" step="any" min="0" value={form.amount} onChange={e => set({ amount: e.target.value })} required className={INPUT} /></Field>
        {form.dir === 'in' && form.person.trim() && (
          <Field label="Owed since"><input type="date" max={today()} value={form.since_date} onChange={e => set({ since_date: e.target.value })} className={`${INPUT} [color-scheme:dark]`} /></Field>
        )}
        <Field label={owed ? 'Due by (optional)' : 'Date (optional)'}><input type="date" value={form.date} onChange={e => set({ date: e.target.value })} className={`${INPUT} [color-scheme:dark]`} /></Field>
        <Field label="Status">
          <select value={form.status} onChange={e => set({ status: e.target.value })} className={INPUT}>
            {Object.entries(STATUS).map(([k, l]) => <option key={k} value={k} disabled={k === 'confirmed' && form.agreed === 0}>{l}</option>)}
          </select>
        </Field>
        {!owed && (
          <Field label="Also pays an installment" className="col-span-2">
            <select value={form.installment_id} onChange={e => set({ installment_id: e.target.value })} className={INPUT}>
              <option value="">None</option>
              {plans.filter(p => !p.paidOff).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
        )}
        {form.dir === 'in' && form.person.trim() && (
          <div className="col-span-2 flex items-end pb-2">
            {/* A sum they dispute can't be confirmed */}
            <Toggle label="Not agreed yet" checked={form.agreed === 0} onChange={on => set({ agreed: on ? 0 : 1, ...(on && form.status === 'confirmed' ? { status: 'expected' } : {}) })} />
          </div>
        )}
        <Field label="Note" className="col-span-2 lg:col-span-4"><textarea rows={2} value={form.note} onChange={e => set({ note: e.target.value })} className={`${INPUT} resize-y`} /></Field>
        <FormButtons editing={!!form.id} onCancel={close} onDelete={form.id ? () => remove(form) : null} />
        {error && <p role="alert" className="col-span-full text-xs text-loss">{error}</p>}
      </form>
    )
  )

  async function syncDadNow() {
    setSyncingDad(true)
    try {
      const err = await send('POST', '/api/sync/dad-clearing')
      if (err) alert(err)
      else onUpdate()
    } finally {
      setSyncingDad(false)
    }
  }

  const dadSync = summary.dadClearingSync
  // alone: the only item of its person, whose total just above is the same amount
  const row = (p, alone = false) => {
    const plan = plans.find(x => x.id === p.installment_id)
    const isDone = p.status === 'done'
    const isLiveDad = !isDone && dadSync?.pendingItemId === p.id
    return (
      <Row key={p.id} dim={isDone}
        title={isLiveDad ? (
          <span className="inline-flex items-center gap-2 flex-wrap">
            <span>{p.label}</span>
            <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${dadSync.synced ? 'bg-[#30D158]/15 text-[#30D158] border-[#30D158]/30' : 'bg-[#FF9F0A]/15 text-[#FF9F0A] border-[#FF9F0A]/30'}`}>
              {dadSync.synced ? 'Live' : 'Sync offline'}
            </span>
          </span>
        ) : p.label}
        subtitle={dots([
          p.agreed === 0 && <span className="text-[#FFB340]">Not agreed yet</span>,
          owed && !isDone && (p.source_ref === 'dad-clearing' && !p.since_date ? 'Running total' : waitedText(waitingSince(p), today())),
          p.status === 'expected' && p.agreed !== 0 && 'Expected',
          p.date ? (owed ? `Due ${fmtDate(p.date)}` : fmtDate(p.date)) : !isDone && !owed && 'No date yet',
          plan && `Pays the ${plan.name} installment`
        ])}
        value={alone ? null : owed ? <Sar value={p.amount} /> : <span className={isDone ? 'text-slate-400' : p.amount > 0 ? 'text-gain' : 'text-loss'}><Sar value={p.amount} sign /></span>}
        open={openId === p.id && !!(p.note || editing)} onToggle={p.note || editing ? () => { setOpenId(openId === p.id ? null : p.id); close() } : undefined}>
        {editing && form?.id === p.id ? formEl : (
          <div className="space-y-3">
            {p.note && <p className="text-[13px] leading-relaxed text-slate-400 max-w-prose">{p.note}</p>}
            {editing && <div className="flex flex-wrap gap-2">
              {isLiveDad && (
                <Pill onClick={syncDadNow} disabled={syncingDad}>
                  {syncingDad ? 'Syncing…' : 'Sync from Dollarbird'}
                </Pill>
              )}
              <Pill onClick={() => save(p, { status: !isDone ? 'done' : p.agreed === 0 ? 'expected' : 'confirmed' })} title={isDone ? undefined : 'Then update the account balance'}>
                {isDone ? 'Not done after all' : p.amount >= 0 ? 'Mark received' : 'Mark paid'}
              </Pill>
              <Pill onClick={() => setForm(toForm(p))}>Edit</Pill>
            </div>}
          </div>
        )}
      </Row>
    )
  }

  return (
    <Section id={owed ? 'owed' : 'pending'} title={owed ? 'Who Owes Me' : 'Pending'}
      summary={owed ? (people.groups.length ? <Sar value={people.total} /> : null) : confirmed.length ? <Sar value={net} sign /> : null}>
      {open.length === 0 && <p className="text-sm text-slate-500">{owed ? 'Nobody owes you anything.' : people.groups.length ? 'Nothing else pending.' : 'Nothing pending.'}</p>}
      {!owed && open.length > 0 && <div className="divide-y divide-dark-600">{open.map(p => row(p))}</div>}
      {owed && (
        <ul className="space-y-5">
          {people.groups.map(g => (
            <li key={g.person}>
              <div className="flex items-baseline justify-between gap-3 border-b border-dark-500 pb-2">
                <h4 className="min-w-0 break-words text-[17px] font-semibold text-white">{g.person}</h4>
                <div className="shrink-0 text-right">
                  <p className="text-[17px] font-semibold text-white"><Sar value={g.total} size={13} /></p>
                  {g.notAgreed > 0 && g.items.length > 1 && <p className="mt-0.5 text-[13px] text-[#FFB340]"><Sar value={g.notAgreed} size={9} /> not agreed yet</p>}
                </div>
              </div>
              <div className="divide-y divide-dark-600">{g.items.map(p => row(p, g.items.length === 1))}</div>
            </li>
          ))}
        </ul>
      )}
      {!owed && both && (
        <div className="mt-1 pt-3 border-t border-dark-600 grid grid-cols-3 gap-3 text-sm">
          <div><p className="text-xs text-slate-400">Coming In</p><p className="text-gain"><Sar value={sumIf(p => p.amount > 0)} sign /></p></div>
          <div><p className="text-xs text-slate-400">Going Out</p><p className="text-loss"><Sar value={sumIf(p => p.amount < 0)} /></p></div>
          <div><p className="text-xs text-slate-400">Net</p><p className="text-white"><Sar value={net} sign /></p></div>
        </div>
      )}
      {editing && form && !form.id ? <div className="mt-3">{formEl}</div> : (editing || done.length > 0) && (
        <div className="mt-1 flex items-center justify-between gap-4">
          {editing && <AddButton onClick={() => { setOpenId(null); setForm({ label: '', dir: 'in', amount: '', date: '', status: owed ? 'expected' : 'confirmed', installment_id: '', note: '', person: '', since_date: owed ? today() : '', agreed: 1 }) }}>{owed ? 'Add what someone owes you' : 'Add something pending'}</AddButton>}
          {done.length > 0 && (
            <button onClick={() => setShowDone(s => !s)} aria-expanded={showDone} className="inline-flex items-center gap-1 py-2 text-[13px] text-slate-400 hover:text-white">
              {done.length} done <ChevronRight size={14} className={`transition-transform ${showDone ? 'rotate-90' : ''}`} />
            </button>
          )}
        </div>
      )}
      {showDone && <div className="divide-y divide-dark-600 border-t border-dark-600">{done.map(p => row(p))}</div>}
    </Section>
  )
}

// Lines on the forecast chart. The two cash layers are the point (does the bank cover the bills,
// and can savings top it up?); the net worth lines are there if you want them.
const SERIES = [
  ['liquid', 'Bank and Savings', '#818cf8'],
  ['cash', 'Bank', '#22d3ee'],
  ['gross', 'Net Worth', '#cbd5e1'],
  ['net', 'After Debts', '#7c8799']
]
const SHOWN = 6 // events listed before "Show all"

function Forecast({ summary }) {
  const [data, setData] = useState(null)
  const [expected, setExpected] = useState(true)
  const [lines, setLines] = useState({ liquid: true, cash: true, gross: false, net: false })
  const [all, setAll] = useState(false)
  // Refetch whenever anything it depends on changes (the summary is refreshed after every edit).
  const key = JSON.stringify([summary.pending, summary.cards, summary.installments, summary.gross.toFixed(0), summary.netWorth.toFixed(0)])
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
  const listed = all ? rows : rows.slice(0, SHOWN)
  const thisYear = today().slice(0, 4)
  const month = d => new Date(`${d}T12:00`).toLocaleDateString('en-GB', { month: 'long', ...(d.slice(0, 4) !== thisYear && { year: 'numeric' }) })
  const day = d => new Date(`${d}T12:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })

  return (
    // Folded until asked for: Future shows the same months in more depth. The warning stays in view.
    <Section id="forecast" title="Forecast" defaultOpen={false}
      summary={firstShort
        ? <span className="font-normal text-amber-300">Runs short {fmtDate(firstShort.date, false)}</span>
        : firstBankLow ? <span className="font-normal text-slate-400">Bank runs low {fmtDate(firstBankLow.date, false)}</span> : null}>
      <div className="flex items-center justify-between gap-4 -mt-1 mb-5">
        <p className="text-[13px] text-slate-400">{end ? `From today to ${fmtDate(end.date)}` : 'Next 12 months'}</p>
        <Toggle label="Expected income" checked={expected} onChange={setExpected} />
      </div>
      <div className="lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-10">
      <div>

      {end && (
        <div className="grid grid-cols-2 gap-4 sm:gap-6">
          <div>
            <p className="text-[13px] text-slate-400">Bank and Savings</p>
            <p className={`mt-1 text-xl sm:text-2xl font-semibold ${end.balLiquid < 0 ? 'text-loss' : 'text-white'}`}><Sar value={end.balLiquid} size={14} /></p>
            <p className="mt-0.5 text-[13px] text-slate-500">from <Sar value={data.start.cash + data.start.savings} size={9} /> today</p>
          </div>
          <div>
            <p className="text-[13px] text-slate-400">Net Worth</p>
            <p className="mt-1 text-xl sm:text-2xl font-semibold text-white"><Sar value={end.balGross} size={14} /></p>
            <p className="mt-0.5 text-[13px] text-slate-500">after debts <Sar value={end.balNet} size={9} /></p>
          </div>
        </div>
      )}

      {(firstShort || firstBankLow) && (
        <div className={`mt-5 flex items-start gap-3 rounded-xl px-4 py-3 text-sm ${firstShort ? 'bg-amber-400/10 text-amber-300' : 'bg-dark-700/70 text-slate-300'}`}>
          {firstShort ? <AlertTriangle size={16} className="shrink-0 mt-0.5" /> : <Info size={16} className="shrink-0 mt-0.5 text-slate-400" />}
          <p className="leading-relaxed">
            {firstShort
              ? <>Bank and savings together run short on {fmtDate(firstShort.date)} ({firstShort.label}).</>
              : <>The bank dips below zero on {fmtDate(firstBankLow.date)} ({firstBankLow.label}). Moving about <Sar value={topUp} /> from savings over the year covers it.</>}
          </p>
        </div>
      )}

      <div className="mt-5 h-56 sm:h-64 -ml-1">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={daily} margin={{ top: 5, right: 26, left: 0, bottom: 0 }}>
            <XAxis dataKey="date" tickFormatter={d => fmtDate(d, false)} tick={{ fontSize: 11, fill: '#7c8799' }} axisLine={false} tickLine={false} minTickGap={36} />
            <YAxis tickFormatter={fmtShort} tick={{ fontSize: 11, fill: '#7c8799' }} axisLine={false} tickLine={false} width={46} domain={['auto', 'auto']} />
            <ReferenceLine y={0} stroke="#32323f" />
            <Tooltip
              contentStyle={{ background: 'rgba(18,18,26,0.95)', border: '1px solid #32323f', borderRadius: 10, fontSize: 12 }}
              labelFormatter={d => fmtDate(d)} formatter={(v, n) => [fmtMoney(v), n]} />
            {SERIES.filter(([k]) => lines[k]).map(([k, name, color]) => (
              <Line key={k} type="stepAfter" dataKey={k} name={name} stroke={color} strokeWidth={k === 'liquid' || k === 'cash' ? 2 : 1.5} dot={false} isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div role="group" aria-label="Lines on the chart" className="mt-2 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-center">
        {SERIES.map(([k, name, color]) => (
          <button key={k} onClick={() => setLines(l => ({ ...l, [k]: !l[k] }))} aria-pressed={lines[k]}
            className={`inline-flex items-center justify-center gap-2 h-8 px-3 rounded-full text-xs transition-colors ${lines[k] ? 'bg-dark-600 text-slate-200' : 'ring-1 ring-inset ring-dark-600 text-slate-400 hover:text-slate-200'}`}>
            <span className="size-2 rounded-full" style={{ background: lines[k] ? color : 'transparent', boxShadow: `inset 0 0 0 1.5px ${color}` }} />
            {name}
          </button>
        ))}
      </div>
      </div>

      <div>
      {rows.length > 0 && (
        <div className="mt-6 lg:mt-0">
          {listed.map((r, i) => {
            const delta = r.cash + r.savings
            const newMonth = i === 0 || listed[i - 1].date.slice(0, 7) !== r.date.slice(0, 7)
            return (
              <Fragment key={i}>
                {newMonth && <p className={`${i ? 'pt-5' : ''} pb-1 text-[13px] font-semibold text-white`}>{month(r.date)}</p>}
                <div className="flex items-center gap-3 py-2.5 border-b border-dark-600/70">
                  <span className="w-12 shrink-0 text-[13px] text-slate-500 tabular-nums">{day(r.date)}</span>
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm ${r.status === 'expected' ? 'text-slate-400' : 'text-slate-200'}`}>{r.label}</p>
                    {r.status === 'expected' && <p className="text-xs text-slate-500">Expected</p>}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={`text-sm ${delta >= 0 ? 'text-gain' : 'text-slate-200'}`}><Sar value={delta} sign /></p>
                    <p className={`text-xs ${r.balCash < 0 ? 'text-loss' : 'text-slate-500'}`}>Bank <Sar value={r.balCash} size={8} /></p>
                  </div>
                </div>
              </Fragment>
            )
          })}
          {rows.length > SHOWN && (
            <button onClick={() => setAll(a => !a)} aria-expanded={all} className="mt-2 inline-flex items-center gap-1 py-2 text-sm text-accent-light hover:text-white">
              {all ? 'Show less' : `Show all ${rows.length}`} <ChevronRight size={15} className={`transition-transform ${all ? '-rotate-90' : 'rotate-90'}`} />
            </button>
          )}
        </div>
      )}
      {undated.length > 0 && (
        <p className="mt-3 text-[13px] text-slate-500">
          Not in the timeline until they have a date: {undated.map(u => u.label).join(', ')}.
        </p>
      )}
      </div>
      </div>
    </Section>
  )
}
