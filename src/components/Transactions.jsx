import { useState, useEffect, useRef, useCallback, Fragment } from 'react'
import { Upload, Plus, X, Check, Trash2 } from 'lucide-react'
import Sar from './Sar'
import Section from './Section'
import HistoryChart from './HistoryChart'
import { Hero, Note, isLong, SectionTitle, Segmented, dots } from './ui'
import { fmtMoney } from '../lib/format'
import { useEditing } from '../lib/edit'
import { today } from '../lib/dates'

const SHOWN = 60 // rows before "Show all"
const INPUT = 'px-3 py-2 bg-dark-700 border border-dark-500 rounded-lg text-white text-sm focus:outline-none focus:border-accent'
const month = d => new Date(`${d}T12:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
const day = d => new Date(`${d}T12:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })

export default function Transactions() {
  const [transactions, setTransactions] = useState([])
  const [accounts, setAccounts] = useState([])
  const [filter, setFilter] = useState('all')
  const [showForm, setShowForm] = useState(false)
  const [all, setAll] = useState(false)
  const editing = useEditing()
  const [form, setForm] = useState({ date: today(), category: '', description: '', amount: '', type: 'expense', account: '' })
  const [importAccount, setImportAccount] = useState('')
  const [importing, setImporting] = useState(false)
  const [importStatus, setImportStatus] = useState('')
  const fileRef = useRef(null)

  const loadTransactions = useCallback(() => {
    const q = filter !== 'all' ? `?account=${encodeURIComponent(filter)}` : ''
    fetch(`/api/transactions${q}`).then(r => r.json()).then(setTransactions).catch(() => {})
  }, [filter])

  useEffect(() => { loadTransactions() }, [loadTransactions])
  useEffect(() => {
    fetch('/api/transactions/accounts').then(r => r.json()).then(setAccounts).catch(() => {})
  }, [])

  async function handleAdd(e) {
    e.preventDefault()
    await fetch('/api/transactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, amount: parseFloat(form.amount) })
    })
    setForm({ date: today(), category: '', description: '', amount: '', type: 'expense', account: form.account })
    setShowForm(false)
    loadTransactions()
  }

  async function handleDelete(tx) {
    if (!confirm(`Delete ${tx.date} · ${tx.description || fmtMoney(tx.amount)}?`)) return
    await fetch(`/api/transactions/${tx.id}`, { method: 'DELETE' })
    setTransactions(transactions.filter(t => t.id !== tx.id))
  }

  async function handleImport(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setImporting(true)
    setImportStatus('')
    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('account', importAccount)
      const res = await fetch('/api/transactions/import', { method: 'POST', body: formData })
      const data = await res.json()
      if (!res.ok) {
        setImportStatus(data.error || 'Import failed')
      } else {
        const parts = [`Imported ${data.imported}`]
        if (data.skipped) parts.push(`skipped ${data.skipped} duplicate${data.skipped === 1 ? '' : 's'}`)
        if (data.invalid) parts.push(`${data.invalid} invalid`)
        setImportStatus(parts.join(' · '))
        if (data.imported > 0) {
          loadTransactions()
          fetch('/api/transactions/accounts').then(r => r.json()).then(setAccounts).catch(() => {})
        }
      }
    } catch {
      setImportStatus('Import failed')
    } finally {
      setImporting(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const totalIncome = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const totalExpense = transactions.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0)

  const listed = all ? transactions : transactions.slice(0, SHOWN)

  return (
    <div className="space-y-5 sm:space-y-6">
      <Hero label="Money In Less Money Out" value={totalIncome - totalExpense} stats={[
        { label: 'Money In', value: totalIncome, tone: 'text-gain' },
        { label: 'Money Out', value: totalExpense }
      ]} />

      {editing && (
        <div className="glass rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <button onClick={() => setShowForm(!showForm)} className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-accent hover:bg-accent-light text-[13px] font-medium text-white transition-colors">
              {showForm ? <X size={14} /> : <Plus size={14} />}{showForm ? 'Cancel' : 'Add a transaction'}
            </button>
            <label className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-dark-600 hover:bg-dark-500 text-[13px] font-medium text-slate-200 cursor-pointer transition-colors">
              <Upload size={14} />{importing ? 'Importing…' : 'Import CSV'}
              <input ref={fileRef} type="file" accept=".csv" onChange={handleImport} className="sr-only" />
            </label>
            <select value={importAccount} onChange={e => setImportAccount(e.target.value)} aria-label="Account for imported rows" className={INPUT}>
              <option value="">into no account</option>
              <option value="Bank">into Bank</option>
              <option value="Cash">into Cash</option>
              {accounts.filter(a => a !== 'Bank' && a !== 'Cash').map(a => <option key={a} value={a}>into {a}</option>)}
            </select>
          </div>
          {importStatus && <p role="status" className="text-sm text-slate-400">{importStatus}</p>}
          {showForm && (
            <form onSubmit={handleAdd} className="grid grid-cols-2 sm:grid-cols-6 gap-3 animate-fade-in">
              <input type="date" aria-label="Date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} required className={INPUT} />
              <select aria-label="Type" value={form.type} onChange={e => setForm({ ...form, type: e.target.value })} className={INPUT}>
                <option value="expense">Expense</option>
                <option value="income">Income</option>
              </select>
              <select aria-label="Account" value={form.account} onChange={e => setForm({ ...form, account: e.target.value })} className={INPUT}>
                <option value="">No account</option>
                <option value="Bank">Bank</option>
                <option value="Cash">Cash</option>
                {accounts.filter(a => a !== 'Bank' && a !== 'Cash').map(a => <option key={a} value={a}>{a}</option>)}
              </select>
              <input type="text" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} placeholder="Category" className={INPUT} />
              <input type="number" step="any" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} placeholder="Amount" required className={INPUT} />
              <button type="submit" className="flex items-center justify-center gap-2 px-4 py-2 bg-accent hover:bg-accent-light text-white rounded-lg text-sm font-medium transition-colors"><Check size={14} /> Add</button>
              <input type="text" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="Description (optional)" className={`${INPUT} col-span-full`} />
            </form>
          )}
        </div>
      )}

      <Section id="tx_history" title="Balance History" defaultOpen={false}>
        <HistoryChart bare account={filter} height={200} />
      </Section>

      <div className="glass rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionTitle>Bank &amp; Cash</SectionTitle>
          {accounts.length > 1 && <Segmented label="Account" options={[['all', 'All'], ...accounts.map(a => [a, a])]} value={filter} onChange={v => { setFilter(v); setAll(false) }} />}
        </div>

        <p className="mt-2 text-[13px] text-slate-400">Money in and out of your bank account and cash, added by hand, from a file or by an AI update. A record only: balances and net worth don't use it.</p>

        {transactions.length === 0 && <p className="mt-4 text-sm text-slate-400">No transactions{filter !== 'all' ? ` for ${filter}` : ''} yet.</p>}
        {listed.map((t, i) => {
          // Dollarbird rows arrive as "Label — Description": the label is the title, the rest goes underneath.
          const [head, ...rest] = (t.description || t.category || 'No description').split(' — ')
          const note = rest.join(', ').trim()
          const newMonth = i === 0 || listed[i - 1].date.slice(0, 7) !== t.date.slice(0, 7)
          return (
            <Fragment key={t.id}>
              {newMonth && <h4 className="pt-6 pb-1.5 text-[15px] font-semibold text-white">{month(t.date)}</h4>}
              <div className="flex items-center gap-3 py-2.5 border-t border-dark-600/70">
                <span className="w-12 shrink-0 text-[13px] text-slate-500 tabular-nums">{day(t.date)}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-slate-100 break-words">{head}</p>
                  {isLong(note) && <Note className="mt-0.5 text-xs text-slate-400">{note}</Note>}
                  <p className="mt-0.5 text-xs text-slate-500 break-words">{dots([!isLong(note) && note, t.category !== head && t.category, filter === 'all' && accounts.length > 1 && t.account])}</p>
                </div>
                <span className={`shrink-0 text-sm font-medium ${t.type === 'income' ? 'text-gain' : 'text-white'}`}><Sar value={t.type === 'income' ? t.amount : -t.amount} size={10} sign /></span>
                {editing && <button onClick={() => handleDelete(t)} aria-label={`Delete ${head}`} className="shrink-0 p-2.5 -mr-2.5 text-slate-400 hover:text-loss"><Trash2 size={15} /></button>}
              </div>
            </Fragment>
          )
        })}
        {transactions.length > SHOWN && (
          <button onClick={() => setAll(a => !a)} aria-expanded={all} className="mt-3 py-2 text-sm text-accent-light hover:text-white">{all ? 'Show less' : `Show all ${transactions.length.toLocaleString('en-US')}`}</button>
        )}
      </div>

      {transactions.length > 0 && <p className="px-1 text-[13px] text-slate-400">Download <a href="/api/transactions/export" target="_blank" rel="noreferrer" className="inline-block py-2 text-accent-light hover:text-white">every transaction as CSV</a></p>}
    </div>
  )
}
