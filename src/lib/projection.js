// Pure full-portfolio future projection math (Bank + Physical + Savings + Investments − Debts & Installments).
// Works identically in the browser (React) and under Node (`node --test`).

const DAY = 86_400_000
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY)

export function addMonthsIso(date, n) {
  const [y, m, d] = date.split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m + n, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, lastDay))).toISOString().slice(0, 10)
}

/**
 * Compute a full multi-bucket net worth projection over `months` months.
 *
 * Supports interactive client-side exploration:
 * - `accountOverrides`: { [accountName]: { enabled?: boolean, balance?: number|null, rate?: number|null } }
 *   lets the user toggle accounts like Vision Bank on/off or test moving balances/rates.
 * - `autoSweep`: when true (default), bank checking shortfalls automatically sweep from savings
 *   (matching real life when card bills hit SNB), keeping Bucket Shift intuitive while still
 *   reporting total swept amount in `alerts.topUpNeeded`.
 */
export function buildFutureProjection({
  forecast,
  summary,
  today,
  months = 12,
  investAnnualPct = 0,
  monthlyContribution = 0,
  includeExpected = true,
  includeProfit = true,
  includeDividends = true,
  settleDebts = false,
  autoSweep = true,
  accountOverrides = {},
}) {
  if (!forecast || !summary) return null

  const startDate = today || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' })
  const endDate = addMonthsIso(startDate, months)
  const usdToSar = Number(summary.usdToSar || 3.75)

  const start = {
    date: startDate,
    cash: Number(forecast.start?.cash || 0),
    physical: Number(forecast.start?.physical || 0),
    savings: Number(forecast.start?.savings || 0),
    investments: Number(forecast.start?.investments || 0),
    gross: Number(forecast.start?.gross || 0),
    net: Number(forecast.start?.net || 0),
    liquid: Number(forecast.start?.cash || 0) + Number(forecast.start?.savings || 0),
  }

  const debtsTotal = Number(summary.debts?.total || 0)
  const savingsAccountsByName = new Map()
  for (const a of summary.cash || []) {
    if (a.type === 'savings' || a.type === 'deposit') savingsAccountsByName.set(a.name, a)
  }

  // Names whose profit/reward events are overridden (either disabled or recomputed with custom balance/rate)
  const overriddenNames = new Set()
  for (const [name, ov] of Object.entries(accountOverrides || {})) {
    if (!ov) continue
    if (ov.enabled === false || ov.balance != null || ov.rate != null) {
      overriddenNames.add(name)
    }
  }

  const baseEvents = (forecast.events || [])
    .filter(e => {
      if (e.date > endDate) return false
      if (!includeExpected && e.kind === 'pending' && e.status === 'expected') return false
      if (!includeProfit && e.kind === 'profit') return false
      if (!includeDividends && e.kind === 'dividend') return false
      if (e.kind === 'profit') {
        const baseName = e.label.replace(/ (profit|rewards|matures)$/i, '')
        if (overriddenNames.has(baseName)) return false
      }
      return true
    })
    .map(e => ({
      ...e,
      cash: Number(e.cash || 0),
      savings: Number(e.savings || 0),
      investments: 0,
      net: Number(e.net || 0),
    }))

  const synthetic = []

  // Recompute profit/reward events for any enabled account with a custom balance/rate override
  if (includeProfit) {
    const firstNextMonth = addMonthsIso(startDate.slice(0, 8) + '01', 1)
    for (const name of overriddenNames) {
      const ov = accountOverrides[name]
      if (!ov || ov.enabled === false) continue
      const a = savingsAccountsByName.get(name)
      if (!a || a.include === 0 || a.profit_only) continue
      const fx = a.currency === 'USD' ? usdToSar : 1
      const effRate = ov.rate != null ? Number(ov.rate) : (a.profit_rate != null ? Number(a.profit_rate) : null)
      let bal = ov.balance != null ? Number(ov.balance) / fx : Number(a.amount || 0)
      const isDaily = a.payout === 'daily'
      if (a.type === 'savings') {
        for (let d = firstNextMonth; d <= endDate; d = addMonthsIso(d, 1)) {
          const nDays = daysBetween(addMonthsIso(d, -1), d)
          const p = effRate != null
            ? (isDaily ? bal * (Math.pow(1 + effRate / 100 / 365, nDays) - 1) : bal * effRate / 100 * nDays / 360)
            : (a.monthlyProfit || 0)
          bal += p
          if (p > 0) {
            synthetic.push({
              date: d, label: `${a.name} profit`, kind: 'profit', status: 'modeled',
              cash: 0, savings: p * fx, investments: 0, net: p * fx,
            })
          }
          if (a.reward_monthly > 0 && bal > 0) {
            synthetic.push({
              date: d, label: `${a.name} rewards`, kind: 'profit', status: 'modeled',
              cash: 0, savings: a.reward_monthly * fx, investments: 0, net: a.reward_monthly * fx,
            })
          }
        }
      }
    }
  }

  if (settleDebts && debtsTotal > 0.004) {
    synthetic.push({
      date: startDate,
      label: 'Settle friend debts',
      kind: 'debt',
      status: 'modeled',
      cash: -debtsTotal,
      savings: 0,
      investments: 0,
      net: 0,
    })
  }

  const monthlyRate = investAnnualPct !== 0 ? Math.pow(1 + investAnnualPct / 100, 1 / 12) - 1 : 0
  let invTracker = start.investments
  const firstNextMonth = addMonthsIso(startDate.slice(0, 8) + '01', 1)
  for (let d = firstNextMonth; d <= endDate; d = addMonthsIso(d, 1)) {
    if (monthlyRate !== 0 && invTracker > 0) {
      const gain = invTracker * monthlyRate
      invTracker += gain
      synthetic.push({
        date: d,
        label: `Investment growth (${String(investAnnualPct).replace('-', '−')}% a year)`,
        kind: 'growth',
        status: 'modeled',
        cash: 0,
        savings: 0,
        investments: gain,
        net: gain,
      })
    }
    if (monthlyContribution !== 0) {
      synthetic.push({
        date: d,
        label: monthlyContribution > 0 ? 'Monthly net savings' : 'Monthly cash outflow',
        kind: 'contribution',
        status: 'modeled',
        cash: monthlyContribution,
        savings: 0,
        investments: 0,
        net: monthlyContribution,
      })
    }
  }

  const combined = [...baseEvents, ...synthetic].sort((a, b) => a.date.localeCompare(b.date))

  // Track both raw bank (to report exact sweep/top-up needed) AND auto-swept bank/savings
  let rawCash = start.cash
  let cash = start.cash
  let savings = start.savings
  let investments = start.investments
  let net = start.net
  const physical = start.physical
  let totalSwept = 0
  let firstBankLow = null
  let firstShort = null

  const totals = {
    savingsProfit: 0,
    dividends: 0,
    investmentGrowth: 0,
    contributions: 0,
    installmentsOut: 0,
    cardsOut: 0,
    pendingNet: 0,
    debtSettlement: settleDebts ? debtsTotal : 0,
  }

  const timeline = []
  for (const e of combined) {
    rawCash += e.cash
    cash += e.cash
    savings += e.savings
    investments += e.investments
    net += e.net

    if (rawCash < 0 && !firstBankLow) {
      firstBankLow = { date: e.date, label: e.label }
    }

    // Auto-sweep from savings when bank checking dips below 0
    if (autoSweep && cash < 0 && savings > 0) {
      const sweep = Math.min(savings, -cash)
      cash += sweep
      savings -= sweep
      totalSwept += sweep
    }

    const liquid = cash + savings
    const gross = cash + physical + savings + investments
    if (liquid < 0 && !firstShort) {
      firstShort = { date: e.date, label: e.label }
    }

    if (e.kind === 'profit') totals.savingsProfit += e.savings + e.cash
    else if (e.kind === 'dividend') totals.dividends += e.cash + e.savings
    else if (e.kind === 'growth') totals.investmentGrowth += e.investments
    else if (e.kind === 'contribution') totals.contributions += e.cash
    else if (e.kind === 'installment') totals.installmentsOut += Math.abs(e.cash)
    else if (e.kind === 'card') totals.cardsOut += Math.abs(e.cash)
    else if (e.kind === 'pending') totals.pendingNet += e.cash

    timeline.push({
      ...e,
      deltaGross: e.cash + e.savings + e.investments,
      balCash: cash,
      rawBalCash: rawCash,
      balSavings: savings,
      balInvestments: investments,
      balLiquid: liquid,
      balGross: gross,
      balNet: net,
    })
  }

  const byDay = new Map()
  const initRawBank = start.cash + physical
  byDay.set(startDate, {
    date: startDate,
    cash: start.cash,
    bankCash: Math.max(0, initRawBank),
    rawBankCash: initRawBank,
    savings: start.savings,
    rawSavings: start.savings,
    investments: start.investments,
    liquid: start.liquid,
    gross: start.gross,
    net: start.net,
  })
  for (const r of timeline) {
    const rawBankCash = r.balCash + physical
    const effBank = Math.max(0, rawBankCash)
    const shortfall = rawBankCash < 0 ? -rawBankCash : 0
    const effSavings = Math.max(0, r.balSavings - shortfall)
    byDay.set(r.date, {
      date: r.date,
      cash: r.balCash,
      bankCash: effBank,
      rawBankCash,
      savings: effSavings,
      rawSavings: r.balSavings,
      investments: r.balInvestments,
      liquid: r.balLiquid,
      gross: r.balGross,
      net: r.balNet,
    })
  }
  const lastPt = [...byDay.values()].at(-1)
  if (lastPt && lastPt.date < endDate) {
    byDay.set(endDate, { ...lastPt, date: endDate })
  }
  const chartSeries = [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date))

  const end = {
    date: endDate,
    cash,
    physical,
    savings,
    investments,
    liquid: cash + savings,
    gross: cash + physical + savings + investments,
    net,
  }

  const deltas = {
    gross: end.gross - start.gross,
    grossPct: start.gross > 0 ? ((end.gross - start.gross) / start.gross) * 100 : 0,
    net: end.net - start.net,
    netPct: Math.abs(start.net) > 0 ? ((end.net - start.net) / Math.abs(start.net)) * 100 : 0,
    cash: end.cash - start.cash,
    savings: end.savings - start.savings,
    investments: end.investments - start.investments,
  }

  const minRawCash = timeline.reduce((m, r) => Math.min(m, r.rawBalCash), start.cash)
  const topUpNeeded = autoSweep ? totalSwept : (minRawCash < 0 ? Math.abs(minRawCash) : 0)

  const profitByLabel = new Map()
  for (const r of timeline) {
    if (r.kind === 'profit' || r.kind === 'dividend') {
      const baseName = r.label.replace(/ (profit|rewards|matures|dividend)$/i, '')
      profitByLabel.set(baseName, (profitByLabel.get(baseName) || 0) + r.deltaGross)
    }
  }

  const yieldSources = []
  for (const a of summary.cash || []) {
    if (a.include === 0) continue
    if (a.type !== 'savings' && a.type !== 'deposit') continue
    const balSar = a.currency === 'USD' ? a.amount * usdToSar : a.amount
    const effSar = a.effectiveSAR != null ? Number(a.effectiveSAR) : balSar
    const ov = accountOverrides?.[a.name] || {}
    const enabled = ov.enabled !== false
    const modeledBase = ov.balance != null ? Number(ov.balance) : balSar
    const earned = enabled ? (profitByLabel.get(a.name) || 0) : 0
    if (!a.profit_rate && !a.expectedProfit && !a.reward_monthly && earned <= 0) continue
    const hasHeld = !a.profit_only && Math.abs(balSar - effSar) > 0.01
    yieldSources.push({
      kind: a.type,
      name: a.name,
      interactive: a.type === 'savings',
      enabled,
      balanceSar: effSar,
      earningBaseSar: hasHeld ? modeledBase : (ov.balance != null ? modeledBase : null),
      defaultEarningBaseSar: balSar,
      ratePct: ov.rate != null ? Number(ov.rate) : (a.profit_rate != null ? Number(a.profit_rate) : null),
      rateLabel: (ov.rate != null ? `${ov.rate}% a year` : (a.profit_rate != null ? `${a.profit_rate}% a year` : (a.maturity_date ? `Matures ${a.maturity_date}` : 'Fixed')))
        + (a.payout && a.type === 'savings' ? ` · ${a.payout}` : '')
        + (a.reward_monthly > 0 ? ' + rewards' : ''),
      projectedSar: earned,
      projectedEndSar: a.profit_only ? earned : effSar + earned,
      profitOnly: !!a.profit_only,
    })
  }
  const approxMonths = Math.max(0, Math.round(daysBetween(startDate, endDate) / 30.4375))
  for (const h of summary.holdings || []) {
    const name = h.name || h.ticker
    const divEarned = profitByLabel.get(name) || profitByLabel.get(h.ticker) || 0
    const growthEarned = monthlyRate !== 0 ? h.marketValueSAR * (Math.pow(1 + monthlyRate, approxMonths) - 1) : 0
    if (divEarned <= 0 && Math.abs(growthEarned) < 1) continue
    yieldSources.push({
      kind: 'holding',
      name,
      interactive: false,
      enabled: true,
      balanceSar: h.marketValueSAR,
      rateLabel: [
        divEarned > 0 ? 'Dividends' : null,
        investAnnualPct !== 0 ? `growth of ${String(investAnnualPct).replace('-', '−')}% a year` : null,
      ].filter(Boolean).join(' and ').replace(/^g/, 'G'),
      projectedSar: divEarned + growthEarned,
      projectedEndSar: h.marketValueSAR + divEarned + growthEarned,
    })
  }
  yieldSources.sort((a, b) => (b.interactive ? 1 : 0) - (a.interactive ? 1 : 0) || b.projectedSar - a.projectedSar)

  return {
    start,
    end,
    deltas,
    totals,
    chartSeries,
    events: timeline,
    yieldSources,
    undated: forecast.undated || [],
    alerts: { firstShort, firstBankLow, topUpNeeded, autoSweep },
  }
}
