import fs from 'node:fs'
import { all, get, run, batch } from './db.js'

// AI handoff: export everything as one Markdown file for an AI to read alongside new statements,
// screenshots or exports; it answers with a JSON list of row changes, which is previewed (a dry
// run) and then applied in one transaction. Format and rules: server/handoff.md.

export const FORMAT = 'networth-handoff'
// Snapshots are left out: the history is computed, not entered.
export const TABLES = ['cash_accounts', 'holdings', 'lots', 'installments', 'transactions', 'debts',
  'pending_items', 'cards', 'rewards', 'trips', 'trip_groups', 'trip_items', 'settings']
const ENUMS = {
  'cash_accounts.type': ['bank', 'physical', 'other', 'savings', 'deposit'],
  'cash_accounts.currency': ['SAR', 'USD'],
  'cash_accounts.payout': ['monthly', 'daily'],
  'holdings.currency': ['SAR', 'USD'],
  'transactions.type': ['expense', 'income'],
  'debts.currency': ['SAR', 'USD', 'EUR'],
  'pending_items.status': ['confirmed', 'expected', 'done'],
  'pending_items.kind': ['cash', 'card_credit'],
  'pending_items.agreed': [0, 1],
  'trip_items.kind': ['funding', 'transfer', 'shared', 'card']
}
const HIDDEN = ['original', 'created_at', 'updated_at', 'edited_at'] // trip_items.original: the imported values, for reset
const isDateCol = c => /(^|_)(date|as_of)$|^first_due$/.test(c)
const columns = table => all(`PRAGMA table_info(${table})`) // { name, type, notnull, pk }

export function exportMarkdown(today) {
  // One row per line, empty fields and bookkeeping left out (the schema below lists every column).
  const slim = r => Object.fromEntries(Object.entries(r).filter(([k, v]) => v != null && v !== '' && !HIDDEN.includes(k)))
  const data = `{\n${TABLES.map(t => `"${t}": [\n${all(`SELECT * FROM ${t}`).map(r => JSON.stringify(slim(r))).join(',\n')}\n]`).join(',\n')}\n}`
  const schema = TABLES.map(t => `- \`${t}\`: ${columns(t).filter(c => !HIDDEN.includes(c.name)).map(c => c.name + (c.pk && c.name !== 'id' ? ' (id)' : '')).join(', ')}`).join('\n')
  const last = get("SELECT value FROM settings WHERE key = 'handoff:last'")?.value
  return fs.readFileSync(new URL('./handoff.md', import.meta.url), 'utf8')
    .replace('{{today}}', () => today) // functions, so a "$" in the data isn't read as a pattern
    .replace('{{last}}', () => (last ? `The last handoff applied was ${JSON.parse(last)}.` : 'No handoff has been applied yet.'))
    .replace('{{schema}}', () => schema)
    .replace('{{data}}', () => data)
}

// The full export: every table (daily snapshots included, paired-browser tokens never), every column,
// plus the computed summary and forecast, and the field rules from handoff.md. Read-only: changes go
// through the handoff format above.
export function fullExport({ today, summary, forecast }) {
  const tables = all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != 'devices' ORDER BY name").map(r => r.name)
  const md = fs.readFileSync(new URL('./handoff.md', import.meta.url), 'utf8')
  return {
    format: 'networth-full-export',
    version: 1,
    exported: today,
    about: 'Everything in a personal net worth tracker: every table, including daily net-worth snapshots ' +
      '(snapshots.total is net worth that day; breakdown is JSON), the computed summary (gross = net worth; ' +
      'afterPending, netWorth = after friends and card balances but not the unbilled 0% installments, afterEverything = after those too; cards with used = limit − available) and the ' +
      '12-month forecast. Amounts are SAR unless a currency is named. Read-only: to change data, use the ' +
      'handoff format from the app\'s "Export for AI".',
    rules: md.slice(md.indexOf('## Rules'), md.indexOf('## Tables')).trim(),
    schema: Object.fromEntries(tables.map(t => [t, columns(t).map(c => ({ name: c.name, type: c.type, ...(c.pk ? { id: true } : {}) }))])),
    summary,
    forecast,
    tables: Object.fromEntries(tables.map(t => [t, all(`SELECT * FROM ${t}`)]))
  }
}

// Everything as one plain Markdown file to paste into an AI: the computed figures (summary, forecast,
// trip totals), then every table in full. Paired-browser tokens are never included; import-time copies
// and row timestamps (HIDDEN) are left out; net-worth history lists only the days it changed.
export function fullMarkdown({ today, summary, forecast, trips }) {
  const md = fs.readFileSync(new URL('./handoff.md', import.meta.url), 'utf8')
  const tables = all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != 'devices' ORDER BY name").map(r => r.name)
  const rows = t => (t === 'snapshots' ? history() : all(`SELECT * FROM ${t}`).map(r => Object.fromEntries(Object.entries(r).filter(([k]) => !HIDDEN.includes(k)))))
  return [
    `# Net worth tracker: everything (${today})`,
    'Amounts are SAR unless a currency is named. Computed figures come first (summary, forecast, trips), then every table in full. Read-only: to change data, use "Export for AI" in the app.',
    md.slice(md.indexOf('## Rules'), md.indexOf('## Tables')).trim(),
    mdBlock('Summary (computed)', summary, 2),
    mdBlock('Forecast (computed)', forecast, 2),
    mdBlock('Trips (computed)', trips, 2),
    '## Tables',
    ...tables.map(t => mdBlock(t === 'snapshots' ? 'snapshots (net-worth history: total = net worth; each row holds until the next)' : t, rows(t), 3))
  ].join('\n\n') + '\n'
}

// Daily net worth, breakdown spread into columns, keeping only the days something changed.
function history() {
  const r2 = v => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)
  let prev
  return all('SELECT date, total, breakdown FROM snapshots ORDER BY date')
    .map(s => Object.fromEntries(Object.entries({ date: s.date, total: s.total, ...JSON.parse(s.breakdown || '{}') }).map(([k, v]) => [k, r2(v)])))
    .filter(r => { const k = JSON.stringify({ ...r, date: 0 }); const keep = k !== prev; prev = k; return keep })
}

const isObj = x => x != null && typeof x === 'object' && !Array.isArray(x)
const isRows = x => Array.isArray(x) && x.length > 0 && x.every(isObj)
const num = v => (typeof v === 'number' && !Number.isInteger(v) ? Number(v.toPrecision(10)) : v)
const cell = v => (v == null ? '' : Array.isArray(v) && !isRows(v) ? v.map(num).join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(num(v)))
  .replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>')
function mdTable(rows) {
  const cols = [...new Set(rows.flatMap(Object.keys))].filter(c => rows.some(r => r[c] != null && r[c] !== ''))
  if (!cols.length) return '_None._'
  return [`| ${cols.join(' | ')} |`, `|${' --- |'.repeat(cols.length)}`, ...rows.map(r => `| ${cols.map(c => cell(r[c])).join(' | ')} |`)].join('\n')
}
// Any value as Markdown: plain fields as a list, lists of records as a table (or one section per
// record when records hold lists of their own, like a trip's categories), nested objects as sub-sections.
export function mdBlock(title, v, depth) {
  const h = `${'#'.repeat(Math.min(depth, 6))} ${title}`
  if (isRows(v)) {
    return v.some(r => Object.values(r).some(isRows))
      ? [h, ...v.map((r, i) => mdBlock(r.name || r.label || r.id || `#${i + 1}`, r, depth + 1))].join('\n\n')
      : `${h}\n\n${mdTable(v)}`
  }
  if (!isObj(v)) return `${h}\n\n${cell(v) || '_None._'}`
  const flat = Object.entries(v).filter(([, x]) => !isObj(x) && !isRows(x))
  const deep = Object.entries(v).filter(([, x]) => isObj(x) || isRows(x))
  return [h, flat.map(([k, x]) => `- ${k}: ${cell(x)}`).join('\n'), ...deep.map(([k, x]) => mdBlock(k, x, depth + 1))].filter(Boolean).join('\n\n')
}

// One value for one column → what gets stored, or a thrown reason.
function value(table, col, v) {
  if (v === undefined) throw new Error(`${col.name}: missing value`)
  if (typeof v === 'boolean') v = v ? 1 : 0
  if (v !== null && typeof v === 'object') {
    if (!/TEXT/i.test(col.type)) throw new Error(`${col.name}: expected a number or text`)
    v = JSON.stringify(v) // settings values and trip_items.original are JSON text
  }
  if (v !== null && /REAL|INT/i.test(col.type)) {
    if (!Number.isFinite(Number(v)) || v === '') throw new Error(`${col.name}: ${JSON.stringify(v)} is not a number`)
    v = Number(v)
  }
  if (v !== null && isDateCol(col.name) && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(`${col.name}: dates are YYYY-MM-DD`)
  const allowed = ENUMS[`${table}.${col.name}`]
  if (allowed && v !== null && !allowed.includes(v)) throw new Error(`${col.name} must be one of: ${allowed.join(', ')}`)
  return v
}

function applyOne(c) {
  if (!TABLES.includes(c.table)) throw new Error(`unknown table "${c.table}"`)
  const cols = columns(c.table)
  const pk = cols.find(x => x.pk)
  const textId = /TEXT/i.test(pk.type)
  const before = c.id == null ? null : get(`SELECT * FROM ${c.table} WHERE ${pk.name} = ?`, [c.id])

  if (c.delete) {
    if (!before) throw new Error(`no ${c.table} row ${c.id} to delete`)
    run(`DELETE FROM ${c.table} WHERE ${pk.name} = ?`, [c.id])
    return { action: 'delete', id: c.id, before }
  }
  if (!c.set || typeof c.set !== 'object' || Array.isArray(c.set)) throw new Error('needs "set" (or "delete": true)')
  const set = {}
  for (const [k, v] of Object.entries(c.set)) {
    const col = cols.find(x => x.name === k)
    if (!col) throw new Error(`${c.table} has no column "${k}"`)
    if (col.pk) throw new Error(`put the id in "id", not in "set"`)
    set[k] = value(c.table, col, v)
  }
  if (c.table === 'pending_items') {
    const row = { agreed: 1, status: 'confirmed', ...before, ...set }
    if (row.agreed === 0 && row.status === 'confirmed') throw new Error('a sum that is not agreed yet is "expected", not "confirmed"')
  }

  if (before) {
    const changed = Object.keys(set).filter(k => before[k] !== set[k])
    if (!changed.length) return { action: 'same', id: c.id }
    const stamp = cols.some(x => x.name === 'updated_at') && !('updated_at' in set) ? ", updated_at = datetime('now')" : ''
    run(`UPDATE ${c.table} SET ${changed.map(k => `${k} = ?`).join(', ')}${stamp} WHERE ${pk.name} = ?`,
      [...changed.map(k => set[k]), c.id])
    return { action: 'change', id: c.id, before: pick(before, changed), after: pick(set, changed), row: before }
  }
  // New row. Numeric ids are the database's to give; text ids (trips, trip items, settings) are chosen.
  if (c.id != null && !textId) throw new Error(`no ${c.table} row with id ${c.id} (leave "id" out to add one)`)
  if (textId && c.id == null) throw new Error(`${c.table} needs an "id" for a new row`)
  const row = textId ? { [pk.name]: c.id, ...set } : set
  const keys = Object.keys(row)
  const { lastInsertRowid } = run(`INSERT INTO ${c.table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, keys.map(k => row[k]))
  return { action: 'add', id: textId ? c.id : lastInsertRowid, after: set }
}

const pick = (o, keys) => Object.fromEntries(keys.map(k => [k, o[k]]))

export function checkEnvelope(doc) {
  if (!doc || doc.format !== FORMAT) return `not a handoff file (expected "format": "${FORMAT}")`
  if (!Array.isArray(doc.changes)) return '"changes" must be a list'
  if (doc.changes.length > 5000) return 'too many changes in one handoff (max 5000)'
  return null
}

// Every change, in order, each with its outcome or its error. Nothing is kept unless `commit` and
// no change failed; `afterLots(ids)` gets the holdings whose lots changed (to recompute them).
export function applyHandoff(doc, { commit = false, afterLots = () => {} } = {}) {
  return batch(() => {
    const results = doc.changes.map((c, i) => {
      const base = { i, table: c?.table, why: c?.why || '' }
      try { return { ...base, ...applyOne(c || {}) } } catch (e) { return { ...base, id: c?.id, error: e.message } }
    })
    if (commit) {
      if (results.some(r => r.error)) throw new Error('the handoff has errors; nothing was applied')
      const lotHoldings = new Set(results.filter(r => r.table === 'lots').flatMap(r => [r.before?.holding_id, r.row?.holding_id, r.after?.holding_id]).filter(x => x != null))
      afterLots([...lotHoldings])
    }
    return results
  }, { rollback: !commit })
}
