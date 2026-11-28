import test from 'node:test'
import assert from 'node:assert/strict'
import { initSql, createMemoryDb, useDb, all } from './db.js'
import { createCode, peekCode, consumeCode, deviceFor, cookieToken, listDevices, removeDevice } from './devices.js'

await initSql()

test('a pairing link works once and gives a token that identifies the browser until it is removed', () => {
  useDb(createMemoryDb(() => {}), () => {
    const code = createCode('iPhone Chrome')
    assert.equal(peekCode(code).name, 'iPhone Chrome') // looking doesn't use it up
    const t = consumeCode(code)
    assert.ok(t && t.length >= 40)
    assert.equal(consumeCode(code), null) // one use
    const d = deviceFor(t)
    assert.equal(d.name, 'iPhone Chrome')
    assert.equal(all('SELECT token_hash FROM devices')[0].token_hash.includes(t), false) // only the hash is stored
    assert.equal(deviceFor('not-a-token'), null)
    assert.equal(deviceFor(undefined), null)
    removeDevice(d.id)
    assert.equal(deviceFor(t), null)
    assert.equal(listDevices().length, 0)
  })
})

test('an expired pairing link does nothing', () => {
  useDb(createMemoryDb(() => {}), () => {
    const code = createCode('Old', -1)
    assert.equal(peekCode(code), null)
    assert.equal(consumeCode(code), null)
    assert.equal(listDevices().length, 0)
  })
})

test('the device token is read from the cookie header', () => {
  assert.equal(cookieToken({ headers: { cookie: 'nw_demo=1; nw_device=abc_DEF-123' } }), 'abc_DEF-123')
  assert.equal(cookieToken({ headers: {} }), undefined)
})
