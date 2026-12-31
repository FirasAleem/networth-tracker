import { tripsByYear } from './tripYears.js'

// A later accounting import takes precedence over an evidence-only year: never aggregate the two.
export function historicalRoute(trips, archive, wanted, openId) {
  const existing = tripsByYear(trips, wanted).years
  const historical = (archive?.years || []).filter(y=>!existing.includes(y.year))
  const years = [...existing,...historical.map(y=>y.year)].sort().reverse()
  const year = years.includes(wanted) ? wanted : years[0]
  const selected = !trips.some(t=>t.id===openId) && historical.find(y=>y.year===year)
  return { years, year, selected, openId }
}
