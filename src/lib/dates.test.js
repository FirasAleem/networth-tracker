import test from 'node:test'
import assert from 'node:assert/strict'
import { fmtDate } from './dates.js'

test('dates are Gregorian and day first, whatever the device is set to', () => {
  const real = Date.prototype.toLocaleDateString
  Date.prototype.toLocaleDateString = () => 'Rajab'
  try {
    assert.equal(fmtDate('2027-01-05'), '5 Jan 2027')
    assert.equal(fmtDate('2026-09-30', false), '30 Sep')
  } finally { Date.prototype.toLocaleDateString = real }
})
