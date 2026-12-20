import { get, run } from './db.js'

const DEFAULT_TTL_MS = 60_000
let lastSync = null
let lastAttemptAt = 0
let inflight = null

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100
}

export function findDadClearingRow() {
  const byLabel = get(
    "SELECT * FROM pending_items WHERE lower(label) = ? AND (kind IS NULL OR kind = 'cash') AND status != 'done' ORDER BY id LIMIT 1",
    ["dad's card clearing"]
  )
  if (byLabel) return byLabel
  const fallback = get(
    "SELECT * FROM pending_items WHERE id = 1 AND lower(label) LIKE '%dad%' AND (kind IS NULL OR kind = 'cash') AND status != 'done'"
  )
  return fallback || null
}

export function applyDadClearingToDb(clearing) {
  if (!clearing || !clearing.available || !Number.isFinite(Number(clearing.dadOwesSar))) {
    return { updated: false, reason: 'invalid_payload', pendingItemId: null }
  }
  const row = findDadClearingRow()
  if (!row) {
    return { updated: false, reason: 'no_open_pending_row', pendingItemId: null }
  }
  const nextAmount = round2(clearing.dadOwesSar)
  const nextNote = clearing.note ? String(clearing.note) : row.note
  const changed = Math.abs(Number(row.amount) - nextAmount) >= 0.005 || String(row.note || '') !== String(nextNote || '')
  if (changed) {
    run('UPDATE pending_items SET amount = ?, note = ? WHERE id = ?', [nextAmount, nextNote, row.id])
  }
  return {
    updated: changed,
    pendingItemId: row.id,
    previousAmount: Number(row.amount),
    amount: nextAmount,
    note: nextNote,
  }
}

export function getDadClearingSyncState() {
  return lastSync
}

export function resetDadClearingSyncCache() {
  lastSync = null
  lastAttemptAt = 0
  inflight = null
}

export async function syncDadClearing({
  force = false,
  refresh = false,
  dbsyncUrl = process.env.DBSYNC_URL || '',
  ttlMs = DEFAULT_TTL_MS,
  fetchImpl = fetch,
} = {}) {
  const baseUrl = String(dbsyncUrl || '').trim().replace(/\/+$/, '')
  if (!baseUrl) {
    return lastSync
  }

  const now = Date.now()
  if (!force && lastAttemptAt && (now - lastAttemptAt) < ttlMs) {
    return lastSync
  }
  if (inflight && !force) {
    return inflight
  }

  const runSync = async () => {
    lastAttemptAt = Date.now()
    const endpoint = `${baseUrl}/api/dad-clearing${refresh ? '?refresh=1' : ''}`
    try {
      const res = await fetchImpl(endpoint, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(refresh ? 25000 : 5000),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await res.json()
      if (!data?.available) {
        lastSync = {
          synced: false,
          error: data?.reason || 'Dollarbird clearing unavailable',
          checkedAt: new Date().toISOString(),
        }
        return lastSync
      }
      const applied = applyDadClearingToDb(data)
      lastSync = {
        synced: Boolean(applied.pendingItemId),
        pendingItemId: applied.pendingItemId,
        updated: applied.updated,
        dadOwesSar: round2(data.dadOwesSar),
        mainBalanceSar: round2(data.mainBalanceSar),
        pendingDeltaSar: round2(data.pendingDeltaSar),
        pendingCount: Number(data.pendingCount || 0),
        expectedRefundsSar: round2(data.expectedRefundsSar),
        mcpOnline: Boolean(data.mcpOnline),
        syncedAt: data.syncedAt || new Date().toISOString(),
        checkedAt: new Date().toISOString(),
        error: null,
      }
      return lastSync
    } catch (err) {
      lastSync = {
        ...(lastSync || {}),
        synced: false,
        error: err?.message || String(err),
        checkedAt: new Date().toISOString(),
      }
      return lastSync
    } finally {
      inflight = null
    }
  }

  inflight = runSync()
  return inflight
}
