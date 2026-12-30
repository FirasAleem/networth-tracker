// A reward's history: what vouchers its points were turned into, year by year. It is kept as JSON in the
// `history` column, so the real one stays in the database: { note, years: [{ year, summary, sections:
// [{ title, rows: [{ label, amount, note }] }] }] }. Only for reading: no amount in it is added to any total.
export function readHistory(text) {
  let h
  try { h = JSON.parse(text || 'null') } catch { return null }
  if (!Array.isArray(h?.years)) return null
  const years = h.years.filter(y => y?.year && Array.isArray(y.sections)).map(y => ({
    ...y, sections: y.sections.map(s => ({ title: s?.title || '', rows: Array.isArray(s?.rows) ? s.rows.filter(r => r?.label) : [] })).filter(s => s.rows.length)
  })).sort((a, b) => b.year - a.year)
  return years.length ? { note: h.note || '', years } : null
}
