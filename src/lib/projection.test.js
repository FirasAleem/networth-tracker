import test from 'node:test'
import assert from 'node:assert/strict'
import { buildFutureProjection } from './projection.js'
import { forecastEvents } from '../../server/calc.js'

const near = (a, b, eps = 0.05) => assert.ok(Math.abs(a - b) <= eps, `expected ${a} ≈ ${b}`)

const SAMPLE_SUMMARY = {
  usdToSar: 3.75,
  debts: { total: 10000 },
  cash: [
    { name: 'SNB Bank', type: 'bank', currency: 'SAR', amount: 15000, include: 1 },
    { name: 'D360', type: 'savings', currency: 'SAR', amount: 60000, profit_rate: 3, payout: 'monthly', profit_only: 0, include: 1 },
    { name: 'Daily Saver', type: 'savings', currency: 'SAR', amount: 36500, profit_rate: 5, payout: 'daily', profit_only: 0, include: 1 },
  ],
  holdings: [
    { name: 'S&P 500', ticker: 'VOO', marketValueSAR: 100000, currency: 'USD' },
  ],
}

test('forecastEvents includes daily-payout savings compounded monthly', () => {
  const evs = forecastEvents({
    today: '2026-12-19',
    pending: [],
    plans: [],
    cards: [],
    months: 12,
    accounts: [
      { name: 'Daily Saver', type: 'savings', currency: 'SAR', amount: 36500, profit_rate: 5, payout: 'daily', profit_only: 0, include: 1 },
    ],
  })
  assert.equal(evs.length, 12)
  const totalProfit = evs.reduce((s, e) => s + e.savings, 0)
  assert.ok(totalProfit > 1800 && totalProfit < 1950, `unexpected daily profit ${totalProfit}`)
})

test('buildFutureProjection combines all buckets, installments, dividends, investment CAGR, and debt payoff', () => {
  const forecast = {
    start: { cash: 15000, physical: 2000, savings: 60000, investments: 100000, gross: 177000, net: 167000 },
    events: [
      { date: '2027-01-01', label: 'D360 profit', kind: 'profit', status: 'expected', cash: 0, savings: 300, net: 300 },
      { date: '2027-01-15', label: 'Laptop installment 1 of 3', kind: 'installment', status: 'scheduled', cash: -1000, savings: 0, net: -1000 },
      { date: '2027-03-20', label: 'S&P 500 dividend', kind: 'dividend', status: 'expected', cash: 400, savings: 0, net: 400 },
    ],
    undated: [],
  }

  const base = buildFutureProjection({
    forecast,
    summary: SAMPLE_SUMMARY,
    today: '2026-12-19',
    months: 12,
  })
  near(base.end.cash, 14400)
  near(base.end.savings, 60300)
  near(base.end.investments, 100000)
  near(base.end.gross, 176700)
  near(base.end.net, 166700)
  near(base.totals.savingsProfit, 300)
  near(base.totals.dividends, 400)
  near(base.totals.installmentsOut, 1000)

  const modeled = buildFutureProjection({
    forecast,
    summary: SAMPLE_SUMMARY,
    today: '2026-12-19',
    months: 12,
    investAnnualPct: 7,
    monthlyContribution: 2000,
    settleDebts: true,
  })
  near(modeled.end.investments, 107000, 1)
  near(modeled.totals.investmentGrowth, 7000, 1)
  near(modeled.totals.contributions, 24000)
  near(modeled.end.cash, 14400 - 10000 + 24000)
  near(modeled.end.net, 166700 + 7000 + 24000, 1)
  near(modeled.end.gross - modeled.end.net, 0, 1)
})
