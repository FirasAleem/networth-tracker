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

// How many payments each plan will have made once the confirmed pending items linked to it go through.
export function paidAfterPending(plans, pending) {
  const extra = {}
  for (const p of pending) {
    if (p.status === 'confirmed' && p.installment_id) extra[p.installment_id] = (extra[p.installment_id] || 0) + 1
  }
  return plans.map(p => ({ ...p, paid: Math.min(installmentState(p).payments, p.paid + (extra[p.id] || 0)) }))
}

// Dated movements over the next `months`, as deltas to cash (current accounts), savings and net worth.
// Net worth already includes confirmed pending items and every installment owed, so those only move
// cash; an installment payment lowers cash and the debt together. Expected items (savings profit,
// unconfirmed receipts, deposit maturities) are new money and move net worth too. Undated pending
// items are treated as due today; past-due installments as due today.
export function forecastEvents({ today, pending, plans, accounts, months = 12 }) {
  const end = addMonths(today, months)
  const events = []
  const push = (date, e) => { if (date <= end) events.push({ cash: 0, savings: 0, net: 0, ...e, date: date < today ? today : date }) }

  for (const p of pending) {
    if (p.status === 'done') continue
    const confirmed = p.status === 'confirmed'
    push(p.date || today, { label: p.label, kind: 'pending', status: p.status, cash: p.amount, net: confirmed ? 0 : p.amount, id: p.id })
  }

  for (const p of paidAfterPending(plans, pending)) {
    if (!p.first_due) continue
    const s = installmentState(p)
    for (let k = p.paid; k < s.payments; k++) {
      const amount = k < p.count ? s.perInstallment : s.balloon
      const label = k < p.count ? `${p.name} — installment ${k + 1}/${p.count}` : `${p.name} — balloon`
      push(addMonths(p.first_due, k), { label, kind: 'installment', status: 'scheduled', cash: -amount })
    }
  }

  for (const a of accounts) {
    if (a.include === 0) continue // unverified balance
    const rate = a.currency === 'USD' ? 3.75 : 1
    // A profit-only account's yearly profit already counts in full, so it adds nothing as it pays out.
    if (a.type === 'savings' && !a.profit_only && a.monthlyProfit > 0 && a.payout !== 'daily') {
      // ponytail: monthly profit assumed paid on the 1st; add a payout day to the account if it isn't.
      for (let d = addMonths(today.slice(0, 8) + '01', 1); d <= end; d = addMonths(d, 1)) {
        const v = a.monthlyProfit * rate
        push(d, { label: `${a.name} — profit`, kind: 'profit', status: 'expected', savings: v, net: v })
      }
    }
    if (a.type === 'deposit' && !a.profit_only && !a.matured && a.maturity_date && a.expectedProfit > 0) {
      const v = a.expectedProfit * rate
      push(a.maturity_date, { label: `${a.name} — matures`, kind: 'profit', status: 'expected', savings: v, net: v })
    }
  }
  return events.sort((a, b) => a.date.localeCompare(b.date))
}
