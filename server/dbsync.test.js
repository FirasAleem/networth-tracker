import test from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryDb, useDb, run, get, all } from './db.js'
import { applyDadClearingToDb, syncDadClearing, resetDadClearingSyncCache, applyCardsToDb, syncCards, resetCardsSyncCache, applyRefundsToDb, syncRefunds, resetRefundsSyncCache, settleRefundAtSource } from './dbsync.js'

test('applyDadClearingToDb updates open Dad card clearing item and ignores done items', () => {
  const mem = createMemoryDb(() => {})
  useDb(mem, () => {
    run(
      "INSERT INTO pending_items (id, label, amount, status, note, kind) VALUES (1, ?, 1000.50, 'confirmed', 'old note', 'cash')",
      ["Dad's card clearing"]
    )
    const r1 = applyDadClearingToDb({
      available: true,
      dadOwesSar: 1200.75,
      note: 'Live from Dollarbird: Saudi Main 2,000.50 + 100.25 pending inbox (3) less 900.00 expected refunds.',
    })
    assert.equal(r1.updated, true)
    assert.equal(r1.pendingItemId, 1)
    const row = get('SELECT amount, note, person, source_ref FROM pending_items WHERE id = 1')
    assert.equal(row.amount, 1200.75)
    assert.equal(row.person, 'Dad')
    assert.equal(row.source_ref, 'dad-clearing')
    assert.ok(row.note.startsWith('Live from Dollarbird:'))

    // Second apply with identical values should report updated=false
    const r2 = applyDadClearingToDb({ available: true, dadOwesSar: 1200.75, note: row.note })
    assert.equal(r2.updated, false)

    // A name typed on the row stays
    run("UPDATE pending_items SET person = 'Papa' WHERE id = 1")
    applyDadClearingToDb({ available: true, dadOwesSar: 7000, note: row.note })
    assert.equal(get('SELECT person FROM pending_items WHERE id = 1').person, 'Papa')

    // Marked done: should not modify
    run("UPDATE pending_items SET status = 'done' WHERE id = 1")
    const r3 = applyDadClearingToDb({ available: true, dadOwesSar: 100.0, note: 'should not apply' })
    assert.equal(r3.updated, false)
    assert.equal(r3.reason, 'no_open_pending_row')
  })
})

test('syncDadClearing fetches from DBSYNC_URL and degrades cleanly on network failure', async () => {
  resetDadClearingSyncCache()
  const mem = createMemoryDb(() => {})
  await new Promise((resolve, reject) => {
    useDb(mem, () => {
      run(
        "INSERT INTO pending_items (id, label, amount, status, note, kind) VALUES (1, ?, 1000.50, 'confirmed', 'old', 'cash')",
        ["Dad's card clearing"]
      )
      syncDadClearing({
        force: true,
        dbsyncUrl: 'http://dbsync.test',
        fetchImpl: async () => ({
          ok: true,
          json: async () => ({
            available: true,
            dadOwesSar: 1200.75,
            mainBalanceSar: -2000.50,
            pendingDeltaSar: -100.25,
            pendingCount: 3,
            expectedRefundsSar: 900.00,
            mcpOnline: true,
            note: 'Live from Dollarbird: test.',
          }),
        }),
      })
        .then(res => {
          assert.equal(res.synced, true)
          assert.equal(res.dadOwesSar, 1200.75)
          assert.equal(get('SELECT amount FROM pending_items WHERE id = 1').amount, 1200.75)
          return syncDadClearing({
            force: true,
            dbsyncUrl: 'http://dbsync.test',
            fetchImpl: async () => { throw new Error('ECONNREFUSED') },
          })
        })
        .then(res2 => {
          assert.equal(res2.synced, false)
          assert.match(res2.error, /ECONNREFUSED/)
          resolve()
        })
        .catch(reject)
    })
  })
})

test('a request made while the feed is still answering waits for that answer', async () => {
  resetDadClearingSyncCache()
  let calls = 0
  let answer
  const opts = {
    dbsyncUrl: 'http://dbsync.test',
    fetchImpl: () => { calls += 1; return new Promise(resolve => { answer = () => resolve({ ok: true, json: async () => ({ available: false, reason: 'test' }) }) }) },
  }
  const first = syncDadClearing(opts)
  const second = syncDadClearing(opts)
  answer()
  assert.equal((await second).error, 'test')
  assert.equal(await first, await second)
  assert.equal(calls, 1)
})

// Card figures as the review app returns them. Cards and amounts are made up.
const figure = (card, over = {}) => ({ card, available: 6500, asOf: '2027-03-10T14:00:00+03:00', due: { amount: 1200.5, date: '2027-04-05', typed: false }, unseen: false, ...over })
const cardRow = last4 => get('SELECT available, available_as_of, statement_due, statement_due_date FROM cards WHERE last4 = ?', [last4])

test('applyCardsToDb follows the bank-text figures by last four digits and leaves other cards alone', () => {
  resetCardsSyncCache()
  useDb(createMemoryDb(() => {}), () => {
    run("INSERT INTO cards (id, name, last4, credit_limit, available, available_as_of, statement_due, statement_due_date) VALUES (1, 'Blue', '1111', 10000, 7000, '2027-03-08', 900, '2027-03-05')")
    run("INSERT INTO cards (id, name, last4, credit_limit, available, available_as_of) VALUES (2, 'Green', '2222', 5000, 4000, '2027-03-08')")
    const r = applyCardsToDb({ cards: [figure('1111'), figure('3333'), figure('2222', { available: null, asOf: null, due: null })] }, '2027-03-10')
    assert.deepEqual(r, { cardIds: [1], updated: 1 })
    assert.deepEqual({ ...cardRow('1111') }, { available: 6500, available_as_of: '2027-03-10', statement_due: 1200.5, statement_due_date: '2027-04-05' })
    assert.equal(cardRow('2222').available, 4000)
    assert.equal(all('SELECT id FROM cards').length, 2) // a card the tracker does not have is never added
  })
})

test('a figure typed here holds until the bank texts about the card again', () => {
  resetCardsSyncCache()
  useDb(createMemoryDb(() => {}), () => {
    run("INSERT INTO cards (id, name, last4, credit_limit, available, available_as_of) VALUES (1, 'Blue', '1111', 10000, 7000, '2027-03-08')")
    applyCardsToDb({ cards: [figure('1111')] }, '2027-03-10')
    run("UPDATE cards SET available = 6400, statement_due = 1000 WHERE id = 1")
    assert.equal(applyCardsToDb({ cards: [figure('1111')] }, '2027-03-10').updated, 0)
    assert.equal(cardRow('1111').available, 6400)
    assert.equal(cardRow('1111').statement_due, 1000)
    applyCardsToDb({ cards: [figure('1111', { available: 6100, asOf: '2027-03-11T09:00:00+03:00' })] }, '2027-03-11')
    assert.deepEqual({ ...cardRow('1111') }, { available: 6100, available_as_of: '2027-03-11', statement_due: 1200.5, statement_due_date: '2027-04-05' })

    // Typed for a later day than the latest text: the available figure stays, the statement still follows
    run("UPDATE cards SET available = 5000, available_as_of = '2027-03-14' WHERE id = 1")
    applyCardsToDb({ cards: [figure('1111', { available: 6000, asOf: '2027-03-12T09:00:00+03:00', due: { amount: 700, date: '2027-04-05' } })] }, '2027-03-12')
    assert.deepEqual({ ...cardRow('1111') }, { available: 5000, available_as_of: '2027-03-14', statement_due: 700, statement_due_date: '2027-04-05' })
  })
})

test('nothing is due once the date has passed, unless a statement may be out with no text', () => {
  resetCardsSyncCache()
  useDb(createMemoryDb(() => {}), () => {
    run("INSERT INTO cards (id, name, last4, credit_limit, available, available_as_of, statement_due, statement_due_date) VALUES (1, 'Blue', '1111', 10000, 7000, '2027-03-08', 900, '2027-04-05')")
    applyCardsToDb({ cards: [figure('1111', { due: null, unseen: true })] }, '2027-04-13')
    assert.equal(cardRow('1111').statement_due, 900)
    applyCardsToDb({ cards: [figure('1111', { due: null, unseen: false })] }, '2027-04-07')
    assert.deepEqual([cardRow('1111').statement_due, cardRow('1111').statement_due_date], [0, null])
    applyCardsToDb({ cards: [figure('1111', { due: { amount: 0, date: '2027-05-05', typed: true } })] }, '2027-04-13')
    assert.deepEqual([cardRow('1111').statement_due, cardRow('1111').statement_due_date], [0, '2027-05-05'])
  })
})

test('syncCards reads /api/cards and keeps the last figures when the review app is unreachable', async () => {
  resetCardsSyncCache()
  const mem = createMemoryDb(() => {})
  useDb(mem, () => run("INSERT INTO cards (id, name, last4, credit_limit, available, available_as_of) VALUES (1, 'Blue', '1111', 10000, 7000, '2027-03-08')"))
  const urls = []
  const ok = await useDb(mem, () => syncCards({ force: true, dbsyncUrl: 'http://dbsync.test/', fetchImpl: async url => { urls.push(url); return { ok: true, json: async () => ({ ok: true, cards: [figure('1111')] }) } } }))
  assert.deepEqual(urls, ['http://dbsync.test/api/cards'])
  assert.deepEqual([ok.synced, ok.cardIds, ok.updated, ok.error], [true, [1], 1, null])
  assert.equal((await useDb(mem, () => syncCards({ dbsyncUrl: 'http://dbsync.test', fetchImpl: async () => { throw new Error('not called inside the minute') } }))).synced, true)
  const down = await useDb(mem, () => syncCards({ force: true, dbsyncUrl: 'http://dbsync.test', fetchImpl: () => { throw new Error('ECONNREFUSED') } }))
  assert.deepEqual([down.synced, down.cardIds, down.updated], [false, [1], 0])
  assert.match(down.error, /ECONNREFUSED/)
  assert.equal(useDb(mem, () => cardRow('1111')).available, 6500)
  const back = await useDb(mem, () => syncCards({ force: true, dbsyncUrl: 'http://dbsync.test', fetchImpl: async () => ({ ok: false, status: 502 }) }))
  assert.match(back.error, /502/)
  assert.equal(await syncCards({ force: true, dbsyncUrl: '' }), back) // not configured: nothing changes
})

// Refunds as the review app lists them. Shops, cards and amounts are made up.
const refund = (id, card, amount, shop = 'Bean House') => ({ id, card, amount, shop })
const credits = () => all("SELECT id, label, amount, status, card_id, source_ref FROM pending_items WHERE kind = 'card_credit' ORDER BY id").map(r => ({ ...r }))

test('applyRefundsToDb takes over a refund typed here, adds a new one, and closes what the review app no longer lists', () => {
  useDb(createMemoryDb(() => {}), () => {
    run("INSERT INTO cards (id, name, last4, credit_limit) VALUES (1, 'Blue', '1111', 10000), (2, 'Green', '2222', 5000)")
    run("INSERT INTO pending_items (id, label, amount, status, kind, card_id) VALUES (5, 'Airline refund, second half', 900, 'expected', 'card_credit', 1)")
    run("INSERT INTO pending_items (id, label, amount, status, kind, card_id) VALUES (6, 'Typed here only', 40, 'expected', 'card_credit', 2)")
    const list = [refund('71', '1111', 900, 'Airline'), refund('72', '2222', 80), refund('73', '9999', 12), refund('74', null, 30)]
    assert.deepEqual(applyRefundsToDb({ available: true, refunds: list }), { followed: 2, added: 1, closed: 0 })
    assert.deepEqual(credits(), [
      { id: 5, label: 'Airline refund, second half', amount: 900, status: 'expected', card_id: 1, source_ref: 'dollarbird:71' },
      { id: 6, label: 'Typed here only', amount: 40, status: 'expected', card_id: 2, source_ref: null },
      { id: 7, label: 'Bean House refund', amount: 80, status: 'expected', card_id: 2, source_ref: 'dollarbird:72' },
    ])
    assert.deepEqual(applyRefundsToDb({ available: true, refunds: list }), { followed: 2, added: 0, closed: 0 })

    // The review app could not read Dollarbird: nothing closes on a blank list
    assert.deepEqual(applyRefundsToDb({ available: false, refunds: [] }), { followed: 0, added: 0, closed: 0 })
    assert.deepEqual(credits().map(r => r.status), ['expected', 'expected', 'expected'])

    // The bank texted about the airline refund, and the other changed amount and card
    assert.deepEqual(applyRefundsToDb({ available: true, refunds: [refund('72', '1111', 75.5)] }), { followed: 1, added: 0, closed: 1 })
    assert.deepEqual(credits().map(r => [r.id, r.status, r.amount, r.card_id]), [[5, 'done', 900, 1], [6, 'expected', 40, 2], [7, 'expected', 75.5, 1]])
    // Reopened there ("Not This One"): open here again
    applyRefundsToDb({ available: true, refunds: [refund('71', '1111', 900), refund('72', '1111', 75.5)] })
    assert.equal(credits()[0].status, 'expected')
  })
})

test('syncRefunds reads /api/refunds, and a refund closed here is closed in the review app first', async () => {
  resetRefundsSyncCache()
  const mem = createMemoryDb(() => {})
  useDb(mem, () => run("INSERT INTO cards (id, name, last4, credit_limit) VALUES (1, 'Blue', '1111', 10000)"))
  const urls = []
  const ok = await useDb(mem, () => syncRefunds({ force: true, dbsyncUrl: 'http://dbsync.test/', fetchImpl: async url => { urls.push(url); return { ok: true, json: async () => ({ ok: true, available: true, refunds: [refund('71', '1111', 900)] }) } } }))
  assert.deepEqual(urls, ['http://dbsync.test/api/refunds'])
  assert.deepEqual([ok.synced, ok.added, ok.error], [true, 1, null])
  const down = await useDb(mem, () => syncRefunds({ force: true, dbsyncUrl: 'http://dbsync.test', fetchImpl: () => { throw new Error('ECONNREFUSED') } }))
  assert.deepEqual([down.synced, down.error], [false, 'ECONNREFUSED'])
  assert.equal(useDb(mem, () => credits())[0].status, 'expected')

  const calls = []
  const reply = (ok, body = {}) => async (url, init) => { calls.push(`${init.method} ${url}`); return { ok, status: ok ? 200 : 400, json: async () => body } }
  const row = { source_ref: 'dollarbird:71' }
  assert.equal(await settleRefundAtSource(row, 'arrived', { dbsyncUrl: 'http://dbsync.test', fetchImpl: reply(true) }), null)
  assert.deepEqual(calls, ['POST http://dbsync.test/api/refunds/71/arrived'])
  assert.equal(await settleRefundAtSource(row, 'remove', { dbsyncUrl: 'http://dbsync.test', fetchImpl: reply(false, { error: 'That refund is no longer waiting' }) }), null)
  assert.equal(await settleRefundAtSource(row, 'arrived', { dbsyncUrl: 'http://dbsync.test', fetchImpl: reply(false, { error: 'Dollarbird is offline' }) }), 'Dollarbird is offline')
  assert.equal(await settleRefundAtSource({ source_ref: null }, 'arrived', { dbsyncUrl: 'http://dbsync.test', fetchImpl: () => { throw new Error('not called') } }), null)
})
