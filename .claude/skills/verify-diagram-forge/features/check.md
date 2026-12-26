# Check a model

A user finds out what is wrong with a model before rendering, and can point an editor at the JSON Schema.

## Sub-features

- `check-valid` accepts a good model.
- `check-invalid` reports each problem with its index.
- `check-schema` prints the schema.

## How to get to it (user POV)

- `diagram-forge check <model.json|->`
- `diagram-forge schema`
- `diagram-forge types`

## Driving it with drive.sh

Preconditions: the baseline.

- **Valid.** `$D check-valid 0 check examples/gantt.json`. stdout says `is structurally valid`.
- **Several problems.** `echo '{"type":"architecture","title":"T","nodes":[{"id":"a","label":"A"},{"id":"a","label":"B"}],"edges":[{"from":"a","to":"x"}]}' > "$EVIDENCE/work/bad.json"`, then `$D check-bad 1 check "$EVIDENCE/work/bad.json"`. stderr names `nodes[1]` and `edges[0]`.
- **Impossible date.** `echo '{"type":"gantt","title":"T","tasks":[{"label":"A","start":"2027-02-30","days":1}]}' > "$EVIDENCE/work/date.json"`, then `$D check-date 1 check "$EVIDENCE/work/date.json"`. stderr names `tasks[0].start`.
- **Not JSON.** `echo '{' > "$EVIDENCE/work/broken.json"`, then `$D check-broken 1 check "$EVIDENCE/work/broken.json"`. stderr starts with `Could not read JSON`; no stack trace.
- **Schema.** `$D schema 0 schema`. `node -e 'const s=JSON.parse(require("fs").readFileSync(process.argv[1]));console.log(s.properties.type.enum.join("\n"))' "$EVIDENCE/schema.stdout"` prints the same list as `node bin/diagram-forge.mjs types`.

## Gotchas

- The schema cannot see unknown ids, duplicates, cycles or impossible dates. Passing it is not the same as passing `check`.
