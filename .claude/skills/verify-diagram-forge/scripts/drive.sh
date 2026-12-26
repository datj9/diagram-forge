#!/usr/bin/env bash
# drive.sh <step-name> <expected-exit> <diagram-forge args...>
# Runs the CLI as a user would and records command, stdout, stderr and exit code in $EVIDENCE.
set -u
if [ $# -lt 3 ]; then echo "usage: drive.sh <step-name> <expected-exit> <args...>" >&2; exit 64; fi
if [ -z "${EVIDENCE:-}" ] || [ ! -d "$EVIDENCE" ]; then echo "EVIDENCE must name an existing directory" >&2; exit 64; fi
step=$1; expected=$2; shift 2
root=$(cd "$(dirname "$0")/../../../.." && pwd)
printf 'diagram-forge' > "$EVIDENCE/$step.cmd"; printf ' %q' "$@" >> "$EVIDENCE/$step.cmd"; echo >> "$EVIDENCE/$step.cmd"
node "$root/bin/diagram-forge.mjs" "$@" > "$EVIDENCE/$step.stdout" 2> "$EVIDENCE/$step.stderr"
actual=$?
echo "$actual" > "$EVIDENCE/$step.exit"
if [ "$actual" -eq "$expected" ]; then echo "PASS $step (exit $actual)"; else echo "FAIL $step: expected exit $expected, got $actual"; cat "$EVIDENCE/$step.stderr"; exit 1; fi
