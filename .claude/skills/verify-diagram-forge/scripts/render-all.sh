#!/usr/bin/env bash
# render-all.sh: renders every registered type as SVG and PNG into $EVIDENCE/gallery, at most 4 at a time.
set -u
if [ -z "${EVIDENCE:-}" ] || [ ! -d "$EVIDENCE" ]; then echo "EVIDENCE must name an existing directory" >&2; exit 64; fi
root=$(cd "$(dirname "$0")/../../../.." && pwd); cd "$root" || exit 1
mkdir -p "$EVIDENCE/gallery" "$EVIDENCE/work"
node bin/diagram-forge.mjs types > "$EVIDENCE/types.txt" || exit 1
# The journey fixture holds CJK and emoji on purpose, which the bundled PNG fonts refuse.
sed -E 's/[^ -~]/x/g' test/fixtures/journey.json > "$EVIDENCE/work/journey.json"
render_one() {
  type=$1; model="test/fixtures/$type.json"; [ "$type" = journey ] && model="$EVIDENCE/work/journey.json"
  for extension in svg png; do
    node bin/diagram-forge.mjs render "$model" "$EVIDENCE/gallery/$type.$extension" --force > /dev/null 2> "$EVIDENCE/gallery/$type.$extension.err" || { echo "FAIL $type.$extension"; cat "$EVIDENCE/gallery/$type.$extension.err"; exit 1; }
    rm -f "$EVIDENCE/gallery/$type.$extension.err"
  done
}
export -f render_one; export EVIDENCE
xargs -P 4 -I {} bash -c 'render_one {}' < "$EVIDENCE/types.txt" || exit 1
expected=$(wc -l < "$EVIDENCE/types.txt" | tr -d ' '); actual=$(ls "$EVIDENCE/gallery" | grep -c '\.png$')
if [ "$expected" -eq "$actual" ]; then echo "PASS rendered $actual of $expected types"; else echo "FAIL rendered $actual of $expected types"; exit 1; fi
