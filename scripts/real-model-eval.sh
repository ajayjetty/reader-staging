#!/bin/sh
# THE BROADEST REAL-MODEL TEST: every one of the 51 made-up golden documents read by the real model and scored against
# its answer key (right, kept as printed, wrong, missed, invented). It covers PDFs, sheets, CSVs, text tables and Word-like
# layouts across three schemas, the nine example files, and twelve traps (a value not stated, a total that could be worked
# out, a unit implied by a neighbour, a scan that must be refused, and so on).
#
# It spends real money, so a person starts it, with the key in the environment or in .env. Every read is capped at $1.50,
# documents that fail or are held are read again up to twice, a minute apart, and the run stops before the next document once its estimated total reaches $60 (change with MOST_USD=...). Expect it to
# take about an hour: run it in the background, never under a short command time limit.
#
#   sh scripts/real-model-eval.sh
#
# It writes, all made-up data only, for review before any commit:
#   eval/scorecards/real-claude-opus-5-5-<time>.md and .json   the score, the model use per case and in all (one per run)
#   eval/recordings/                                    every answer, so it can be replayed and re-scored for free
#   docs/runs/real-eval-<date>.log                      everything it printed
# One heavy job on the whole Mac at a time (the owner's rule): this script waits for the shared slot, then runs inside it.
W="$HOME/Desktop/Claude Projects/OpenJetty-work/heavy-slots/run-heavy.sh"
if [ -z "$READER_IN_SLOT" ] && [ -f "$W" ]; then READER_IN_SLOT=1 exec zsh "$W" reader-eval nice -n 10 sh "$0" "$@"; fi
cd "$(dirname "$0")/.." || exit 1
[ -n "$ANTHROPIC_API_KEY" ] || grep -q '^ANTHROPIC_API_KEY=.' .env 2>/dev/null || { echo "No key: set ANTHROPIC_API_KEY or put it in .env."; exit 2; }
mkdir -p docs/runs
log="docs/runs/real-eval-$(date -u +%Y-%m-%d).log"
echo "Writing everything to $log"
{
  echo "== The setup, checked first (free: no file is read)"
  READER_MODE=anthropic node bin/reader.mjs doctor || { echo "The doctor found a problem; nothing was read."; exit 3; }
  echo "== The 51 golden documents, read by the real model"
  READER_MODE=record READER_RECORDINGS=eval/recordings READER_MODEL=claude-opus-5-5 \
    READER_MAX_USD_PER_READ=1.50 READER_MAX_RETRIES=1 READER_STUCK_MS=300000 \
    nice -n 10 node bin/reader.mjs eval --name "real-claude-opus-5-5-$(date -u +%Y-%m-%dT%H%M)" --most-usd "${MOST_USD:-60}" --retry-failed 2
  echo "== Exit $? (1 means some value was wrong, missed or invented: read the scorecard)"
} 2>&1 | tee "$log"
