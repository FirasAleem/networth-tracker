#!/usr/bin/env python3
"""Stops a push that would publish real figures or people's names.

Reads the added lines of the commits being pushed and compares them with the live database.
On a machine that does not run the app, have it ask the one that does:
  git config privacy.host <ssh host>
  git config privacy.path <repo path there>
Reports only file and line text already in the commit, never what matched in the database.
"""
import json, os, re, sqlite3, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB = os.path.join(ROOT, 'data', 'networth.db')
SKIP = ('package-lock.json', 'src/components/RiyalSymbol.jsx')  # hashes, and the glyph's coordinates
ALLOWED_NAMES = {'Dad'}  # used on purpose in the card clearing sync
NUMBER = re.compile(r'(?<![\w.#])\d[\d,_]*(?:\.\d+)?(?![\w%])')


def git(*args):
    return subprocess.run(['git', *args], capture_output=True, text=True, check=True, cwd=ROOT).stdout


def added_lines(ranges):
    out = []
    for r in ranges:
        path = 'commit message'
        for line in git('log', '-p', '--no-color', '--unified=0', '--format=%x01%B%x02', *r).splitlines():
            if line.startswith('\x01'):
                path = 'commit message'
            if line.startswith('+++ '):
                path = line[6:]
            elif path == 'commit message' or (line.startswith('+') and path not in SKIP):
                out.append([path, line.lstrip('+').strip('\x01\x02')])
    return out


def real_data():
    db = sqlite3.connect(f'file:{DB}?mode=ro', uri=True)
    figures, names = set(), set()

    def figure(v, balance=False):
        v = round(abs(float(v)), 2)
        # Round sums are everywhere in tests, so they only count when they are a large balance.
        if (v >= 100 and v % 1) or (v >= 1000 and v % 100) or (balance and v >= 20000):
            figures.add(v)

    tables = [t for (t,) in db.execute("SELECT name FROM sqlite_master WHERE type = 'table'") if not t.startswith('sqlite_')]
    for table in tables:
        cols = [c[1] for c in db.execute(f'PRAGMA table_info("{table}")')]
        for row in db.execute(f'SELECT * FROM "{table}"'):
            for col, v in zip(cols, row):
                if isinstance(v, (int, float)) and not col.endswith('id'):
                    figure(v, table == 'cash_accounts' and col == 'amount')
                elif isinstance(v, str):
                    for n in re.findall(r'\d[\d,]*\.\d+', v):
                        figure(n.replace(',', ''))
                    if (table, col) in (('debts', 'creditor'), ('pending_items', 'person')):
                        names.update({v.strip(), v.split()[0]} if v.strip() else ())
    return figures, {n for n in names if len(n) > 2} - ALLOWED_NAMES


def check(lines):
    figures, names = real_data()
    name = re.compile(r'\b(' + '|'.join(map(re.escape, sorted(names))) + r')\b') if names else None
    found = []
    for path, text in lines:
        nums = [float(n.replace(',', '').replace('_', '')) for n in NUMBER.findall(text)]
        why = 'a real figure' if any(round(n, 2) in figures for n in nums) else 'a real name' if name and name.search(text) else None
        if why:
            found.append(f'{path}: {why}: {text.strip()[:160]}')
    return sorted(set(found))


def config(key):
    return subprocess.run(['git', 'config', key], capture_output=True, text=True, cwd=ROOT).stdout.strip()


def main():
    if '--stdin' in sys.argv:  # the machine with the data, asked over ssh
        print(json.dumps(check(json.load(sys.stdin))))
        return 0
    ranges = []
    if '--all' in sys.argv:
        ranges = [['HEAD']]
    else:  # pre-push: "<local ref> <local sha> <remote ref> <remote sha>" per line
        for line in sys.stdin:
            _, local, _, remote = line.split()
            if not local.strip('0'):
                continue
            known = remote.strip('0') and subprocess.run(['git', 'cat-file', '-e', remote], cwd=ROOT, capture_output=True).returncode == 0
            ranges.append([f'{remote}..{local}'] if known else [local])
    lines = added_lines(ranges)
    if config('privacy.host'):  # first: a copy of the database kept here may be old
        r = subprocess.run(['ssh', config('privacy.host'), f"python3 {config('privacy.path')}/scripts/check-private.py --stdin"],
                           input=json.dumps(lines), capture_output=True, text=True, timeout=60)
        if r.returncode:
            print('Could not compare this push with the real data, so it was stopped.\n' + r.stderr.strip(), file=sys.stderr)
            return 1
        found = json.loads(r.stdout.strip().splitlines()[-1])
    elif os.path.exists(DB):
        found = check(lines)
    else:
        print('No data here to compare with, and privacy.host is not set (see scripts/check-private.py). Push stopped.', file=sys.stderr)
        return 1
    if found:
        print('Push stopped: this repo is public and these lines match real data. Use made up values, in every commit being pushed.', file=sys.stderr)
        print('\n'.join('  ' + f for f in found), file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
