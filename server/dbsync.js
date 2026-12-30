import { all, get, run } from './db.js'

const DEFAULT_TTL_MS = 60_000
const DAD_SOURCE = 'dad-clearing' // not a refund: those start with REFUND_SOURCE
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
  // Lists him under "Who owes me"; a name typed on the row stays. source_ref tells the page this is a running
  // total, not one item that has waited since it was added, even while the review app can't be reached.
  if (!row.person || row.source_ref !== DAD_SOURCE) {
    run("UPDATE pending_items SET person = COALESCE(person, 'Dad'), source_ref = ? WHERE id = ?", [DAD_SOURCE, row.id])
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
  if (inflight && !force) {
    return inflight
  }
  if (!force && lastAttemptAt && (now - lastAttemptAt) < ttlMs) {
    return lastSync
  }

  const runSync = async () => {
    lastAttemptAt = Date.now()
    const endpoint = `${baseUrl}/api/dad-clearing${refresh ? '?refresh=1' : ''}`
    try {
      const res = await fetchImpl(endpoint, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(25000), // it reads Dollarbird first when its own copy is over two minutes old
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

// ── Credit cards: available credit and the statement due, from the review app's bank-text figures ──

const riyadhDay = when => new Date(when).toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' })
// The figures last taken for each card. Unchanged figures are not written again, so a value typed here
// holds until the bank texts about that card again. Kept in memory: a restart takes the text figures once more.
const cardSeen = new Map()
let lastCards = null
let lastCardsAttemptAt = 0
let cardsInflight = null

/** Updates the cards the review app has figures for, matched by last four digits. */
export function applyCardsToDb(figures, today = riyadhDay(Date.now())) {
  const cardIds = []
  let updated = 0
  for (const f of figures?.cards || []) {
    if (f.available == null || !f.asOf) continue // no text about this card yet
    const row = get('SELECT * FROM cards WHERE last4 = ? ORDER BY id LIMIT 1', [String(f.card)])
    if (!row) continue
    cardIds.push(row.id)
    const seen = JSON.stringify([f.asOf, f.available, f.due?.amount ?? null, f.due?.date ?? null, Boolean(f.unseen)])
    if (cardSeen.get(row.id) === seen) continue
    cardSeen.set(row.id, seen)

    const set = {}
    const day = riyadhDay(f.asOf)
    // An available figure typed here for a later day than the latest text stays
    if (!row.available_as_of || day >= row.available_as_of) Object.assign(set, { available: round2(f.available), available_as_of: day })
    if (f.due) Object.assign(set, { statement_due: round2(f.due.amount), statement_due_date: f.due.date })
    // Past its due date with no statement since: nothing is due. A statement the bank sent no text about (unseen) stays as typed.
    else if (!f.unseen && row.statement_due_date && row.statement_due_date < today) Object.assign(set, { statement_due: 0, statement_due_date: null })
    const cols = Object.keys(set).filter(k => set[k] !== row[k])
    if (!cols.length) continue
    run(`UPDATE cards SET ${cols.map(k => `${k} = ?`).join(', ')} WHERE id = ?`, [...cols.map(k => set[k]), row.id])
    updated += 1
  }
  return { cardIds, updated }
}

export function getCardsSyncState() {
  return lastCards
}

export function resetCardsSyncCache() {
  lastCards = null
  lastCardsAttemptAt = 0
  cardsInflight = null
  cardSeen.clear()
}

async function fetchCards(baseUrl, fetchImpl) {
  try {
    const res = await fetchImpl(`${baseUrl}/api/cards`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(5000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    lastCards = { synced: true, ...applyCardsToDb(await res.json()), checkedAt: new Date().toISOString(), error: null }
  } catch (err) {
    // Keeps the cards it followed, so the page can say their figures are no longer live
    lastCards = { ...(lastCards || {}), synced: false, updated: 0, error: err?.message || String(err), checkedAt: new Date().toISOString() }
  }
  return lastCards
}

export async function syncCards({
  force = false,
  dbsyncUrl = process.env.DBSYNC_URL || '',
  ttlMs = DEFAULT_TTL_MS,
  fetchImpl = fetch,
} = {}) {
  const baseUrl = String(dbsyncUrl || '').trim().replace(/\/+$/, '')
  if (!baseUrl) return lastCards
  if (cardsInflight && !force) return cardsInflight
  if (!force && lastCardsAttemptAt && Date.now() - lastCardsAttemptAt < ttlMs) return lastCards
  lastCardsAttemptAt = Date.now()
  const attempt = fetchCards(baseUrl, fetchImpl).finally(() => { if (cardsInflight === attempt) cardsInflight = null })
  cardsInflight = attempt
  return attempt
}

// ── Refunds due onto a card: the review app's list, which closes one when the bank texts about it ──

const REFUND_SOURCE = 'dollarbird:'
let lastRefunds = null
let lastRefundsAttemptAt = 0
let refundsInflight = null

/**
 * Keeps one card refund in step with each refund the review app is waiting for. A refund typed here for the
 * same card and amount is taken over, and keeps its label. One the review app no longer lists has arrived or
 * been dropped there, so it is done here. A refund onto a card the tracker does not have is left out.
 */
export function applyRefundsToDb(data) {
  if (!data?.available) return { followed: 0, added: 0, closed: 0 } // the review app has not read Dollarbird: close nothing
  const mine = all("SELECT * FROM pending_items WHERE kind = 'card_credit' AND source_ref LIKE ?", [`${REFUND_SOURCE}%`])
  const listed = new Set()
  let added = 0
  for (const r of data.refunds || []) {
    const card = r.card && get('SELECT id FROM cards WHERE last4 = ? ORDER BY id LIMIT 1', [String(r.card)])
    const amount = round2(r.amount)
    if (!card || !(amount > 0)) continue
    const ref = REFUND_SOURCE + r.id
    listed.add(ref)
    const row = mine.find(p => p.source_ref === ref) || get(
      "SELECT * FROM pending_items WHERE kind = 'card_credit' AND source_ref IS NULL AND status != 'done' AND card_id = ? AND abs(amount - ?) < 0.005 ORDER BY id LIMIT 1",
      [card.id, amount])
    if (!row) {
      run("INSERT INTO pending_items (label, amount, status, kind, card_id, source_ref) VALUES (?, ?, 'expected', 'card_credit', ?, ?)", [`${r.shop} refund`, amount, card.id, ref])
      added += 1
    } else if (row.source_ref !== ref || Math.abs(row.amount - amount) >= 0.005 || row.card_id !== card.id || row.status === 'done') {
      run("UPDATE pending_items SET source_ref = ?, amount = ?, card_id = ?, status = CASE WHEN status = 'done' THEN 'expected' ELSE status END WHERE id = ?", [ref, amount, card.id, row.id])
    }
  }
  const gone = mine.filter(p => p.status !== 'done' && !listed.has(p.source_ref))
  for (const p of gone) run("UPDATE pending_items SET status = 'done' WHERE id = ?", [p.id])
  return { followed: listed.size, added, closed: gone.length }
}

export function resetRefundsSyncCache() {
  lastRefunds = null
  lastRefundsAttemptAt = 0
  refundsInflight = null
}

async function fetchRefunds(baseUrl, fetchImpl) {
  try {
    const res = await fetchImpl(`${baseUrl}/api/refunds`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(25_000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    lastRefunds = { synced: true, ...applyRefundsToDb(await res.json()), checkedAt: new Date().toISOString(), error: null }
  } catch (err) {
    lastRefunds = { ...(lastRefunds || {}), synced: false, error: err?.message || String(err), checkedAt: new Date().toISOString() }
  }
  return lastRefunds
}

export async function syncRefunds({
  force = false,
  dbsyncUrl = process.env.DBSYNC_URL || '',
  ttlMs = DEFAULT_TTL_MS,
  fetchImpl = fetch,
} = {}) {
  const baseUrl = String(dbsyncUrl || '').trim().replace(/\/+$/, '')
  if (!baseUrl) return lastRefunds
  if (refundsInflight && !force) return refundsInflight
  if (!force && lastRefundsAttemptAt && Date.now() - lastRefundsAttemptAt < ttlMs) return lastRefunds
  lastRefundsAttemptAt = Date.now()
  const attempt = fetchRefunds(baseUrl, fetchImpl).finally(() => { if (refundsInflight === attempt) refundsInflight = null })
  refundsInflight = attempt
  return attempt
}

/**
 * "It arrived" or "Remove" pressed here on a refund that follows the review app: tell the review app, which
 * owns the list. Returns an error message, or null when it took it or the refund does not follow the list.
 */
export async function settleRefundAtSource(row, action, { dbsyncUrl = process.env.DBSYNC_URL || '', fetchImpl = fetch } = {}) {
  const baseUrl = String(dbsyncUrl || '').trim().replace(/\/+$/, '')
  if (!baseUrl || !String(row?.source_ref || '').startsWith(REFUND_SOURCE)) return null
  const id = row.source_ref.slice(REFUND_SOURCE.length)
  try {
    const res = await fetchImpl(`${baseUrl}/api/refunds/${encodeURIComponent(id)}/${action}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(20000),
    })
    if (res.ok) return null
    const body = await res.json().catch(() => ({}))
    // Already closed or dropped there: nothing left to tell it
    return /no longer waiting/i.test(body.error || '') ? null : (body.error || `HTTP ${res.status}`)
  } catch (err) {
    return err?.message || String(err)
  }
}
