# diagram-forge verification map

Read this index, then use the feature file that matches the change.

## Baseline preconditions

- `doctor.sh` exits 0, and `EVIDENCE` names an existing directory with a `work/` folder.
- Models come from `examples/`, `test/fixtures/` and `test/fixtures/mermaid/`. Do not edit them; copy to `$EVIDENCE/work` first.

## Conventions

- `$D` is `.claude/skills/verify-diagram-forge/scripts/drive.sh`.
- Exit codes: 0 success, 1 failure, 2 usage error. State the expected one for every step.
- Report an entry point you did not drive as skipped. Do not count it as covered by another one.

## Features

- [Render a diagram](./render.md): every type, file and stdout output, themes, safe writes.
- [Export PNG and PDF](./export.md): image size, vector text, unsupported characters.
- [Import Mermaid](./mermaid.md): flowcharts and sequences, warnings, syntax errors.
- [Check a model](./check.md): error messages and the JSON Schema.
