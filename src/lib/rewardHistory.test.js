import test from 'node:test'
import assert from 'node:assert/strict'
import { readHistory } from './rewardHistory.js'

test('reward history: newest year first, empty parts left out', () => {
  const h = readHistory(JSON.stringify({ years: [
    { year: 2001, sections: [{ title: 'Issued', rows: [{ label: 'Tea shop', amount: 7 }, {}] }] },
    { year: 2002, sections: [{ title: 'Nothing', rows: [] }] }
  ] }))
  assert.deepEqual(h.years.map(y => [y.year, y.sections.length]), [[2002, 0], [2001, 1]])
  assert.equal(h.years[1].sections[0].rows.length, 1)
})

test('reward history: nothing to show for a missing, broken or empty one', () => {
  for (const bad of [null, '', '{', '[]', '{"years":3}', '{"years":[]}', '{"years":[null]}']) assert.equal(readHistory(bad), null)
})
