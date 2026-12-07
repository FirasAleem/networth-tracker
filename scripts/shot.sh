#!/usr/bin/env bash
# Screenshot the running app as its owner (see scripts/shot.cjs). Run on the server from the repo:
#   scripts/shot.sh dashboard debts debts:open [--mobile|--ipad|--mac]   → /tmp/nw-shots/*.png
# Needs the official Playwright image and, once, playwright-core in ~/.cache/nw-shot:
#   docker run --rm --user 1000 -e HOME=/tmp -v ~/.cache/nw-shot:/t -w /t mcr.microsoft.com/playwright:v1.64.0-noble npm i playwright-core@1.64.0
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p /tmp/nw-shots && chmod 700 /tmp/nw-shots
docker run --rm --user 1000 --network container:networth-tracker \
  -v ~/.cache/nw-shot:/t:ro -v "$PWD":/s:ro -v /tmp/nw-shots:/out \
  mcr.microsoft.com/playwright:v1.64.0-noble node /s/shot.cjs "$@"
