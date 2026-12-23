// Who owes me: the pending items that are money in from a named person, grouped by that person.
// Pure and shared by the Debts tab and its tests.

// The first day of the wait: the typed one, else the day the item was added (stored in UTC).
export function waitingSince(p) {
  if (p.since_date) return p.since_date
  const added = p.created_at ? new Date(`${p.created_at.replace(' ', 'T')}Z`) : null
  return added && !Number.isNaN(added.getTime()) ? added.toLocaleDateString('en-CA') : null
}

const dayNumber = d => Date.parse(`${d}T00:00:00Z`) / 86_400_000

export function waitedText(since, today) {
  if (!since) return null
  const n = dayNumber(today) - dayNumber(since)
  if (!(n >= 0)) return null // starts later than today
  if (n === 0) return 'Since today'
  const [y, m, d] = since.split('-').map(Number)
  const [ty, tm, td] = today.split('-').map(Number)
  const months = (ty - y) * 12 + tm - m - (td < d ? 1 : 0) // whole calendar months
  if (months < 2) return `Waiting ${n} day${n === 1 ? '' : 's'}`
  return months < 24 ? `Waiting ${months} months` : `Waiting ${Math.floor(months / 12)} years`
}

// Bank money in from someone. A followed figure can reach zero and stays with its person.
export const isOwed = p => (p.kind || 'cash') === 'cash' && Boolean(p.person?.trim()) && p.amount >= 0

const sum = rows => Math.round(rows.reduce((s, p) => s + p.amount, 0) * 100) / 100

// Largest total first; inside a person, the longest wait first. `notAgreed` is part of `total`.
export function owedByPerson(pending) {
  const people = new Map()
  for (const p of pending) {
    if (!isOwed(p) || p.status === 'done') continue
    const name = p.person.trim()
    const key = name.toLowerCase()
    if (!people.has(key)) people.set(key, { person: name, items: [] })
    people.get(key).items.push(p)
  }
  const groups = [...people.values()].map(g => ({
    ...g,
    items: g.items.sort((a, b) => (waitingSince(a) || '9').localeCompare(waitingSince(b) || '9') || a.id - b.id),
    total: sum(g.items),
    notAgreed: sum(g.items.filter(p => p.agreed === 0)),
  })).sort((a, b) => b.total - a.total || a.person.localeCompare(b.person))
  return { groups, total: sum(groups.flatMap(g => g.items)), notAgreed: sum(groups.flatMap(g => g.items.filter(p => p.agreed === 0))) }
}
