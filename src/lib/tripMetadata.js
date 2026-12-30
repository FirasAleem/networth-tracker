export const sourceGuard = ['id', 'trip_id', 'kind', 'title', 'date', 'posted_date', 'currency', 'gross']
export const reviewMatches = (item, tag) => !!tag?.guard && sourceGuard.every(k => Object.hasOwn(tag.guard,k) && Object.is(item[k],tag.guard[k]))
export function withTripMetadata(item, tag, previousLabel) {
  const previous = previousLabel?.title === item.title && previousLabel.date === item.date && previousLabel.gross === item.gross
    ? {...item,displayTitle:previousLabel.label} : item
  if (!reviewMatches(item,tag)) return previous
  return {...previous,displayTitle:tag.title || previous.displayTitle || item.title,tripMetadata:tag}
}

// Use the leg OR the more specific native group if the leg merely repeats it.
// Keep distinct groups and legs. Punctuation and accents don't create duplicates.
const words = value => String(value || '').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
export function uniqueTripContext(group,leg) {
  if (!group) return leg ? [leg] : []
  if (!leg) return [group]
  const a=words(group),b=words(leg)
  return b===a || b.startsWith(a+' ') || b.endsWith(' '+a) || b.includes(' '+a+' ') ? [group] : [group,leg]
}

// A compact funding allocation is a snapshot of evidence, not a replacement
// for the live ledger. Hide it if any of the source funding rows have changed.
export function fundingHeadline(headline,trip,items) {
  if (!headline || !Array.isArray(headline.guards) || !headline.guards.length ||
    Math.abs(trip.total-headline.contribution)>0.005 ||
    Math.abs(trip.funded-headline.contribution)>0.005 || Math.abs(trip.owed)>0.005) return null
  const ids=new Map(items.map(i=>[i.id,i]))
  if (!headline.guards.every(g=>ids.has(g.id)&&reviewMatches(ids.get(g.id),{guard:g}))) return null
  if (!Array.isArray(headline.stats)||!Array.isArray(headline.beneficiaries)) return null
  return headline
}
