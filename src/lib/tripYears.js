import { newestFirst } from './tripOrder.js'

// The year a trip belongs to: the one it starts in, so a trip over New Year is listed once.
export const tripYear = t => String(t.start_date || t.end_date || '').slice(0, 4)

// Years for the tabs, newest first, and the trips of the chosen one. An unknown or missing year means
// the newest. A trip with no dates yet has no year to sit under, so it shows in every one.
export function tripsByYear(trips, wanted) {
  const years = [...new Set(trips.map(tripYear))].filter(Boolean).sort().reverse()
  const year = years.includes(wanted) ? wanted : years[0]
  return { years, year, shown: trips.filter(t => !tripYear(t) || tripYear(t) === year).sort(newestFirst) }
}
