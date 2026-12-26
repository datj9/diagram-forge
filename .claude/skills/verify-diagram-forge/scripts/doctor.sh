#!/usr/bin/env bash
# Read-only: can this checkout run every feature?
set -u
root=$(cd "$(dirname "$0")/../../../.." && pwd); cd "$root" || exit 1
failed=0
report() { if [ "$2" = ok ]; then echo "ok    $1"; else echo "FAIL  $1: $3"; failed=1; fi; }
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)' && report "node $(node -v)" ok || report "node" bad "needs Node 20 or newer"
for package in elkjs d3-hierarchy d3-sankey @resvg/resvg-js pdfkit; do
  [ -d "node_modules/$package" ] && report "$package" ok || report "$package" bad "run npm ci --ignore-scripts"
done
version=$(node bin/diagram-forge.mjs --version 2>&1) && [ "$version" = "$(node -p 'require("./package.json").version')" ] && report "cli $version" ok || report "cli" bad "$version"
echo "commit $(git rev-parse --short HEAD), $(git status --porcelain | wc -l | tr -d ' ') uncommitted files"
exit $failed
