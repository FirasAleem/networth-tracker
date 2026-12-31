import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readTripHistory, withTripHistory } from './tripHistory.js'

const item = (id, trip_id, o) => ({ id, trip_id, kind: 'card', category: 'Food & dining', title: id, date: '2001-02-03', currency: 'SAR', gross: 10, share: null, counts: 1, fixed: 1, ...o })
const history = {
  schema: 1,
  trips: [
    { id: 'old', name: 'Old Trip', parent_id: null, start_date: '2001-02-01', end_date: '2001-02-05', sort: 0 },
    { id: 'old_a', name: 'Leg A', parent_id: 'old', sort: 0 }
  ],
  items: [
    item('meal', 'old_a'),
    item('room', 'old_a', { kind: 'shared', category: 'Accommodation', gross: 90, share: 30.1 }),
    item('half', 'old', { gross: 20, share: 5.2 }),
    item('insurer', 'old', { kind: 'funding', category: 'Money Back', gross: -12.3 })
  ],
  rows: { meal: { title: 'A Meal' } },
  outside: { old: [] }
}
const ledger = {
  fx: { SAR: 1 }, groups: [],
  trips: [{ id: 'new', name: 'New Trip', total: 7, funded: 7, owed: 0 }],
  items: [item('x', 'new')], rowMetadata: { rows: { x: { title: 'X' } }, headlines: { new: 1 } }
}

test('an older trip costs what its items add up to, and nothing in the ledger moves', () => {
  const d = withTripHistory(ledger, history)
  assert.deepEqual(d.trips[0], ledger.trips[0])
  const t = d.trips[1]
  assert.equal(t.total, 33)
  assert.equal(t.legs[0].total, 40.1)
  assert.equal(t.funded, null)
  assert.equal(t.owed, null)
  assert.deepEqual(t.categories.map(c => [c.name, c.amount]), [['Accommodation', 30.1], ['Food & dining', 15.2], ['Money Back', -12.3]])
  assert.equal(d.items.length, 5)
  assert.deepEqual(Object.keys(d.rowMetadata.rows), ['x', 'meal'])
  assert.deepEqual(d.rowMetadata.headlines, { new: 1 })
  assert.equal(withTripHistory(ledger, null), ledger)
})

test('the file is optional, private and checked', () => {
  const dir = mkdtempSync(join(tmpdir(), 'history-')), db = join(dir, 'x.db')
  const save = h => writeFileSync(join(dir, 'trip-history.json'), JSON.stringify(h))
  assert.equal(readTripHistory(db, false), null)
  save(history)
  assert.equal(readTripHistory(db, false).items.length, 4)
  assert.equal(readTripHistory(db, true), null)
  save({ ...history, items: [...history.items, item('meal', 'old')] })
  assert.equal(readTripHistory(db, false), null)
  save({ ...history, items: [item('lost', 'nowhere')] })
  assert.equal(readTripHistory(db, false), null)
})
