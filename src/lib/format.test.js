import test from 'node:test'
import assert from 'node:assert/strict'
import { tidyCopy } from './format.js'

test('copied amounts keep the Riyal sign on the number, other lines intact', () => {
  assert.equal(tidyCopy('⃁\n110,020.44\n'), '⃁110,020.44\n')
  assert.equal(tidyCopy('AFTER DEBTS\n⃁\n99,838.70'), 'AFTER DEBTS\n⃁99,838.70')
  assert.equal(tidyCopy('+\n⃁\n1,933.84'), '+⃁1,933.84')
  assert.equal(tidyCopy('−\n⃁ \n12,115.58'), '−⃁12,115.58')
  assert.equal(tidyCopy('AFTER PENDING\n⃁\n111,954.28+\n⃁\n1,933.84'), 'AFTER PENDING\n⃁111,954.28 +⃁1,933.84')
  assert.equal(tidyCopy('no money here\nok'), 'no money here\nok')
})
