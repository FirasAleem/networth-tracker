import express from 'express'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import multer from 'multer'
import { initDb, all, get, run, useDb, createMemoryDb, getSetting, setSetting, backupCopy } from './db.js'
import { exportMarkdown, fullExport, fullMarkdown, checkEnvelope, applyHandoff } from './handoff.js'
import { parseCSV, parseDate, csvToTransactions, splitNew } from './csv.js'
import { riyadhToday, accountValue, installmentState, debtSummary, forecastEvents, projectDividends } from './calc.js'
import { computeTrips } from './trips.js'
import { fillDemo } from './demo-data.js'
import { createAccess, clientIp, isDirect } from './access.js'
import { COOKIE, COOKIE_DAYS, createCode, peekCode, consumeCode, deviceFor, cookieToken, listDevices, removeDevice } from './devices.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app = express()
const PORT = process.env.PORT || 2307
const upload = multer({ storage: multer.memoryStorage() })

// Your paired browsers (devices.js) and your own tailnet devices get everything. Anything else the
// proxy lets in (other devices on the LAN, friends on the shared tailnet) is a guest: the demo data
// below, editable (it resets daily; nothing touches your data). The internet is refused (access.js).
// Requests from inside the container are you.
const access = createAccess()
const setDeviceCookie = (res, t) => res.cookie(COOKIE, t, { httpOnly: true, secure: true, sameSite: 'lax', maxAge: COOKIE_DAYS * 86_400_000 })
app.use(async (req, res, next) => {
  let role = isDirect(req) ? 'owner' : await access(clientIp(req))
  if (!role) return res.status(403).type('text').send('Not available from this device.')
  const t = cookieToken(req)
  if (t && deviceFor(t)) {
    role = 'owner'
    if (req.method === 'GET' && !req.path.startsWith('/api')) setDeviceCookie(res, t) // slide the expiry on page loads
  }
  req.guest = role === 'guest' // its /api requests run on the demo database (below); uploads and handoff apply are refused
  next()
})

app.use(express.json({ limit: '5mb' })) // handoff files can be large

const USD_TO_SAR = 3.75

// Demo mode (cookie nw_demo=1): every /api request runs against an in-memory sample database, so
// none of the real figures leave the server and nothing a demo viewer does is saved.
let demoDb = null
const isDemo = req => req.guest || /(?:^|;\s*)nw_demo=1(?:;|$)/.test(req.headers.cookie || '')
app.use('/api', (req, res, next) => (demoDb && isDemo(req) ? useDb(demoDb, next) : next()))
// Multer finishes in a stream callback that can lose the demo binding, so uploads are refused in demo.
const noDemo = (req, res, next) => (isDemo(req) ? res.status(403).json({ error: 'Not available in demo mode' }) : next())

// ── Holdings ──

app.get('/api/holdings', (req, res) => {
  res.json(all('SELECT * FROM holdings ORDER BY account, ticker'))
})

const extraShares = v => Math.max(0, Number(v) || 0)

app.post('/api/holdings', (req, res) => {
  const { ticker, name, quantity, cost_price, purchase_date, account, currency, dividend_extra } = req.body
  const result = run(
    'INSERT INTO holdings (ticker, name, quantity, cost_price, purchase_date, account, currency, dividend_extra) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [ticker, name || '', quantity, cost_price, purchase_date || null, account || 'Default', currency || 'USD', extraShares(dividend_extra)]
  )
  res.json(get('SELECT * FROM holdings WHERE id = ?', [result.lastInsertRowid]))
})

app.put('/api/holdings/:id', (req, res) => {
  const { ticker, name, quantity, cost_price, purchase_date, account, currency, dividend_extra } = req.body
  run(
    `UPDATE holdings SET ticker=?, name=?, quantity=?, cost_price=?, purchase_date=?, account=?, currency=?, dividend_extra=?, updated_at=datetime('now') WHERE id=?`,
    [ticker, name || '', quantity, cost_price, purchase_date || null, account || 'Default', currency || 'USD', extraShares(dividend_extra), req.params.id]
  )
  // A holding with lots keeps its lot-derived quantity/cost/date; the other fields stay editable.
  recomputeHolding(req.params.id)
  res.json(get('SELECT * FROM holdings WHERE id = ?', [req.params.id]))
})

app.delete('/api/holdings/:id', (req, res) => {
  run('DELETE FROM lots WHERE holding_id = ?', [req.params.id])
  run('DELETE FROM holdings WHERE id = ?', [req.params.id])
  res.json({ ok: true })
})

// ── Purchase lots ──

// Recompute a holding's aggregate (qty, weighted-avg cost, earliest date) from
// its lots. No-op if the holding has no lots, so manually-aggregated holdings
// keep working until you start adding lots to them.
function recomputeHolding(holdingId) {
  const lots = all('SELECT * FROM lots WHERE holding_id = ?', [holdingId])
  if (lots.length === 0) return
  const qty = lots.reduce((s, l) => s + l.quantity, 0)
  const totalCost = lots.reduce((s, l) => s + l.quantity * l.cost_price, 0)
  const avg = qty ? totalCost / qty : 0
  const dates = lots.map(l => l.purchase_date).filter(Boolean).sort()
  run(`UPDATE holdings SET quantity=?, cost_price=?, purchase_date=?, updated_at=datetime('now') WHERE id=?`,
      [qty, avg, dates[0] || null, holdingId])
}

app.get('/api/holdings/:id/lots', (req, res) => {
  res.json(all('SELECT * FROM lots WHERE holding_id = ? ORDER BY purchase_date, id', [req.params.id]))
})

app.post('/api/holdings/:id/lots', (req, res) => {
  const id = req.params.id
  const h = get('SELECT * FROM holdings WHERE id = ?', [id])
  if (!h) return res.status(404).json({ error: 'No such holding' })
  const quantity = Number(req.body.quantity)
  const cost_price = Number(req.body.cost_price) || 0
  if (!Number.isFinite(quantity) || quantity <= 0) return res.status(400).json({ error: 'quantity must be > 0' })
  // First lot for this holding? Seed one from the existing aggregate so the
  // pre-lot quantity/cost isn't lost.
  if (all('SELECT id FROM lots WHERE holding_id = ?', [id]).length === 0) {
    run('INSERT INTO lots (holding_id, quantity, cost_price, purchase_date) VALUES (?, ?, ?, ?)',
        [id, h.quantity, h.cost_price, h.purchase_date])
  }
  run('INSERT INTO lots (holding_id, quantity, cost_price, purchase_date) VALUES (?, ?, ?, ?)',
      [id, quantity, cost_price, req.body.purchase_date || null])
  recomputeHolding(id)
  res.json(all('SELECT * FROM lots WHERE holding_id = ? ORDER BY purchase_date, id', [id]))
})

app.delete('/api/lots/:id', (req, res) => {
  const lot = get('SELECT * FROM lots WHERE id = ?', [req.params.id])
  if (!lot) return res.status(404).json({ error: 'No such lot' })
  // recomputeHolding no-ops on zero lots, so the holding would keep the deleted lot's quantity.
  if (get('SELECT COUNT(*) AS c FROM lots WHERE holding_id = ?', [lot.holding_id]).c === 1) {
    return res.status(400).json({ error: "Can't delete a holding's last lot. Edit or delete the holding instead." })
  }
  run('DELETE FROM lots WHERE id = ?', [req.params.id])
  recomputeHolding(lot.holding_id)
  res.json(all('SELECT * FROM lots WHERE holding_id = ? ORDER BY purchase_date, id', [lot.holding_id]))
})

// ── Cash Accounts ──

const CASH_TYPES = ['bank', 'physical', 'other', 'savings', 'deposit']
const CURRENCIES = ['SAR', 'USD'] // anything else would silently be valued as SAR
const PAYOUTS = ['monthly', 'daily']

const blank = v => v == null || String(v).trim() === ''
const numOrNull = v => (blank(v) || !Number.isFinite(Number(v)) ? null : Number(v))
// Shared by cash + installments: a typed date must be readable (parseDate normalises it to YYYY-MM-DD); blank is fine.
const badDate = v => !blank(v) && parseDate(v) === null

// Validate a cash account body → { error } or the SQL params in column order. Only the known keys
// are read, so the frontend can PUT a whole summary row back (computed fields and all).
function cashParams(b) {
  const name = String(b.name ?? '').trim()
  if (!name) return { error: 'name is required' }
  const type = b.type || 'bank'
  if (!CASH_TYPES.includes(type)) return { error: `type must be one of: ${CASH_TYPES.join(', ')}` }
  const currency = blank(b.currency) ? 'SAR' : b.currency
  if (!CURRENCIES.includes(currency)) return { error: `currency must be one of: ${CURRENCIES.join(', ')}` }
  if (!blank(b.payout) && !PAYOUTS.includes(b.payout)) return { error: `payout must be one of: ${PAYOUTS.join(', ')}` }
  if (badDate(b.start_date) || badDate(b.maturity_date)) {
    return { error: 'start_date and maturity_date must be dates (YYYY-MM-DD) or empty' }
  }
  // "Not my money": only meaningful on savings/deposits, so it's stored 0 on anything else.
  const profitOnly = [true, 1, '1'].includes(b.profit_only) && ['savings', 'deposit'].includes(type)
  // include 0: an unverified balance, shown but left out of every total. Absent means counted.
  const include = [false, 0, '0'].includes(b.include) ? 0 : 1
  return {
    params: [
      name, Number(b.amount) || 0, Number(b.pending) || 0, type, currency,
      numOrNull(b.profit_rate), blank(b.payout) ? null : b.payout,
      parseDate(b.start_date), parseDate(b.maturity_date), numOrNull(b.expected_profit), profitOnly ? 1 : 0,
      include, blank(b.note) ? null : String(b.note).trim(), type === 'savings' ? numOrNull(b.reward_monthly) : null
    ]
  }
}

app.get('/api/cash', (req, res) => {
  res.json(all('SELECT * FROM cash_accounts ORDER BY id'))
})

app.post('/api/cash', (req, res) => {
  const { error, params } = cashParams(req.body)
  if (error) return res.status(400).json({ error })
  const result = run(
    `INSERT INTO cash_accounts (name, amount, pending, type, currency, profit_rate, payout, start_date, maturity_date,
       expected_profit, profit_only, include, note, reward_monthly) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params
  )
  res.json(get('SELECT * FROM cash_accounts WHERE id = ?', [result.lastInsertRowid]))
})

app.put('/api/cash/:id', (req, res) => {
  const { error, params } = cashParams(req.body)
  if (error) return res.status(400).json({ error })
  run(
    `UPDATE cash_accounts SET name=?, amount=?, pending=?, type=?, currency=?, profit_rate=?, payout=?, start_date=?, maturity_date=?,
       expected_profit=?, profit_only=?, include=?, note=?, reward_monthly=?, updated_at=datetime('now') WHERE id=?`,
    [...params, req.params.id]
  )
  res.json(get('SELECT * FROM cash_accounts WHERE id = ?', [req.params.id]))
})

app.delete('/api/cash/:id', (req, res) => {
  run('DELETE FROM cash_accounts WHERE id = ?', [req.params.id])
  res.json({ ok: true })
})

// ── Installments ──
// No list endpoint: the plans ride along in /api/summary.

// Validate a plan body → { error } or the SQL params in column order. A blank `monthly_pct` is an
// equal split; a set one makes a balloon plan (that % of total a month for `count` months, then the
// rest as a balloon), which has one more payment to tick off.
function installmentParams(b) {
  const name = String(b.name ?? '').trim()
  const total = Number(b.total)
  const count = Number(b.count)
  const pct = blank(b.monthly_pct) ? null : Number(b.monthly_pct)
  const paid = Number(b.paid)
  if (!name) return { error: 'name is required' }
  if (!Number.isFinite(total) || total <= 0) return { error: 'total must be a number greater than 0' }
  if (!Number.isInteger(count) || count < 1) return { error: 'count must be a whole number, 1 or more' }
  if (pct !== null && (!Number.isFinite(pct) || pct <= 0)) {
    return { error: 'monthly_pct must be a number greater than 0, or empty for an equal split' }
  }
  if (pct !== null && pct * count >= 100) {
    return { error: 'monthly % × months must be under 100. Use an equal plan to split the whole amount.' }
  }
  const payments = count + (pct === null ? 0 : 1) // the balloon is the last payment
  if (!Number.isInteger(paid) || paid < 0 || paid > payments) return { error: `paid must be a whole number from 0 to ${payments}` }
  if (badDate(b.first_due)) return { error: 'first_due must be a date (YYYY-MM-DD) or empty' }
  return { params: [name, total, count, paid, parseDate(b.first_due), pct] }
}

app.post('/api/installments', (req, res) => {
  const { error, params } = installmentParams({ paid: 0, ...req.body })
  if (error) return res.status(400).json({ error })
  const result = run('INSERT INTO installments (name, total, count, paid, first_due, monthly_pct) VALUES (?, ?, ?, ?, ?, ?)', params)
  res.json(get('SELECT * FROM installments WHERE id = ?', [result.lastInsertRowid]))
})

app.put('/api/installments/:id', (req, res) => {
  const plan = get('SELECT id FROM installments WHERE id = ?', [req.params.id])
  if (!plan) return res.status(404).json({ error: 'No such installment plan' })
  const { error, params } = installmentParams(req.body)
  if (error) return res.status(400).json({ error })
  run('UPDATE installments SET name=?, total=?, count=?, paid=?, first_due=?, monthly_pct=? WHERE id=?', [...params, req.params.id])
  res.json(get('SELECT * FROM installments WHERE id = ?', [req.params.id]))
})

app.delete('/api/installments/:id', (req, res) => {
  run('DELETE FROM installments WHERE id = ?', [req.params.id])
  res.json({ ok: true })
})

// ── Live Prices ──

// Per-ticker cache: { [ticker]: { value, ts } }. While a ticker's market is
// open we refresh every OPEN_TTL (live); while closed we back off to CLOSED_TTL
// so we're not hammering Yahoo overnight or all weekend when nothing moves.
let priceCache = {}
const OPEN_TTL = 60_000           // 1 min during market hours
const CLOSED_TTL = 6 * 3_600_000  // 6 h when the market is shut

const YF_HEADERS = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' }

// Read the current wall-clock weekday/time in a given IANA timezone.
function zonedNow(timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(new Date())
  const get = t => parts.find(p => p.type === t)?.value
  const dayIdx = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[get('weekday')]
  let hour = parseInt(get('hour'), 10)
  if (hour === 24) hour = 0 // some ICU builds emit "24" at midnight
  return { day: dayIdx, minutes: hour * 60 + parseInt(get('minute'), 10) }
}

// Is the market for this ticker currently open? Tadawul for .SR, US otherwise.
function isMarketOpen(ticker) {
  if (/\.SR$/i.test(ticker)) {
    const { day, minutes } = zonedNow('Asia/Riyadh')
    return day >= 0 && day <= 4 && minutes >= 600 && minutes < 900 // Sun–Thu 10:00–15:00
  }
  const { day, minutes } = zonedNow('America/New_York')
  return day >= 1 && day <= 5 && minutes >= 570 && minutes < 960 // Mon–Fri 09:30–16:00
}

function ttlFor(ticker) {
  return isMarketOpen(ticker) ? OPEN_TTL : CLOSED_TTL
}

async function fetchSingleQuote(ticker) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=5d&interval=1d`
  const res = await fetch(url, { headers: YF_HEADERS })
  if (!res.ok) return null
  const data = await res.json()
  const result = data.chart?.result?.[0]
  if (!result) return null
  const meta = result.meta
  const closes = result.indicators?.quote?.[0]?.close || []
  const prevClose = closes.length >= 2 ? closes[closes.length - 2] : meta.chartPreviousClose
  const price = meta.regularMarketPrice
  const change = prevClose ? ((price - prevClose) / prevClose) * 100 : 0
  return {
    price,
    change,
    name: meta.shortName || meta.longName || ticker,
    currency: meta.currency || 'USD',
    previousClose: prevClose
  }
}

async function fetchPrices(tickers) {
  const now = Date.now()
  const stale = tickers.filter(t => {
    const c = priceCache[t]
    return !c || now - c.ts > ttlFor(t)
  })

  if (stale.length > 0) {
    const results = await Promise.allSettled(stale.map(fetchSingleQuote))
    results.forEach((r, i) => {
      if (r.status === 'fulfilled' && r.value) {
        priceCache[stale[i]] = { value: r.value, ts: now }
      }
    })
  }

  const prices = {}
  tickers.forEach(t => { prices[t] = priceCache[t]?.value || null })
  return prices
}

app.get('/api/prices', async (req, res) => {
  const tickers = (req.query.tickers || '').split(',').filter(Boolean)
  if (tickers.length === 0) return res.json({})
  res.json(await fetchPrices(tickers))
})

// Past dividends (ex-date, amount per share) from Yahoo, cached for 12 h. A failed fetch keeps the
// last good copy, so the forecast just loses its dividends rather than erroring.
const divCache = {}
async function fetchDividends(ticker) {
  const c = divCache[ticker]
  if (c && Date.now() - c.ts < 12 * 3_600_000) return c.value
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=2y&interval=1d&events=div`
    const r = await fetch(url, { headers: YF_HEADERS })
    const divs = (await r.json()).chart?.result?.[0]?.events?.dividends || {}
    const value = Object.values(divs).map(d => ({ date: new Date(d.date * 1000).toISOString().slice(0, 10), amount: d.amount }))
    divCache[ticker] = { value, ts: Date.now() }
    return value
  } catch {
    return c?.value || []
  }
}

// ── Historical price data ──

app.get('/api/price-history/:ticker', async (req, res) => {
  try {
    const from = req.query.from || '2024-01-01'
    const p1 = Math.floor(new Date(from).getTime() / 1000)
    const p2 = Math.floor(Date.now() / 1000)
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(req.params.ticker)}?period1=${p1}&period2=${p2}&interval=1d`
    const r = await fetch(url, { headers: YF_HEADERS })
    const json = await r.json()
    const result = json.chart?.result?.[0]
    if (!result) return res.json([])
    const timestamps = result.timestamp || []
    const closes = result.indicators?.quote?.[0]?.close || []
    const data = timestamps.map((ts, i) => ({
      date: new Date(ts * 1000).toISOString().split('T')[0],
      close: closes[i]
    })).filter(d => d.close != null)
    res.json(data)
  } catch (e) {
    res.json([])
  }
})

// ── Snapshots ──

app.get('/api/snapshots', (req, res) => {
  const rows = all('SELECT * FROM snapshots ORDER BY date ASC')
  const parse = (b) => { try { return b ? JSON.parse(b) : null } catch { return null } }
  res.json(rows.map(r => ({ ...r, breakdown: parse(r.breakdown) })))
})

// ── Transactions ──

app.get('/api/transactions', (req, res) => {
  const { account } = req.query
  if (account && account !== 'all') {
    return res.json(all('SELECT * FROM transactions WHERE account = ? ORDER BY date DESC', [account]))
  }
  res.json(all('SELECT * FROM transactions ORDER BY date DESC'))
})

// Distinct account names that have transactions (for the filter toggle).
app.get('/api/transactions/accounts', (req, res) => {
  const rows = all("SELECT DISTINCT account FROM transactions WHERE account != '' ORDER BY account")
  res.json(rows.map(r => r.account))
})

// Cumulative balance over time, built from the transaction history.
// Returns [{ date, balance }] — a running net of income minus expenses.
app.get('/api/history', (req, res) => {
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

app.post('/api/transactions', (req, res) => {
  const { date, category, description, amount, type, account } = req.body
  const result = run(
    'INSERT INTO transactions (date, category, description, amount, type, account) VALUES (?, ?, ?, ?, ?, ?)',
    [date, category || '', description || '', amount, type || 'expense', account || '']
  )
  res.json(get('SELECT * FROM transactions WHERE id = ?', [result.lastInsertRowid]))
})

app.post('/api/transactions/import', noDemo, upload.single('file'), (req, res) => {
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

app.get('/api/transactions/export', (req, res) => {
  const rows = all('SELECT * FROM transactions ORDER BY date DESC')
  const header = 'date,account,category,description,amount,type'
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const csv = [header, ...rows.map(r =>
    [r.date, r.account, r.category, r.description, r.amount, r.type].map(esc).join(',')
  )].join('\n')
  res.setHeader('Content-Type', 'text/csv')
  res.setHeader('Content-Disposition', 'attachment; filename=transactions.csv')
  res.send(csv)
})

app.delete('/api/transactions/:id', (req, res) => {
  run('DELETE FROM transactions WHERE id = ?', [req.params.id])
  res.json({ ok: true })
})

// ── FX ──

// SAR per unit of each currency. USD is pegged; EUR follows EUR/USD: a manual override if set, else the
// live quote, else the reference rate stored with the trip data. Trips always use the reference rates
// (`fx_ref`): a past expense is never revalued at today's rate.
async function currentFx() {
  const ref = { SAR: 1, USD: USD_TO_SAR, ...getSetting('fx_ref', {}) }
  const refEurUsd = ref.EUR ? ref.EUR / ref.USD : null
  const manual = Number(getSetting('eurusd_manual'))
  let eurusd = refEurUsd ?? 1
  let source = refEurUsd ? 'reference' : 'none'
  let asOf = null
  if (manual > 0) {
    eurusd = manual
    source = 'manual'
  } else {
    const q = (await fetchPrices(['EURUSD=X']))['EURUSD=X']
    if (q?.price) {
      eurusd = q.price
      source = 'live'
      asOf = new Date(priceCache['EURUSD=X'].ts).toISOString()
    }
  }
  return { eurusd, source, asOf, refEurUsd, ref, sar: { SAR: 1, USD: USD_TO_SAR, EUR: USD_TO_SAR * eurusd } }
}

function routeChoices() {
  const out = {}
  for (const r of all("SELECT key, value FROM settings WHERE key LIKE 'route:%'")) {
    try { out[r.key.slice(6)] = JSON.parse(r.value) } catch { /* ignore a bad row */ }
  }
  return out
}

function tripData() {
  const fx = { SAR: 1, USD: USD_TO_SAR, ...getSetting('fx_ref', {}) }
  const trips = all('SELECT * FROM trips ORDER BY sort, start_date')
  const items = all('SELECT * FROM trip_items ORDER BY COALESCE(date, posted_date), id')
  const groups = all('SELECT * FROM trip_groups ORDER BY id')
  return { fx, groups, items, trips: computeTrips(trips, items, groups, fx) }
}

// ── Net Worth Summary ──
// gross        = owned cash + savings + investments (counted accounts only): the headline
// afterPending = gross once the confirmed pending items go through
// netWorth     = afterPending − money owed to people − card balances + refunds due onto cards
// afterEverything = netWorth − the unbilled rest of the 0% installment plans
// Unbilled installments aren't counted as debt in netWorth: the devices they pay for aren't counted
// as assets either. Once billed they're part of the card balance; payments come out of cash (the forecast).

async function computeSummary() {
  const holdings = all('SELECT h.*, (SELECT COUNT(*) FROM lots l WHERE l.holding_id = h.id) AS lot_count FROM holdings h')
  const cash = all('SELECT * FROM cash_accounts')
  const plans = all('SELECT * FROM installments')
  const pending = all("SELECT * FROM pending_items ORDER BY status = 'done', COALESCE(date, '0000'), id")

  const tickers = [...new Set(holdings.map(h => h.ticker))]
  const [prices, fx] = await Promise.all([tickers.length > 0 ? fetchPrices(tickers) : {}, currentFx()])

  // Effective cash = balance minus any pending amounts (e.g. money held for someone); a matured
  // deposit also counts its profit, and a profit-only account counts only that. See accountValue.
  const today = riyadhToday()
  const cashDetails = cash.map(c => {
    const v = accountValue(c, today)
    const effectiveSAR = c.currency === 'USD' ? v.effective * USD_TO_SAR : v.effective
    return { ...c, ...v, effectiveSAR }
  })
  const counted = cashDetails.filter(c => c.include !== 0)
  const sumSAR = rows => rows.reduce((sum, c) => sum + c.effectiveSAR, 0)
  const isSavings = c => c.type === 'savings' || c.type === 'deposit'
  const cashTotal = sumSAR(counted.filter(c => !isSavings(c)))
  const physicalTotal = sumSAR(counted.filter(c => c.type === 'physical'))
  const savingsTotal = sumSAR(counted.filter(isSavings))

  // Installment plans: open first, then by id (sorted on the computed paidOff: a balloon plan still
  // owes its balloon after `count` payments). Shown and forecast, not subtracted (see above).
  const installments = plans.map(p => ({ ...p, ...installmentState(p) }))
    .sort((a, b) => a.paidOff - b.paidOff || a.id - b.id)
  const installmentsTotal = installments.reduce((sum, p) => sum + p.remaining, 0)

  let investmentTotal = 0
  const holdingDetails = holdings.map(h => {
    const priceData = prices[h.ticker]
    const currentPrice = priceData?.price || h.cost_price
    const priceMissing = !priceData?.price // no live/cached quote: valued at cost
    const marketValue = h.quantity * currentPrice
    const costValue = h.quantity * h.cost_price
    const isFree = costValue === 0
    const pnl = marketValue - costValue
    const pnlPercent = isFree ? null : (pnl / costValue) * 100
    const marketValueSAR = h.currency === 'USD' ? marketValue * USD_TO_SAR : marketValue
    investmentTotal += marketValueSAR
    return { ...h, currentPrice, marketValue, costValue, isFree, pnl, pnlPercent, marketValueSAR, priceData, priceMissing }
  })

  const gross = cashTotal + savingsTotal + investmentTotal
  // Only bank-cash items count here; a refund due onto a card (kind card_credit) shows under its card.
  const pendingNet = pending.filter(p => p.status === 'confirmed' && (p.kind || 'cash') === 'cash').reduce((s, p) => s + p.amount, 0)
  const afterPending = gross + pendingNet
  const debts = debtSummary(all('SELECT * FROM debts ORDER BY sort, id'), routeChoices(), fx.sar)

  // Cards: used = limit − available (installment plans and pending authorisations included), so the
  // strict figure subtracts each card once and never the plans on top.
  const cards = all('SELECT * FROM cards ORDER BY sort, id').map(c => {
    const plans = installments.filter(p => p.card_id === c.id && !p.paidOff).map(p => ({ id: p.id, name: p.name, remaining: p.remaining }))
    const credits = pending.filter(p => p.kind === 'card_credit' && p.card_id === c.id && p.status !== 'done')
    const creditsTotal = credits.reduce((s, p) => s + p.amount, 0)
    return {
      ...c, used: c.available == null ? null : c.credit_limit - c.available,
      plans, planRemaining: plans.reduce((s, p) => s + p.remaining, 0), credits, creditsTotal,
      availableAfter: c.available == null ? null : c.available + creditsTotal
    }
  })
  const cardsUsed = cards.reduce((s, c) => s + (c.used || 0), 0)
  const cardCredits = cards.reduce((s, c) => s + c.creditsTotal, 0)
  const planRemaining = cards.reduce((s, c) => s + c.planRemaining, 0)

  return {
    gross, afterPending, pendingNet,
    // After pending, friends and card balances (not the unbilled 0% installments), plus refunds due onto cards.
    netWorth: afterPending - debts.total - (cardsUsed - planRemaining) + cardCredits,
    // The same, minus the unbilled installments too: everything used on the cards.
    afterEverything: afterPending - debts.total - cardsUsed + cardCredits,
    total: gross, // the Copy-to-Notes figure
    cashTotal, physicalTotal, savingsTotal, investmentTotal, installmentsTotal,
    holdings: holdingDetails, cash: cashDetails, installments, pending, debts, fx, usdToSar: USD_TO_SAR,
    cards, cardsUsed, cardCredits, rewards: all('SELECT * FROM rewards ORDER BY id')
  }
}

app.get('/api/summary', async (req, res) => {
  res.json({ ...(await computeSummary()), guest: !!req.guest })
})

app.get('/api/forecast', async (req, res) => {
  res.json(await forecastData(await computeSummary(), Math.min(36, Math.max(1, Number(req.query.months) || 12))))
})

async function forecastData(s, months = 12) {
  const today = riyadhToday()
  const tickers = [...new Set(s.holdings.map(h => h.ticker))]
  const history = Object.fromEntries(await Promise.all(tickers.map(async t => [t, await fetchDividends(t)])))
  const events = [
    ...forecastEvents({ today, pending: s.pending, plans: s.installments, accounts: s.cash, cards: s.cards, months }),
    ...projectDividends({ today, holdings: s.holdings, history, months })
  ].sort((a, b) => a.date.localeCompare(b.date))
  // Two layers: `cash` is the bank (current accounts) that pays the bills; savings can top it up.
  return {
    start: {
      cash: s.cashTotal - s.physicalTotal, physical: s.physicalTotal, savings: s.savingsTotal,
      investments: s.investmentTotal, gross: s.gross, net: s.netWorth
    },
    events,
    undated: s.pending.filter(p => p.status !== 'done' && !p.date && (p.kind || 'cash') === 'cash')
      .map(p => ({ id: p.id, label: p.label, amount: p.amount, status: p.status }))
  }
}

// Everything, read-only, for an AI agent to analyse (see fullExport in handoff.js).
app.get('/api/export/full', async (req, res) => {
  const today = riyadhToday()
  const summary = await computeSummary()
  const forecast = await forecastData(summary)
  res.attachment(`networth-full-${today}.json`).json(fullExport({ today, summary, forecast }))
})

// The same as one Markdown file, to paste into an AI (the header's Export button).
app.get('/api/export/full.md', async (req, res) => {
  const today = riyadhToday()
  const summary = await computeSummary()
  const { fx, trips } = tripData()
  const md = fullMarkdown({ today, summary, forecast: await forecastData(summary), trips: { fx, trips } })
  res.attachment(`networth-everything-${today}.md`).type('text/markdown').send(md)
})

// ── Trips ──

app.get('/api/trips', (req, res) => {
  res.json(tripData())
})

// Review a trip item: count it as a named cost (or not), recategorise, set a partial personal share
// (card rows, SAR), note why. Shared rows always count through their group; only category/note change.
app.put('/api/trip-items/:id', (req, res) => {
  const it = get('SELECT * FROM trip_items WHERE id = ?', [req.params.id])
  if (!it) return res.status(404).json({ error: 'No such trip item' })
  const b = req.body
  const category = b.category === undefined ? it.category : String(b.category).trim() || null
  const note = b.note === undefined ? it.note : (blank(b.note) ? null : String(b.note).trim())
  let { counts, share } = it
  if (it.kind === 'funding' || it.kind === 'card') {
    if (b.counts !== undefined) counts = b.counts ? 1 : 0
    if (b.share !== undefined) {
      share = numOrNull(b.share)
      if (share !== null && (share < 0 || share > Math.abs(it.gross || 0) + 0.005)) {
        return res.status(400).json({ error: 'personal share must be between 0 and the posted amount' })
      }
    }
  }
  run("UPDATE trip_items SET category=?, note=?, counts=?, share=?, edited_at=datetime('now') WHERE id=?",
    [category, note, counts, share, it.id])
  res.json(get('SELECT * FROM trip_items WHERE id = ?', [it.id]))
})

// Undo every edit: back to the imported values.
app.post('/api/trip-items/:id/reset', (req, res) => {
  const it = get('SELECT * FROM trip_items WHERE id = ?', [req.params.id])
  if (!it) return res.status(404).json({ error: 'No such trip item' })
  let o = {}
  try { o = JSON.parse(it.original || '{}') } catch { /* nothing to restore */ }
  run('UPDATE trip_items SET category=?, note=?, counts=?, share=?, edited_at=NULL WHERE id=?',
    [o.category ?? it.category, o.note ?? null, o.counts ?? it.counts, o.share ?? null, it.id])
  res.json(get('SELECT * FROM trip_items WHERE id = ?', [it.id]))
})

// ── Debts, pending items, settings ──

const DEBT_CURRENCIES = ['SAR', 'USD', 'EUR']

function debtParams(b) {
  const creditor = String(b.creditor ?? '').trim()
  const label = String(b.label ?? '').trim()
  const amount = Number(b.amount)
  if (!creditor || !label) return { error: 'creditor and label are required' }
  if (!DEBT_CURRENCIES.includes(b.currency)) return { error: `currency must be one of: ${DEBT_CURRENCIES.join(', ')}` }
  if (!Number.isFinite(amount)) return { error: 'amount must be a number' }
  const route = blank(b.route) ? null : String(b.route).trim().slice(0, 20)
  return { params: [creditor, label, b.currency, amount, route, blank(b.note) ? null : String(b.note).trim(), Number(b.sort) || 0] }
}

app.post('/api/debts', (req, res) => {
  const { error, params } = debtParams(req.body)
  if (error) return res.status(400).json({ error })
  const r = run('INSERT INTO debts (creditor, label, currency, amount, route, note, sort) VALUES (?, ?, ?, ?, ?, ?, ?)', params)
  res.json(get('SELECT * FROM debts WHERE id = ?', [r.lastInsertRowid]))
})

app.put('/api/debts/:id', (req, res) => {
  if (!get('SELECT id FROM debts WHERE id = ?', [req.params.id])) return res.status(404).json({ error: 'No such debt' })
  const { error, params } = debtParams(req.body)
  if (error) return res.status(400).json({ error })
  run('UPDATE debts SET creditor=?, label=?, currency=?, amount=?, route=?, note=?, sort=? WHERE id=?', [...params, req.params.id])
  res.json(get('SELECT * FROM debts WHERE id = ?', [req.params.id]))
})

app.delete('/api/debts/:id', (req, res) => {
  run('DELETE FROM debts WHERE id = ?', [req.params.id])
  res.json({ ok: true })
})

const PENDING_STATUS = ['confirmed', 'expected', 'done']

function pendingParams(b) {
  const label = String(b.label ?? '').trim()
  const amount = Number(b.amount)
  const status = b.status || 'confirmed'
  if (!label) return { error: 'label is required' }
  if (!Number.isFinite(amount) || amount === 0) return { error: 'amount must be a non-zero number (+ in, − out)' }
  if (!PENDING_STATUS.includes(status)) return { error: `status must be one of: ${PENDING_STATUS.join(', ')}` }
  if (badDate(b.date)) return { error: 'date must be a date (YYYY-MM-DD) or empty' }
  const kind = b.kind || 'cash'
  if (!['cash', 'card_credit'].includes(kind)) return { error: 'kind must be cash or card_credit' }
  const card = kind === 'card_credit' ? Number(b.card_id) : null
  if (kind === 'card_credit' && (amount < 0 || !get('SELECT id FROM cards WHERE id = ?', [card]))) {
    return { error: 'A card refund needs a positive amount and the card it goes to' }
  }
  const plan = blank(b.installment_id) || kind !== 'cash' ? null : Number(b.installment_id)
  if (plan !== null && !get('SELECT id FROM installments WHERE id = ?', [plan])) return { error: 'No such installment plan' }
  return { params: [label, amount, parseDate(b.date), status, plan, blank(b.note) ? null : String(b.note).trim(), kind, card] }
}

app.post('/api/pending', (req, res) => {
  const { error, params } = pendingParams(req.body)
  if (error) return res.status(400).json({ error })
  const r = run('INSERT INTO pending_items (label, amount, date, status, installment_id, note, kind, card_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', params)
  res.json(get('SELECT * FROM pending_items WHERE id = ?', [r.lastInsertRowid]))
})

// Marking a linked card payment done also ticks that plan's installment (and un-marking it unticks).
// The account balance itself is never touched: update it from the bank as usual.
app.put('/api/pending/:id', (req, res) => {
  const prev = get('SELECT * FROM pending_items WHERE id = ?', [req.params.id])
  if (!prev) return res.status(404).json({ error: 'No such item' })
  const { error, params } = pendingParams(req.body)
  if (error) return res.status(400).json({ error })
  run('UPDATE pending_items SET label=?, amount=?, date=?, status=?, installment_id=?, note=?, kind=?, card_id=? WHERE id=?', [...params, req.params.id])
  const [, , , status, planId] = params
  const plan = planId && get('SELECT * FROM installments WHERE id = ?', [planId])
  if (plan && (prev.status === 'done') !== (status === 'done')) {
    const paid = Math.max(0, Math.min(installmentState(plan).payments, plan.paid + (status === 'done' ? 1 : -1)))
    run('UPDATE installments SET paid = ? WHERE id = ?', [paid, plan.id])
  }
  res.json(get('SELECT * FROM pending_items WHERE id = ?', [req.params.id]))
})

app.delete('/api/pending/:id', (req, res) => {
  run('DELETE FROM pending_items WHERE id = ?', [req.params.id])
  res.json({ ok: true })
})

// ── Cards and rewards: plain row edits, validated like a handoff change (server/handoff.js) ──

function rowChange(req, res, change) {
  if (!['cards', 'rewards'].includes(req.params.table)) return res.status(404).json({ error: 'No such table' })
  const doc = { changes: [{ table: req.params.table, ...change }] }
  const [check] = applyHandoff(doc)
  if (check.error) return res.status(400).json({ error: check.error })
  const [r] = applyHandoff(doc, { commit: true })
  if (r.action === 'delete' && req.params.table === 'cards') { // nothing left pointing at a deleted card
    run('UPDATE installments SET card_id = NULL WHERE card_id = ?', [change.id])
    run("DELETE FROM pending_items WHERE kind = 'card_credit' AND card_id = ?", [change.id])
  }
  res.json(r)
}
app.post('/api/rows/:table', (req, res) => rowChange(req, res, { set: req.body }))
app.put('/api/rows/:table/:id', (req, res) => rowChange(req, res, { id: Number(req.params.id), set: req.body }))
app.delete('/api/rows/:table/:id', (req, res) => rowChange(req, res, { id: Number(req.params.id), delete: true }))

// Only these settings are writable from the UI: a manual EUR/USD rate and each creditor's route.
app.put('/api/settings/:key', (req, res) => {
  const { key } = req.params
  const value = req.body.value
  if (key === 'eurusd_manual') {
    if (!blank(value) && !(Number(value) > 0)) return res.status(400).json({ error: 'rate must be a positive number, or empty for live' })
    setSetting(key, blank(value) ? null : Number(value))
  } else if (/^route:.{1,80}$/.test(key)) {
    setSetting(key, blank(value) ? null : String(value))
  } else {
    return res.status(400).json({ error: 'Unknown setting' })
  }
  res.json({ ok: true })
})

// Daily snapshot (one row per Riyadh calendar day) of gross assets — cash + savings + live investments,
// the headline — with debts and net worth in the breakdown. History before 27 Nov 2026 was rebuilt from
// the ledgers and bank statements (`backfilled` in the breakdown, the stale originals kept under `old`).
// ponytail: recorded hourly from start(), no cron —
// the last write of each Riyadh day wins, and days the process is down get no row. Skipped if any
// holding has no live price: a gap beats a snapshot valued at cost.
async function recordSnapshot() {
  const s = await computeSummary()
  const missing = [...new Set(s.holdings.filter(h => h.priceMissing).map(h => h.ticker))]
  if (missing.length) {
    console.warn('snapshot skipped — no live price for', missing.join(', '))
    return
  }
  const breakdown = JSON.stringify({
    cash: s.cashTotal, savings: s.savingsTotal, investments: s.investmentTotal, installments: s.installmentsTotal,
    debts: s.debts.total, afterPending: s.afterPending, net: s.netWorth
  })
  run(`INSERT INTO snapshots (date, total, breakdown) VALUES (?, ?, ?)
       ON CONFLICT(date) DO UPDATE SET total=excluded.total, breakdown=excluded.breakdown`,
      [riyadhToday(), s.gross, breakdown])
}

// ── Pairing (server/devices.js; links made with server/pair.js inside the container) ──

const inside = (req, res, next) => (isDirect(req) ? next() : res.status(404).end())
app.post('/internal/pair', inside, (req, res) => {
  const hours = Math.min(Math.max(Number(req.body.hours) || 1, 0.1), 72)
  res.json({ path: `/pair/${createCode(req.body.name, hours)}`, hours })
})
app.get('/internal/devices', inside, (req, res) => res.json(listDevices()))
app.delete('/internal/devices/:id', inside, (req, res) => { removeDevice(req.params.id); res.json({ ok: true }) })

const esc = s => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const pairPage = body => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Pair browser</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;padding:16px;background:#0a0a0f;color:#e2e8f0;font:16px/1.5 system-ui,sans-serif}main{max-width:22rem;text-align:center}button{font:inherit;font-weight:600;background:#6366f1;color:#fff;border:0;border-radius:12px;padding:.75rem 1.5rem;margin-top:.5rem;cursor:pointer}</style></head><body><main>${body}</main></body></html>`
const usedUp = '<p>This pairing link has expired or was already used.</p>'
// A page with a button rather than pairing on GET, so a link preview can't use the code up.
app.get('/pair/:code', (req, res) => {
  const c = peekCode(req.params.code)
  res.set('Cache-Control', 'no-store').status(c ? 200 : 410).type('html').send(pairPage(c
    ? `<p>Pair this browser as <b>${esc(c.name)}</b>? It will show your real numbers from now on.</p><form method="post"><button>Pair this browser</button></form>`
    : usedUp))
})
app.post('/pair/:code', (req, res) => {
  const t = consumeCode(req.params.code)
  if (!t) return res.set('Cache-Control', 'no-store').status(410).type('html').send(pairPage(usedUp))
  setDeviceCookie(res, t)
  res.redirect(303, '/')
})

// ── AI handoff (server/handoff.js) ──

app.get('/api/handoff/export', (req, res) => {
  const today = riyadhToday()
  res.attachment(`networth-for-ai-${today}.md`).type('text/markdown').send(exportMarkdown(today))
})

// Dry run: every change with its before/after or its error; nothing is kept.
app.post('/api/handoff/preview', (req, res) => {
  const bad = checkEnvelope(req.body)
  if (bad) return res.status(400).json({ error: bad })
  res.json({ results: applyHandoff(req.body) })
})

app.post('/api/handoff/apply', noDemo, (req, res) => {
  const bad = checkEnvelope(req.body)
  if (bad) return res.status(400).json({ error: bad })
  const backup = backupCopy(`pre-handoff-${new Date().toISOString().replace(/[:.]/g, '-')}.db`)
  try {
    const results = applyHandoff(req.body, { commit: true, afterLots: ids => ids.forEach(recomputeHolding) })
    const changed = results.filter(r => r.action !== 'same').length
    setSetting('handoff:last', `as of ${req.body.as_of || 'an unknown date'}, applied ${riyadhToday()} (${changed} changes)`)
    recordSnapshot().catch(e => console.error('snapshot failed:', e))
    res.json({ results, backup })
  } catch (e) {
    res.status(400).json({ error: e.message, backup })
  }
})

// ── Serve frontend in production ──

if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, '..', 'dist')))
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'dist', 'index.html'))
  })
}

// Derive an account label from a seed CSV filename.
function accountFromFilename(f) {
  const n = f.toLowerCase()
  if (n.includes('cash') || n.includes('physical')) return 'Cash'
  if (n.includes('bank') || n.includes('snb')) return 'Bank'
  return f.replace(/\.csv$/i, '')
}

// On a brand-new database, import any CSVs bundled in seed/ as transaction history.
function seedTransactions() {
  const existing = get('SELECT COUNT(*) AS c FROM transactions')
  if (existing.c > 0) return
  const seedDir = path.join(__dirname, '..', 'seed')
  if (!fs.existsSync(seedDir)) return
  const files = fs.readdirSync(seedDir).filter(f => f.toLowerCase().endsWith('.csv'))
  let total = 0
  for (const f of files) {
    const account = accountFromFilename(f)
    const { txns, invalid } = csvToTransactions(parseCSV(fs.readFileSync(path.join(seedDir, f), 'utf-8')))
    if (invalid) console.warn(`${f}: skipped ${invalid} row(s) with a missing or unrecognised date`)
    for (const t of txns) {
      run('INSERT INTO transactions (date, category, description, amount, type, account) VALUES (?, ?, ?, ?, ?, ?)',
        [t.date, t.category, t.description, t.amount, t.type, account])
    }
    total += txns.length
  }
  if (total > 0) console.log(`Seeded ${total} transactions from ${files.length} CSV(s)`)
}

async function start() {
  await initDb()
  seedTransactions()
  demoDb = createMemoryDb(fillDemo)
  setInterval(() => { demoDb = createMemoryDb(fillDemo) }, 86_400_000) // guests' edits don't pile up; new numbers daily
  app.listen(PORT, process.env.HOST || '0.0.0.0', () => {
    console.log(`Net Worth Tracker running on http://localhost:${PORT}`)
  })
  const snap = () => recordSnapshot().catch(e => console.error('snapshot failed:', e))
  snap()
  setInterval(snap, 3_600_000)
}

start().catch(console.error)
