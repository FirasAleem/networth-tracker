import { newestFirst } from './tripOrder.js'

// The day an item happened. A shared bill is often typed in days later, and a ticket is paid long before,
// so the private review can give the real day; the ledger's own date stays as it is.
export const itemDay = i => i.tripMetadata?.day || i.date || i.posted_date || ''

export const payerOf = i => i.tripMetadata?.paid_by || (i.kind === 'shared' && !i.paid ? 'the group' : 'You')

// Everyone who paid for or was bought something, as filter options: [value, label].
export function peopleIn(items) {
  const by = new Set(), forWhom = new Set()
  for (const i of items) {
    by.add(payerOf(i))
    if (i.tripMetadata?.for) forWhom.add(i.tripMetadata.for)
  }
  const sorted = s => [...s].sort((a, b) => (b === 'You') - (a === 'You') || a.localeCompare(b))
  return [...sorted(by).map(p => [`by:${p}`, `Paid by ${p}`]), ...sorted(forWhom).map(p => [`for:${p}`, `For ${p}`])]
}
export const matchesPerson = (i, person) => person === 'all' ||
  (person.startsWith('by:') ? payerOf(i) === person.slice(3) : i.tripMetadata?.for === person.slice(4))

const NO_PLACE = 'Online and Transfers'
const ON_THE_WAY = 'Between Cities'
const UNKNOWN = 'Place Not Known'
const townOf = i => {
  const m = i.tripMetadata
  if (m?.town) return m.town
  if (m?.place?.kind === 'route') return ON_THE_WAY
  return m?.place?.kind === 'none' ? NO_PLACE : UNKNOWN
}

// Items under one heading per day, town or category: { key, rows, amount, towns }. `amount` adds up only
// what counts, so the headings always sum to the same figure whichever way the list is cut.
export function groupItems(items, by, amount, order = 'newest') {
  const keyOf = by === 'day' ? itemDay : by === 'place' ? townOf : by === 'category' ? i => i.category || 'Other' : () => ''
  const map = new Map()
  for (const i of items) {
    const key = keyOf(i)
    if (!map.has(key)) map.set(key, { key, rows: [], amount: 0, towns: [] })
    const g = map.get(key)
    g.rows.push(i)
    g.amount += amount(i)
    if (i.tripMetadata?.town && !g.towns.includes(i.tripMetadata.town)) g.towns.push(i.tripMetadata.town)
  }
  const dir = order === 'oldest' ? -1 : 1
  const rowSort = order === 'amount'
    ? (a, b) => Math.abs(amount(b)) - Math.abs(amount(a)) || newestFirst(a, b)
    : (a, b) => dir * (itemDay(b).localeCompare(itemDay(a)) || newestFirst(a, b))
  const groups = [...map.values()]
  for (const g of groups) g.rows.sort(rowSort)
  return groups.sort(by === 'day' && order !== 'amount'
    ? (a, b) => Number(!a.key) - Number(!b.key) || dir * b.key.localeCompare(a.key)
    : (a, b) => b.amount - a.amount || a.key.localeCompare(b.key))
}
