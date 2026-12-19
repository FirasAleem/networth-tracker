import test from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryDb, useDb, run, get } from './db.js'
import { applyDadClearingToDb, syncDadClearing, resetDadClearingSyncCache } from './dbsync.js'

test('applyDadClearingToDb updates open Dad card clearing item and ignores done items', () => {
  const mem = createMemoryDb(() => {})
  useDb(mem, () => {
    run(
      "INSERT INTO pending_items (id, label, amount, status, note, kind) VALUES (1, ?, 1000.50, 'confirmed', 'old note', 'cash')",
      ["Dad's card clearing"]
    )
    const r1 = applyDadClearingToDb({
      available: true,
      dadOwesSar: 1200.75,
      note: 'Live from Dollarbird: Saudi Main 2,000.50 + 100.25 pending inbox (3) less 900.00 expected refunds.',
    })
    assert.equal(r1.updated, true)
    assert.equal(r1.pendingItemId, 1)
    const row = get('SELECT amount, note FROM pending_items WHERE id = 1')
    assert.equal(row.amount, 1200.75)
    assert.ok(row.note.startsWith('Live from Dollarbird:'))

    // Second apply with identical values should report updated=false
    const r2 = applyDadClearingToDb({ available: true, dadOwesSar: 1200.75, note: row.note })
    assert.equal(r2.updated, false)

    // Marked done: should not modify
    run("UPDATE pending_items SET status = 'done' WHERE id = 1")
    const r3 = applyDadClearingToDb({ available: true, dadOwesSar: 100.0, note: 'should not apply' })
    assert.equal(r3.updated, false)
    assert.equal(r3.reason, 'no_open_pending_row')
  })
})

test('syncDadClearing fetches from DBSYNC_URL and degrades cleanly on network failure', async () => {
  resetDadClearingSyncCache()
  const mem = createMemoryDb(() => {})
  await new Promise((resolve, reject) => {
    useDb(mem, () => {
      run(
        "INSERT INTO pending_items (id, label, amount, status, note, kind) VALUES (1, ?, 1000.50, 'confirmed', 'old', 'cash')",
        ["Dad's card clearing"]
      )
      syncDadClearing({
        force: true,
        dbsyncUrl: 'http://dbsync.test',
        fetchImpl: async () => ({
          ok: true,
          json: async () => ({
            available: true,
            dadOwesSar: 1200.75,
            mainBalanceSar: -2000.50,
            pendingDeltaSar: -100.25,
            pendingCount: 3,
            expectedRefundsSar: 900.00,
            mcpOnline: true,
            note: 'Live from Dollarbird: test.',
          }),
        }),
      })
        .then(res => {
          assert.equal(res.synced, true)
          assert.equal(res.dadOwesSar, 1200.75)
          assert.equal(get('SELECT amount FROM pending_items WHERE id = 1').amount, 1200.75)
          return syncDadClearing({
            force: true,
            dbsyncUrl: 'http://dbsync.test',
            fetchImpl: async () => { throw new Error('ECONNREFUSED') },
          })
        })
        .then(res2 => {
          assert.equal(res2.synced, false)
          assert.match(res2.error, /ECONNREFUSED/)
          resolve()
        })
        .catch(reject)
    })
  })
})
