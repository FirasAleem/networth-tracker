// Pure valuation math for cash accounts and installment plans — no DB access.
// Dates are 'YYYY-MM-DD' strings; sql.js hands back null for NULL columns.

const DAY = 86_400_000

// null / undefined / '' → null, otherwise a number.
const num = v => (v == null || v === '' ? null : Number(v))

// Whole days from date a to date b. Both parse as UTC midnight, so DST can't skew it.
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY)

export function riyadhToday() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' })
}

// Same day-of-month n months later, clamped to that month's last day (Jan 31 + 1 → Feb 28).
export function addMonths(date, n) {
  const [y, m, d] = date.split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m + n, 0)).getUTCDate() // day 0 of the next month
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, lastDay))).toISOString().slice(0, 10)
}

// What a cash_accounts row is worth today, in the account's own currency. Only
// `effective` feeds net worth; the profit fields are for display. Savings: the
// balance counts and profit shows up once you update it. Deposits: principal
// until maturity, then principal + profit. A profit-only ("not my money")
// savings/deposit counts just its expected profit and never the principal: a
// deposit's full profit from day one, a savings account's yearly profit.
export function accountValue(c, today) {
  const pending = Math.abs(c.pending || 0)
  const base = c.amount - pending
  const rate = num(c.profit_rate)
  const typed = num(c.expected_profit)
  const none = { effective: base, expectedProfit: null, monthlyProfit: null, matured: false, daysLeft: null }

  if (c.type === 'savings') {
    // Typed amount is per month; expectedProfit is the yearly figure.
    const monthlyProfit = typed ?? (rate == null ? null : c.amount * rate / 100 / 12)
    const expectedProfit = monthlyProfit == null ? null : monthlyProfit * 12
    return { ...none, monthlyProfit, expectedProfit, effective: c.profit_only ? (expectedProfit || 0) - pending : base }
  }

  if (c.type === 'deposit') {
    const { start_date: start, maturity_date: end } = c
    // ponytail: dates aren't cross-checked, so a maturity before the start gives a negative profit.
    const expectedProfit = typed ?? (rate != null && start && end ? c.amount * rate / 100 * days(start, end) / 365 : null)
    const matured = !!end && today >= end
    return {
      ...none,
      expectedProfit,
      matured,
      daysLeft: end ? Math.max(0, days(today, end)) : null,
      effective: c.profit_only ? (expectedProfit || 0) - pending : base + (matured ? expectedProfit || 0 : 0)
    }
  }

  return none
}

// A credit-card installment plan; `paid` payments are ticked off in order. Equal split (monthly_pct
// null): `total` in `count` equal payments. Balloon plan (the SNB Smart Payment Plan): monthly_pct% of
// `total` for `count` months, then the rest as one balloon payment the month after, so it has
// count + 1 payments and the balloon is the last one.
export function installmentState(p) {
  const pct = num(p.monthly_pct)
  const perInstallment = pct == null ? p.total / p.count : p.total * pct / 100
  const balloon = pct == null ? null : p.total - perInstallment * p.count
  const payments = p.count + (pct == null ? 0 : 1)
  const paidOff = p.paid >= payments
  // Not paid off means only regular payments are ticked, so a balloon plan owes total − paid × each.
  const remaining = paidOff ? 0 // exactly 0, no float dust
    : pct == null ? perInstallment * (p.count - p.paid)
    : p.total - perInstallment * p.paid
  return {
    perInstallment,
    balloon,
    payments,
    remaining,
    paidOff,
    nextDue: !paidOff && p.first_due ? addMonths(p.first_due, p.paid) : null, // the balloon: a month after the last regular one
    nextAmount: paidOff ? null : p.paid < p.count ? perInstallment : balloon
  }
}

const total = (xs, f) => xs.reduce((s, x) => s + f(x), 0)

// Money owed to people, per creditor. A creditor whose rows carry routes (e.g. settle a carried-over
// balance in EUR, or in its original USD) has one total per route; `chosen` picks one (default the
// first). Rows without a route apply to every route. `sar`: SAR per unit of each currency.
export function debtSummary(rows, chosen, sar) {
  const by = new Map()
  for (const r of rows) by.set(r.creditor, [...(by.get(r.creditor) || []), r])
  const creditors = [...by].map(([creditor, rs]) => {
    const names = [...new Set(rs.map(r => r.route).filter(Boolean))]
    const routes = (names.length ? names : [null]).map(route => {
      const applies = rs.filter(r => !r.route || r.route === route)
      const native = {}
      for (const r of applies) native[r.currency] = (native[r.currency] || 0) + r.amount
      return { route, native, sar: total(applies, r => r.amount * (sar[r.currency] ?? 1)) }
    })
    const pick = routes.find(r => r.route === chosen[creditor]) || routes[0]
    return { creditor, rows: rs, routes, route: pick.route, sar: pick.sar, breakEven: breakEven(routes) }
  })
  return { creditors, total: total(creditors, c => c.sar) }
}

// The EUR/USD rate at which two routes cost the same. USD is pegged, so SAR = peg × (USD + EUR × r)
// and the routes cross where r = ΔUSD / −ΔEUR. ponytail: only USD/EUR differences are solved for; a
// route that differs in another currency gets no break-even.
export function breakEven(routes) {
  if (routes.length !== 2) return null
  const [a, b] = routes.map(r => r.native)
  const others = new Set([...Object.keys(a), ...Object.keys(b)].filter(c => c !== 'USD' && c !== 'EUR'))
  if ([...others].some(c => Math.abs((a[c] || 0) - (b[c] || 0)) > 0.005)) return null
  const de = (a.EUR || 0) - (b.EUR || 0)
  return Math.abs(de) < 0.005 ? null : ((b.USD || 0) - (a.USD || 0)) / de
}

const plusDays = (date, n) => new Date(Date.parse(date) + n * DAY).toISOString().slice(0, 10)

// Upcoming dividends, as forecast events. Each ex-date of the last year repeats a year on, at the
// latest amount per share, paid `lagDays` after the ex-date. A dividend whose ex-date has passed but
// whose payment hasn't arrived is confirmed (Yahoo lists it once it goes ex). Quantity includes
// `dividend_extra` shares. `history`: {ticker: [{date: ex-date, amount: per share}]}.
// ponytail: payments under `minSar` are dropped (monthly ETF pennies would clutter the forecast).
export function projectDividends({ today, holdings, history, months = 12, lagDays = 10, minSar = 10 }) {
  const end = addMonths(today, months)
  const out = []
  for (const h of holdings) {
    const divs = (history[h.ticker] || []).filter(d => d.amount > 0).sort((a, b) => a.date.localeCompare(b.date))
    if (!divs.length) continue
    const perShare = (h.quantity + (h.dividend_extra || 0)) * (h.currency === 'USD' ? 3.75 : 1)
    const taken = []
    const add = (date, amount, status) => {
      taken.push(date)
      const v = amount * perShare
      if (v >= minSar) out.push({ date, label: `${h.name || h.ticker} dividend`, kind: 'dividend', status, cash: v, savings: 0, net: v })
    }
    for (const d of divs) {
      const pay = plusDays(d.date, lagDays)
      if (d.date <= today && pay >= today) add(pay, d.amount, 'confirmed')
    }
    // Two payouts are the same one when they are closer than half the usual gap (monthly payers), at most 45 days
    const gaps = divs.slice(1).map((d, i) => Date.parse(d.date) - Date.parse(divs[i].date)).sort((a, b) => a - b)
    const same = Math.min(45 * DAY, (gaps[gaps.length >> 1] ?? Infinity) / 2)
    const latest = divs.at(-1).amount
    for (const d of divs.filter(d => d.date > plusDays(today, -365) && d.date <= today)) {
      for (let k = 1; k <= Math.ceil(months / 12) + 1; k++) {
        const pay = plusDays(addMonths(d.date, 12 * k), lagDays)
        if (pay <= today || pay > end || taken.some(x => Math.abs(Date.parse(x) - Date.parse(pay)) < same)) continue
        add(pay, latest, 'expected')
      }
    }
  }
  return out
}

// How many payments each plan will have made once the confirmed pending items linked to it go through.
export function paidAfterPending(plans, pending) {
  const extra = {}
  for (const p of pending) {
    if (p.status === 'confirmed' && p.installment_id) extra[p.installment_id] = (extra[p.installment_id] || 0) + 1
  }
  return plans.map(p => ({ ...p, paid: Math.min(installmentState(p).payments, p.paid + (extra[p.id] || 0)) }))
}

// Dated movements over the next `months`, as deltas to cash (current accounts), savings and net worth.
// Net worth already includes confirmed pending items and card balances, so those (and paying a billed
// statement) only move cash. Unbilled installments aren't counted as debt, so each payment lowers cash
// and net worth alike. Expected items (savings profit,
// unconfirmed receipts, deposit maturities) are new money and move both. Undated pending items and
// past-due installments are treated as due today.
export function forecastEvents({ today, pending, plans, accounts, cards = [], months = 12 }) {
  const end = addMonths(today, months)
  const events = []
  const push = (date, e) => { if (date <= end) events.push({ cash: 0, savings: 0, net: 0, ...e, date: date < today ? today : date }) }

  // Undated items stay out of the timeline (the caller lists them); card refunds are never bank cash.
  for (const p of pending) {
    if (p.status === 'done' || !p.date || (p.kind || 'cash') !== 'cash') continue
    const confirmed = p.status === 'confirmed'
    push(p.date, { label: p.label, kind: 'pending', status: p.status, cash: p.amount, net: confirmed ? 0 : p.amount, id: p.id })
  }

  // A billed card statement is paid from the bank on its due date.
  for (const c of cards) {
    if (c.statement_due > 0 && c.statement_due_date) {
      push(c.statement_due_date, { label: `${c.name} statement`, kind: 'card', status: 'scheduled', cash: -c.statement_due, net: 0 })
    }
  }

  for (const p of paidAfterPending(plans, pending)) {
    if (!p.first_due) continue
    const s = installmentState(p)
    for (let k = p.paid; k < s.payments; k++) {
      const amount = k < p.count ? s.perInstallment : s.balloon
      const label = k < p.count ? `${p.name} installment ${k + 1} of ${p.count}` : `${p.name} balloon`
      push(addMonths(p.first_due, k), { label, kind: 'installment', status: 'scheduled', cash: -amount, net: -amount })
    }
  }

  for (const a of accounts) {
    if (a.include === 0) continue // unverified balance
    const rate = a.currency === 'USD' ? 3.75 : 1
    // A profit-only account's yearly profit already counts in full, so it adds nothing as it pays out.
    // With a rate, each month earns rate × days / 360 on the balance so far (it compounds); a typed
    // monthly amount is used as is. Rewards (e.g. loyalty points) come on top.
    // ponytail: paid on the 1st and a 360-day year (Saudi banks' usual basis); add per-account fields if one differs.
    if (a.type === 'savings' && !a.profit_only) {
      const r = num(a.profit_rate)
      const isDaily = a.payout === 'daily'
      let balance = a.amount
      for (let d = addMonths(today.slice(0, 8) + '01', 1); d <= end; d = addMonths(d, 1)) {
        const nDays = days(addMonths(d, -1), d)
        const p = r != null && num(a.expected_profit) == null
          ? (isDaily ? balance * (Math.pow(1 + r / 100 / 365, nDays) - 1) : balance * r / 100 * nDays / 360)
          : a.monthlyProfit || 0
        balance += p
        if (p > 0) push(d, { label: `${a.name} profit`, kind: 'profit', status: 'expected', savings: p * rate, net: p * rate })
        if (a.reward_monthly > 0) push(d, { label: `${a.name} rewards`, kind: 'profit', status: 'expected', savings: a.reward_monthly * rate, net: a.reward_monthly * rate })
      }
    }
    if (a.type === 'deposit' && !a.profit_only && !a.matured && a.maturity_date && a.expectedProfit > 0) {
      const v = a.expectedProfit * rate
      push(a.maturity_date, { label: `${a.name} matures`, kind: 'profit', status: 'expected', savings: v, net: v })
    }
  }
  return events.sort((a, b) => a.date.localeCompare(b.date))
}
