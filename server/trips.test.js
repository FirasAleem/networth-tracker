import test from 'node:test'
import assert from 'node:assert/strict'
import { computeTrips, UNALLOCATED, OUTSIDE, ROUNDING } from './trips.js'
import { debtSummary, breakEven, paidAfterPending, forecastEvents } from './calc.js'

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} is not ~${expected}`)
const fx = { SAR: 1, USD: 3.75, EUR: 4 }
const cat = (trip, name) => trip.categories.find(c => c.name === name)?.amount ?? 0

// Synthetic trip: 1,000 funded; one USD group where you paid 40 of a 100 share... (see each test).
const trips = [
  { id: 'ski', parent_id: null, name: 'Ski', sort: 0 },
  { id: 'ski_leg', parent_id: 'ski', name: 'Slopes', sort: 0 }
]
const groups = [{ trip_id: 'ski_leg', name: 'Group', currency: 'USD', personal_share: 100, user_paid: 40, net_due: 60 }]
const items = [
  { id: 'F1', trip_id: 'ski', kind: 'funding', category: 'Funding', gross: 1000, counts: 0 },
  { id: 'S1', trip_id: 'ski_leg', kind: 'shared', category: 'Food', currency: 'USD', share: 60 },
  { id: 'S2', trip_id: 'ski_leg', kind: 'shared', category: 'Hotel', currency: 'USD', share: 39.99 },
  { id: 'C1', trip_id: 'ski_leg', kind: 'card', category: 'Flights', gross: 200, counts: 1 },
  { id: 'C2', trip_id: 'ski', kind: 'card', category: 'Food', gross: 50, counts: 0 }
]

test('trip total is funding plus what is still owed; categories split exactly that', () => {
  const [t] = computeTrips(trips, items, groups, fx)
  near(t.funded, 1000)
  near(t.share, 375)
  near(t.paidIn, 150)
  near(t.owed, 225)
  near(t.total, 1225)
  near(cat(t, 'Food'), 225)
  near(cat(t, 'Hotel'), 149.9625)
  near(cat(t, ROUNDING), 0.0375) // the group balance wins over its rounded rows
  near(cat(t, 'Flights'), 200)
  near(cat(t, UNALLOCATED), 650) // 1000 funded − 150 paid into the group − 200 named
  near(t.categories.reduce((s, c) => s + c.amount, 0), t.total)
  assert.equal(t.categories.at(-1).name, UNALLOCATED)
})

test('counting a card row moves money out of Unallocated; the total never changes', () => {
  const counted = items.map(i => (i.id === 'C2' ? { ...i, counts: 1 } : i))
  const [t] = computeTrips(trips, counted, groups, fx)
  near(t.total, 1225)
  near(cat(t, 'Food'), 275)
  near(cat(t, UNALLOCATED), 600)
  // A partial personal share counts only that share.
  const partial = items.map(i => (i.id === 'C2' ? { ...i, counts: 1, share: 20 } : i))
  near(cat(computeTrips(trips, partial, groups, fx)[0], UNALLOCATED), 630)
})

test('named items beyond the funding show as paid from other money, not hidden', () => {
  const heavy = [...items, { id: 'C3', trip_id: 'ski', kind: 'card', category: 'Gear', gross: 900, counts: 1 }]
  const [t] = computeTrips(trips, heavy, groups, fx)
  near(cat(t, OUTSIDE), -250)
  assert.equal(cat(t, UNALLOCATED), 0)
  assert.equal(t.categories.at(-1).name, OUTSIDE)
  assert.equal(t.overAllocated, true)
})

test('a shared bill you paid in full: you spend your share and friends owe you the rest', () => {
  // 100 SAR on your card, your share 30: the 100 left your funding, the group owes you 70.
  const t1 = [{ id: 'x', parent_id: null, name: 'X', sort: 0 }]
  const g = [{ trip_id: 'x', name: 'G', currency: 'SAR', personal_share: 30, user_paid: 100, net_due: -70 }]
  const it = [
    { id: 'F', trip_id: 'x', kind: 'funding', gross: 100, counts: 0 },
    { id: 'S', trip_id: 'x', kind: 'shared', category: 'Food', currency: 'SAR', share: 30 }
  ]
  const [t] = computeTrips(t1, it, g, fx)
  near(t.total, 30)
  near(cat(t, 'Food'), 30)
  near(cat(t, UNALLOCATED), 0)
})

test('legs show only what is theirs and roll up into the parent once', () => {
  const [t] = computeTrips(trips, items, groups, fx)
  const [leg] = t.legs
  near(leg.owed, 225)
  near(leg.named, 200)
  near(leg.total, 575) // its group share + its own named items
  assert.equal(leg.categories.some(c => c.name === UNALLOCATED), false)
})

const debtRows = [
  { creditor: 'Sam', label: 'Old balance', currency: 'USD', amount: 120, route: 'USD' },
  { creditor: 'Sam', label: 'Old balance (as carried)', currency: 'EUR', amount: 100, route: 'EUR' },
  { creditor: 'Sam', label: 'New', currency: 'EUR', amount: 10, route: null },
  { creditor: 'Kim', label: 'Dinner', currency: 'SAR', amount: 50, route: null }
]

test('debt routes are alternatives: only the chosen one counts', () => {
  const sar = { SAR: 1, USD: 3.75, EUR: 3.75 * 1.1 }
  const d = debtSummary(debtRows, {}, sar)
  const sam = d.creditors.find(c => c.creditor === 'Sam')
  assert.equal(sam.route, 'USD') // first route by default
  near(sam.routes.find(r => r.route === 'EUR').sar, 110 * 3.75 * 1.1)
  near(sam.sar, 120 * 3.75 + 10 * 3.75 * 1.1)
  near(d.total, sam.sar + 50)
  near(debtSummary(debtRows, { Sam: 'EUR' }, sar).creditors[0].sar, 110 * 3.75 * 1.1)
  near(sam.breakEven, 1.2) // 120 USD = 100 EUR at 1.2
  assert.equal(d.creditors.find(c => c.creditor === 'Kim').breakEven, null)
})

test('break-even: the two routes cost the same at that rate', () => {
  const routes = [{ native: { EUR: 50, USD: 30 } }, { native: { USD: 80, EUR: 5 } }]
  const r = breakEven(routes)
  near(30 + 50 * r, 80 + 5 * r)
})

const plan = { id: 7, name: 'Laptop', total: 1000, count: 12, paid: 2, first_due: '2026-01-15', monthly_pct: 5 }

test('a confirmed card payment linked to a plan pays its next installment', () => {
  const pending = [
    { label: 'Card bill', amount: -300, status: 'confirmed', installment_id: 7 },
    { label: 'Maybe', amount: -1, status: 'expected', installment_id: 7 }
  ]
  assert.equal(paidAfterPending([plan], pending)[0].paid, 3)
})

test('forecast: confirmed items move cash only; expected income moves net worth too', () => {
  const ev = forecastEvents({
    today: '2026-03-20',
    pending: [
      { id: 1, label: 'Refund', amount: 200, status: 'confirmed', date: null },
      { id: 2, label: 'Bonus', amount: 500, status: 'expected', date: '2026-04-10' },
      { id: 3, label: 'Old', amount: 9, status: 'done' },
      { id: 4, label: 'Card bill', amount: -300, status: 'confirmed', installment_id: 7, date: '2026-03-25' }
    ],
    plans: [plan],
    accounts: [{ name: 'Saver', type: 'savings', monthlyProfit: 40, payout: 'monthly', currency: 'SAR' }],
    months: 3
  })
  assert.equal(ev.some(e => e.label === 'Refund'), false) // no date: listed apart, not placed on today
  const bonus = ev.find(e => e.label === 'Bonus')
  assert.deepEqual([bonus.cash, bonus.net], [500, 500])
  assert.equal(ev.some(e => e.label === 'Old'), false)
  // Paid 2, the card bill pays the 3rd, so the forecast starts at the 4th (due 15 Apr).
  const inst = ev.filter(e => e.kind === 'installment')
  assert.deepEqual(inst.map(e => e.date), ['2026-04-15', '2026-05-15', '2026-06-15'])
  assert.equal(inst[0].label, 'Laptop installment 4 of 12')
  near(inst[0].cash, -50)
  near(inst[0].net, -50) // installments aren't a counted debt, so paying one lowers net worth
  const profit = ev.filter(e => e.kind === 'profit')
  assert.deepEqual(profit.map(e => e.date), ['2026-04-01', '2026-05-01', '2026-06-01'])
  assert.deepEqual([profit[0].savings, profit[0].net], [40, 40])
  assert.deepEqual(ev.map(e => e.date), [...ev.map(e => e.date)].sort())
})

test('forecast: an overdue installment shows as due today, and the balloon comes last', () => {
  const ev = forecastEvents({
    today: '2027-01-20', pending: [], accounts: [], months: 2,
    plans: [{ ...plan, paid: 11 }]
  })
  assert.deepEqual(ev.map(e => [e.date, e.label]), [
    ['2027-01-20', 'Laptop installment 12 of 12'],
    ['2027-01-20', 'Laptop balloon']
  ])
  near(ev[1].cash, -400)
})

test('forecast: paying a billed card statement moves cash, not net worth (the balance is already a debt)', () => {
  const ev = forecastEvents({
    today: '2026-12-12', pending: [], accounts: [], plans: [], months: 1,
    cards: [{ name: 'Gold', statement_due: 8000, statement_due_date: '2027-01-05' }]
  })
  assert.deepEqual(ev.map(e => [e.date, e.label, e.cash, e.net]), [['2027-01-05', 'Gold statement', -8000, 0]])
})

import { projectDividends } from './calc.js'

const aramco = [
  { date: '2025-11-18', amount: 0.3312 }, { date: '2026-03-24', amount: 0.3393 }, { date: '2026-06-02', amount: 0.3393 },
  { date: '2026-08-20', amount: 0.3393 }, { date: '2026-11-17', amount: 0.3393 }
]
const hold = [{ ticker: 'X.SR', name: 'Co', quantity: 100, dividend_extra: 50, currency: 'SAR' }]

test('dividends repeat last year’s dates at the latest rate, on owned + extra shares', () => {
  const ev = projectDividends({ today: '2026-11-28', holdings: hold, history: { 'X.SR': aramco } })
  assert.deepEqual(ev.map(e => [e.date, e.status]), [
    ['2027-04-03', 'expected'], ['2027-06-12', 'expected'], ['2027-08-30', 'expected'], ['2027-11-27', 'expected']
  ])
  near(ev[0].cash, 0.3393 * 150)
  near(ev[0].net, 0.3393 * 150)
})

test('a dividend that has gone ex but not been paid yet is confirmed, once', () => {
  const ev = projectDividends({ today: '2026-11-20', holdings: hold, history: { 'X.SR': aramco } })
  assert.deepEqual(ev[0], { date: '2026-11-27', label: 'Co dividend', kind: 'dividend', status: 'confirmed', cash: 0.3393 * 150, savings: 0, net: 0.3393 * 150 })
  assert.equal(ev.filter(e => e.date.slice(5, 7) === '11').length, 1) // last year's November isn't projected again
})

test('tiny dividends are left out of the forecast', () => {
  const ev = projectDividends({ today: '2026-11-28', holdings: [{ ticker: 'E', quantity: 10, currency: 'USD' }], history: { E: [{ date: '2026-10-27', amount: 0.026 }] } })
  assert.equal(ev.length, 0)
})

test('forecast: a savings rate compounds monthly on a 360-day year, plus monthly rewards', () => {
  const ev = forecastEvents({
    today: '2026-11-28', pending: [], plans: [], months: 2,
    accounts: [{ name: 'Saver', type: 'savings', amount: 360000, profit_rate: 5, expected_profit: null, payout: 'monthly', currency: 'SAR', reward_monthly: 250 }]
  })
  const profit = ev.filter(e => e.label === 'Saver profit')
  near(profit[0].savings, 360000 * 0.05 * 30 / 360) // November: 30 days → 1,500
  near(profit[1].savings, 361500 * 0.05 * 31 / 360) // December earns on November's profit too
  assert.deepEqual(ev.filter(e => e.label === 'Saver rewards').map(e => [e.date, e.net]), [['2026-12-01', 250], ['2027-01-01', 250]])
})

test('forecast: card refunds never count as bank cash; a billed statement is paid on its due date', () => {
  const ev = forecastEvents({
    today: '2026-12-01', plans: [], accounts: [], months: 2,
    pending: [{ id: 1, label: 'M&S refund', amount: 100, status: 'confirmed', date: '2026-12-05', kind: 'card_credit', card_id: 1 }],
    cards: [{ name: 'Gold', statement_due: 500, statement_due_date: '2026-12-10' }, { name: 'Elite', statement_due: 0 }]
  })
  assert.deepEqual(ev.map(e => [e.date, e.label, e.cash]), [['2026-12-10', 'Gold statement', -500]])
})

test('a monthly payer keeps all twelve payouts of the year', () => {
  const monthly = Array.from({ length: 12 }, (_, m) => ({ date: `2026-${String(m + 1).padStart(2, '0')}-03`, amount: 1 }))
  const ev = projectDividends({ today: '2026-12-30', holdings: [{ ticker: 'M', quantity: 100, currency: 'USD' }], history: { M: monthly } })
  assert.equal(ev.length, 12)
  assert.equal(new Set(ev.map(e => e.date.slice(0, 7))).size, 12)
})
