import express from 'express'
import compression from 'compression'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { initDb, all, get, run, useDb, createMemoryDb, getSetting, setSetting, backupCopy } from './db.js'
import { exportMarkdown, fullExport, fullMarkdown, checkEnvelope, applyHandoff } from './handoff.js'
import { parseCSV, parseDate, csvToTransactions, splitNew } from './csv.js'
import { riyadhToday, accountValue, installmentState, debtSummary, forecastEvents, projectDividends } from './calc.js'
import { computeTrips } from './trips.js'
import { categoryView, readTripCategoryReview } from './tripCategoryReview.js'
import { readTripHistory, withTripHistory } from './tripHistory.js'
import { readTripReview } from './tripReview.js'
import { readTripMetadata } from './tripMetadata.js'
import { fillDemo } from './demo-data.js'
import { createAccess, clientIp, isDirect, ownerByHeader } from './access.js'
import { COOKIE, COOKIE_DAYS, deviceFor, cookieToken } from './devices.js'
import { holdingsRouter } from './routes/holdings.js'
import { transactionsRouter } from './routes/transactions.js'
import { adminRouter } from './routes/admin.js'
import { syncDadClearing, getDadClearingSyncState, syncCards, getCardsSyncState, syncRefunds, settleRefundAtSource } from './dbsync.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app = express()
const PORT = process.env.PORT || 2307

// Your paired browsers (devices.js) and your own tailnet devices get everything. Anything else the
// proxy lets in (other devices on the LAN, friends on the shared tailnet) is a guest: the demo data
// below, editable (it resets daily; nothing touches your data). The internet is refused (access.js).
// Requests from inside the container are you.
const access = createAccess()
const setDeviceCookie = (res, t) => res.cookie(COOKIE, t, { httpOnly: true, secure: true, sameSite: 'lax', maxAge: COOKIE_DAYS * 86_400_000 })
app.use(async (req, res, next) => {
  let role = isDirect(req) || ownerByHeader(req) ? 'owner' : await access(clientIp(req))
  if (!role) return res.status(403).type('text').send('Not available from this device.')
  const t = cookieToken(req)
  if (t && deviceFor(t)) {
    role = 'owner'
    if (req.method === 'GET' && !req.path.startsWith('/api')) setDeviceCookie(res, t) // slide the expiry on page loads
  }
  req.guest = role === 'guest' // its /api requests run on the demo database (below); uploads and handoff apply are refused
  next()
})

app.get('/api/health', (req, res) => res.json({ ok: true }))
app.use(compression())
app.use(express.json({ limit: '5mb' })) // handoff files can be large

const USD_TO_SAR = 3.75

// Demo mode (cookie nw_demo=1): every /api request runs against an in-memory sample database, so
// none of the real figures leave the server and nothing a demo viewer does is saved.
let demoDb = null
const isDemo = req => req.guest || /(?:^|;\s*)nw_demo=1(?:;|$)/.test(req.headers.cookie || '')
app.use('/api', (req, res, next) => (demoDb && isDemo(req) ? useDb(demoDb, next) : next()))
// Multer finishes in a stream callback that can lose the demo binding, so uploads are refused in demo.
const noDemo = (req, res, next) => (isDemo(req) ? res.status(403).json({ error: 'Not available in demo mode' }) : next())

app.use(holdingsRouter())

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
  run('UPDATE pending_items SET installment_id = NULL WHERE installment_id = ?', [req.params.id])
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

const YF_TIMEOUT = 8000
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
  const res = await fetch(url, { headers: YF_HEADERS, signal: AbortSignal.timeout(YF_TIMEOUT) })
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

// `quick` takes the last quote however old it is, and only fetches a ticker that has none.
async function fetchPrices(tickers, { quick = false } = {}) {
  const now = Date.now()
  const stale = tickers.filter(t => {
    const c = priceCache[t]
    return !c || (!quick && now - c.ts > ttlFor(t))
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
    const r = await fetch(url, { headers: YF_HEADERS, signal: AbortSignal.timeout(YF_TIMEOUT) })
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
    const r = await fetch(url, { headers: YF_HEADERS, signal: AbortSignal.timeout(YF_TIMEOUT) })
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

app.use(transactionsRouter({ noDemo }))

// ── FX ──

// SAR per unit of each currency. USD is pegged; EUR follows EUR/USD: a manual override if set, else the
// live quote, else the reference rate stored with the trip data. Trips always use the reference rates
// (`fx_ref`): a past expense is never revalued at today's rate.
async function currentFx(opts) {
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
    const q = (await fetchPrices(['EURUSD=X'], opts))['EURUSD=X']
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

function tripData(categoryReview = null) {
  const fx = { SAR: 1, USD: USD_TO_SAR, ...getSetting('fx_ref', {}) }
  const trips = all('SELECT * FROM trips ORDER BY sort, start_date')
  const items = categoryView(all('SELECT * FROM trip_items ORDER BY COALESCE(date, posted_date), id'),categoryReview)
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

async function computeSummary(opts) {
  const holdings = all('SELECT h.*, (SELECT COUNT(*) FROM lots l WHERE l.holding_id = h.id) AS lot_count FROM holdings h')
  const cash = all('SELECT * FROM cash_accounts')
  const plans = all('SELECT * FROM installments')
  const pending = all("SELECT * FROM pending_items ORDER BY status = 'done', COALESCE(date, '0000'), id")

  const tickers = [...new Set(holdings.map(h => h.ticker))]
  const [prices, fx] = await Promise.all([tickers.length > 0 ? fetchPrices(tickers, opts) : {}, currentFx(opts)])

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
  // Plans are only taken back out of a card whose used amount is known, or they would add money.
  const planRemaining = cards.reduce((s, c) => s + (c.used == null ? 0 : c.planRemaining), 0)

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

// Waits for the live feeds and prices, which can take several seconds. `?quick=1` answers at once with the
// last figures held here; the page shows those, then asks again without it.
app.get('/api/summary', async (req, res) => {
  const demo = isDemo(req)
  const quick = req.query.quick === '1'
  if (!demo && !quick) await Promise.all([syncDadClearing(), syncCards(), syncRefunds()])
  res.json({
    ...(await computeSummary({ quick })),
    dadClearingSync: demo ? null : getDadClearingSyncState(),
    cardsSync: demo ? null : getCardsSyncState(),
    guest: !!req.guest,
  })
})

app.post('/api/sync/dad-clearing', noDemo, async (req, res) => {
  // The refunds come from the list that the clearing's refresh renews, so they wait for it.
  const [sync] = await Promise.all([syncDadClearing({ force: true, refresh: true }), syncCards({ force: true })])
  await syncRefunds({ force: true })
  res.json({ ok: Boolean(sync?.synced), sync, summary: await computeSummary() })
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
  const demo = isDemo(req)
  const ledger = {
    ...tripData(readTripCategoryReview(process.env.DB_PATH, demo)),
    review: readTripReview(process.env.DB_PATH, demo),
    rowMetadata: readTripMetadata(process.env.DB_PATH, demo)
  }
  res.set('Cache-Control', 'private, no-store').json(withTripHistory(ledger, readTripHistory(process.env.DB_PATH, demo)))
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
  // A sum that follows another app (source_ref) may have come down to nothing
  if (!Number.isFinite(amount) || (amount === 0 && !b.source_ref)) return { error: 'amount must be a non-zero number (+ in, − out)' }
  if (!PENDING_STATUS.includes(status)) return { error: `status must be one of: ${PENDING_STATUS.join(', ')}` }
  if (badDate(b.date)) return { error: 'date must be a date (YYYY-MM-DD) or empty' }
  if (badDate(b.since_date)) return { error: 'since_date must be a date (YYYY-MM-DD) or empty' }
  const agreed = b.agreed === false || Number(b.agreed ?? 1) === 0 ? 0 : 1
  if (!agreed && status === 'confirmed') return { error: 'A sum that is not agreed yet is expected, not confirmed' }
  const kind = b.kind || 'cash'
  if (!['cash', 'card_credit'].includes(kind)) return { error: 'kind must be cash or card_credit' }
  const card = kind === 'card_credit' ? Number(b.card_id) : null
  if (kind === 'card_credit' && (amount < 0 || !get('SELECT id FROM cards WHERE id = ?', [card]))) {
    return { error: 'A card refund needs a positive amount and the card it goes to' }
  }
  const plan = blank(b.installment_id) || kind !== 'cash' ? null : Number(b.installment_id)
  if (plan !== null && !get('SELECT id FROM installments WHERE id = ?', [plan])) return { error: 'No such installment plan' }
  return { params: [label, amount, parseDate(b.date), status, plan, blank(b.note) ? null : String(b.note).trim(), kind, card,
    blank(b.person) ? null : String(b.person).trim(), parseDate(b.since_date), agreed] }
}

app.post('/api/pending', (req, res) => {
  const { error, params } = pendingParams(req.body)
  if (error) return res.status(400).json({ error })
  const r = run('INSERT INTO pending_items (label, amount, date, status, installment_id, note, kind, card_id, person, since_date, agreed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', params)
  res.json(get('SELECT * FROM pending_items WHERE id = ?', [r.lastInsertRowid]))
})

// Marking a linked card payment done also ticks that plan's installment (and un-marking it unticks).
// The account balance itself is never touched: update it from the bank as usual.
app.put('/api/pending/:id', async (req, res) => {
  const prev = get('SELECT * FROM pending_items WHERE id = ?', [req.params.id])
  if (!prev) return res.status(404).json({ error: 'No such item' })
  // Who owes it, since when and whether it is agreed stay as they are unless sent
  const { error, params } = pendingParams({ person: prev.person, since_date: prev.since_date, agreed: prev.agreed, ...req.body, source_ref: prev.source_ref })
  if (error) return res.status(400).json({ error })
  // A refund that follows the review app's list is closed there first, so the two never disagree
  if (!isDemo(req) && params[3] === 'done' && prev.status !== 'done') {
    const failed = await settleRefundAtSource(prev, 'arrived')
    if (failed) return res.status(502).json({ error: `The review app did not take it: ${failed}` })
  }
  run('UPDATE pending_items SET label=?, amount=?, date=?, status=?, installment_id=?, note=?, kind=?, card_id=?, person=?, since_date=?, agreed=? WHERE id=?', [...params, req.params.id])
  const [, , , status, planId] = params
  const plan = planId && get('SELECT * FROM installments WHERE id = ?', [planId])
  if (plan && (prev.status === 'done') !== (status === 'done')) {
    const paid = Math.max(0, Math.min(installmentState(plan).payments, plan.paid + (status === 'done' ? 1 : -1)))
    run('UPDATE installments SET paid = ? WHERE id = ?', [paid, plan.id])
  }
  res.json(get('SELECT * FROM pending_items WHERE id = ?', [req.params.id]))
})

app.delete('/api/pending/:id', async (req, res) => {
  const prev = get('SELECT * FROM pending_items WHERE id = ?', [req.params.id])
  if (prev && !isDemo(req) && prev.status !== 'done') { // dropped in the review app too, or it would come back
    const failed = await settleRefundAtSource(prev, 'remove')
    if (failed) return res.status(502).json({ error: `The review app did not take it: ${failed}` })
  }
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

app.use(adminRouter({ noDemo, setDeviceCookie, recordSnapshot }))

// ── Serve frontend in production ──

if (process.env.NODE_ENV === 'production') {
  // Built files carry a hash in their name, so a browser can keep them for good.
  app.use('/assets', express.static(path.join(__dirname, '..', 'dist', 'assets'), { immutable: true, maxAge: '1y' }), (req, res) => res.sendStatus(404))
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
