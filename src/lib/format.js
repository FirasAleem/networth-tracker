// Money: always 2 decimals with thousands separators.
export function fmtMoney(n) {
  return new Intl.NumberFormat('en-SA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(n || 0)
}

// A figure short enough for a chart axis: "75M", "1.25M", "288k", "2.5k".
export function fmtShort(n) {
  const a = Math.abs(n || 0)
  const trim = (v, d) => String(Number(v.toFixed(d)))
  const s = a >= 999_500 ? `${trim(a / 1e6, 2)}M` : a >= 1000 ? `${trim(a / 1000, a < 10_000 ? 1 : 0)}k` : trim(a, 0)
  return n < 0 && s !== '0' ? `−${s}` : s
}

// Quantity: whole numbers show no decimals; fractional shares show at most
// 2 decimals (trailing zeros trimmed). Full precision is kept in the DB.
export function fmtQty(n) {
  if (n == null) return '0'
  if (Number.isInteger(n)) return n.toLocaleString('en-SA')
  return new Intl.NumberFormat('en-SA', { maximumFractionDigits: 2 }).format(n)
}

// A foreign-currency amount with its symbol: "€1,234.50", "$150.25", "£40.00", else "XYZ 1.00".
const SYMBOLS = { USD: '$', EUR: '€', GBP: '£' }
export function fmtCur(n, currency) {
  const s = fmtMoney(Math.abs(n))
  const sign = n < 0 ? '−' : ''
  return SYMBOLS[currency] ? `${sign}${SYMBOLS[currency]}${s}` : `${sign}${currency} ${s}`
}

// Download rows as a CSV file (client-side, nothing leaves the page).
export function downloadCsv(filename, rows) {
  const keys = [...new Set(rows.flatMap(r => Object.keys(r)))]
  const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`
  const text = [keys.join(','), ...rows.map(r => keys.map(k => esc(r[k])).join(','))].join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }))
  a.download = filename
  a.click()
  URL.revokeObjectURL(a.href)
}

// Amounts are laid out as separate flex pieces (sign, ⃁, number), so a copied selection gets line
// breaks between them. Join the Riyal sign to its number and to a leading +/−; leave other lines alone.
export function tidyCopy(text) {
  return text
    .replace(/(\d?)([+−-])[ \t]*\n\s*(?=⃁)/g, (_, d, sign) => (d ? `${d} ` : '') + sign) // "28+⃁1" → "28 +⃁1"
    .replace(/⃁\s*\n\s*/g, '⃁')
}
