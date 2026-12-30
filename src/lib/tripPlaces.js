// Where a trip item happened, as text and as a Google Maps link. `meta.place` comes from the private
// companion file:
//   { kind: 'place' | 'area' | 'route' | 'none' | 'unknown', query, place_id, stops: [from, …, to], mode, likely, note }
// An area is the street or town when the exact place isn't known; a route runs between its stops.
// Only names and place ids go in: the link is always built here, never read from the file.
const MODES = ['driving', 'transit', 'walking', 'bicycling']
const enc = encodeURIComponent
const PLACE_ID = /^[\w-]{10,200}$/

export function mapHref(meta) {
  const p = meta?.place
  if (!p) return null
  if (p.kind === 'route') {
    const stops = (p.stops || []).filter(Boolean)
    if (stops.length < 2) return null
    // Google's documented links have no flights; this is the address its own Flights button gives.
    if (p.mode === 'flight') return `https://www.google.com/maps/dir/${stops.map(enc).join('/')}/data=!4m2!4m1!3e4`
    const via = stops.slice(1, -1)
    return 'https://www.google.com/maps/dir/?api=1'
      + `&origin=${enc(stops[0])}&destination=${enc(stops.at(-1))}`
      + (via.length ? `&waypoints=${enc(via.join('|'))}` : '')
      + (MODES.includes(p.mode) ? `&travelmode=${p.mode}` : '')
  }
  if ((p.kind === 'place' || p.kind === 'area') && p.query) {
    return `https://www.google.com/maps/search/?api=1&query=${enc(p.query)}`
      + (PLACE_ID.test(p.place_id || '') ? `&query_place_id=${p.place_id}` : '')
  }
  return null
}

// The line under an item: { text, note }. A guess always says so, and so does a street or a town
// standing in for the exact place. Null when nothing is known about the place at all.
export function placeLabel(meta) {
  const p = meta?.place
  if (!p) return null
  if (p.kind === 'none' || p.kind === 'unknown') return p.note ? { text: p.note, note: null } : null
  if (!meta.location) return null
  return { text: p.likely ? `Likely ${meta.location}` : meta.location, note: p.note || (p.kind === 'area' ? 'Exact place not known' : null) }
}
