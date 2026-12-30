import test from 'node:test'
import assert from 'node:assert/strict'
import { initSql, createMemoryDb, useDb, run, get, all } from './db.js'
import { applyHandoff, checkEnvelope, exportMarkdown, fullExport, fullMarkdown, mdBlock } from './handoff.js'

await initSql()
const fresh = () => createMemoryDb(() => {
  run("INSERT INTO cash_accounts (name, amount, type) VALUES ('Bank', 1000, 'bank')")
  run("INSERT INTO holdings (ticker, quantity, cost_price, currency) VALUES ('X', 10, 5, 'USD')")
  run('INSERT INTO lots (holding_id, quantity, cost_price) VALUES (1, 10, 5)')
  run("INSERT INTO pending_items (label, amount) VALUES ('Refund', 50)")
  run("INSERT INTO trips (id, name) VALUES ('ski', 'Ski — 5$&')")
})
const doc = changes => ({ format: 'networth-handoff', version: 1, changes })

const good = doc([
  { table: 'cash_accounts', id: 1, set: { amount: 1200.5, name: 'Bank' }, why: 'statement' },
  { table: 'transactions', set: { date: '2026-12-03', amount: 9000, type: 'income', account: 'Bank' } },
  { table: 'trip_items', id: 'ski_c1', set: { trip_id: 'ski', kind: 'card', gross: 80, counts: true } },
  { table: 'pending_items', id: 1, set: { status: 'done' } },
  { table: 'lots', id: 1, set: { quantity: 12 } },
  { table: 'cash_accounts', id: 1, set: { type: 'bank' } }
])

test('a preview reports every change and keeps none of them', () => {
  const d = fresh()
  useDb(d, () => {
    const r = applyHandoff(good)
    assert.deepEqual(r.map(x => x.action), ['change', 'add', 'add', 'change', 'change', 'same'])
    assert.deepEqual([r[0].before, r[0].after], [{ amount: 1000 }, { amount: 1200.5 }]) // unchanged name isn't listed
    assert.equal(r[2].id, 'ski_c1')
    assert.equal(get('SELECT amount FROM cash_accounts').amount, 1000)
    assert.equal(all('SELECT * FROM transactions').length, 0)
  })
})

test('applying keeps everything, as one transaction, and reports the holdings whose lots changed', () => {
  const d = fresh()
  useDb(d, () => {
    let lots
    applyHandoff(good, { commit: true, afterLots: ids => (lots = ids) })
    assert.equal(get('SELECT amount FROM cash_accounts').amount, 1200.5)
    assert.equal(get("SELECT counts FROM trip_items WHERE id = 'ski_c1'").counts, 1)
    assert.equal(get('SELECT status FROM pending_items').status, 'done')
    assert.deepEqual(lots, [1])
  })
})

test('bad changes are reported one by one, and an apply with any of them changes nothing', () => {
  const d = fresh()
  const bad = doc([
    { table: 'cash_accounts', id: 1, set: { amount: 5 } },
    { table: 'snapshots', set: { date: '2026-01-01', total: 1 } },
    { table: 'cash_accounts', id: 1, set: { colour: 'red' } },
    { table: 'cash_accounts', id: 1, set: { currency: 'EUR' } },
    { table: 'transactions', set: { date: '03/12/2026', amount: 1, type: 'income' } },
    { table: 'transactions', set: { date: '2026-12-03', amount: 'lots', type: 'income' } },
    { table: 'debts', id: 99, set: { amount: 1 } },
    { table: 'trips', set: { name: 'No id' } },
    { table: 'debts', id: 99, delete: true },
    { table: 'cash_accounts', set: { amount: 1 } } // name is required (NOT NULL)
  ])
  useDb(d, () => {
    const r = applyHandoff(bad)
    assert.equal(r[0].error, undefined)
    assert.equal(r.slice(1).filter(x => x.error).length, 9, JSON.stringify(r.map(x => x.error)))
    assert.throws(() => applyHandoff(bad, { commit: true }), /nothing was applied/)
    assert.equal(get('SELECT amount FROM cash_accounts').amount, 1000)
  })
})

test('the envelope is checked, and the export carries the data verbatim', () => {
  assert.match(checkEnvelope({ changes: [] }), /not a handoff/)
  assert.match(checkEnvelope({ format: 'networth-handoff' }), /must be a list/)
  assert.equal(checkEnvelope(doc([])), null)
  useDb(fresh(), () => {
    const md = exportMarkdown('2026-12-01')
    assert.match(md, /Exported 2026-12-01\. No handoff has been applied yet\./)
    assert.ok(md.includes('Ski — 5$&'))
    assert.match(md, /- `trips`: id, parent_id/)
    assert.match(md, /- `settings`: key \(id\), value/)
    assert.doesNotMatch(md, /"snapshots"/)
  })
})

test('the full export has every table but the paired-browser tokens, plus the summary, forecast and rules', () => {
  useDb(fresh(), () => {
    run("INSERT INTO devices (id, name, token_hash) VALUES ('d1', 'Phone', 'secret-hash')")
    run("INSERT INTO snapshots (date, total) VALUES ('2026-01-01', 5)")
    const x = fullExport({ today: '2026-12-01', summary: { gross: 1 }, forecast: { events: [] } })
    assert.equal(x.format, 'networth-full-export')
    assert.deepEqual(x.tables.snapshots.map(r => r.total), [5])
    assert.equal('devices' in x.tables || 'devices' in x.schema, false)
    assert.ok(!JSON.stringify(x).includes('secret-hash'))
    assert.equal(x.tables.trips[0].name, 'Ski — 5$&')
    assert.match(x.rules, /^## Rules/)
    assert.deepEqual([x.summary.gross, x.forecast.events], [1, []])
  })
})

test('the Markdown export has every table but the tokens, plus computed figures, in sections', () => {
  useDb(fresh(), () => {
    run("INSERT INTO devices (id, name, token_hash) VALUES ('d1', 'Phone', 'secret-hash')")
    run(`INSERT INTO snapshots (date, total, breakdown) VALUES ('2026-01-01', 5, '{"cash":5}'), ('2026-01-02', 5, '{"cash":5}'), ('2026-01-03', 7.004, '{"cash":7}')`)
    const md = fullMarkdown({ today: '2026-12-01', summary: { gross: 1 }, forecast: { events: [] }, trips: { trips: [{ name: 'Ski', total: 9, categories: [{ name: 'Food', amount: 9 }] }] } })
    assert.ok(!md.includes('secret-hash') && !md.includes('## devices'))
    for (const s of ['## Rules', '## Summary (computed)', '- gross: 1', '#### Ski', '| Food | 9 |', '### cash_accounts', '| Bank |', 'Ski — 5$&']) assert.ok(md.includes(s), s)
    assert.match(md, /\| 2026-01-01 \| 5 \| 5 \|\n\| 2026-01-03 \| 7 \| 7 \|/) // unchanged day left out
  })
  assert.equal(mdBlock('T', [{ a: 'x|y', b: 'l1\nl2', c: [1, 2] }], 2), '## T\n\n| a | b | c |\n| --- | --- | --- |\n| x\\|y | l1<br>l2 | 1, 2 |')
})

test('a sum that is not agreed can not come in as confirmed', () => {
  useDb(fresh(), () => {
    const add = set => applyHandoff(doc([{ table: 'pending_items', set: { label: 'Claim', amount: 5, ...set } }]))[0].error
    assert.match(add({ agreed: 0 }), /not agreed/)
    assert.equal(add({ agreed: 0, status: 'expected' }), undefined)
    assert.match(applyHandoff(doc([{ table: 'pending_items', id: 1, set: { agreed: 0 } }]))[0].error, /not agreed/)
  })
})
