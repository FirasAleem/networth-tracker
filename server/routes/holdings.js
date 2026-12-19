import { Router } from 'express'
import { all, get, run } from '../db.js'

const extraShares = v => Math.max(0, Number(v) || 0)

// Recompute a holding's aggregate (qty, weighted-avg cost, earliest date) from
// its lots. No-op if the holding has no lots, so manually-aggregated holdings
// keep working until you start adding lots to them.
export function recomputeHolding(holdingId) {
  const lots = all('SELECT * FROM lots WHERE holding_id = ?', [holdingId])
  if (lots.length === 0) return
  const qty = lots.reduce((s, l) => s + l.quantity, 0)
  const totalCost = lots.reduce((s, l) => s + l.quantity * l.cost_price, 0)
  const avg = qty ? totalCost / qty : 0
  const dates = lots.map(l => l.purchase_date).filter(Boolean).sort()
  run(`UPDATE holdings SET quantity=?, cost_price=?, purchase_date=?, updated_at=datetime('now') WHERE id=?`,
      [qty, avg, dates[0] || null, holdingId])
}

export function holdingsRouter() {
  const router = Router()

  router.get('/api/holdings', (req, res) => {
    res.json(all('SELECT * FROM holdings ORDER BY account, ticker'))
  })

  router.post('/api/holdings', (req, res) => {
    const { ticker, name, quantity, cost_price, purchase_date, account, currency, dividend_extra } = req.body
    const result = run(
      'INSERT INTO holdings (ticker, name, quantity, cost_price, purchase_date, account, currency, dividend_extra) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [ticker, name || '', quantity, cost_price, purchase_date || null, account || 'Default', currency || 'USD', extraShares(dividend_extra)]
    )
    res.json(get('SELECT * FROM holdings WHERE id = ?', [result.lastInsertRowid]))
  })

  router.put('/api/holdings/:id', (req, res) => {
    const { ticker, name, quantity, cost_price, purchase_date, account, currency, dividend_extra } = req.body
    run(
      `UPDATE holdings SET ticker=?, name=?, quantity=?, cost_price=?, purchase_date=?, account=?, currency=?, dividend_extra=?, updated_at=datetime('now') WHERE id=?`,
      [ticker, name || '', quantity, cost_price, purchase_date || null, account || 'Default', currency || 'USD', extraShares(dividend_extra), req.params.id]
    )
    recomputeHolding(req.params.id)
    res.json(get('SELECT * FROM holdings WHERE id = ?', [req.params.id]))
  })

  router.delete('/api/holdings/:id', (req, res) => {
    run('DELETE FROM lots WHERE holding_id = ?', [req.params.id])
    run('DELETE FROM holdings WHERE id = ?', [req.params.id])
    res.json({ ok: true })
  })

  router.get('/api/holdings/:id/lots', (req, res) => {
    res.json(all('SELECT * FROM lots WHERE holding_id = ? ORDER BY purchase_date, id', [req.params.id]))
  })

  router.post('/api/holdings/:id/lots', (req, res) => {
    const id = req.params.id
    const h = get('SELECT * FROM holdings WHERE id = ?', [id])
    if (!h) return res.status(404).json({ error: 'No such holding' })
    const quantity = Number(req.body.quantity)
    const cost_price = Number(req.body.cost_price) || 0
    if (!Number.isFinite(quantity) || quantity <= 0) return res.status(400).json({ error: 'quantity must be > 0' })
    if (all('SELECT id FROM lots WHERE holding_id = ?', [id]).length === 0) {
      run('INSERT INTO lots (holding_id, quantity, cost_price, purchase_date) VALUES (?, ?, ?, ?)',
          [id, h.quantity, h.cost_price, h.purchase_date])
    }
    run('INSERT INTO lots (holding_id, quantity, cost_price, purchase_date) VALUES (?, ?, ?, ?)',
        [id, quantity, cost_price, req.body.purchase_date || null])
    recomputeHolding(id)
    res.json(all('SELECT * FROM lots WHERE holding_id = ? ORDER BY purchase_date, id', [id]))
  })

  router.delete('/api/lots/:id', (req, res) => {
    const lot = get('SELECT * FROM lots WHERE id = ?', [req.params.id])
    if (!lot) return res.status(404).json({ error: 'No such lot' })
    if (get('SELECT COUNT(*) AS c FROM lots WHERE holding_id = ?', [lot.holding_id]).c === 1) {
      return res.status(400).json({ error: "Can't delete a holding's last lot. Edit or delete the holding instead." })
    }
    run('DELETE FROM lots WHERE id = ?', [req.params.id])
    recomputeHolding(lot.holding_id)
    res.json(all('SELECT * FROM lots WHERE holding_id = ? ORDER BY purchase_date, id', [lot.holding_id]))
  })

  return router
}
