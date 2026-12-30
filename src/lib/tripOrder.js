// Dated history lists, not charts: undated evidence follows real dates.
export function newestFirst(a, b) {
  const date = x => String(x.date || x.posted_date || x.start_date || x.end_date || '')
  return date(b).localeCompare(date(a)) || String(b.id).localeCompare(String(a.id), 'en', {numeric:true})
}
