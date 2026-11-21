#!/bin/sh
# Check, then commit and push: nothing leaves this machine with a failing check.
#   sh scripts/ship.sh "the commit message"
# Runs the type check, the tests and the scan. Any failure stops it before the commit.
[ -n "$1" ] || { echo "Give the commit message."; exit 2; }
cd "$(dirname "$0")/.." || exit 1
nice -n 10 npx tsc --noEmit || { echo "The type check failed. Nothing was committed."; exit 1; }
out=$(nice -n 10 npm test 2>&1)
echo "$out" | grep -E "^# (pass|fail)"
echo "$out" | grep -q "^# fail 0" || { echo "$out" | grep "^not ok"; echo "Tests failed. Nothing was committed."; exit 1; }
git add -A
sh scripts/scan.sh > /dev/null || { sh scripts/scan.sh | grep -v "^ok"; echo "The scan found something. Nothing was committed."; exit 1; }
git commit -q -m "$1

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" || exit 1
# The push goes to the private staging repository only.
git push -q origin main && git log --oneline | head -1
