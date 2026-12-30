import {readFileSync} from 'node:fs'
import {resolve, dirname} from 'node:path'

// Private review notes live beside the database, never in the static app or demo.
// If an optional review cannot be read, ordinary trips must remain available.
export function readTripReview(dbPath, demo) {
  if (demo || !dbPath) return null
  try {
    const r = JSON.parse(readFileSync(resolve(dirname(dbPath), 'trip-review.json'), 'utf8'))
    return r?.schema === 1 && /^\d{4}-\d{2}-\d{2}$/.test(r.asOf) && r.trips && typeof r.trips === 'object' ? r : null
  } catch (e) {
    if (e.code !== 'ENOENT') console.warn('Private trip review unavailable')
    return null
  }
}
