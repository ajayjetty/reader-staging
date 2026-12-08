#!/bin/zsh
# Collections real-data check, step 2: both arms through Reader's real commands, no key, network guard loaded.
# usage: run.sh <folder made by make_register.py>
set -e
S=$1
cd "$(dirname "$0")/../.."
unset ANTHROPIC_API_KEY
export NODE_OPTIONS="--disable-warning=ExperimentalWarning --import ./test/no-network.mjs"
for arm in A B; do
  rm -rf "$S/data-$arm" "$S/drafts-$arm"
  export READER_DATA="$S/data-$arm"
  echo "== arm $arm: read"
  /usr/bin/time -p node bin/reader.mjs read "$S/register-$arm.csv" --schema invoices_due --map "$S/register-$arm.map.json" 2>&1 | tail -3
  echo "== arm $arm: collections"
  /usr/bin/time -p node bin/reader.mjs collections --as-of 2018-07-01 --from "Accounts" --out "$S/drafts-$arm" > "$S/collections-$arm.log" 2>&1
  tail -4 "$S/collections-$arm.log"
done
