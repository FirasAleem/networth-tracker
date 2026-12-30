import test from 'node:test'
import assert from 'node:assert/strict'
import { mapHref, placeLabel } from './tripPlaces.js'

const meta = (place, location = 'Example City') => ({ location, place })

test('a place opens on its own listing, whatever the text says', () => {
  const href = mapHref(meta({ kind: 'place', query: 'Example Bakery, Example City', place_id: 'ChIJexampleexample' }))
  assert.equal(href, 'https://www.google.com/maps/search/?api=1&query=Example%20Bakery%2C%20Example%20City&query_place_id=ChIJexampleexample')
  assert.ok(mapHref(meta({ kind: 'place', query: 'javascript:alert(4)' })).startsWith('https://www.google.com/maps/search/?api=1&query=javascript%3A'))
  assert.ok(!mapHref(meta({ kind: 'place', query: 'Example', place_id: 'a&b=c' })).includes('query_place_id'))
})
test('a route runs between its stops', () => {
  assert.equal(mapHref(meta({ kind: 'route', stops: ['A Station', 'B Station'], mode: 'transit' })),
    'https://www.google.com/maps/dir/?api=1&origin=A%20Station&destination=B%20Station&travelmode=transit')
  assert.ok(mapHref(meta({ kind: 'route', stops: ['A', 'B', 'C', 'D'], mode: 'driving' })).includes('&destination=D&waypoints=B%7CC&'))
  assert.ok(!mapHref(meta({ kind: 'route', stops: ['A', 'B'], mode: 'teleport' })).includes('travelmode'))
  assert.equal(mapHref(meta({ kind: 'route', stops: ['A/B Airport', 'C Airport'], mode: 'flight' })), 'https://www.google.com/maps/dir/A%2FB%20Airport/C%20Airport/data=!4m2!4m1!3e4')
  assert.equal(mapHref(meta({ kind: 'route', stops: ['A'] })), null)
})
test('nothing to open means no link and no pin', () => {
  assert.equal(mapHref(meta({ kind: 'none', note: 'Online order' }, '')), null)
  assert.equal(mapHref(meta({ kind: 'place' })), null)
  assert.equal(mapHref({ location: 'Example City' }), null)
  assert.equal(mapHref(null), null)
})
test('a guess and a town standing in for the place both say so', () => {
  assert.deepEqual(placeLabel(meta({ kind: 'place', query: 'x' })), { text: 'Example City', note: null })
  assert.deepEqual(placeLabel(meta({ kind: 'place', query: 'x', likely: true })), { text: 'Likely Example City', note: null })
  assert.deepEqual(placeLabel(meta({ kind: 'area', query: 'x' })), { text: 'Example City', note: 'Exact place not known' })
  assert.deepEqual(placeLabel(meta({ kind: 'area', query: 'x', note: 'City wide' })), { text: 'Example City', note: 'City wide' })
  assert.deepEqual(placeLabel(meta({ kind: 'none', note: 'Online order' }, '')), { text: 'Online order', note: null })
  assert.equal(placeLabel(null), null)
})
