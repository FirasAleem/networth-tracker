import test from 'node:test'
import assert from 'node:assert/strict'
import { tripYear, tripsByYear } from './tripYears.js'

const trips = [
  { id: 'lake', start_date: '2030-05-02', end_date: '2030-05-09' },
  { id: 'new_year', start_date: '2030-12-28', end_date: '2031-01-04' },
  { id: 'island', start_date: '2031-07-01', end_date: null },
  { id: 'someday', start_date: null, end_date: null }
]
const ids = r => r.shown.map(t => t.id)

test('trips are listed under the year they start in, newest year first', () => {
  assert.equal(tripYear(trips[1]), '2030')
  const latest = tripsByYear(trips)
  assert.deepEqual(latest.years, ['2031', '2030'])
  assert.equal(latest.year, '2031')
  assert.deepEqual(ids(latest), ['island', 'someday'])
  assert.deepEqual(ids(tripsByYear(trips, '2030')), ['lake', 'new_year', 'someday'])
})

test('a year with no trips falls back to the newest, and undated trips never disappear', () => {
  assert.equal(tripsByYear(trips, '2019').year, '2031')
  assert.deepEqual(tripsByYear([trips[3]]), { years: [], year: undefined, shown: [trips[3]] })
})
