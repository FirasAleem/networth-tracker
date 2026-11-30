import { useState } from 'react'
import { Plus, Trash2, X, Pencil, Check } from 'lucide-react'
import RiyalSymbol from './RiyalSymbol'
import Sar from './Sar'
import { fmtMoney } from '../lib/format'
import { send } from '../lib/api'

const INPUT = 'w-full px-3 py-2 bg-dark-600 border border-dark-500 rounded-lg text-white text-sm focus:outline-none focus:border-accent'
const TYPES = [['bank', 'Bank'], ['physical', 'Physical cash'], ['other', 'Other']]

function Field({ label, children }) {
  return <label className="block"><span className="block text-xs text-slate-400 mb-1">{label}</span>{children}</label>
}

// Bank and physical cash. A balance can include money held for someone else ("held for others"),
// which stays out of your totals. Savings and deposits have their own section.
export default function CashAccounts({ summary, onUpdate }) {
  const [form, setForm] = useState(null) // the add/edit form; id set when editing
  const [error, setError] = useState('')
  const accounts = (summary?.cash || []).filter(a => a.type !== 'savings' && a.type !== 'deposit')
  const set = patch => setForm(f => ({ ...f, ...patch }))

  async function submit(e) {
    e.preventDefault()
    const body = { ...form, amount: Number(form.amount) || 0, pending: Number(form.pending) || 0 }
    const err = form.id ? await send('PUT', `/api/cash/${form.id}`, body) : await send('POST', '/api/cash', body)
    if (err) return setError(err)
    setForm(null)
    setError('')
    onUpdate()
  }
  async function deleteAccount(a) {
    if (!confirm(`Delete "${a.name}"? This can't be undone.`)) return
    const err = await send('DELETE', `/api/cash/${a.id}`)
    if (err) return alert(err)
    setForm(null)
    onUpdate()
  }

  return (
    <div className="glass rounded-2xl p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-medium text-slate-400 uppercase tracking-wider">Cash & Bank</h3>
        <button onClick={() => setForm(form ? null : { name: '', amount: '', pending: '', type: 'bank', currency: 'SAR' })}
          className="flex items-center gap-1 text-xs text-accent hover:text-accent-light transition-colors">
          {form && !form.id ? <X size={14} /> : <Plus size={14} />}
          {form && !form.id ? 'Cancel' : 'Add account'}
        </button>
      </div>

      {form && (
        <form onSubmit={submit} className="mb-4 p-4 bg-dark-700 rounded-lg grid grid-cols-2 sm:grid-cols-5 gap-3 animate-fade-in">
          <Field label="Name"><input value={form.name ?? ''} onChange={e => set({ name: e.target.value })} required className={INPUT} /></Field>
          <Field label="Balance"><input type="number" step="any" value={form.amount ?? ''} onChange={e => set({ amount: e.target.value })} className={INPUT} /></Field>
          <Field label="Held for others"><input type="number" step="any" min="0" value={form.pending ?? ''} onChange={e => set({ pending: e.target.value })} placeholder="0" className={INPUT} /></Field>
          <Field label="Type">
            <select value={form.type ?? 'bank'} onChange={e => set({ type: e.target.value })} className={INPUT}>{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </Field>
          <Field label="Currency">
            <select value={form.currency ?? 'SAR'} onChange={e => set({ currency: e.target.value })} className={INPUT}><option>SAR</option><option>USD</option></select>
          </Field>
          <div className="col-span-2 sm:col-span-5 flex items-center gap-2">
            <button type="submit" className="flex items-center gap-2 px-4 py-2 bg-accent hover:bg-accent-light text-white rounded-lg text-sm"><Check size={14} />{form.id ? 'Save' : 'Add'}</button>
            <button type="button" onClick={() => setForm(null)} className="px-3 py-2 text-slate-400 hover:text-white text-sm">Cancel</button>
            {form.id && <button type="button" onClick={() => deleteAccount(form)} className="ml-auto flex items-center gap-1 px-3 py-2 text-slate-400 hover:text-loss text-sm"><Trash2 size={13} />Delete</button>}
          </div>
          {error && <p role="alert" className="col-span-full text-xs text-loss">{error}</p>}
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {accounts.map(a => {
          const usd = a.currency === 'USD'
          const money = v => (usd ? `$${fmtMoney(v)}` : <Sar value={v} size={8} />)
          return (
            <div key={a.id} className="p-4 bg-dark-700 rounded-xl border border-dark-500 hover:border-dark-400 transition-colors">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-slate-300 truncate">{a.name}</span>
                <button onClick={() => setForm({ ...a, pending: a.pending || '' })} aria-label={`Edit ${a.name}`} className="p-1.5 -mr-1.5 text-slate-500 hover:text-accent"><Pencil size={13} /></button>
              </div>
              <div className="mt-1 flex items-center gap-2">
                {usd ? <span className="text-2xl font-semibold text-slate-500">$</span> : <RiyalSymbol size={18} className="text-slate-500" />}
                <span className="text-2xl font-semibold text-white">{fmtMoney(a.amount)}</span>
              </div>
              {a.pending > 0 && <p className="mt-1 text-xs text-slate-500">{money(a.effective)} yours · {money(a.pending)} held for others</p>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
