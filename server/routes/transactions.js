import { Router } from 'express'
import multer from 'multer'
import { all, get, run } from '../db.js'
import { parseCSV, csvToTransactions, splitNew } from '../csv.js'

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
})

export function transactionsRouter({ noDemo }) {
  const router = Router()

// ── Snapshots ──

router.get('/api/snapshots', (req, res) => {
  const rows = all('SELECT * FROM snapshots ORDER BY date ASC')
  const parse = (b) => { try { return b ? JSON.parse(b) : null } catch { return null } }
  res.json(rows.map(r => ({ ...r, breakdown: parse(r.breakdown) })))
})

// ── Transactions ──

router.get('/api/transactions', (req, res) => {
  const { account } = req.query
  if (account && account !== 'all') {
    return res.json(all('SELECT * FROM transactions WHERE account = ? ORDER BY date DESC, id DESC', [account]))
  }
  res.json(all('SELECT * FROM transactions ORDER BY date DESC, id DESC'))
})

// Distinct account names that have transactions (for the filter toggle).
router.get('/api/transactions/accounts', (req, res) => {
  const rows = all("SELECT DISTINCT account FROM transactions WHERE account != '' ORDER BY account")
  res.json(rows.map(r => r.account))
})

// Cumulative balance over time, built from the transaction history.
// Returns [{ date, balance }] — a running net of income minus expenses.
router.get('/api/history', (req, res) => {
  const { account } = req.query
  const rows = (account && account !== 'all')
    ? all('SELECT date, amount, type FROM transactions WHERE account = ? ORDER BY date ASC', [account])
    : all('SELECT date, amount, type FROM transactions ORDER BY date ASC')

  const byDate = new Map()
  let running = 0
  for (const r of rows) {
    running += r.type === 'income' ? r.amount : -r.amount
    byDate.set(r.date, running) // last write per date wins → end-of-day balance
  }
  res.json([...byDate.entries()].map(([date, balance]) => ({ date, balance })))
})

router.post('/api/transactions', (req, res) => {
  const { date, category, description, type, account } = req.body
  const amount = Math.abs(Number(req.body.amount)) // the type holds the sign
  if (!amount) return res.status(400).json({ error: 'amount must be a number other than zero' })
  const result = run(
    'INSERT INTO transactions (date, category, description, amount, type, account) VALUES (?, ?, ?, ?, ?, ?)',
    [date, category || '', description || '', amount, type || 'expense', account || '']
  )
  res.json(get('SELECT * FROM transactions WHERE id = ?', [result.lastInsertRowid]))
})

router.post('/api/transactions/import', noDemo, upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file' })
  const account = req.body.account || ''
  const rows = parseCSV(req.file.buffer.toString('utf-8'))
  const { txns, invalid } = csvToTransactions(rows)
  if (txns.length === 0) {
    return res.status(400).json({
      error: invalid
        ? `No rows with a readable date (${invalid} skipped). Dates must be YYYY-MM-DD or DD/MM/YYYY.`
        : 'CSV must have a date and a value/amount column'
    })
  }
  const existing = all('SELECT date, type, amount, description FROM transactions WHERE account = ?', [account])
  const { fresh, skipped } = splitNew(existing, txns)
  for (const t of fresh) {
    run(
      'INSERT INTO transactions (date, category, description, amount, type, account) VALUES (?, ?, ?, ?, ?, ?)',
      [t.date, t.category, t.description, t.amount, t.type, account]
    )
  }
  res.json({ imported: fresh.length, skipped: skipped.length, invalid })
})

router.get('/api/transactions/export', (req, res) => {
  const rows = all('SELECT * FROM transactions ORDER BY date DESC, id DESC')
  const header = 'date,account,category,description,amount,type'
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const csv = [header, ...rows.map(r =>
    [r.date, r.account, r.category, r.description, r.amount, r.type].map(esc).join(',')
  )].join('\n')
  res.setHeader('Content-Type', 'text/csv')
  res.setHeader('Content-Disposition', 'attachment; filename=transactions.csv')
  res.send(csv)
})

router.delete('/api/transactions/:id', (req, res) => {
  run('DELETE FROM transactions WHERE id = ?', [req.params.id])
  res.json({ ok: true })
})


  return router
}
