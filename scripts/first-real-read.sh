#!/bin/sh
# THE FIRST REAL READ, on made-up example files only. It spends real money, so a person starts it, with their own key
# already in the environment or in .env. Three reads, each capped: $0.70, $0.40, $0.40 ($1.50 in all, against a $2.00 limit).
# Retries are off, so a failed call is not paid for twice. Answers are recorded in eval/recordings, so that what the run
# finds can be fixed and checked again with no further call. It stops at the first read that fails.
# It takes several minutes: run it with no two-minute command limit, or the reads are stopped part way.
#   sh scripts/first-real-read.sh        all three
#   sh scripts/first-real-read.sh 3      only the third, so the first two are not paid for again
#   CAP=0.60 sh scripts/first-real-read.sh 3   the same, with a cap the owner approved for this one run
# One heavy job on the whole Mac at a time (the owner's rule): this script waits for the shared slot, then runs inside it.
W="$HOME/Desktop/Claude Projects/OpenJetty-work/heavy-slots/run-heavy.sh"
if [ -z "$READER_IN_SLOT" ] && [ -f "$W" ]; then READER_IN_SLOT=1 exec zsh "$W" reader-read nice -n 10 sh "$0" "$@"; fi
cd "$(dirname "$0")/.." || exit 1
[ -n "$ANTHROPIC_API_KEY" ] || grep -q '^ANTHROPIC_API_KEY=.' .env 2>/dev/null || { echo "No key: set ANTHROPIC_API_KEY or put it in .env."; exit 2; }
data=$(mktemp -d)
mkdir -p docs/runs
only="$1"
n=0
status=0
for step in "1-price-list-brindlewick.pdf 0.70" "4-price-list-brindlewick-november.pdf 0.40" "2-stock-export-quorrin.xlsx 0.40"; do
  n=$((n + 1))
  [ -z "$only" ] || [ "$only" = "$n" ] || continue
  set -- $step
  READER_MODE=record READER_RECORDINGS=eval/recordings READER_DATA="$data" READER_MODEL=claude-opus-5-5 \
    READER_MAX_USD_PER_READ="${CAP:-$2}" READER_MAX_RETRIES=0 READER_STUCK_MS=120000 READER_FIX_MINUTES_MOST=5 \
    nice -n 10 node bin/reader.mjs read "examples/files/$1" --schema price_list --log docs/runs || { status=$?; echo "Stopped at $1 (exit $status)."; break; }
done
READER_MODE=replay READER_RECORDINGS=eval/recordings READER_DATA="$data" node bin/reader.mjs runs
exit $status
