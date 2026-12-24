import { useState } from 'react'
import { Trash2, Check } from 'lucide-react'
import Sar from './Sar'
import Section from './Section'
import { Row, Pill, AddButton, dots } from './ui'
import { today, fmtDate } from '../lib/dates'
import { send } from '../lib/api'
import { useEditing } from '../lib/edit'

const INPUT = 'w-full px-3 py-2 bg-dark-600 border border-dark-500 rounded-lg text-white text-sm focus:outline-none focus:border-accent'
// New plans default to the owner's usual SNB Smart Payment Plan: 5% a month for 12 months.
const EMPTY = { id: null, kind: 'balloon', name: '', total: '', monthly_pct: '5', count: '12', paid: 0, first_due: '' }
const KINDS = [['balloon', 'Balloon (SNB Smart)'], ['equal', 'Equal installments']]

// A due date, with the year only when it isn't the current one.
const dueDate = d => fmtDate(d, d.slice(0, 4) !== today().slice(0, 4))

function Field({ label, className = '', children }) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-xs text-slate-400 mb-1">{label}</span>
      {children}
    </label>
  )
}

export default function Installments({ summary, onUpdate }) {
  const [form, setForm] = useState(null) // null = closed; else the add/edit form (id set when editing)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [openId, setOpenId] = useState(null)
  const editing = useEditing()

  const plans = summary?.installments || []
  const owed = summary?.installmentsTotal || 0

  // Live preview while the form is being filled in; stays null until the inputs are valid.
  // A balloon plan needs monthly % × months < 100 so there is something left for the balloon.
  const balloon = form?.kind === 'balloon'
  const total = Number(form?.total)
  const count = Number(form?.count)
  const pct = Number(form?.monthly_pct)
  const valid = total > 0 && Number.isInteger(count) && count >= 1 && (!balloon || (pct > 0 && pct * count < 100))
  const per = valid ? (balloon ? total * pct / 100 : total / count) : null

  const set = patch => setForm(f => ({ ...f, ...patch }))

  function openForm(next) {
    setError('')
    setForm(next)
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setSaving(true)
    const body = { name: form.name.trim(), total, count, monthly_pct: balloon ? pct : null, first_due: form.first_due || null }
    const err = form.id
      ? await send('PUT', `/api/installments/${form.id}`, { ...body, paid: form.paid })
      : await send('POST', '/api/installments', body)
    setSaving(false)
    if (err) return setError(err)
    setForm(null)
    onUpdate()
  }

  // Clicking pip i ticks up to it, or (if it's already paid) undoes back to it.
  // Every PUT carries monthly_pct so a tick can't turn a balloon plan into an equal one.
  async function setPaid(plan, i) {
    const err = await send('PUT', `/api/installments/${plan.id}`, {
      name: plan.name,
      total: plan.total,
      count: plan.count,
      paid: i < plan.paid ? i : i + 1,
      monthly_pct: plan.monthly_pct ?? null,
      first_due: plan.first_due
    })
    if (err) return alert(err)
    onUpdate()
  }

  async function handleDelete(plan) {
    if (!confirm(`Delete "${plan.name}"? This can't be undone.`)) return
    const err = await send('DELETE', `/api/installments/${plan.id}`)
    if (err) return alert(err)
    if (form?.id === plan.id) setForm(null)
    onUpdate()
  }

  const cards = summary?.cards || []
  const formEl = form && (
        <form onSubmit={handleSubmit} className="p-4 bg-dark-700 rounded-xl space-y-3 animate-fade-in">
          <div role="group" aria-label="Plan type" className="flex flex-col sm:flex-row gap-1 p-1 bg-dark-600 rounded-lg sm:w-fit">
            {KINDS.map(([kind, label]) => (
              <button
                key={kind}
                type="button"
                onClick={() => set({ kind, monthly_pct: form.monthly_pct || '5' })}
                aria-pressed={form.kind === kind}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  form.kind === kind ? 'bg-accent text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className={`grid grid-cols-2 gap-3 ${balloon ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
            <Field label="Name" className="col-span-2 sm:col-span-1">
              <input
                type="text"
                value={form.name}
                onChange={e => set({ name: e.target.value })}
                placeholder="iPhone"
                required
                className={INPUT}
              />
            </Field>
            <Field label="Total amount" className="col-span-2 sm:col-span-1">
              <input
                type="number"
                step="any"
                value={form.total}
                onChange={e => set({ total: e.target.value })}
                required
                className={INPUT}
              />
            </Field>
            {balloon ? (
              <>
                <Field label="Monthly %">
                  <input
                    type="number"
                    step="any"
                    value={form.monthly_pct}
                    onChange={e => set({ monthly_pct: e.target.value })}
                    required
                    className={INPUT}
                  />
                </Field>
                <Field label="Months">
                  <input
                    type="number"
                    step="1"
                    min="1"
                    value={form.count}
                    onChange={e => set({ count: e.target.value })}
                    required
                    className={INPUT}
                  />
                </Field>
              </>
            ) : (
              <Field label="Number of installments" className="col-span-2 sm:col-span-1">
                <input
                  type="number"
                  step="1"
                  min="1"
                  value={form.count}
                  onChange={e => set({ count: e.target.value })}
                  required
                  className={INPUT}
                />
              </Field>
            )}
            <Field label="First due date (optional)" className="col-span-2 sm:col-span-1">
              <input
                type="date"
                value={form.first_due}
                onChange={e => set({ first_due: e.target.value })}
                className={`${INPUT} [color-scheme:dark]`}
              />
            </Field>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 h-9 px-4 bg-accent hover:bg-accent-light text-white rounded-full text-[13px] font-medium transition-colors disabled:opacity-50"
            >
              <Check size={14} />
              {form.id ? 'Save' : 'Add'}
            </button>
            <button type="button" onClick={() => setForm(null)} className="h-9 px-3 text-[13px] text-slate-400 hover:text-white">Cancel</button>
            {per != null && (
              <span className="text-xs text-slate-400">
                {!balloon && 'Per installment '}<Sar value={per} /> × {count}
                {balloon && <>, then <Sar value={total - per * count} /> balloon</>}
              </span>
            )}
            {form.id && <button type="button" onClick={() => handleDelete(form)} className="ml-auto inline-flex items-center gap-1.5 h-9 px-3 text-[13px] text-slate-400 hover:text-loss"><Trash2 size={13} />Delete</button>}
            {error && <p role="alert" className="w-full text-xs text-loss">{error}</p>}
          </div>
        </form>
  )
  const toForm = plan => ({
    id: plan.id,
    kind: plan.monthly_pct != null ? 'balloon' : 'equal',
    name: plan.name,
    total: plan.total,
    monthly_pct: plan.monthly_pct ?? '',
    count: plan.count,
    paid: plan.paid,
    first_due: plan.first_due || ''
  })

  return (
    <Section
      id="installments"
      title="Installments"
      summary={owed > 0 ? <><Sar value={owed} /> <span className="font-normal text-slate-400">left</span></> : null}
    >
      {plans.length === 0 && !form && <p className="text-slate-500 text-sm">No installment plans yet.</p>}
      <div className="divide-y divide-dark-600">
        {plans.map(plan => {
          const isBalloon = plan.balloon != null
          const balloonNext = isBalloon && plan.paid === plan.count // only the balloon payment is left
          const card = cards.find(c => c.id === plan.card_id)
          const open = openId === plan.id
          return (
            <Row
              key={plan.id}
              dim={plan.paidOff}
              title={plan.name}
              subtitle={<span className="whitespace-normal">{dots([
                card && `On ${card.name}`,
                plan.paidOff ? 'Paid off' : plan.nextDue && <>{balloonNext ? 'Balloon' : 'Next'} {dueDate(plan.nextDue)}{plan.nextAmount != null && <>, <Sar value={plan.nextAmount} /></>}</>
              ])}</span>}
              value={<Sar value={plan.remaining} />}
              valueSub="left"
              open={open}
              onToggle={() => { setOpenId(open ? null : plan.id); setForm(null) }}
              below={
                <div aria-hidden className="mt-3 flex gap-1">
                  {Array.from({ length: plan.payments ?? plan.count }, (_, i) => (
                    <span key={i} className={`h-1.5 rounded-full ${isBalloon && i === plan.count ? 'flex-[2.5]' : 'flex-1'} ${i < plan.paid ? 'bg-accent-light' : 'bg-dark-500'}`} />
                  ))}
                </div>
              }
            >
              {editing && form?.id === plan.id ? formEl : (
                <div className="space-y-3">
                  <p className="text-[13px] text-slate-400">
                    <Sar value={plan.perInstallment} /> × {plan.count}
                    {isBalloon && <> + <Sar value={plan.balloon} /> balloon</>}
                    {' · '}{plan.paid} of {plan.payments ?? plan.count} paid
                  </p>
                  {/* Tap a payment to tick up to it, or tap a paid one to undo back to it. */}
                  {editing && <div role="group" aria-label={`${plan.name} payments`} className="flex flex-wrap gap-1.5">
                    {Array.from({ length: plan.payments ?? plan.count }, (_, i) => {
                      const paid = i < plan.paid
                      const last = isBalloon && i === plan.count // the balloon is the final payment
                      return (
                        <button
                          key={i}
                          onClick={() => setPaid(plan, i)}
                          aria-label={last ? `Mark balloon payment ${paid ? 'unpaid' : 'paid'}` : `Mark installment ${i + 1} ${paid ? 'unpaid' : 'paid'}`}
                          className={`h-8 rounded-full text-xs tabular-nums transition-colors ${last ? 'px-3' : 'w-8'} ${
                            paid ? 'bg-accent text-white' : 'bg-dark-600 text-slate-400 hover:bg-dark-500'
                          }`}
                        >
                          {last ? 'Balloon' : i + 1}
                        </button>
                      )
                    })}
                  </div>}
                  {editing && <Pill onClick={() => openForm(toForm(plan))}>Edit plan</Pill>}
                </div>
              )}
            </Row>
          )
        })}
      </div>
      {editing && form && !form.id ? <div className="mt-3">{formEl}</div> : editing && <AddButton onClick={() => { setOpenId(null); openForm({ ...EMPTY }) }}>Add a plan</AddButton>}
    </Section>
  )
}
