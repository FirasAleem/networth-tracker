# Changelog

- Dates always show normal months, never Hijri ones, on any phone.

- Trips: older years now run through the same code as the current one. Each trip has one total, the same categories and the
  same lists, and money that came back has its own short list. The separate archive model, its extra totals and its audit
  notes are gone. No trip total changed.

- Distinguish allocated historical trip costs and gross shared bills from actual personal funding.

- Trips open by category. Reviewed names, places, dates and categories can be applied without rewriting imported transactions. Uncounted card records remain accessible separately, and the original category is kept for comparison.

- Trips: historic audited years now use the same cost cards, trip details, category bars, day/place/category groups, search, funding panels and folded evidence as the current year. Source-backed recoveries and pending credits are visibly separated. Related events live under their parent, not in duplicate cards.

- Trips: the existing year selector can now show private historical audit views, with original-currency costs,
  settled vs pending recoveries, shared event references, and searchable provenance. No ledger or demo records change.

- Trips: one list of everything that happened, by day, by place or by category, with search, a filter by person and one for
  what is not identified. Each day, town and category shows its own sum. Every item that happened somewhere links to Google
  Maps, and a likely place, a street or a town says so. Sources, original records and transfers are folded away, and everyday
  spending kept out of a trip has its own folded list. No amount, date or total changed.

- A reward on the Debts page can hold its history: tap it for the vouchers its points became and what they bought, folded by
  year. The history is only shown and changes no total.

- Review fixes: monthly dividends keep all twelve payouts in the forecast; editing a savings account keeps its note; price
  requests give up after 8 seconds; the refund list is read after the refresh, with 25 seconds to answer; deleting a plan
  unlinks its pending items; a handoff can not confirm a sum that is not agreed; an import ignores a Type column that says
  neither income nor expense; a trip shows what others owe you; 1D in the history covers one day.

- Clarify trip item names and location evidence without changing ledger records; keep original descriptions in the item disclosure and offer date/amount ordering.

- Keep trip review evidence collapsed at the bottom of each trip, with headline totals and the ledger first.

- Show reviewed trip costs separately from funding and group debt. Trip and transaction details are newest first.

## 2026-12-25 (One login in front)
- A login proxy in front can say that the owner has arrived (`OWNER_HEADER`), so the browser needs no pairing of its own. Off unless set.

## 2026-12-24 (Faster opening, tools back at the top)
- The page no longer waits for live feeds and prices. It draws from the figures the server already holds (`/api/summary?quick=1`) and updates when the fresh ones arrive. Before, the first visit in a while showed a spinner until the slowest feed answered or gave up after 5 seconds.
- That feed now has 25 seconds to answer, so its figure is no longer marked as failed when it is only slow. A second request made while one is running waits for the same answer.
- Replies are compressed, built files are kept by the browser until they change, and the Inter font comes from this server instead of Google.
- **Copy to Notes**, **Demo** and **AI handoff** are small buttons at the top again, on their own line on phones and tablets. The ··· menu keeps Edit by hand and Export everything, and shows what Copy to Notes copies.
- The Ledger is now called **Bank & Cash** and says what it holds.
- Savings cards no longer say how much of a balance is yours. What counts is unchanged.

## 2026-12-24 (Private data check)
- A push is stopped when an added line or commit message matches a figure or name in the live database (`scripts/check-private.py`, run by `.githooks/pre-push`).
- Test and example values were replaced with made up ones throughout the history, so commit ids from before this date changed.

## 2026-12-24 (Second pass over every page)
- With **Edit by hand** off, nothing on any page can change data. Before, a stray tap could switch how a debt is settled, tick an installment, or open an edit form. Rows now open to their details only.
- Names, notes and balances wrap instead of being cut off. A long transaction note shows two lines, and the rest on a tap. The Future timeline shows its running balance in full.
- A holding opens with its chart first, then purchases and the five latest matching transactions. The sheet closes with Escape and holds the page behind it still.
- Debts: the forecast is folded until opened, with any "runs short" or "runs low" date in its heading.
- Trips: a line's name and amount share the first row, and everything else sits under them.
- Bigger tap areas on phones, whole date labels at the right edge of charts, and a menu that fits a 320 point screen.
- Capitals match across the forecast, trip and pending figures.

## 2026-12-24 (Calmer pages)
- The site opens for reading. Add, edit and delete controls stay hidden until **Edit by hand** is switched on in the new ··· menu, which also holds the AI handoff, Export everything, Copy to Notes and demo mode. Nothing was removed, and no route, export or import format changed.
- Dashboard: the five tiles line up from the top ("Owed to Friends" sat lower because a stretched button centres its content), "Physical Cash" has its capital, all headings share one style, holding amounts line up in a column, and the three buttons under the headline are one size. The bars repeating the allocation ring are gone.
- Holdings: the total, cost and profit on top, then a list that fits a phone instead of an eight-column table.
- Transactions: a plain list by month in place of the seven-column table, 60 rows until you ask for all.
- Future: one summary in place of four boxes, and the what-if settings fold away in their own section.
- Debts and Trips: the same page header and wording as the rest. A trip's downloads moved to the foot of the page.
- Holdings and Transactions no longer run past a phone's right edge: the hidden copy of the riyal sign was stretching the page.
- A savings card says how much of its balance is yours when part is held for others, so the cards add up to the total.
- Charts label large figures in millions, so their axis is no longer cut off.

## 2026-12-24 (Who owes me)
- The Debts tab opens with **Who owes me**: money on its way from a named person, grouped by person with a total each and how long every item has waited (from the day typed, or the day it was added). Dad's followed figure is listed there as a running total.
- A pending item can hold who owes it (`person`), since when (`since_date`) and whether the sum is agreed (`agreed`). One marked "Not agreed yet" stays expected and shows its part of the person's total.
- On a narrow phone the cards, pending and installments blocks no longer run past the right edge.
- Pending lists only the rest, with its own total. Net worth and every figure beside it are computed as before.

## 2026-12-23 (Refunds close by themselves)
- A refund due onto a card follows the review app's list (`GET /api/refunds` from `dollarbird-autosync`): it is added here, kept in step, and marked done when the bank texts about it. A refund typed here for the same card and amount is taken over and keeps its label.
- "It arrived" and "Remove" on such a refund are sent to the review app first, so the two never disagree. If it cannot be reached, nothing changes here.
- Nothing closes while the review app has not read Dollarbird.

## 2026-12-23 (Live card figures)
- Cards follow the bank texts: `server/dbsync.js` reads `GET /api/cards` from `dollarbird-autosync` and updates each card it matches by last four digits with its available credit, the date of that figure, and the statement due with its date (60s cache, skipped in guest/demo mode, last figures kept when the review app is unreachable).
- A figure typed on a card holds until the bank texts about that card again. Limits, names, plans and refunds due are never touched. Once a due date passes with no new statement, nothing is due.
- Synced cards show a `Live` badge (`Sync offline` when the last check failed), and the edit form says the figures follow the texts. `Sync from Dollarbird` refreshes the cards too.

## 2026-12-22
- `backup.sh` folds pending WAL writes into `networth.db` before committing, so the GitHub snapshot no longer misses recent changes. It commits nothing if the database stays busy.

## 2026-12-20 (Full-Spectrum Apple HIG Color Refresh & Live Data Sync)
- Restored rich semantic Apple HIG card tints on the pure OLED dark canvas (`kpi-mint`, `kpi-gold`, `kpi-cyan`, `kpi-purple`, `kpi-pink`, `kpi-orange`, `kpi-indigo`) and a delicate multi-spectrum hero sheen (`hero-oled`).
- Moved Investments across KPI cards, mix bar, Allocation donut, Holdings card, and Future Projections to Apple Purple (`#BF5AF2`), Owed/Debts to Apple Pink (`#FF375F`), Net Worth History to a Purple-Indigo-Cyan stroke gradient, and active navigation tabs to high-contrast Apple Blue (`#0070E0`, 5.0:1 WCAG AA).

## 2026-12-19 (Live Dollarbird Clearing Sync)
- Added `server/dbsync.js` and `POST /api/sync/dad-clearing` to auto-sync the open `Dad's card clearing` pending item directly from `dollarbird-autosync` (`GET /api/dad-clearing`) over the private Docker bridge network (60s TTL cache, graceful fallback when offline, disabled in guest/demo mode).
- Added a subtle `Live · Dollarbird` badge and manual `Sync from Dollarbird` button on `Dad's card clearing` in Pending and Dashboard cards.

## 2026-12-19

- Full Future Projection mode (`#future=1`): added a `Future` button right in the Dashboard hero that opens an interactive full-portfolio projection across 6M, 1Y, 2Y, and 3Y covering Bank, Physical Cash, Savings & Deposits (including daily-payout savings compounding), Investments, Dividends, Installments, and Card Statements — with Stacked Total vs Lines view, optional client-side what-if assumptions (investment return %, monthly cashflow, friend debt settlement), a "Where Your Money Earns" breakdown, and a filterable month-by-month timeline.
- Debts & Trips polish: Debts hero now leads with "Due next statement" alongside Friends, Monthly 0% plans, and Total all-in; the route comparison puts savings badges on the cards with a clean single-line FX/break-even bar; Trips moves row checkboxes into the tap-to-open detail drawer and replaces cryptic card-statement codes with verified flight routes and merchant names; Transactions folds the Bank balance chart behind a toggle.
- Future Projection interactive what-if: toggle individual savings accounts (e.g. Vision Bank) on/off or adjust earning balances client-side, with automatic savings sweep for intuitive bucket-shift figures.
- Authentic OLED Apple Dark Mode refresh: added restrained ambient dark-mode depth, semantic bucket colors (emerald Bank, lime Physical, sky Savings, indigo Investments, rose Owed, amber Pending) across the hero mix bar, KPI cards, Allocation donut (with center gross total and share bars), Net Worth history gradient, and Holdings P&L pills while keeping all text and graphics WCAG AA compliant.

## 2026-12-18

- Trips: calmer overview and detail screens matching the rest of the app. Overview leads with three primary figures, a trimmed category legend, and two-stat trip cards (settled trips say "Settled" instead of 0.00). Trip detail moves reconciliation intermediates behind a collapsible "How this adds up" drawer, separates adjustments from spending categories without empty bars, folds Shared groups, Funding, and Card transactions into consistent collapsible sections, replaces browser alert popups with inline error banners, and brings controls, checkboxes, and contrast in line with WCAG AA and reduced-motion preferences.

## 2026-12-12

- "After debts" now also takes off what's on your cards (but not the unbilled rest of 0% installment plans) and adds refunds due back onto cards. "After everything" still takes off the installments too. In the forecast, paying a billed statement moves cash only.
- Export button in the header downloads everything as one Markdown file for an AI: the computed summary, forecast and trip totals, then every table in full (net-worth history lists only the days it changed; paired-device tokens are never included).
- Trips: when itemised costs exceed the money recorded for a trip, the gap now shows as "Paid from other money" (daily spending, Chase, or charges that never went through) instead of a warning. Only money from your own ledgers counts towards a trip total.
- Trips: when itemised costs exceed the money recorded for a trip, the warning says some may have
  been paid from money not recorded there, instead of assuming double counting.

## 2026-12-07

- Calmer screens, following Apple's design guidelines: every list row is a name, one short line and
  the amount; notes and actions (Edit, Mark received, It arrived) open on tap, and Delete moved
  into the edit forms. Savings and bank tiles show just the name and balance (rates and held-for-others live in the edit form). No badge for the normal state, nothing shown just to say "none". The
  forecast leads with two figures and one sentence, charts the two cash layers (net worth lines
  on tap) and lists the next few events by month. Installments show a segmented progress bar.
  Debts and the dashboard go two columns on iPad and Mac. Secondary text and links meet the
  4.5:1 contrast minimum; keyboard focus is visible. Free shares say "Free" instead of ∞%.
- The current view lives in the URL: back and forward work, a refresh stays put, views can be bookmarked.

## 2026-12-01

- Full export for AI agents: every table, the computed summary and the forecast as one JSON file.
- Cards: limits, available credit, billed statements, refunds due onto them and loyalty points.
  New "after everything" figure: after pending and debts, minus the card balances, plus refunds
  due back onto the cards.
- Forecast in two layers (bank, bank + savings); undated items listed apart; card refunds never
  counted as bank cash.
- Debts, Pending and Installments fold away, showing just the amount. Bank and physical cash are
  separate dashboard cards; Travel left the dashboard; Cash & Bank and savings cards edit with a
  pencil; no Count box. Trips say "Not itemised" and fold card transactions away. No em dashes
  in labels; Dollarbird descriptions show the label with the details underneath. US holdings are
  totalled in dollars with riyals in brackets.
- Net worth history now starts on 18 Jan 2022.
- `scripts/shot.sh`: screenshots of the app as the owner, run on the server.

## 2026-11-28

- Guests can edit the sample (changes stay in the in-memory demo, reset daily); demo money now
  runs from tens of millions to about a billion, with sillier names.
- Only your paired browsers see real numbers on the LAN: a one-time pairing link
  (`server/pair.js`) sets a long-lived cookie. Other LAN devices get the read-only demo, like
  friends on the tailnet.
- Friends on the tailnet now get the demo instead of a refusal: read-only, forced on, no Demo or AI
  button. Demo money is scaled by a random factor each start (tens of millions) and its chart draws.
- AI handoff (the AI button): export everything as one Markdown file for an AI, then load
  the JSON changes it sends back, preview each before → after, and apply them in one
  transaction after a backup copy.
- Back on the tailnet, for your own devices only: the app asks Tailscale whose device each
  tailnet request is from and refuses anyone else's (friends on the shared tailnet). The
  container now runs as uid 1000 with the Tailscale socket mounted.
- The Riyal sign renders as the real U+20C1 character where fonts support it (SVG fallback
  elsewhere); copied amounts keep the sign attached to the number.
- Savings forecast: a rate compounds monthly on a 360-day year; accounts get a "rewards /
  month" field (e.g. loyalty points) that the forecast adds.
- "Gross assets" is now called net worth everywhere; the figure with friend debts taken off
  is "after debts".
- Forecast includes dividends projected from Yahoo's dividend history (confirmed once a
  dividend goes ex); holdings get an "extra dividend shares" field.
- Gross-assets history rebuilt from 8 Apr 2025 out of the ledgers, D360/Vision statements
  and price history; the chart draws it.
- Trips moved under Transactions as a sub-tab; the dashboard travel card sits at the bottom.
- Holdings: an account with Tadawul and US stocks splits into Saudi / US market sections.
- CSV import skips Dollarbird rows that aren't confirmed (scheduled future entries).

## 2026-11-27 (later)

- Installments are no longer subtracted anywhere (net worth, owed, Copy to Notes):
  the devices they pay for aren't counted as assets. Plans stay tracked and forecast.
- The gross-assets chart starts at the reconciliation; older snapshots (stale cash)
  stay in the DB but are no longer drawn.
- Trimmed explanatory copy across Trips, Debts and the dashboard; account notes and
  the "held for others" line are gone.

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
