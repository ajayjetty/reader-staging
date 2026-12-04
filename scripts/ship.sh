#!/bin/sh
# Check, then commit and push: nothing leaves this machine with a failing check.
#   sh scripts/ship.sh "the commit message"
# Runs the type check, the linter, the format check, the tests and the scan. Any failure stops it before the commit.
# One heavy job on the whole Mac at a time (the owner's rule): this script waits for the shared slot, then runs inside it.
W="$HOME/Desktop/Claude Projects/OpenJetty-work/heavy-slots/run-heavy.sh"
if [ -z "$READER_IN_SLOT" ] && [ -f "$W" ]; then READER_IN_SLOT=1 exec zsh "$W" reader-ship nice -n 10 sh "$0" "$@"; fi
[ -n "$1" ] || { echo "Give the commit message."; exit 2; }
cd "$(dirname "$0")/.." || exit 1
# The laptop rule: a heavy job waits while the machine is busy (1-minute load above 5), for up to ten minutes.
tries=0
while [ "$(uptime | sed 's/.*load averages*: *//' | awk '{ print ($1 > 5) }')" = "1" ] && [ $tries -lt 40 ]; do sleep 15; tries=$((tries + 1)); done
nice -n 19 npx tsc --noEmit || { echo "The type check failed. Nothing was committed."; exit 1; }
nice -n 19 npx eslint . || { echo "The linter found something. Nothing was committed."; exit 1; }
nice -n 19 npx prettier --check . > /dev/null || { nice -n 19 npx prettier --check . | tail -5; echo "Some files are not formatted (npm run format). Nothing was committed."; exit 1; }
# The rules a reader of the code is promised: boundaries, no word decisions, settings that match their documentation.
for check in check-boundaries check-no-word-decisions check-reviewed check-settings check-claims check-paths versions readme-scores; do
  node scripts/$check.mjs --check > /dev/null || { node scripts/$check.mjs --check; echo "$check failed. Nothing was committed."; exit 1; }
done
nice -n 19 npx knip --no-progress > /dev/null || { nice -n 19 npx knip --no-progress | tail -20; echo "Dead code: an unused file, export or dependency. Nothing was committed."; exit 1; }
out=$(nice -n 19 npm test 2>&1)
echo "$out" | grep -E "^# (pass|fail)"
echo "$out" | grep -q "^# fail 0" || { echo "$out" | grep "^not ok"; echo "Tests failed. Nothing was committed."; exit 1; }
# Every ticked task must have its evidence; the result of the run just made is written at the top of EVIDENCE.md.
passed=$(echo "$out" | grep "^# pass" | sed 's/# pass //')
node scripts/evidence.mjs "$(date -u +%Y-%m-%d), \`npm test\`: $passed pass, 0 fail (Node $(node -v), $(uname -s)); type check, linter, format check, boundary, word-decision, catch-and-delete, settings and README-claims checks and scan clean. It is the check of the commit that carries this file." || { echo "A ticked task has no evidence. Nothing was committed."; exit 1; }
node scripts/status-table.mjs && npx prettier --write STATUS.md > /dev/null
git add -A
sh scripts/scan.sh > /dev/null || { sh scripts/scan.sh | grep -v "^ok"; echo "The scan found something. Nothing was committed."; exit 1; }
git commit -q -m "$1

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" || exit 1
# The push goes to the private staging repository only.
git push -q -u origin HEAD && git log --oneline | head -1
