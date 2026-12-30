import { DatabaseSync } from 'node:sqlite'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { AsyncLocalStorage } from 'async_hooks'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'networth.db')

const dataDir = path.dirname(dbPath)
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true })

let db // the real, persisted database
// Demo mode: a request can run against another (in-memory) database. all/get/run use whichever
// database the current request is bound to; only the real one is ever written to disk.
const scope = new AsyncLocalStorage()
const cur = () => scope.getStore() || db

const cleanParams = params => params.map(v => (v === undefined ? null : v))
const plainRow = row => (row ? { ...row } : null)

export async function initSql() {
  // No-op: node:sqlite is built into Node 22 (kept exported for existing callers/tests).
}

export async function initDb() {
  db = new DatabaseSync(dbPath)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;')
  migrate(db)

  const row = db.prepare('SELECT COUNT(*) AS c FROM cash_accounts').get()
  if (!row || row.c === 0) {
    await seedPortfolio()
  }
  return db
}

// A fresh in-memory database with the current schema, filled by `fill` (see demo-data.js).
export function createMemoryDb(fill) {
  const d = new DatabaseSync(':memory:')
  migrate(d)
  useDb(d, () => batch(fill))
  return d
}

// Run fn (and everything async it starts) against database d.
export const useDb = (d, fn) => scope.run(d, fn)

const columns = (d, table) => d.prepare(`PRAGMA table_info(${table})`).all().map(r => r.name)
function addColumns(d, table, cols) {
  const have = columns(d, table)
  for (const [col, type] of Object.entries(cols)) {
    if (!have.includes(col)) d.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`)
  }
}

function migrate(d) {
  d.exec(`
    CREATE TABLE IF NOT EXISTS holdings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticker TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      quantity REAL NOT NULL,
      cost_price REAL NOT NULL,
      purchase_date TEXT,
      account TEXT NOT NULL DEFAULT 'Default',
      currency TEXT NOT NULL DEFAULT 'USD',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    )
  `)
  // dividend_extra: shares whose dividends you also receive without owning them (counted in the
  // dividend forecast only, never in the holding's value).
  addColumns(d, 'holdings', { dividend_extra: 'REAL NOT NULL DEFAULT 0' })
  // Purchase lots: multiple dated buys per holding. The holding row stays the
  // aggregate (summed qty + weighted-avg cost), recomputed from its lots.
  d.exec(`
    CREATE TABLE IF NOT EXISTS lots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      holding_id INTEGER NOT NULL,
      quantity REAL NOT NULL,
      cost_price REAL NOT NULL,
      purchase_date TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `)
  d.exec(`
    CREATE TABLE IF NOT EXISTS cash_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      pending REAL NOT NULL DEFAULT 0,
      type TEXT NOT NULL DEFAULT 'bank', -- bank | physical | other | savings | deposit
      currency TEXT NOT NULL DEFAULT 'SAR',
      profit_rate REAL,                  -- annual %, savings/deposit
      payout TEXT,                       -- monthly | daily (savings)
      start_date TEXT,                   -- deposit term
      maturity_date TEXT,
      expected_profit REAL,              -- deposit: total at maturity; savings: per month
      profit_only INTEGER NOT NULL DEFAULT 0, -- 1 = not my money: only the profit counts (savings/deposit)
      updated_at TEXT DEFAULT (datetime('now'))
    )
  `)
  // Older databases predate these columns. `include` 0 = unverified balance, shown but not counted.
  addColumns(d, 'cash_accounts', {
    pending: 'REAL NOT NULL DEFAULT 0',
    profit_rate: 'REAL', payout: 'TEXT', start_date: 'TEXT', maturity_date: 'TEXT', expected_profit: 'REAL',
    profit_only: 'INTEGER NOT NULL DEFAULT 0',
    include: 'INTEGER NOT NULL DEFAULT 1',
    note: 'TEXT',
    reward_monthly: 'REAL' // savings: loyalty rewards worth this much SAR a month (forecast only)
  })
  // Credit-card installment plans: `total` split into `count` monthly payments, `paid` ticked off by hand.
  d.exec(`
    CREATE TABLE IF NOT EXISTS installments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      total REAL NOT NULL,
      count INTEGER NOT NULL,
      paid INTEGER NOT NULL DEFAULT 0,
      first_due TEXT,
      monthly_pct REAL,                  -- NULL: equal split; else % of total a month, then a balloon (SNB Smart Payment Plan)
      created_at TEXT DEFAULT (datetime('now'))
    )
  `)
  addColumns(d, 'installments', { monthly_pct: 'REAL', card_id: 'INTEGER' })
  d.exec(`
    CREATE TABLE IF NOT EXISTS snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL UNIQUE,
      total REAL NOT NULL,
      breakdown TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `)
  d.exec(`
    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      category TEXT,
      description TEXT,
      amount REAL NOT NULL,
      type TEXT NOT NULL DEFAULT 'expense',
      account TEXT NOT NULL DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    )
  `)
  addColumns(d, 'transactions', { account: "TEXT NOT NULL DEFAULT ''" })

  // Key/value settings (FX reference rates, manual FX override, chosen debt settlement routes).
  d.exec('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)')

  // Trips. A trip's personal cost = money you put in (funding items) + what you still owe its
  // shared-expense groups (trip_groups.net_due). Items only split that total into categories.
  d.exec(`
    CREATE TABLE IF NOT EXISTS trips (
      id TEXT PRIMARY KEY,
      parent_id TEXT,                    -- a leg of a parent trip; costs roll up to the parent once
      name TEXT NOT NULL,
      start_date TEXT,
      end_date TEXT,
      date_note TEXT,
      places TEXT,
      note TEXT,
      sort INTEGER NOT NULL DEFAULT 0
    )
  `)
  // Official Splitwise/Splid group balances for a trip, in the group's currency.
  d.exec(`
    CREATE TABLE IF NOT EXISTS trip_groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trip_id TEXT NOT NULL,
      name TEXT NOT NULL,
      currency TEXT NOT NULL,
      personal_share REAL NOT NULL,      -- your share of the group's expenses
      user_paid REAL NOT NULL DEFAULT 0, -- what you paid into the group (covers others' shares)
      net_due REAL NOT NULL DEFAULT 0,   -- still owed by you (share − paid, per the group's balance)
      note TEXT
    )
  `)
  // One line of trip evidence. kind: funding (money you allocated to the trip), transfer (the posted
  // top-up behind a funding item), shared (your share of one group expense), card (a posted card
  // transaction). `counts` 1 = a named personal cost (funding/card); shared rows always count via
  // their group. `original` keeps the imported values so an edit can be reset.
  d.exec(`
    CREATE TABLE IF NOT EXISTS trip_items (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      category TEXT,
      title TEXT NOT NULL DEFAULT '',
      date TEXT,
      posted_date TEXT,
      currency TEXT NOT NULL DEFAULT 'SAR',
      gross REAL,                        -- group bill / posted amount (net of credits) / funding amount
      share REAL,                        -- shared: your share (group currency); card: personal SAR if partial
      paid REAL,                         -- shared: what you paid of it
      counts INTEGER NOT NULL DEFAULT 0,
      group_name TEXT,
      link TEXT,                         -- related item id (card ↔ shared match, transfer → funding)
      confidence TEXT,
      source TEXT,
      note TEXT,
      original TEXT,
      edited_at TEXT
    )
  `)
  // Money owed to people. Rows with a `route` only apply when that settlement route is chosen for
  // the creditor (e.g. settle a carried balance in EUR or in USD); rows without one always apply.
  d.exec(`
    CREATE TABLE IF NOT EXISTS debts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      creditor TEXT NOT NULL,
      label TEXT NOT NULL,
      currency TEXT NOT NULL,
      amount REAL NOT NULL,
      route TEXT,
      note TEXT,
      sort INTEGER NOT NULL DEFAULT 0
    )
  `)
  // Confirmed or expected cash movements that haven't happened yet. amount: + money in, − money out.
  // installment_id: paying this also pays that plan's next installment (e.g. a card statement).
  // Credit cards: the limit, and the latest available credit you saw (used = limit − available,
  // which includes installment plans and pending authorisations). statement_due is the billed amount
  // still to pay (0 once paid); it goes into the forecast on statement_due_date.
  d.exec(`CREATE TABLE IF NOT EXISTS cards (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, last4 TEXT, credit_limit REAL NOT NULL DEFAULT 0,
    available REAL, available_as_of TEXT, statement_due REAL NOT NULL DEFAULT 0, statement_due_date TEXT,
    annual_fee REAL, note TEXT, sort INTEGER NOT NULL DEFAULT 0
  )`)
  // Loyalty balances (points, miles). Never counted as money; value_per_unit only for display.
  d.exec(`CREATE TABLE IF NOT EXISTS rewards (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, card_id INTEGER, unit TEXT NOT NULL DEFAULT 'points',
    balance REAL NOT NULL DEFAULT 0, value_per_unit REAL, as_of TEXT, note TEXT
  )`)
  addColumns(d, 'rewards', { history: 'TEXT' }) // vouchers by year as JSON (src/lib/rewardHistory.js); shown, never counted
  // Browsers paired with a one-time link (devices.js); only a hash of each token is kept.
  d.exec(`CREATE TABLE IF NOT EXISTS devices (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, created_at TEXT DEFAULT (datetime('now'))
  )`)
  d.exec(`
    CREATE TABLE IF NOT EXISTS pending_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      label TEXT NOT NULL,
      amount REAL NOT NULL,
      date TEXT,
      status TEXT NOT NULL DEFAULT 'confirmed', -- confirmed | expected | done
      installment_id INTEGER,
      note TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `)
  // kind 'card_credit': a refund due onto card_id. It lowers what that card owes and is never bank cash.
  addColumns(d, 'pending_items', { kind: "TEXT NOT NULL DEFAULT 'cash'", card_id: 'INTEGER' })
  // source_ref: set on a refund that follows the review app's list (dbsync.js), so it closes there and here together
  addColumns(d, 'pending_items', { source_ref: 'TEXT' })
  // person: who owes it (money in). since_date: when the wait began; blank means the day it was added.
  // agreed 0: they have not agreed to the sum yet, so it can't be confirmed.
  addColumns(d, 'pending_items', { person: 'TEXT', since_date: 'TEXT', agreed: 'INTEGER NOT NULL DEFAULT 1' })
}


// Load seed data from the gitignored seed-data.js (real portfolio) if present,
// otherwise fall back to the committed seed-data.example.js sample.
async function loadSeedData() {
  try {
    return await import('./seed-data.js')
  } catch {
    return await import('./seed-data.example.js')
  }
}

async function seedPortfolio() {
  const { cashAccounts = [], holdings = [] } = await loadSeedData()

  const cash = db.prepare('INSERT INTO cash_accounts (name, amount, pending, type, currency) VALUES (?, ?, ?, ?, ?)')
  for (const c of cashAccounts) {
    cash.run(c.name, c.amount || 0, c.pending || 0, c.type || 'bank', c.currency || 'SAR')
  }

  const h = db.prepare('INSERT INTO holdings (ticker, name, quantity, cost_price, purchase_date, account, currency) VALUES (?, ?, ?, ?, ?, ?, ?)')
  for (const x of holdings) {
    h.run(x.ticker, x.name || '', x.quantity, x.cost_price, x.purchase_date || null, x.account || 'Default', x.currency || 'USD')
  }
}

// Native node:sqlite persists directly via WAL; kept exported for compatibility.
export function save() {}

// Run several writes as one transaction; a throw rolls all back.
// `rollback`: a dry run — fn sees its own writes, then everything is undone.
export function batch(fn, { rollback = false } = {}) {
  const d = cur()
  d.exec('BEGIN')
  try {
    const out = fn()
    d.exec(rollback ? 'ROLLBACK' : 'COMMIT')
    return out
  } catch (e) {
    d.exec('ROLLBACK')
    throw e
  }
}

// Online consistent single-file snapshot to data/backups/<name> (safe under WAL mode).
export function backupCopy(name) {
  const dir = path.join(dataDir, 'backups')
  fs.mkdirSync(dir, { recursive: true })
  const dest = path.join(dir, name)
  if (fs.existsSync(dest)) fs.unlinkSync(dest)
  db.exec(`VACUUM INTO '${dest.replaceAll("'", "''")}'`)
  return `backups/${name}`
}

export function all(sql, params = []) {
  const stmt = cur().prepare(sql)
  return stmt.all(...cleanParams(params)).map(plainRow)
}

export function get(sql, params = []) {
  const stmt = cur().prepare(sql)
  return plainRow(stmt.get(...cleanParams(params)))
}

export function run(sql, params = []) {
  const stmt = cur().prepare(sql)
  const info = stmt.run(...cleanParams(params))
  return { lastInsertRowid: Number(info.lastInsertRowid) }
}

export function getSetting(key, fallback = null) {
  const row = get('SELECT value FROM settings WHERE key = ?', [key])
  if (!row) return fallback
  try { return JSON.parse(row.value) } catch { return fallback }
}

export function setSetting(key, value) {
  if (value === null || value === undefined) return run('DELETE FROM settings WHERE key = ?', [key])
  run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, JSON.stringify(value)])
}
