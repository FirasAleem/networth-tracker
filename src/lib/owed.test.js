import test from 'node:test'
import assert from 'node:assert/strict'
import { owedByPerson, waitedText, waitingSince } from './owed.js'

const item = (id, person, amount, more = {}) => ({ id, label: `Item ${id}`, person, amount, status: 'expected', kind: 'cash', agreed: 1, since_date: '2026-03-01', ...more })

test('groups money in by person, with totals and the part not agreed yet', () => {
  const r = owedByPerson([
    item(1, 'Robin', 40.1), item(2, 'Kit', 200), item(3, 'robin ', 60.2, { agreed: 0, since_date: '2026-01-05' }),
    item(4, 'Kit', 500, { status: 'done' }), // already paid
    item(5, null, 70), item(6, ' ', 70), // nobody named
    item(7, 'Kit', -30), // money out
    item(8, 'Kit', 90, { kind: 'card_credit' }), // a card refund, shown under its card
  ])
  assert.deepEqual(r.groups.map(g => [g.person, g.total, g.notAgreed, g.items.map(p => p.id)]), [['Kit', 200, 0, [2]], ['Robin', 100.3, 60.2, [3, 1]]])
  assert.equal(r.total, 300.3)
  assert.equal(r.notAgreed, 60.2)
})

test('a followed figure at zero stays with its person', () => {
  assert.deepEqual(owedByPerson([item(1, 'Dad', 0)]).groups.map(g => [g.person, g.total]), [['Dad', 0]])
})

test('the wait counts from the typed day, else from the day it was added', () => {
  assert.equal(waitingSince({ since_date: '2026-02-01', created_at: '2026-03-01 10:00:00' }), '2026-02-01')
  assert.equal(waitingSince({ created_at: '2026-03-01 10:00:00' }), '2026-03-01')
  assert.equal(waitingSince({}), null)
  assert.equal(waitedText('2026-03-01', '2026-03-01'), 'Since today')
  assert.equal(waitedText('2026-03-01', '2026-03-02'), 'Waiting 1 day')
  assert.equal(waitedText('2026-03-01', '2026-04-10'), 'Waiting 40 days')
  assert.equal(waitedText('2026-01-15', '2026-03-14'), 'Waiting 58 days')
  assert.equal(waitedText('2026-01-15', '2026-03-15'), 'Waiting 2 months')
  assert.equal(waitedText('2026-07-02', '2026-08-31'), 'Waiting 60 days')
  assert.equal(waitedText('2024-01-15', '2026-01-15'), 'Waiting 2 years')
  assert.equal(waitedText('2026-03-02', '2026-03-01'), null)
  assert.equal(waitedText(null, '2026-03-01'), null)
})
