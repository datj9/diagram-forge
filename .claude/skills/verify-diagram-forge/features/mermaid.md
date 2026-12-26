# Import Mermaid

A user pastes a Mermaid flowchart or sequence diagram and gets a themed picture or an editable JSON model. Anything that cannot be drawn is reported.

## Sub-features

- `mermaid-render` renders `.mmd` directly.
- `mermaid-import` converts to JSON.
- `mermaid-warn` lists what was not drawn.
- `mermaid-error` points at the bad line.

## How to get to it (user POV)

- `diagram-forge render <file.mmd> <output>` and `diagram-forge check <file.mmd>`
- `diagram-forge import <file.mmd|-> [model.json|-]`
- `--from mermaid` when reading stdin.

## Driving it with drive.sh

Preconditions: the baseline.

- **Flowchart.** `$D mermaid-flow 0 render test/fixtures/mermaid/signup-decision.mmd "$EVIDENCE/flow.png" --title "Signup"`. Open it: decisions are diamonds, the database is a cylinder, and both branches are labelled.
- **Sequence.** `$D mermaid-sequence 0 render test/fixtures/mermaid/login-sequence.mmd "$EVIDENCE/sequence.png"`. `mermaid-sequence.stderr` has `Warning: line` entries for notes and blocks. Open it: replies are dashed and the self-message loops back.
- **Convert, then render.** `$D mermaid-import 0 import test/fixtures/mermaid/web-architecture.mmd "$EVIDENCE/model.json"`, then `$D mermaid-model 0 render "$EVIDENCE/model.json" "$EVIDENCE/model.svg"` and `$D mermaid-direct 0 render test/fixtures/mermaid/web-architecture.mmd "$EVIDENCE/direct.svg"`. `cmp "$EVIDENCE/model.svg" "$EVIDENCE/direct.svg"` is silent.
- **Stdin.** `$D mermaid-stdin 0 check - --from mermaid < test/fixtures/mermaid/ci-pipeline.mmd`.
- **Bad syntax.** `printf 'graph TD\nA --> B\nB ==?? C\n' > "$EVIDENCE/work/bad.mmd"`, then `$D mermaid-bad 1 check "$EVIDENCE/work/bad.mmd"`. stderr names line 3.

## Gotchas

- Warnings go to stderr and the exit code stays 0.
- Flowchart direction and styling are ignored on purpose, without a warning.
