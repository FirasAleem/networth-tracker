import { useState, useRef, useEffect } from 'react'
import { Plus, Trash2, Pencil, X, Check } from 'lucide-react'
import Sar from './Sar'
import { Hero, SectionTitle } from './ui'
import { Native, HoldingName, pctOf } from './DashboardHoldings'
import { fmtCur, fmtQty } from '../lib/format'
import { useEditing } from '../lib/edit'

// One grid for the column names and every row. On a phone only the name and the value show, each
// with the rest on a second line.
const GRID = 'grid items-center gap-x-4 grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,2.2fr)_minmax(0,.8fr)_minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1.1fr)]'


const EMPTY = { ticker: '', name: '', quantity: '', cost_price: '', purchase_date: '', account: '', currency: 'USD', dividend_extra: '' }

export default function Holdings({ summary, onUpdate, onSelect }) {
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ ...EMPTY })
  const [editId, setEditId] = useState(null)
  const [saving, setSaving] = useState(false)
  const editing = useEditing()
  const formRef = useRef(null)
  useEffect(() => { if (editId) formRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }) }, [editId])

  const holdings = summary?.holdings || []
  // Qty / cost / date of a holding with purchase lots are derived from its lots server-side.
  const lotManaged = holdings.find(h => h.id === editId)?.lot_count > 0

  // Within an account, holdings split by market once it holds more than one (e.g. Tadawul + US).
  const market = h => (/\.SR$/i.test(h.ticker) || h.currency === 'SAR' ? 'Saudi market' : 'US market')
  const byMarket = items => Object.entries(items.reduce((acc, h) => {
    (acc[market(h)] ||= []).push(h)
    return acc
  }, {})).sort(([a], [b]) => (a === 'Saudi market' ? -1 : b === 'Saudi market' ? 1 : a.localeCompare(b)))

  const grouped = holdings.reduce((acc, h) => {
    const key = h.account || 'Default'
    if (!acc[key]) acc[key] = []
    acc[key].push(h)
    return acc
  }, {})

  async function handleSubmit(e) {
    e.preventDefault()
    setSaving(true)
    const url = editId ? `/api/holdings/${editId}` : '/api/holdings'
    const method = editId ? 'PUT' : 'POST'
    await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...form,
        quantity: parseFloat(form.quantity),
        cost_price: parseFloat(form.cost_price),
        dividend_extra: parseFloat(form.dividend_extra) || 0
      })
    })
    setForm({ ...EMPTY })
    setShowForm(false)
    setEditId(null)
    setSaving(false)
    onUpdate()
  }

  async function handleDelete(h) {
    if (!confirm(`Delete "${h.name || h.ticker}"? This can't be undone.`)) return
    await fetch(`/api/holdings/${h.id}`, { method: 'DELETE' })
    onUpdate()
  }

  function startEdit(h) {
    setForm({
      ticker: h.ticker,
      name: h.name,
      quantity: h.quantity.toString(),
      cost_price: h.cost_price.toString(),
      purchase_date: h.purchase_date || '',
      account: h.account,
      currency: h.currency,
      dividend_extra: h.dividend_extra ? String(h.dividend_extra) : ''
    })
    setEditId(h.id)
    setShowForm(true)
  }

  const rate = h => (h.currency === 'USD' ? summary.usdToSar || 3.75 : 1)
  const sum = (items, f) => items.reduce((s, h) => s + (f(h) || 0), 0)
  const total = sum(holdings, h => h.marketValueSAR)
  const profit = sum(holdings, h => h.pnl * rate(h))

  return (
    <div className="space-y-5 sm:space-y-6">
      <Hero label="Investments" value={total} tint="kpi-purple" stats={[
        { label: 'Profit So Far', value: profit, sign: true, tone: profit < 0 ? 'text-[#FF6961]' : 'text-gain', sub: total - profit > 0.005 && `${((profit / (total - profit)) * 100).toFixed(1).replace('-', '−')}% on what they cost` },
        { label: 'What They Cost', value: total - profit },
        { label: 'Holdings', value: String(holdings.length) }
      ]} />

      {(editing || showForm) && (
        <button
          onClick={() => { setShowForm(!showForm); setEditId(null); setForm({ ...EMPTY }) }}
          className="inline-flex items-center gap-1.5 py-1 text-sm text-accent-light hover:text-white transition-colors"
        >
          {showForm ? <X size={16} /> : <Plus size={16} />}
          {showForm ? 'Cancel' : 'Add a holding'}
        </button>
      )}

      {showForm && (
        <form ref={formRef} onSubmit={handleSubmit} className="glass rounded-2xl p-5 sm:p-6 space-y-4 animate-fade-in">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Ticker</label>
              <input
                type="text"
                value={form.ticker}
                onChange={e => setForm({ ...form, ticker: e.target.value.toUpperCase() })}
                placeholder="e.g. HLAL"
                required
                className="w-full px-3 py-2 bg-dark-700 border border-dark-500 rounded-lg text-white text-sm focus:outline-none focus:border-accent"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Name</label>
              <input
                type="text"
                value={form.name}
                onChange={e => setForm({ ...form, name: e.target.value })}
                placeholder="Display name"
                className="w-full px-3 py-2 bg-dark-700 border border-dark-500 rounded-lg text-white text-sm focus:outline-none focus:border-accent"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Quantity</label>
              <input
                type="number"
                step="any"
                value={form.quantity}
                onChange={e => setForm({ ...form, quantity: e.target.value })}
                required
                disabled={lotManaged}
                className="w-full px-3 py-2 bg-dark-700 border border-dark-500 rounded-lg text-white text-sm focus:outline-none focus:border-accent disabled:opacity-50"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Cost price</label>
              <input
                type="number"
                step="any"
                value={form.cost_price}
                onChange={e => setForm({ ...form, cost_price: e.target.value })}
                required
                disabled={lotManaged}
                className="w-full px-3 py-2 bg-dark-700 border border-dark-500 rounded-lg text-white text-sm focus:outline-none focus:border-accent disabled:opacity-50"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Purchase date</label>
              <input
                type="date"
                value={form.purchase_date}
                onChange={e => setForm({ ...form, purchase_date: e.target.value })}
                disabled={lotManaged}
                className="w-full px-3 py-2 bg-dark-700 border border-dark-500 rounded-lg text-white text-sm focus:outline-none focus:border-accent disabled:opacity-50"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Account</label>
              <input
                type="text"
                value={form.account}
                onChange={e => setForm({ ...form, account: e.target.value })}
                placeholder="e.g. Wahed, Alpaca"
                className="w-full px-3 py-2 bg-dark-700 border border-dark-500 rounded-lg text-white text-sm focus:outline-none focus:border-accent"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Currency</label>
              <select
                value={form.currency}
                onChange={e => setForm({ ...form, currency: e.target.value })}
                className="w-full px-3 py-2 bg-dark-700 border border-dark-500 rounded-lg text-white text-sm focus:outline-none focus:border-accent"
              >
                <option value="USD">USD</option>
                <option value="SAR">SAR</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1" title="Shares you receive dividends on without owning them">Extra dividend shares</label>
              <input
                type="number"
                step="any"
                min="0"
                value={form.dividend_extra}
                onChange={e => setForm({ ...form, dividend_extra: e.target.value })}
                placeholder="0"
                className="w-full px-3 py-2 bg-dark-700 border border-dark-500 rounded-lg text-white text-sm focus:outline-none focus:border-accent"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={saving}
                className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-accent hover:bg-accent-light text-white rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
              >
                <Check size={16} />
                {editId ? 'Update' : 'Add'}
              </button>
            </div>
          </div>
          {lotManaged && (
            <p className="text-xs text-slate-500">
              Quantity, cost and date come from this holding's purchase lots. Open the holding to change them.
            </p>
          )}
        </form>
      )}

      {holdings.length === 0 && <p className="glass rounded-2xl p-8 text-center text-sm text-slate-400">No holdings yet.</p>}

      {Object.entries(grouped).map(([account, items]) => (
        <div key={account} className="glass rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <SectionTitle>{account}</SectionTitle>
            <span className="shrink-0 text-sm font-semibold text-white"><Sar value={sum(items, h => h.marketValueSAR)} /></span>
          </div>
          <div className="hidden sm:flex mt-4 pb-1 border-b border-dark-600 text-xs text-slate-500">
            <div className={`${GRID} flex-1`}>
              <span>Name</span><span className="text-right">Shares</span><span className="text-right">Price</span><span className="text-right">Value</span><span className="text-right">Profit</span>
            </div>
            {editing && <span className="w-20 shrink-0" />}
          </div>
          {byMarket(items).map(([mkt, rows], _, markets) => (
            <div key={mkt}>
              {markets.length > 1 && (
                <p className="mt-5 pb-1 flex items-baseline justify-between gap-3 text-[13px] text-slate-400">
                  <span className="font-medium text-slate-300">{mkt}</span>
                  <span>
                    <Sar value={sum(rows, h => h.marketValueSAR)} size={9} />
                    {rows.every(h => h.currency === 'USD') && <> · {fmtCur(sum(rows, h => h.marketValue), 'USD')}</>}
                  </span>
                </p>
              )}
              <div className="divide-y divide-dark-600/70">
                {rows.map(h => {
                  const tone = h.isFree ? 'text-slate-400' : h.pnl >= 0 ? 'text-gain' : 'text-[#FF6961]'
                  return (
                    <div key={h.id} className="flex items-center">
                      <button type="button" onClick={() => onSelect?.(h)} className={`${GRID} flex-1 min-w-0 -mx-2 px-2 py-3 rounded-lg text-left text-sm hover:bg-white/[0.03] transition-colors`}>
                        <div className="min-w-0">
                          <HoldingName h={h} />
                          <p className="mt-0.5 text-xs text-slate-500 truncate">
                            <span className="sm:hidden">{fmtQty(h.quantity)} at <Native value={h.currentPrice} currency={h.currency} size={8} /></span>
                            <span className="hidden sm:inline">{h.ticker}</span>
                            {h.dividend_extra > 0 && ` · dividends on +${fmtQty(h.dividend_extra)}`}
                          </p>
                        </div>
                        <span className="hidden sm:block text-right text-slate-300 tabular-nums">{fmtQty(h.quantity)}</span>
                        <div className="hidden sm:block text-right">
                          <p className="text-slate-200"><Native value={h.currentPrice} currency={h.currency} /></p>
                          {!h.isFree && <p className="mt-0.5 text-xs text-slate-500">cost <Native value={h.cost_price} currency={h.currency} size={8} /></p>}
                        </div>
                        <div className="text-right">
                          <p className="font-medium text-white"><Sar value={h.marketValueSAR} size={10} /></p>
                          {h.currency !== 'SAR' && <p className="hidden sm:block mt-0.5 text-xs text-slate-500"><Native value={h.marketValue} currency={h.currency} /></p>}
                          <p className={`sm:hidden mt-0.5 text-xs ${tone}`}>{h.isFree ? 'Free' : pctOf(h)}</p>
                        </div>
                        <div className={`hidden sm:block text-right ${tone}`}>
                          <p><Native value={h.pnl} currency={h.currency} sign /></p>
                          <p className="mt-0.5 text-xs">{h.isFree ? 'Free' : pctOf(h)}</p>
                        </div>
                      </button>
                      {editing && (
                        <div className="w-20 shrink-0 flex justify-end">
                          <button onClick={() => startEdit(h)} aria-label={`Edit ${h.name || h.ticker}`} className="p-2.5 text-slate-400 hover:text-white"><Pencil size={15} /></button>
                          <button onClick={() => handleDelete(h)} aria-label={`Delete ${h.name || h.ticker}`} className="p-2.5 -mr-2.5 text-slate-400 hover:text-loss"><Trash2 size={15} /></button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
