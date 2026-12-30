// Synthetic sample data for demo mode and tailnet guests: made-up people, places and amounts, safe
// to show anyone. Loaded into an in-memory database at startup (see createMemoryDb); nothing here
// is real. Money is scaled by a random factor on every start and daily reset (net worth from tens
// of millions to around a billion), so it never reads as anyone's actual finances.
import { run } from './db.js'
import { riyadhToday, addMonths } from './calc.js'

// Small seeded PRNG: one seed per start, so a restart rolls new numbers.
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
  const rand = rng(Date.now() % 4294967296)
  const round = n => Math.round(n * 100) / 100
  const K = Math.round(1500 + rand() * 8500) // the base figures below × 1,500–10,000
  const $ = n => round(n * K)

  const cash = [
    { name: 'Pocket money', amount: $(6240.5), pending: $(1500), type: 'bank', currency: 'SAR' },
    { name: 'Gold bars in the safe', amount: $(410), type: 'physical', currency: 'SAR' },
    { name: 'Rainy-day fund', amount: $(24500), type: 'savings', currency: 'SAR', profit_rate: 4.8, payout: 'monthly', reward_monthly: $(0.6) },
    { name: 'Spare change deposit', amount: $(8000), type: 'deposit', currency: 'SAR', profit_rate: 5.1, start_date: addMonths(today, -2), maturity_date: addMonths(today, 4) }
  ]
  cash.forEach(c => ins('cash_accounts', c))

  const holdings = [
    { ticker: '2222.SR', name: 'Saudi Aramco', quantity: 180 * K, cost_price: 27.1, purchase_date: '2025-03-02', account: 'Broker A', currency: 'SAR' },
    { ticker: 'SPUS', name: 'SP Funds S&P 500 Sharia', quantity: 12 * K, cost_price: 44.2, purchase_date: '2025-06-11', account: 'Broker B', currency: 'USD' },
    { ticker: 'NVDA', name: 'NVIDIA', quantity: 3 * K, cost_price: 118, purchase_date: '2025-09-15', account: 'Broker B', currency: 'USD' },
    { ticker: 'AAPL', name: 'Apple', quantity: round(0.04 * K), cost_price: 0, purchase_date: '2026-01-20', account: 'Broker B', currency: 'USD' }
  ]
  holdings.forEach(h => ins('holdings', h))

  ins('installments', { name: 'Private island', card_id: 1, total: $(4800), count: 12, paid: 3, first_due: addMonths(today.slice(0, 8) + '15', -3), monthly_pct: 5 })
  ins('installments', { name: 'Racehorse', card_id: 2, total: $(1200), count: 6, paid: 2, first_due: addMonths(today.slice(0, 8) + '05', -2), monthly_pct: null })

  ins('cards', { name: 'Black Card', last4: '0001', credit_limit: $(30000), available: $(21400), available_as_of: today, statement_due: $(1840.25), statement_due_date: addMonths(today, 0).slice(0, 8) + '25', annual_fee: $(9) })
  ins('cards', { name: 'Platinum', last4: '0002', credit_limit: $(12000), available: $(9100), available_as_of: today, statement_due: 0 })
  ins('rewards', { name: 'Yacht Club points', unit: 'points', balance: 412 * K, value_per_unit: 0.01, as_of: today,
    history: JSON.stringify({
      note: 'Nothing left over: every voucher was used.',
      years: [{
        year: Number(today.slice(0, 4)), issued: $(90), summary: '3 vouchers, all used', sections: [
          { title: 'Vouchers', rows: [{ label: 'Hat shop', amount: $(60), note: '2 vouchers' }, { label: 'Opera house', amount: $(30), note: '1 voucher' }] },
          { title: 'What They Bought', rows: [{ label: 'Top hat', amount: $(60) }, { label: 'Box seat', amount: $(30) }] }
        ]
      }]
    }) })
  ins('pending_items', { label: 'Refund for the second yacht', amount: $(640), status: 'expected', kind: 'card_credit', card_id: 1 })
  ins('pending_items', { label: 'Silver polish advance', amount: $(650), status: 'confirmed', person: 'The butler', since_date: addMonths(today, -1) })
  ins('pending_items', { label: 'Half of the hot air balloon', amount: $(320), status: 'expected', person: 'Robin', since_date: addMonths(today, -3) })
  ins('pending_items', { label: 'Lost chess bet', amount: $(75), status: 'expected', person: 'Robin', since_date: addMonths(today, -2), agreed: 0, note: 'Robin says it was a draw' })
  ins('pending_items', { label: 'Royalties from a hit song', amount: $(2200), date: addMonths(today, 1), status: 'expected' })

  ins('debts', { creditor: 'Alex', label: 'Ski trip balance (as recorded, USD)', currency: 'USD', amount: $(626.4), route: 'USD', sort: 1 })
  ins('debts', { creditor: 'Alex', label: 'Ski trip balance (converted in the EUR group)', currency: 'EUR', amount: $(554.3), route: 'EUR', sort: 2 })
  ins('debts', { creditor: 'Alex', label: 'Yacht week fuel', currency: 'EUR', amount: $(30), sort: 3 })
  ins('debts', { creditor: 'Sam', label: 'Borrowed submarine', currency: 'SAR', amount: $(180), sort: 4 })

  run("INSERT INTO settings (key, value) VALUES ('fx_ref', ?)", [JSON.stringify({ USD: 3.75, EUR: 4.08 })])

  // Trips: one with two legs, one simple.
  ins('trips', { id: 'alps', name: 'Alpine Ski Month', start_date: '2026-02-08', end_date: '2026-02-16', places: 'Austria · Munich', sort: 1, date_note: 'Bookings from January' })
  ins('trips', { id: 'alps_ski', parent_id: 'alps', name: 'Skiing', start_date: '2026-02-08', end_date: '2026-02-14', places: 'Austria', sort: 1 })
  ins('trips', { id: 'alps_city', parent_id: 'alps', name: 'Munich (bought the hotel)', start_date: '2026-02-14', end_date: '2026-02-16', places: 'Munich', sort: 2 })
  ins('trips', { id: 'city', name: 'Monaco Yacht Week', start_date: '2026-06-20', end_date: '2026-06-25', places: 'Monaco', sort: 2 })

  ins('trip_groups', { trip_id: 'alps_ski', name: 'Ski Crew', currency: 'USD', personal_share: $(594), user_paid: $(160), net_due: $(434) })
  ins('trip_groups', { trip_id: 'alps_city', name: 'Ski Crew city', currency: 'USD', personal_share: $(192.4), user_paid: 0, net_due: $(192.4) })
  ins('trip_groups', { trip_id: 'city', name: 'Yacht Week', currency: 'EUR', personal_share: $(210), user_paid: $(180), net_due: $(30) })

  const item = (row) => ins('trip_items', { counts: 0, currency: 'SAR', ...row, original: JSON.stringify({ category: row.category, counts: row.counts ?? 0 }) })
  item({ id: 'D-F1', trip_id: 'alps', kind: 'funding', category: 'Flights', title: 'Two private jets (one for the luggage)', date: '2026-01-09', gross: $(1650), counts: 1, source: 'Ledger' })
  item({ id: 'D-F2', trip_id: 'alps_ski', kind: 'funding', category: 'Funding', title: 'Top-up for the ski week', date: '2026-02-01', gross: $(3000), source: 'Ledger' })
  item({ id: 'D-T1', trip_id: 'alps_ski', kind: 'transfer', title: 'Card top-up', date: '2026-02-01', gross: $(3000), link: 'D-F2', source: 'Prepaid card statement' })
  item({ id: 'D-F3', trip_id: 'city', kind: 'funding', category: 'Accommodation', title: 'Villa with a smaller villa inside', date: '2026-05-02', gross: $(980), counts: 1, source: 'Ledger' })
  item({ id: 'D-F4', trip_id: 'city', kind: 'funding', category: 'Funding', title: 'Spending money', date: '2026-06-18', gross: $(1200), source: 'Ledger' })

  const shared = [
    ['alps_ski', 'Chalet', 'Accommodation', 1240, 310], ['alps_ski', 'Heli-skiing', 'Skiing', 880, 220],
    ['alps_ski', 'Gold-leaf fondue', 'Food & dining', 160, 40], ['alps_ski', 'Michelin chef on call', 'Groceries', 96, 24],
    ['alps_city', 'Hotel suite', 'Accommodation', 420, 140], ['alps_city', 'Bought out the beer hall', 'Food & dining', 157.2, 52.4],
    ['city', 'Submarine taxi', 'Rail & ground transport', 60, 30], ['city', 'Dinner', 'Food & dining', 180, 90], ['city', 'Yacht charter', 'Activities', 180, 90]
  ]
  shared.forEach(([trip, title, category, bill, share], i) => {
    const currency = trip === 'city' ? 'EUR' : 'USD'
    const paid = i === 2 ? $(160) : i === 7 ? $(180) : 0 // you paid one bill in each group
    item({ id: `D-S${i + 1}`, trip_id: trip, kind: 'shared', category, title, date: trip === 'city' ? '2026-06-21' : '2026-02-10', currency, gross: $(bill), share: $(share), paid, counts: 1, group_name: trip === 'city' ? 'Yacht Week' : 'Ski Crew', source: 'Shared expenses app' })
  })
  const card = [
    ['alps_ski', 'BOUGHT A SKI RESORT (DEPOSIT)', 'Skiing', 720, 1], ['alps_ski', 'FONDUE STUBE', 'Food & dining', 598.4, 0], ['alps_ski', 'MOUNTAIN CAFE', 'Food & dining', 86.3, 0],
    ['alps_city', 'MUNICH TRANSIT', 'Rail & ground transport', 42.5, 0], ['alps', 'OXYGEN BAR', 'Health', 38.9, 0],
    ['city', 'CAFE DE PARIS', 'Food & dining', 31.2, 0], ['city', 'CASINO (WON IT BACK)', 'Activities', 88, 1], ['city', 'HELICOPTER TRANSFER', 'Rail & ground transport', 54.6, 0]
  ]
  card.forEach(([trip, title, category, gross, counts], i) => {
    item({ id: `D-C${i + 1}`, trip_id: trip, kind: 'card', category, title, date: trip === 'city' ? '2026-06-22' : '2026-02-11', posted_date: trip === 'city' ? '2026-06-23' : '2026-02-12', gross: $(gross), counts, confidence: counts ? 'named merchant' : 'date window only', source: 'Prepaid card statement' })
  })
  // The fondue bill you paid stays evidence: your share of it counts through the group.
  run("UPDATE trip_items SET link = 'D-S3', note = 'You paid this bill; your share is counted via the group' WHERE id = 'D-C2'")

  // A year of ledger rows and daily snapshots.
  const cats = [['Caviar', 120, 380], ['Yacht fuel', 40, 160], ['Helicopter rides', 20, 90], ['Shopping', 60, 400], ['Tips for the butler', 20, 60]]
  for (let m = 12; m >= 0; m--) {
    const month = addMonths(today.slice(0, 8) + '01', -m)
    ins('transactions', { date: month, category: 'Income', description: 'Allowance', amount: $(9500), type: 'income', account: 'Bank' })
    for (const [c, lo, hi] of cats) {
      const day = String(2 + Math.floor(rand() * 25)).padStart(2, '0')
      const date = month.slice(0, 8) + day
      if (date <= today) ins('transactions', { date, category: c, description: c, amount: $(lo + rand() * (hi - lo)), type: 'expense', account: 'Bank' })
    }
    ins('transactions', { date: month.slice(0, 8) + '28', category: 'Transfer', description: 'To savings', amount: $(2500), type: 'expense', account: 'Bank' })
  }
  // Walk the net-worth history back from roughly today's value (holdings at cost × 1.1), so the
  // chart lands near the live figure. `net` in the breakdown is what the chart looks for.
  let v = cash.filter(c => c.include !== 0).reduce((s, c) => s + c.amount - (c.pending || 0), 0) +
    holdings.reduce((s, h) => s + h.quantity * h.cost_price * 1.1 * (h.currency === 'USD' ? 3.75 : 1), 0)
  for (let d = -1; d >= -240; d--) {
    const date = new Date(Date.parse(today) + d * 86_400_000).toISOString().slice(0, 10)
    ins('snapshots', { date, total: round(v), breakdown: JSON.stringify({ net: round(v * 0.99) }) })
    v -= (rand() - 0.42) * 900 * K // big swings: it's that kind of portfolio
  }
}
