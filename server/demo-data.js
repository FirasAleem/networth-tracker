// Synthetic sample data for demo mode: made-up people, places and amounts, safe to show anyone.
// Loaded into an in-memory database at startup (see createMemoryDb); nothing here is real.
import { run } from './db.js'
import { riyadhToday, addMonths } from './calc.js'

// Small deterministic PRNG so the demo looks the same on every restart.
function rng(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}

const ins = (table, row) => {
  const keys = Object.keys(row)
  run(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, keys.map(k => row[k]))
}

export function fillDemo() {
  const today = riyadhToday()
  const rand = rng(42)
  const round = n => Math.round(n * 100) / 100

  ins('cash_accounts', { name: 'Everyday Bank', amount: 6240.5, pending: 1500, type: 'bank', currency: 'SAR', note: 'Holding 1,500 for a sibling' })
  ins('cash_accounts', { name: 'Wallet', amount: 410, type: 'physical', currency: 'SAR', include: 0, note: 'Not counted until recounted' })
  ins('cash_accounts', { name: 'High-Yield Saver', amount: 24500, type: 'savings', currency: 'SAR', profit_rate: 4.8, payout: 'monthly' })
  ins('cash_accounts', {
    name: '6-Month Deposit', amount: 8000, type: 'deposit', currency: 'SAR', profit_rate: 5.1,
    start_date: addMonths(today, -2), maturity_date: addMonths(today, 4)
  })

  ins('holdings', { ticker: '2222.SR', name: 'Saudi Aramco', quantity: 180, cost_price: 27.1, purchase_date: '2025-03-02', account: 'Broker A', currency: 'SAR' })
  ins('holdings', { ticker: 'SPUS', name: 'SP Funds S&P 500 Sharia', quantity: 12, cost_price: 44.2, purchase_date: '2025-06-11', account: 'Broker B', currency: 'USD' })
  ins('holdings', { ticker: 'AAPL', name: 'Apple', quantity: 0.04, cost_price: 0, purchase_date: '2026-01-20', account: 'Broker B', currency: 'USD' })

  ins('installments', { name: 'Laptop — Card A', total: 4800, count: 12, paid: 3, first_due: addMonths(today.slice(0, 8) + '15', -3), monthly_pct: 5 })
  ins('installments', { name: 'Headphones — Card B', total: 1200, count: 6, paid: 2, first_due: addMonths(today.slice(0, 8) + '05', -2), monthly_pct: null })

  ins('pending_items', { label: 'Card A statement', amount: -1840.25, date: addMonths(today, 0), status: 'confirmed', installment_id: 1, note: 'Includes this month’s laptop installment' })
  ins('pending_items', { label: 'Reimbursement from a friend', amount: 650, status: 'confirmed' })
  ins('pending_items', { label: 'Freelance invoice', amount: 2200, date: addMonths(today, 1), status: 'expected' })

  ins('debts', { creditor: 'Alex', label: 'Ski trip balance (as recorded, USD)', currency: 'USD', amount: 626.4, route: 'USD', sort: 1 })
  ins('debts', { creditor: 'Alex', label: 'Ski trip balance (converted in the EUR group)', currency: 'EUR', amount: 554.3, route: 'EUR', sort: 2 })
  ins('debts', { creditor: 'Alex', label: 'City break group', currency: 'EUR', amount: 30, sort: 3 })
  ins('debts', { creditor: 'Sam', label: 'Concert tickets', currency: 'SAR', amount: 180, sort: 4 })

  run("INSERT INTO settings (key, value) VALUES ('fx_ref', ?)", [JSON.stringify({ USD: 3.75, EUR: 4.08 })])

  // Trips: one with two legs, one simple.
  ins('trips', { id: 'alps', name: 'Alpine Ski Week', start_date: '2026-02-08', end_date: '2026-02-16', places: 'Austria · Munich', sort: 1, date_note: 'Bookings from January' })
  ins('trips', { id: 'alps_ski', parent_id: 'alps', name: 'Skiing', start_date: '2026-02-08', end_date: '2026-02-14', places: 'Austria', sort: 1 })
  ins('trips', { id: 'alps_city', parent_id: 'alps', name: 'Munich stopover', start_date: '2026-02-14', end_date: '2026-02-16', places: 'Munich', sort: 2 })
  ins('trips', { id: 'city', name: 'Summer City Break', start_date: '2026-06-20', end_date: '2026-06-25', places: 'Lisbon', sort: 2 })

  ins('trip_groups', { trip_id: 'alps_ski', name: 'Ski Crew', currency: 'USD', personal_share: 594, user_paid: 160, net_due: 434 })
  ins('trip_groups', { trip_id: 'alps_city', name: 'Ski Crew — city', currency: 'USD', personal_share: 192.4, user_paid: 0, net_due: 192.4 })
  ins('trip_groups', { trip_id: 'city', name: 'City Break', currency: 'EUR', personal_share: 210, user_paid: 180, net_due: 30 })

  const item = (row) => ins('trip_items', { counts: 0, currency: 'SAR', ...row, original: JSON.stringify({ category: row.category, counts: row.counts ?? 0 }) })
  item({ id: 'D-F1', trip_id: 'alps', kind: 'funding', category: 'Flights', title: 'Flights to Munich', date: '2026-01-09', gross: 1650, counts: 1, source: 'Ledger' })
  item({ id: 'D-F2', trip_id: 'alps_ski', kind: 'funding', category: 'Funding', title: 'Top-up for the ski week', date: '2026-02-01', gross: 3000, source: 'Ledger' })
  item({ id: 'D-T1', trip_id: 'alps_ski', kind: 'transfer', title: 'Card top-up', date: '2026-02-01', gross: 3000, link: 'D-F2', source: 'Prepaid card statement' })
  item({ id: 'D-F3', trip_id: 'city', kind: 'funding', category: 'Accommodation', title: 'Apartment', date: '2026-05-02', gross: 980, counts: 1, source: 'Ledger' })
  item({ id: 'D-F4', trip_id: 'city', kind: 'funding', category: 'Funding', title: 'Spending money', date: '2026-06-18', gross: 1200, source: 'Ledger' })

  const shared = [
    ['alps_ski', 'Chalet', 'Accommodation', 1240, 310], ['alps_ski', 'Lift passes', 'Skiing', 880, 220],
    ['alps_ski', 'Fondue night', 'Food & dining', 160, 40], ['alps_ski', 'Groceries', 'Groceries', 96, 24],
    ['alps_city', 'Hotel', 'Accommodation', 420, 140], ['alps_city', 'Beer hall', 'Food & dining', 157.2, 52.4],
    ['city', 'Tram passes', 'Rail & ground transport', 60, 30], ['city', 'Dinner', 'Food & dining', 180, 90], ['city', 'Boat tour', 'Activities', 180, 90]
  ]
  shared.forEach(([trip, title, category, bill, share], i) => {
    const currency = trip === 'city' ? 'EUR' : 'USD'
    const paid = i === 2 ? 160 : i === 7 ? 180 : 0 // you paid one bill in each group
    item({ id: `D-S${i + 1}`, trip_id: trip, kind: 'shared', category, title, date: trip === 'city' ? '2026-06-21' : '2026-02-10', currency, gross: bill, share, paid, counts: 1, group_name: trip === 'city' ? 'City Break' : 'Ski Crew', source: 'Shared expenses app' })
  })
  const card = [
    ['alps_ski', 'SKI RENTAL SHOP', 'Skiing', 720, 1], ['alps_ski', 'FONDUE STUBE', 'Food & dining', 598.4, 0], ['alps_ski', 'MOUNTAIN CAFE', 'Food & dining', 86.3, 0],
    ['alps_city', 'MUNICH TRANSIT', 'Rail & ground transport', 42.5, 0], ['alps', 'AIRPORT PHARMACY', 'Health', 38.9, 0],
    ['city', 'PASTELARIA', 'Food & dining', 31.2, 0], ['city', 'MUSEUM TICKETS', 'Activities', 88, 1], ['city', 'TAXI APP', 'Rail & ground transport', 54.6, 0]
  ]
  card.forEach(([trip, title, category, gross, counts], i) => {
    item({ id: `D-C${i + 1}`, trip_id: trip, kind: 'card', category, title, date: trip === 'city' ? '2026-06-22' : '2026-02-11', posted_date: trip === 'city' ? '2026-06-23' : '2026-02-12', gross, counts, confidence: counts ? 'named merchant' : 'date window only', source: 'Prepaid card statement' })
  })
  // The fondue bill you paid stays evidence: your share of it counts through the group.
  run("UPDATE trip_items SET link = 'D-S3', note = 'You paid this bill; your share is counted via the group' WHERE id = 'D-C2'")

  // A year of ledger rows and daily snapshots.
  const cats = [['Groceries', 120, 380], ['Dining', 40, 160], ['Transport', 20, 90], ['Shopping', 60, 400], ['Subscriptions', 20, 60]]
  for (let m = 12; m >= 0; m--) {
    const month = addMonths(today.slice(0, 8) + '01', -m)
    ins('transactions', { date: month, category: 'Income', description: 'Salary', amount: 9500, type: 'income', account: 'Bank' })
    for (const [c, lo, hi] of cats) {
      const day = String(2 + Math.floor(rand() * 25)).padStart(2, '0')
      const date = month.slice(0, 8) + day
      if (date <= today) ins('transactions', { date, category: c, description: c, amount: round(lo + rand() * (hi - lo)), type: 'expense', account: 'Bank' })
    }
    ins('transactions', { date: month.slice(0, 8) + '28', category: 'Transfer', description: 'To savings', amount: 2500, type: 'expense', account: 'Bank' })
  }
  let v = 41000
  for (let d = -240; d <= -1; d++) {
    v += (rand() - 0.42) * 260
    const date = new Date(Date.parse(today) + d * 86_400_000).toISOString().slice(0, 10)
    ins('snapshots', { date, total: round(v), breakdown: null })
  }
}
