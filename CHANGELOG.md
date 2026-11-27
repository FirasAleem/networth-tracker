# Changelog

## 2026-11-27

- Trips: personal cost per trip (funding + still owed to the groups), legs, category
  drill-down to every shared bill, funding transfer and card transaction; count /
  recategorise / partial share / reset per item; CSV and JSON export.
- Debts: friend debts with alternative settlement routes (EUR/USD toggle, live or
  manual EUR/USD, break-even), pending items (optionally ticking an installment when
  done), installments moved here, and a 12-month forecast with a cash-shortfall warning.
- Dashboard headline is now gross assets, with after-pending and net worth beside it;
  snapshots record gross assets. Accounts can be marked not counted (unverified).
- Demo mode: a cookie switches every API call to an in-memory synthetic database.
- `HOST` env var to bind somewhere other than 0.0.0.0.
- Live data updated from the 27 Nov 2026 reconciliation (private one-off import).
