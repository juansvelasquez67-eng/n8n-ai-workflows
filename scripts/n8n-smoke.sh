#!/usr/bin/env bash
# Import the real workflows into a throwaway n8n, then execute credential-free copies of them
# (see scripts/build_smoke.py) and write what every node did to docs/smoke-run.md.
#
#   N8N_BIN=/path/to/node_modules/.bin/n8n scripts/n8n-smoke.sh
#
# Needs Node >= 24 for n8n 2.x. Uses a temporary N8N_USER_FOLDER; nothing touches your own n8n.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
N8N="${N8N_BIN:-n8n}"
WORK="$(mktemp -d)"
export N8N_USER_FOLDER="$WORK/home" N8N_DIAGNOSTICS_ENABLED=false N8N_RUNNERS_ENABLED=true

echo "== n8n $("$N8N" --version)"
echo "== import the shipped workflows"
"$N8N" import:workflow --separate --input="$ROOT/workflows/" 2>&1 | grep -E "Importing|imported|rror"
"$N8N" list:workflow 2>/dev/null | tail -n +1

echo "== build and import credential-free smoke copies"
python3 "$ROOT/scripts/build_smoke.py" "$WORK/smoke" > "$WORK/ids.txt"
"$N8N" import:workflow --separate --input="$WORK/smoke/" 2>&1 | grep -E "Importing|imported|rror"

# Run 01 twice: the second run proves the Remove Duplicates node remembers e-mails across executions.
mkdir -p "$WORK/runs"
run() { # id slug label
  echo "== execute $2 ($3)"
  "$N8N" execute --id "$1" --rawOutput > "$WORK/runs/$2.$3.out" 2> "$WORK/runs/$2.$3.err" || {
    echo "execution failed:"; tail -20 "$WORK/runs/$2.$3.err"; tail -40 "$WORK/runs/$2.$3.out"; exit 1; }
}
while read -r id slug; do
  run "$id" "$slug" run1
  if [ "$slug" = "01-lead-intake-ai-followup" ]; then run "$id" "$slug" run2; fi
done < "$WORK/ids.txt"

node "$ROOT/scripts/summarize-smoke.js" "$WORK" "$("$N8N" --version)" > "$ROOT/docs/smoke-run.md"
echo "== wrote docs/smoke-run.md"
rm -rf "$WORK"
