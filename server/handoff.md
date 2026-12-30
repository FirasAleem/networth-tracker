# Net worth tracker — update request

Exported {{today}}. {{last}}

You're helping keep a personal net worth tracker up to date. With this file you have new
material from its owner: bank statements, SMS alerts, screenshots, app exports, notes. Work
out what changed compared with the current data at the end of this file, and answer with
**one JSON file** (`handoff-YYYY-MM-DD.json`) that the tracker imports. The owner previews
every change before it's applied.

## What to produce

```json
{
  "format": "networth-handoff",
  "version": 1,
  "as_of": "2026-12-20",
  "note": "SNB and Vision statements to 20 Dec; Japan trip added.",
  "changes": [
    { "table": "cash_accounts", "id": 2, "set": { "amount": 18250.4 }, "why": "SNB statement closing balance, 20 Dec" },
    { "table": "transactions", "set": { "date": "2026-12-03", "description": "Salary", "category": "Income", "amount": 9000, "type": "income", "account": "Bank" }, "why": "SNB statement, 3 Dec" },
    { "table": "pending_items", "id": 5, "set": { "status": "done" }, "why": "Refund arrived 9 Dec (SMS)" },
    { "table": "trips", "id": "japan_2027", "set": { "name": "Japan", "start_date": "2027-03-02", "end_date": "2027-03-12" }, "why": "Flight booking email" },
    { "table": "debts", "id": 3, "delete": true, "why": "Settled 12 Dec (transfer in the SNB statement)" }
  ],
  "questions": ["Is the 1,200 transfer on 14 Dec a loan or a trip top-up?"]
}
```

- `id` + `set`: change those columns on that row. List only the columns that change.
- No `id` + `set`: add a row; numeric ids are assigned by the tracker.
- `trips`, `trip_items` and `settings` have text ids. For a new row choose one (short,
  lowercase, like the existing ones); an `id` that doesn't exist yet adds that row.
- `id` + `"delete": true`: remove the row. For pending items prefer `"status": "done"`.
- `why` on every change: short, naming the source (which statement, SMS or screenshot, and its date).
- `questions`: whatever the material doesn't settle. Leave it out of `changes` rather than guess.
- Dates are `YYYY-MM-DD`. Amounts are plain numbers in the row's currency.

## Rules

1. **Only what's new or different.** Check the current data before adding anything. A
   transaction, trip item or pending item that's already there (same date and amount, similar
   description) is not added again.
2. **Balances are point-in-time.** Set `cash_accounts.amount` to the latest balance the material
   shows and give its date in `why`. Paid savings profit is part of that balance; don't add it
   again elsewhere.
3. **Transactions** are the ledger behind the balance-history chart. `amount` is always positive;
   `type` (`income` / `expense`) gives the direction. Use the existing `account` names and categories.
4. **Holdings**: `quantity` and `cost_price` (in the holding's currency). If a holding has `lots`,
   change the lots; the holding is recomputed from them. Prices are live; never enter them.
5. **Pending items** are money still to move: `amount` positive in, negative out. `confirmed` =
   amount and date are certain, `expected` = likely. Mark them `done` once they happen.
   Money someone owes the owner has their name in `person` and the day the wait began in `since_date`;
   `agreed: 0` means they dispute the sum, and such an item is `expected`, never `confirmed`.
6. **Installments**: raise `paid` when a payment shows on a statement. `card_id` is the card the plan is on.
   **Cards**: `credit_limit`, and `available` (the available credit the bank app shows) with its date in
   `available_as_of`; used = limit − available, which already includes installment plans and pending
   authorisations. `statement_due` is the billed amount still unpaid (0 once paid) with `statement_due_date`.
   A refund due onto a card is a pending item with `"kind": "card_credit"`, a positive amount and `card_id`;
   it is never bank cash. **Rewards** (points, miles) are balances with `as_of`; never money.
   A reward's `history` says what its points became, by year: `{ "note", "years": [{ "year", "issued", "summary",
   "sections": [{ "title", "rows": [{ "label", "amount", "note" }] }] }] }`. It is only shown, so a voucher in it is not income.
7. **Debts** are money owed to people. Rows with a `route` are alternative ways to settle the
   same balance (only the chosen one counts); keep the alternatives consistent with each other.
8. **Trips**: cost = `funding` items (money put towards the trip) + what's still owed to the trip's
   `trip_groups` (`net_due`, in the group's currency). `card` rows are posted card transactions,
   kept as evidence; `counts: 1` only for personal trip spending. `shared` rows are the owner's
   share of a group expense. Follow the patterns in the existing trips.
9. `settings.value` is JSON text. Leave out tables and rows you have no new evidence for;
   the history chart is computed, so never send snapshots.
10. No secrets: no card or account numbers, IBANs or passwords.
11. Keep it plain. `why`, `note` and `questions` are a few words each. No commentary on verification,
    assumptions, confidence or versions ("final", "corrected", "verified"); just the change and its source.

## Tables

{{schema}}

## Current data

```json
{{data}}
```
