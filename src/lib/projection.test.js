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
    { name: 'Vision Bank', type: 'savings', currency: 'SAR', amount: 40000, effectiveSAR: 40000, profit_rate: 4, payout: 'monthly', reward_monthly: 100, profit_only: 0, include: 1 },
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

test('buildFutureProjection combines all buckets, auto-sweep, account what-if toggles, and debt payoff', () => {
  const forecast = {
    start: { cash: 15000, physical: 2000, savings: 60000, investments: 100000, gross: 177000, net: 167000 },
    events: [
      { date: '2027-01-01', label: 'D360 profit', kind: 'profit', status: 'expected', cash: 0, savings: 300, net: 300 },
      { date: '2027-01-01', label: 'Vision Bank profit', kind: 'profit', status: 'expected', cash: 0, savings: 1200, net: 1200 },
      { date: '2027-01-15', label: 'Laptop installment 1 of 3', kind: 'installment', status: 'scheduled', cash: -1000, savings: 0, net: -1000 },
      { date: '2027-03-20', label: 'S&P 500 dividend', kind: 'dividend', status: 'expected', cash: 400, savings: 0, net: 400 },
    ],
    undated: [],
  }

  // 1. Baseline includes both D360 and Vision Bank
  const base = buildFutureProjection({ forecast, summary: SAMPLE_SUMMARY, today: '2026-12-19', months: 12 })
  near(base.totals.savingsProfit, 1500)
  near(base.end.gross, 177900)

  // 2. Toggle Vision Bank OFF -> removes Vision Bank's 1,200 profit instantly!
  const noVision = buildFutureProjection({
    forecast, summary: SAMPLE_SUMMARY, today: '2026-12-19', months: 12,
    accountOverrides: { 'Vision Bank': { enabled: false } },
  })
  near(noVision.totals.savingsProfit, 300)
  near(noVision.end.gross, 176700)

  // 3. Auto-sweep prevents negative bank balance when bills exceed bank checking
  const sweepForecast = {
    start: { cash: 1000, physical: 3000, savings: 40000, investments: 20000, gross: 64000, net: 50000 },
    events: [
      { date: '2027-01-05', label: 'Card statement', kind: 'card', status: 'scheduled', cash: -5000, savings: 0, net: 0 },
    ],
    undated: [],
  }
  const swept = buildFutureProjection({ forecast: sweepForecast, summary: SAMPLE_SUMMARY, today: '2026-12-19', months: 12 })
  near(swept.end.cash, 0)
  near(swept.end.savings, 36000)
  near(swept.alerts.topUpNeeded, 4000)
})
