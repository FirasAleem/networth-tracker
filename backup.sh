#!/usr/bin/env bash
# Snapshot the live DB into the private networth-data repo (cloned into ./data).
# Run on the SERVER, during an SSH session with your agent forwarded — commit
# signing uses the forwarded key, so the agent must be present.
set -euo pipefail
cd "$(dirname "$0")/data"

[ -d .git ] || { echo "data/ is not a git repo — see Sync & deploy in README"; exit 1; }

# The app keeps its DB in WAL mode, so recent changes sit in networth.db-wal. Fold them into
# networth.db first or the snapshot misses them. "0|..." means it finished; if the DB stays
# busy, commit nothing rather than an incomplete copy.
checkpoint=$(sqlite3 -cmd '.timeout 5000' 'file:networth.db?mode=rw' 'PRAGMA wal_checkpoint(TRUNCATE);')
[[ "$checkpoint" == 0\|* ]] || { echo "backup stopped: the database is busy, try again" >&2; exit 1; }

# Only the DB: a transient networth.db.tmp from the app's atomic save must never be committed.
git add networth.db
if git diff --cached --quiet; then
  echo "no data changes to back up"
  exit 0
fi
git commit -q -m "Data backup $(date '+%Y-%m-%d %H:%M:%S')"
git push -q
echo "data backed up $(date '+%Y-%m-%d %H:%M:%S')"
