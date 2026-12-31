import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { computeTrips } from './trips.js'

// Trips from years before the ledger: finished, read only, and kept in a private file next to the DB, never in it.
// The file has the ledger's own shape (trips, items, and the reviewed rows of trip-row-metadata.json), so the
// page shows every year with the same code. Net worth, debts, exports and the demo never see it.
export function readTripHistory(dbPath, demo) {
  if (demo || !dbPath) return null
  try {
    const h = JSON.parse(readFileSync(resolve(dirname(dbPath), 'trip-history.json'), 'utf8'))
    const ids = new Set(h.trips.map(t => t.id))
    const good = h.schema === 1 && h.rows && h.trips.every(t => t.id && t.name && (!t.parent_id || ids.has(t.parent_id))) &&
      new Set(h.items.map(i => i.id)).size === h.items.length &&
      h.items.every(i => ids.has(i.trip_id) && i.currency === 'SAR' && Number.isFinite(i.share ?? i.gross))
    if (!good) console.warn('Private trip history is not valid')
    return good ? h : null
  } catch (e) {
    if (e.code !== 'ENOENT') console.warn('Private trip history unavailable')
    return null
  }
}

// These trips have no funding to compare with, so a trip costs what its items add up to, money back included.
const cents = x => Math.round(x * 100) / 100
function costOnly(t, items) {
  const ids = new Set([t.id, ...(t.legs || []).map(l => l.id)])
  const total = cents(items.filter(i => ids.has(i.trip_id)).reduce((s, i) => s + (i.share ?? i.gross), 0))
  return { ...t, total, funded: null, owed: null, unallocated: 0, overAllocated: false,
    categories: t.categories.filter(c => c.items.length).map(c => ({ ...c, amount: cents(c.amount) })) }
}

export function withTripHistory(ledger, history) {
  if (!history) return ledger
  const trips = computeTrips(history.trips, history.items, [], {})
    .map(t => ({ ...costOnly(t, history.items), legs: t.legs.map(l => costOnly(l, history.items)) }))
  const meta = ledger.rowMetadata
  return {
    ...ledger,
    trips: [...ledger.trips, ...trips],
    items: [...ledger.items, ...history.items],
    rowMetadata: { ...meta, rows: { ...meta?.rows, ...history.rows }, outside: { ...meta?.outside, ...history.outside } }
  }
}
