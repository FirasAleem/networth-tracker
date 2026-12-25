# Networth Tracker

Use relevant sections of `README.md` for the app, deployment, two-repo data model,
and server backup flow. Private financial data belongs in gitignored files or the
designated private data repo, never in the public code repo.
This repo is public. Every number, name and account detail in code, tests, comments, docs and commit
messages must be made up, never copied or rounded from the owner's data, a screenshot or an API reply.
A push that matches real data is stopped by `.githooks/pre-push` (`scripts/check-private.py`). In a new clone run
`git config core.hooksPath .githooks`; off the server also set `privacy.host` and `privacy.path`. Never skip it with
`--no-verify`. It catches exact matches only, so it does not replace the rule.

Local invariants:
- Source and runtime live on the server (`~/docker/networth-tracker`); build and test there.
- Trip personal cost = funding + group `net_due`; categories only split it (`server/trips.js`).
  Card rows are evidence until counted; never add them to the total directly.
- Debt routes are alternatives; only the chosen one counts. Trips use the stored `fx_ref`
  rates, debts the live/manual EUR/USD.
- Access (`server/access.js`, `server/devices.js`): the owner is a paired browser (cookie) or a
  tailnet device owned by the server's Tailscale account, or arrives with `OWNER_HEADER` from a login proxy; the LAN and friends on the shared tailnet
  are demo guests (their /api requests run on the in-memory demo DB). Never make an address range
  the owner by itself, and keep `noDemo` on any route that writes files or loses the request's
  async context (multer uploads, handoff apply).
- AI handoff (`server/handoff.js`, `server/handoff.md`): a new table or column is exported and
  importable automatically; add allowed values to `ENUMS` and a rule to `handoff.md` if the AI
  needs to know how to fill it.
- Cards: used = limit − available already includes installment plans; never subtract plans on top.
  A refund due onto a card is a `card_credit` pending item: never bank cash, never in the forecast.
- A card whose `last4` the review app knows follows its bank-text figures (`syncCards` in `server/dbsync.js`):
  available credit, its date and the statement due. Type a missing amount due in the review app's card
  Settings, since a figure typed here lasts only until the next text or restart.
- A card refund with a `source_ref` follows the review app's refund list (`syncRefunds` in `server/dbsync.js`): it is added,
  kept in step and marked done from that list, and "It arrived" or "Remove" here is sent there first. Never close
  one on a list marked `available: false`. A refund typed here with no `source_ref` is left alone unless the list has
  the same card and amount.
- "Who owes me" on the Debts tab is the cash `pending_items` with a `person` and money in (`src/lib/owed.js`); the rest
  stay under Pending, so nothing is listed twice. It only groups what the summary already has: never add its total to
  a net worth figure. `agreed` 0 (a disputed sum) is always `expected`, never `confirmed`.
- Follow another app into that list only when its own books hold a sum due to the owner. A share or balance that belongs
  to someone else is not a debt to him.
- The site is for reading; changes mostly come from an AI through the API or the handoff. Put every control that
  changes data behind `useEditing()` (`src/lib/edit.js`, the "Edit by hand" switch in `ToolsMenu.jsx`). With it off,
  tapping a row may only show more about it. The header holds Copy to Notes, Demo and AI handoff as small buttons, by the
  owner's choice; any other new tool goes in the ··· menu beside them.
- Never make the page wait for a live feed or a price: it draws from `/api/summary?quick=1` (what the server already
  holds), then asks `/api/summary` for the fresh figures.
- One look for each part, all in `src/components/ui.jsx`: `Hero` tops a page, `SectionTitle` (or the foldable `Section`)
  heads a card, `Segmented` picks a view. Names of figures and headings are in title case ("Physical Cash"), buttons
  and sentences in sentence case. Riyals are ⃁ (`Sar`), minus signs are −, never "SAR" or a hyphen.
- To see a UI change with real data, run `scripts/shot.sh <views> [--mobile|--ipad|--mac]` on the server
  (iPhone Pro Max, iPad Pro, MacBook sizes; screenshots go to /tmp/nw-shots; they hold real figures,
  so never commit or publish them). Check all three sizes for layout work.
- Demo mode serves `server/demo-data.js` from memory; keep it synthetic.
- One-off private imports live in `data/import-*/` (excluded from both repos). Stop the app
  before writing the DB; sql.js would overwrite changes made under it.

Follow the [Project Operating Protocol](</Users/firas/Documents/AI Docs/project-operating-protocol.md>).
