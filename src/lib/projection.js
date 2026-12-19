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
 * Baseline (`investAnnualPct = 0`, `monthlyContribution = 0`, `settleDebts = false`)
 * uses strictly scheduled/expected events from `/api/forecast` so numbers stay
 * grounded in real accounts, rates, dividends, and installment schedules.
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
}) {
  if (!forecast || !summary) return null

  const startDate = today || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' })
  const endDate = addMonthsIso(startDate, months)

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

  const baseEvents = (forecast.events || [])
    .filter(e => {
      if (e.date > endDate) return false
      if (!includeExpected && e.kind === 'pending' && e.status === 'expected') return false
      if (!includeProfit && e.kind === 'profit') return false
      if (!includeDividends && e.kind === 'dividend') return false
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
        label: `Investments growth (${investAnnualPct > 0 ? '+' : ''}${investAnnualPct}%/yr)`,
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

  let cash = start.cash
  let savings = start.savings
  let investments = start.investments
  let net = start.net
  const physical = start.physical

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
    cash += e.cash
    savings += e.savings
    investments += e.investments
    net += e.net
    const liquid = cash + savings
    const gross = cash + physical + savings + investments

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

  const firstShort = timeline.find(r => r.balLiquid < 0) || null
  const firstBankLow = timeline.find(r => r.balCash < 0) || null
  const minCash = timeline.reduce((m, r) => Math.min(m, r.balCash), start.cash)
  const topUpNeeded = minCash < 0 ? Math.abs(minCash) : 0

  const profitByLabel = new Map()
  for (const r of timeline) {
    if (r.kind === 'profit' || r.kind === 'dividend') {
      const baseName = r.label.replace(/ (profit|rewards|matures|dividend)$/i, '')
      profitByLabel.set(baseName, (profitByLabel.get(baseName) || 0) + r.deltaGross)
    }
  }

  const usdToSar = Number(summary.usdToSar || 3.75)
  const yieldSources = []
  for (const a of summary.cash || []) {
    if (a.include === 0) continue
    if (a.type !== 'savings' && a.type !== 'deposit') continue
    const balSar = a.currency === 'USD' ? a.amount * usdToSar : a.amount
    const effSar = a.effectiveSAR != null ? Number(a.effectiveSAR) : balSar
    const earned = profitByLabel.get(a.name) || 0
    if (earned <= 0 && !a.profit_rate && !a.expectedProfit && !a.reward_monthly) continue
    const hasHeld = !a.profit_only && Math.abs(balSar - effSar) > 0.01
    yieldSources.push({
      kind: a.type,
      name: a.name,
      balanceSar: effSar,
      earningBaseSar: hasHeld ? balSar : null,
      rateLabel: a.profit_rate != null
        ? `${a.profit_rate}% p.a.${a.payout ? ` · ${a.payout}` : ''}${a.reward_monthly > 0 ? ' + rewards' : ''}`
        : (a.maturity_date ? `Matures ${a.maturity_date}` : 'Fixed'),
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
      balanceSar: h.marketValueSAR,
      rateLabel: [
        divEarned > 0 ? 'Dividends' : null,
        investAnnualPct !== 0 ? `${investAnnualPct > 0 ? '+' : ''}${investAnnualPct}%/yr` : null,
      ].filter(Boolean).join(' + '),
      projectedSar: divEarned + growthEarned,
      projectedEndSar: h.marketValueSAR + divEarned + growthEarned,
    })
  }
  yieldSources.sort((a, b) => b.projectedSar - a.projectedSar)

  return {
    start,
    end,
    deltas,
    totals,
    chartSeries,
    events: timeline,
    yieldSources,
    undated: forecast.undated || [],
    alerts: { firstShort, firstBankLow, topUpNeeded },
  }
}
