# Net Worth Tracker

A self-hosted personal finance hub: net worth with live stock prices, holdings
P&L (including free shares), cash/savings accounts with pending amounts, trips with
a personal-cost breakdown down to each transaction, debts to friends with a
switchable settlement currency, pending items with a 12-month forecast, a demo
mode with sample data, and CSV transaction import/export.

Everything is in **SAR (⃁)** using the official Saudi Riyal symbol. USD holdings
(SAHM, Abyan) are converted at a 3.75 factor.

Runs entirely on **port 2307**, no internet exposure required (only outbound calls
to Yahoo Finance for live prices).

---

## Quick start (Docker — what you'll run on your server)

1. Copy the whole `networth-tracker/` folder to your server.

2. From inside the folder, build and start:

   ```bash
   docker compose up -d --build
   ```

3. Open it in your browser:

   ```
   http://<your-server-ip>:2307
   ```

That's it. The app builds, seeds your initial portfolio + transaction history
(from the CSVs in `seed/`), and starts serving on 2307.

The container runs as uid 1000, so `data/` must be writable by it (`mkdir -p data`
before the first start; Docker would otherwise create it as root).

### Who can open it

Your real numbers go to **paired browsers** and to your own devices on the tailnet.
Everything else the proxy lets in (other devices on the LAN, friends on a shared
tailnet) gets the demo data, which they can edit: their changes only touch the
in-memory sample, shared by every guest and reset (with new random numbers) daily and
on restart. CSV import and handoff apply are refused for them. Public addresses are
refused.

- **Pair a browser** with a one-time link (expires after the hours you give, 1 by
  default; at most 72), made inside the container:

  ```bash
  docker exec -e PUBLIC_URL=https://your.host networth-tracker node server/pair.js "iPhone Chrome" 24
  ```

  Open it in that browser and press *Pair this browser*: it gets an HttpOnly cookie,
  refreshed on every visit (Chrome caps cookies at 400 days). Only a hash of the token
  is stored (`devices` table). Clearing the browser's site data unpairs it; so does
  `node server/pair.js --remove <id>` (ids from `--list`).
- **Tailnet**: the app asks Tailscale through the socket mounted in `docker-compose.yml`
  (`server/access.js`) whether the device belongs to the account that owns the server.
  Set `TAILNET_OWNER` to a Tailscale user ID if the server is a tagged node. Without
  the socket, tailnet devices are guests unless paired.
- **Login proxy**: if a proxy in front already decides who gets in, set `OWNER_HEADER` (for example
  `X-Allowed: yes`) and it is the owner who arrives with that header. The proxy must drop the header
  when a browser sends it. Off unless set.
- Keep the port behind a proxy that sets `X-Forwarded-For`; that header is how the app
  sees the real address. Requests from inside the container (loopback, no proxy) are
  the owner, which is what `pair.js` and local development rely on.

### Day-to-day commands

```bash
docker compose logs -f          # watch logs
docker compose restart          # restart after a config change
docker compose down             # stop and remove the container
docker compose up -d --build    # rebuild after pulling new code
```

---

## Data & persistence

- All data lives in a single SQLite file at `./data/networth.db` on the host,
  mounted into the container. It **survives restarts, rebuilds, and `down`/`up`**.
- To start completely fresh, stop the app and delete the DB:

  ```bash
  docker compose down
  rm -f data/networth.db*
  docker compose up -d
  ```

  On an empty database the app re-seeds:
  - **Holdings** and **cash accounts** — from `server/seed-data.js`
  - **Transactions** — imported from every `.csv` in `seed/`

- To back up by hand, just copy `data/networth.db` somewhere safe. The app saves
  by writing a temp file and renaming it over the DB, so a plain copy is always
  one complete version.

### Automatic local backups

`backup-local.sh` copies the DB once a day, runs `PRAGMA integrity_check` on the
copy, and keeps the newest 14 in `/mnt/media/server-backups/networth` — on the
separate media disk. It refuses to run if that disk isn't mounted, so it can
never fill the root disk. A systemd timer (`networth-backup.timer`) runs it; it
needs `sqlite3` on the host.

```ini
# /etc/systemd/system/networth-backup.service
[Unit]
Description=Net Worth Tracker SQLite backup
RequiresMountsFor=/mnt/media

[Service]
Type=oneshot
User=firas
Environment=BACKUP_DIR=/mnt/media/server-backups/networth
Environment=BACKUP_MOUNT=/mnt/media
ExecStart=/home/firas/docker/networth-tracker/backup-local.sh

# /etc/systemd/system/networth-backup.timer
[Unit]
Description=Daily Net Worth Tracker backup

[Timer]
OnCalendar=daily
Persistent=true

[Install]
WantedBy=timers.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now networth-backup.timer
sudo systemctl start networth-backup.service     # run one now to test
```

The **off-site** GitHub snapshot is still the manual `backup.sh` (see *Sync &
deploy* below) — it needs your forwarded SSH key for commit signing, so it can't
run from a timer.

---

## Your data is kept out of git

The repo is safe to make **public**. Your real figures live in files that are
**gitignored** (committed samples sit next to them):

| Real data (gitignored)        | Committed sample              |
| ----------------------------- | ----------------------------- |
| `server/seed-data.js`         | `server/seed-data.example.js` |
| `seed/*.csv`                  | `seed/example.csv.sample`     |
| `data/networth.db`            | —                             |
| `data/import-*/` (one-off imports and their source files; also excluded from the data repo) | — |

On a fresh DB the app seeds from `seed-data.js` if it exists, otherwise from the
example. So a public clone comes up with harmless sample data; your machine and
server keep the real files locally.

**Edit your portfolio:** change `server/seed-data.js` (cash + holdings), swap the
CSVs in `seed/`, then reset the DB (see above) to re-seed.

> Deploying to your server: the gitignore only affects git, not your disk. Copy
> the whole folder (e.g. `rsync`/`scp`) so `seed-data.js`, the CSVs, and/or an
> existing `data/networth.db` come along — then `docker compose up -d --build`.

---

## Using the app

Where you are (tab, Bank & Cash or Trips, the trips' year, the open trip, an open holding) is kept in the URL, so
back and forward work, a refresh stays put, and any view can be bookmarked.

- **Dashboard**: the headline is **net worth**: bank + physical cash + savings/deposits
  + investments, with no debts subtracted. Under it: **With Pending** (once the
  confirmed pending items go through), **True Net** (after pending, minus
  money owed to people) and the way to **Future**. The Debts page adds what is left after
  paying **everything owed** (after debts, minus
  everything used on your cards, plans and pending authorisations included, plus refunds
  due back onto them). Cards for bank / physical cash / savings & deposits /
  investments / owed; an allocation pie; a
  **net-worth chart** drawn from daily snapshots with a time-range selector
  (1D…Max) that also shows the period P&L; the pending teaser; and a
  **holdings list** with live value and P&L per position.
  The page draws at once from the figures the server already holds (`/api/summary?quick=1`), then
  updates when fresh prices and the live feeds answer, which can take several seconds.
  The server records a snapshot of net worth every hour, whether or not the
  page is open, keyed by the Riyadh calendar date (the last one of the day wins);
  debts and the after-debts figure ride along in its breakdown. History from 18 Jan 2022 to
  26 Nov 2026 was rebuilt from the ledgers, bank statements and price history
  (`backfilled` in the breakdown; the original stale rows are kept under `old`). A write is
  skipped when a live price is unavailable rather than recording a value at
  cost, so a day can have no snapshot. The CSV balance history lives on the
  **Transactions** tab.
- **At the top**: small buttons for **Copy to Notes**, **Demo** and **AI handoff**, and a **··· menu** with **Edit by hand**,
  Export everything and a look at what Copy to Notes copies. The site opens for reading, with no add, edit or
  delete controls on the pages; Edit by hand shows them all until you press Done or reload.
  Trips and Transactions have their own downloads at the foot of the page.
- **Copy to Notes** (at the top): copies a plain-text snapshot in the original
  notes format (`x=… y=… 100x+y+z+3.75(s+a) = total`), regenerated from live
  data. **See what goes to Notes** in the ··· menu
  shows exactly what will be copied. Works over plain http on a LAN (falls
  back to `execCommand` when the Clipboard API is unavailable).
- **Holdings**: the total, what it cost and the profit, then every position by account (add, edit and
  delete them with Edit by hand on). Live price, market value, and P&L
  update every 60s. Pick currency (USD auto-converts to SAR). An account holding
  both Tadawul and US stocks splits into Saudi market / US market sections (the US one totalled
  in dollars with riyals in brackets). Free shares (cost 0)
  show **Free** where the return would be.
- **Cash & Bank**: with Edit by hand on, the pencil edits a balance and any amount in it **held for others**,
  which stays out of your totals (savings accounts have the same field).
- **Savings & Deposits** — accounts that earn a profit. Type it in: usually a
  yearly rate (% p.a.) paid monthly or daily, sometimes a fixed expected amount per
  month instead. Only the balance counts toward net worth; paid profit shows up
  when you next update the balance. A **fixed-term deposit** (start and maturity
  dates, plus a rate or the total profit) counts just its principal until
  maturity, with the expected profit shown alongside. Once the maturity date
  arrives (Riyadh time) it counts principal + profit and gets a **matured** flag —
  your cue to move the money into cash. Tick **Not my money** for funds you
  hold for someone else: only the profit counts (a deposit's full expected
  profit from day one, or a savings account's expected yearly profit), never
  the principal.
- **Trips** (a sub-tab of Transactions) — each trip's **personal cost = what you funded + what you still owe
  its shared-expense groups**, never friends' or family's shares. Tabs at the top split them by the year
  each trip starts in, newest first. A trip has legs
  (child trips) whose costs roll up once. One list holds every item, by day, by
  place or by category, with search and a filter by person: your share of every
  Splitwise/Splid bill (at the group's own rate, never today's) and the card
  transactions. The transfers and top-ups behind the money put in are folded away. **Not itemised** is money you put towards
  the trip that no item explains yet; tick a card transaction (optionally with a partial
  share) to move it into its category. The total never changes. Every edit can be
  reset. Export a trip as CSV or JSON.
- **Debts**: every list (cards, pending, installments, a person's items) shows each row as a name,
  one short line and the amount; tap a row for its notes and details. With **Edit by hand** on
  (the ··· menu), it also shows its actions (Edit, Mark received, It arrived), and delete is inside the edit form. Each person you owe is a section that folds down to the amount. A creditor
  with two ways to settle (e.g. a carried balance in EUR or its original USD) shows both;
  only the chosen one counts, valued at the live EUR/USD (or your bank's rate), with the
  rate at which they'd cost the same. **Cards**: each card's limit and latest available
  credit (used = limit − available, so plans and pending authorisations are in it), its
  installment plans, any billed statement (forecast on its due date) and **refunds due**
  onto it, which raise its available credit but are never counted as bank cash; plus
  loyalty points, never counted as money, with the vouchers they became folded by year. **Who owes me** groups
  money coming from a named person, with a total each, how long each item has waited and a
  "Not agreed yet" mark for a disputed sum; it adds nothing to net worth. **Pending** lists other money
  in or out of the bank (reimbursements, statements); a payment can be linked to an
  installment plan so marking it done ticks that installment. The **forecast**, folded until you open it, runs the
  next 12 months in two layers, the bank (which pays the bills) and bank + savings: dated
  pending items, every scheduled installment and billed statement, expected savings profit
  (with a rate: rate × days / 360 on the balance so far, so it compounds; plus any monthly
  rewards set on the account) and dividends. It says when the bank dips below zero and how
  much would need moving in from savings, and warns only if bank and savings together run
  short. The chart shows the two cash layers; tap Net Worth or After Debts to add those lines.
  The next few events are listed by month (Show all for the rest). Items with no date are listed apart instead of being placed on today. Dividends repeat last year's
  ex-dates (from Yahoo) at the latest rate per share, paid 10 days after the
  ex-date; once a dividend goes ex it shows as confirmed. A holding's **extra
  dividend shares** counts dividends you receive on shares you don't own.
- **Demo mode** (**Demo**, at the top): sets a cookie so every API call is answered from an
  in-memory sample database (`server/demo-data.js`): no real figure leaves the
  server, edits are thrown away (the sample resets daily and on restart), and uploads are refused.
- **Installments** (on the Debts tab) — a credit-card purchase, by default a **balloon** plan like
  the SNB Smart Payment Plan (5% of the purchase a month for 12 months, or 3 or
  6, at 0%, then the rest as one balloon payment the month after; the balloon is
  the last payment you tick), or split into N equal monthly payments. Open a plan and
  tap each payment as you make it. Plans aren't subtracted from anything (the devices aren't
  counted as assets either), but their payments are in the forecast.
  Only these plans are tracked, not the card's regular balance, and only in SAR.
- **Transactions, Bank & Cash**: a record of money in and out of the bank account and physical cash, typed in, imported from
  a CSV or added by an AI update. Nothing feeds it by itself, and balances and net worth never use it. Toggle between **Combined / Bank / Cash** to filter both the
  balance-history chart (built from the transactions) and the list. Add manually,
  **Import CSV** (choose which account to tag it as), or **Export CSV**. Import
  skips rows already present for that account (same date, type, amount and
  description) and reports how many were imported / skipped / invalid. A row is
  invalid when its date is missing or unreadable. Dollarbird rows marked
  unconfirmed (scheduled future entries) are skipped. Accepted date formats:
  `YYYY-MM-DD` or `YYYY/MM/DD`, and day-first `DD/MM/YYYY`, `DD-MM-YYYY` or
  `DD.MM.YYYY` (1- or 2-digit day and month; if the second number is above 12 it's
  read as month/day). A trailing time is ignored.

### Updating from an AI (**AI handoff**, at the top)

The occasional catch-up: instead of typing balances and transactions in, give an AI
the lot (statements, SMS alerts, screenshots, exports) and let it work out the changes.

1. **Export for AI** downloads `networth-for-ai-<date>.md`: instructions, the handoff
   format, the table columns and everything currently in the tracker (no snapshots;
   empty fields and bookkeeping left out). Give the AI that file with your material.
2. It answers with a JSON handoff: a list of row changes (`table`, `id`, `set` or
   `delete`, and a `why` naming its source), plus any `questions` it couldn't settle.
3. Load the file or paste the reply (a surrounding code fence is fine). **Preview** runs
   every change as a dry run and shows each before → after; errors (unknown table or
   column, bad date, value outside a type's allowed list, missing row) block applying.
4. **Apply** copies the database to `data/backups/pre-handoff-<time>.db`, applies
   everything in one transaction (all or nothing), recomputes holdings whose lots
   changed and records a snapshot. The next export tells the AI when the last handoff
   was applied. Not available in demo mode.

The rules the AI follows (no duplicates, balances are point-in-time, transaction signs,
trips) are in `server/handoff.md`; the validation is in `server/handoff.js`.

**Full export** (same dialog, or `GET /api/export/full`) is the read-only version for an AI
agent: one JSON file with every table and column (daily snapshots included; the paired-browser
table never), the computed summary, the 12-month forecast, the column list and the field rules.

The Riyal sign is the real Unicode character (U+20C1) wherever the device's fonts have it
(current Apple OSes do), so it selects and copies like text; elsewhere it falls back to the
official SVG with the character hidden beside it. Copied amounts keep the sign on the number
("⃁1,234.56") instead of splitting it onto its own line.

---

## Sync & deploy (two repos)

The setup is split across **two git repos**, and — by design — each one only ever
changes from one place:

| Repo | Visibility | Holds | You change it on | Flows to |
| ---- | ---------- | ----- | ---------------- | -------- |
| `networth-tracker` | public  | the code | the server checkout (or any clone, then pull) | → GitHub |
| `networth-data`    | private | the live `networth.db` | the **server** | → your Mac / anywhere |

The private data repo is cloned **into `./data/`** (which the public repo
gitignores), so the app reads `data/networth.db` with zero extra config and
Docker's `./data` bind-mount keeps working.

Optional owner-only trip reviews live alongside the database in `data/trip-review.json`. An optional `data/trip-row-metadata.json` supplies guarded display titles, evidence notes, confidence, the real day, the town, who paid and a public place or route for a Google Maps link (`src/lib/tripPlaces.js` builds it) only for source rows whose original identifiers, dates and amounts match. No review changes financial fields; CSV exports retain original titles and add display columns. They never change accounting or appear in demo mode. Keep a private copy with the source audit; the database-only backup does not include this sidecar. No review material belongs in the code repo.

**Why one-directional?** Code is only ever committed in one checkout at a time; the live DB is
only ever written by the running app on the server. So nothing is ever edited in
two places at once — no merge conflicts, no "which copy is newest." (`sql.js`
loads the DB into memory at startup, so you must never `git pull` data into a
*running* server — it'd be ignored and then overwritten. The server only ever
**pushes** its data.)

### Code: commit → deploy on the server

Work happens in the server checkout (`~/docker/networth-tracker`, per the operating
protocol); a Mac clone just pulls. To deploy:

```bash
cd ~/docker/networth-tracker
npm test && docker compose up -d --build      # after committing here
git pull && docker compose up -d --build      # or: ./deploy.sh, after pushing from another clone
```

`./deploy.sh` does the same but only rebuilds when `origin/main` has a new commit.
Run it by hand; it's also safe to put in cron if you ever want push-to-deploy.

### Data: snapshot on the server

```bash
# server, in an SSH session with your agent forwarded (signing needs the key)
~/docker/networth-tracker/backup.sh
```

Commits are signed → they show **Verified** on GitHub. (One-time signing setup:
`gpg.format=ssh`, `commit.gpgsign=true`, `user.signingkey` pointing at a pubkey
file made from the forwarded agent, plus the key added to GitHub as a **Signing
Key**.)

### Full restore — any machine, anywhere, two clones

```bash
git clone git@github.com:FirasAleem/networth-tracker.git
cd networth-tracker
git clone git@github.com:FirasAleem/networth-data.git data
docker compose up -d --build
```

Everything comes back exactly as it was — code from the public repo, your live DB
from the private one.

---

## Local development (optional)

```bash
npm install
npm run dev      # Vite on :5173 (proxies /api to the backend on :2307)
npm test         # CSV import, savings/deposit/installment, trip, debt-route and forecast tests (node --test)
```

For a production-style run without Docker:

```bash
npm run build
npm start         # serves the built app + API on :2307
```

---

## Notes

- Live prices come from Yahoo Finance's public chart endpoint (no API key).
  Aramco uses the Tadawul ticker `2222.SR`. Fetches are **gated by market hours**
  — refreshed every 60s while a ticker's market is open (Tadawul for `.SR`, US
  hours otherwise), and backed off to every 6h when closed, so it doesn't poll
  overnight or on weekends.
- The USD→SAR rate (3.75) is set in `server/index.js` as `USD_TO_SAR`.
- Change the port by editing `docker-compose.yml` (`"2307:2307"`) and the
  `PORT` env var.

Historical trip audits without accounting entries can be displayed within the existing Trips year selector. Put only the private, verified review in the optional `data/trip-years.json` sidecar (keep its source audit separately). It is not part of the static bundle, demo, or accounting data. Each monetary figure identifies its native currency and minor units; no implicit FX or summing of unverified claims. Secondary views reference canonical flow IDs, not duplicate purchases. Never commit a real sidecar or private example. A year later imported into the ledger takes precedence over an archive-only year. The presentation projection in the private sidecar identifies a source-backed reporting equivalent, category, role, trip leg and funding/beneficiary labels for each canonical row. The historical adapter uses the same read-only trip overview, detail and item components as the live ledger. Exactly one parent view contributes each included flow to the year total; a secondary review is a nested leg of its parent. Historical native currency remains visible, and an issued but untraced credit is excluded from received recoveries. Do not treat inferred account funding as an established final owner or group liability.

Optional presentation-only category corrections are kept in the private `data/trip-category-review.json` sidecar. The trip view applies a correction only when its imported identifier, dates, amounts, category, inclusion and latest edit still match. It does not update the ledger or other endpoints. A manual edit or reimport wins over the review; demo data never loads this file. Historical archives retain their original accounting records and use reviewed display dates and source-backed descriptions.

Historical cards can optionally specify an allocation basis, which changes their cost and funding labels without implying a cash contribution or modifying the ledger.
