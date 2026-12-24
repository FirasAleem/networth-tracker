import test from 'node:test'
import assert from 'node:assert/strict'
import { tidyCopy, fmtShort } from './format.js'

test('copied amounts keep the Riyal sign on the number, other lines intact', () => {
  assert.equal(tidyCopy('⃁\n123,456.78\n'), '⃁123,456.78\n')
  assert.equal(tidyCopy('AFTER DEBTS\n⃁\n98,765.40'), 'AFTER DEBTS\n⃁98,765.40')
  assert.equal(tidyCopy('+\n⃁\n1,234.56'), '+⃁1,234.56')
  assert.equal(tidyCopy('−\n⃁ \n12,345.60'), '−⃁12,345.60')
  assert.equal(tidyCopy('AFTER PENDING\n⃁\n124,691.34+\n⃁\n1,234.56'), 'AFTER PENDING\n⃁124,691.34 +⃁1,234.56')
  assert.equal(tidyCopy('no money here\nok'), 'no money here\nok')
})

test('fmtShort keeps axis labels short', () => {
  const cases = { 0: '0', 950: '950', 2500: '2.5k', 288115: '288k', 999700: '1M', 1250000: '1.25M', 225000000: '225M', '-3000': '−3k' }
  for (const [n, out] of Object.entries(cases)) assert.equal(fmtShort(Number(n)), out)
})
