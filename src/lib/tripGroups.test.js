import test from 'node:test'
import assert from 'node:assert/strict'
import { groupItems, itemDay, peopleIn, matchesPerson } from './tripGroups.js'

const items = [
  { id: 'a', kind: 'card', date: '2031-05-02', category: 'Food', v: 7, tripMetadata: { town: 'Northport' } },
  { id: 'b', kind: 'shared', date: '2031-05-09', category: 'Food', v: 5, tripMetadata: { town: 'Northport', day: '2031-05-02', paid_by: 'Robin' } },
  { id: 'c', kind: 'card', date: '2031-05-03', category: 'Rail', v: 11, tripMetadata: { place: { kind: 'route' }, for: 'Sam' } },
  { id: 'd', kind: 'card', date: '2031-05-04', category: 'Fees', v: 3, tripMetadata: { place: { kind: 'none' } } },
  { id: 'e', kind: 'shared', date: '2031-05-04', category: 'Fees', v: 0 }
]
const amount = i => i.v
const keys = (by, order) => groupItems(items, by, amount, order).map(g => g.key)

test('an item sits on the day it happened, not the day it was typed in', () => {
  assert.equal(itemDay(items[1]), '2031-05-02')
  assert.deepEqual(keys('day', 'newest'), ['2031-05-04', '2031-05-03', '2031-05-02'])
  assert.deepEqual(keys('day', 'oldest'), ['2031-05-02', '2031-05-03', '2031-05-04'])
  assert.deepEqual(groupItems(items, 'day', amount, 'oldest')[0].rows.map(i => i.id), ['a', 'b'])
})
test('every way to cut the list adds up to the same figure', () => {
  for (const by of ['day', 'place', 'category']) assert.equal(groupItems(items, by, amount).reduce((s, g) => s + g.amount, 0), 26)
})
test('journeys, online orders and unknown places have their own headings', () => {
  assert.deepEqual(keys('place'), ['Northport', 'Between Cities', 'Online and Transfers', 'Place Not Known'])
})
test('an undated item comes last in both date orders', () => {
  const withNone = [...items, { id: 'f', kind: 'card', v: 1 }]
  for (const order of ['newest', 'oldest']) assert.equal(groupItems(withNone, 'day', amount, order).at(-1).key, '')
})
test('people: who paid, and who it was for', () => {
  assert.deepEqual(peopleIn(items), [['by:You', 'Paid by You'], ['by:Robin', 'Paid by Robin'], ['by:the group', 'Paid by the group'], ['for:Sam', 'For Sam']])
  assert.deepEqual(items.filter(i => matchesPerson(i, 'by:Robin')).map(i => i.id), ['b'])
  assert.deepEqual(items.filter(i => matchesPerson(i, 'for:Sam')).map(i => i.id), ['c'])
  assert.equal(items.filter(i => matchesPerson(i, 'all')).length, 5)
})
