#!/bin/sh
# The checks before anything leaves this machine: secrets, personal details, and the house writing rules.
# It reads the files git tracks (and those about to be), never node_modules or the data folders.
# The patterns are split with [] so that this file does not match itself.
cd "$(dirname "$0")/.." || exit 1
files=$(git ls-files --cached --others --exclude-standard | grep -v -E '^(package-lock\.json|examples/files/)')
bad=0
check() { # name, pattern, and optionally a pattern of matches that are fine
  out=$(printf '%s\n' "$files" | tr '\n' '\0' | xargs -0 grep -n -I -E -e "$2" 2>/dev/null)
  [ -n "$3" ] && out=$(printf '%s\n' "$out" | grep -v -i -E -e "$3")
  if [ -n "$out" ]; then echo "FOUND ($1):"; echo "$out" | cut -c1-200; bad=1; else echo "ok: no $1"; fi
}
check "API keys or tokens" 's[k]-ant-[A-Za-z0-9_-]{10,}|AK[I]A[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{20,}|xox[bap]-[A-Za-z0-9-]{10,}|BEGIN [A-Z ]*PRIVATE KE[Y]|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}'
check "filled-in secrets" '(API_KEY|SECRET|TOKEN|PASSWORD)[A-Z_]*[[:space:]]*=[[:space:]]*[A-Za-z0-9/+_-]{12,}'
check "email addresses outside example.com" '[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.(com|net|org|io|cloud|co|ai)\b' '@openjetty\.ai|@example\.(com|org)|noreply@' 
check "phone numbers" '(\(?[0-9]{3}\)?[ .-])[0-9]{3}[ .-][0-9]{4}\b'
check "street addresses" '\b[0-9]{2,5} [A-Z][a-z]+ (Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln)\b'
check "home folder paths" '/Users/[a-z]|/home/[a-z]+/'
# Recorded answers are a model's own words, kept as evidence: the writing rules are not for them. Every check above is.
files=$(printf '%s\n' "$files" | grep -v -E '^eval/recordings(-first|-2026-11-30)?/')
check "em dashes" "$(printf '\342\200\224')"
check "the words we do not use" 'small[ -]busines[s]'
check "leftovers of the source app" 'busines[s]Id|uploadV[2]|realto[r]|real[ -]estat[e]|listing[s]\.jsonl|rule [4]\b'
exit $bad
