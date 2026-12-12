// Pure trip accounting — no DB access. Amounts in SAR unless a currency is named.
//
// For a trip (with its legs):
//   F  funded      = Σ funding items: what you moved into the trip from your own accounts
//   S  your share  = Σ group personal_share: your share of every shared-expense group
//   G  paid in     = Σ group user_paid: what you paid into the groups (it covers friends' shares, out of F)
//   D  still owed  = Σ group net_due (= S − G per the groups' own balances)
//   total personal cost = F + D
// Categories only split that total: shared rows by their category, then the named items (funding or
// card rows with counts = 1), then "Unallocated" = F − G − named, the funded money not yet tied to a
// named purchase. Counting or un-counting a card row moves money between a category and
// Unallocated; it never changes the total. Group FX is the trip's reference rate (`fx`), never today's.

export const UNALLOCATED = 'Not itemised' // money put towards the trip that no item explains
// Itemised costs beyond the trip's money: paid from elsewhere (daily spending, Chase) or never charged.
// Only money from your own (Personal) ledgers counts towards a trip, so this is expected, not an error.
export const OUTSIDE = 'Paid from other money'
export const ROUNDING = 'Rounding vs group balances'

const sum = (xs, f) => xs.reduce((s, x) => s + f(x), 0)
const near0 = x => Math.abs(x) < 0.005
const isLast = c => c.name === UNALLOCATED || c.name === OUTSIDE

// What one item contributes, in SAR, to its category (0 for evidence that doesn't count).
export function itemSar(it, fx) {
  if (it.kind === 'shared') return (it.share || 0) * (fx[it.currency] ?? 1)
  if ((it.kind === 'funding' || it.kind === 'card') && it.counts) return it.share ?? it.gross ?? 0
  return 0
}

function totalsFor(tripIds, items, groups, fx, isLeg = false) {
  const mine = items.filter(i => tripIds.has(i.trip_id))
  const grp = groups.filter(g => tripIds.has(g.trip_id))
  const rate = g => fx[g.currency] ?? 1
  const funded = sum(mine.filter(i => i.kind === 'funding'), i => i.gross || 0)
  const share = sum(grp, g => g.personal_share * rate(g))
  const paidIn = sum(grp, g => g.user_paid * rate(g))
  const owed = sum(grp, g => g.net_due * rate(g))

  const cats = new Map()
  const add = (name, amount, id) => {
    const c = cats.get(name) || { name, amount: 0, shared: 0, named: 0, items: [] }
    c.amount += amount
    if (id) c.items.push(id)
    cats.set(name, c)
    return c
  }
  for (const it of mine) {
    const v = itemSar(it, fx)
    if (!v) continue
    const c = add(it.category || 'Other', v, it.id)
    c[it.kind === 'shared' ? 'shared' : 'named'] += v
  }
  const sharedRows = sum(mine.filter(i => i.kind === 'shared'), i => itemSar(i, fx))
  const named = sum(mine.filter(i => i.kind !== 'shared'), i => itemSar(i, fx))
  // Official group balances win over the sum of their (cent-rounded) rows.
  if (grp.length && !near0(share - sharedRows)) add(ROUNDING, share - sharedRows)
  // A leg draws on its parent's funding pool, so it has no Unallocated (or total) of its own.
  const unallocated = isLeg ? 0 : funded - paidIn - named
  if (!near0(unallocated)) add(unallocated < 0 ? OUTSIDE : UNALLOCATED, unallocated)

  const categories = [...cats.values()].sort((a, b) =>
    isLast(a) - isLast(b) || (a.name === ROUNDING) - (b.name === ROUNDING) || b.amount - a.amount)
  return {
    funded, share, paidIn, owed, named, unallocated,
    total: isLeg ? share + named : funded + owed,
    overAllocated: unallocated < -0.005, // itemised costs exceed the trip's money (see OUTSIDE)
    categories
  }
}

// Top-level trips with totals, categories and per-leg figures. Legs share the parent's funding pool,
// so a leg's total is only what is attributable to it: its groups' shares and its own named items.
export function computeTrips(trips, items, groups, fx) {
  const kids = id => trips.filter(t => t.parent_id === id)
  return trips.filter(t => !t.parent_id).map(t => {
    const legs = kids(t.id)
    const ids = new Set([t.id, ...legs.map(l => l.id)])
    return {
      ...t,
      ...totalsFor(ids, items, groups, fx),
      legs: legs.map(l => ({ ...l, ...totalsFor(new Set([l.id]), items, groups, fx, true) }))
    }
  }).sort((a, b) => a.sort - b.sort || String(a.start_date).localeCompare(String(b.start_date)))
}
