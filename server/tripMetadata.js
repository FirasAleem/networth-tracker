import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

// Presentation-only review of source rows. Private companion to the DB. The
// demo never receives owner metadata, and a missing file isn't a trip error.
export function readTripMetadata(dbPath, demo) {
  if (demo || !dbPath) return null
  try {
    const value = JSON.parse(readFileSync(resolve(dirname(dbPath), 'trip-row-metadata.json'), 'utf8'))
    return value?.schema === 1 && /^\d{4}-\d{2}-\d{2}$/.test(value.asOf) &&
      value.rows && typeof value.rows === 'object' && !Array.isArray(value.rows) ? value : null
  } catch (e) {
    if (e.code !== 'ENOENT') console.warn('Private trip metadata unavailable')
    return null
  }
}
