#!/bin/sh
# EVERY CHECK, ON THIS MACHINE (there is no hosted CI, by the owner's rule of 2026-11-30). A clean clone of the last commit,
# installed from the lock file, with no key: the checks of `npm run ci`, the advisories, and the documented quick start.
#   sh scripts/local-check.sh
# One job at a time, nice 19, a 4 GB heap at most.
# One heavy job on the whole Mac at a time (the owner's rule): this script waits for the shared slot, then runs inside it.
W="$HOME/Desktop/Claude Projects/OpenJetty-work/heavy-slots/run-heavy.sh"
if [ -z "$READER_IN_SLOT" ] && [ -f "$W" ]; then READER_IN_SLOT=1 exec zsh "$W" reader-check nice -n 10 sh "$0" "$@"; fi
cd "$(dirname "$0")/.." || exit 1
here=$(pwd)
work=$(mktemp -d) || exit 1
unset ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN
git clone -q "$here" "$work/reader" && cd "$work/reader" || exit 1
echo "Checking $(git rev-parse --short HEAD) with Node $(node -v) on $(uname -s)."
nice -n 19 npm ci --no-audit --no-fund > "$work/install.log" 2>&1 || { tail -5 "$work/install.log"; echo "FAILED: install"; exit 1; }
NODE_OPTIONS=--max-old-space-size=4096 nice -n 19 npm run ci > "$work/ci.log" 2>&1 || { tail -20 "$work/ci.log"; echo "FAILED: npm run ci"; exit 1; }
grep -E "^# (pass|fail)" "$work/ci.log"
nice -n 19 npm audit --audit-level=high > "$work/audit.log" 2>&1 || { tail -8 "$work/audit.log"; echo "FAILED: npm audit"; exit 1; }
git clone -q "$here" "$work/quick" && cd "$work/quick" || exit 1
nice -n 19 sh setup.sh > "$work/setup.log" 2>&1 && [ -f .env ] && [ -f .reader-demo/reader.db ] || { tail -5 "$work/setup.log"; echo "FAILED: the quick start"; exit 1; }
echo "PASSED: install from the lock file, npm run ci, npm audit (no high or critical), the quick start. Logs: $work"
