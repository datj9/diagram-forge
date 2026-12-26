---
name: verify-diagram-forge
description: Drive the diagram-forge CLI like a user and capture evidence that a change works - rendering every diagram type to SVG, HTML, PNG and PDF, importing Mermaid, validating models, and refusing unsafe writes. Use after changing lib/, bin/, assets/ or a theme, before opening a PR, or when asked to verify diagram-forge. Not a replacement for npm test.
---

# Verify diagram-forge

The surface is a short-lived CLI (`bin/diagram-forge.mjs`). There is no server, port, database or login. The product is a picture, so exit code 0 is not proof: open the PNGs and look.

Run everything from the repo root. The feature recipes are in [features/README.md](features/README.md).

## Launch

```bash
npm ci --ignore-scripts
export EVIDENCE="$PWD/.verify/$(date +%Y%m%d-%H%M%S)-$$" && mkdir -p "$EVIDENCE/work"
```

There is no build. Usable means Doctor exits 0. `EVIDENCE` must be set in the same shell as every later command; if your shell does not keep variables between calls, set it to the same literal path each time. `.verify/` is git-ignored.

## Doctor

```bash
.claude/skills/verify-diagram-forge/scripts/doctor.sh
```

Read-only. Checks the Node version, the required and optional packages, and that the CLI answers with this checkout's version. It prints the commit and the number of uncommitted files, so the evidence can be tied to a revision.

## Drive

One step, with its command, stdout, stderr and exit code recorded:

```bash
D=.claude/skills/verify-diagram-forge/scripts/drive.sh
$D <step-name> <expected-exit> <diagram-forge arguments...>
```

Every type at once (about 15 seconds):

```bash
.claude/skills/verify-diagram-forge/scripts/render-all.sh
```

Pick the feature files that match the change. A change to `lib/layout/`, `lib/scene.mjs`, `lib/text.mjs` or a theme needs `render-all.sh` and a look at each affected PNG.

## Evidence

- `$EVIDENCE/<step>.{cmd,stdout,stderr,exit}` for each driven step.
- `$EVIDENCE/gallery/<type>.{svg,png}` from `render-all.sh`.
- Open each affected PNG with an image viewer or the Read tool. Look for text leaving its box, overlapping cards or labels, lines through cards, arrowheads away from their target, and clipping at the panel edge. Write down what you looked at.
- A write is proven by the file, not by the "Wrote" line. A refusal is proven by the target being unchanged.
- Report the commit from Doctor, the steps run, and the ones skipped with the reason.

## Cleanup

```bash
rm -r "$EVIDENCE/work"
```

Nothing keeps running and nothing outside `$EVIDENCE` is written. Keep the rest of `$EVIDENCE`. Two runs can go side by side because each has its own directory.

## Helpers

- `scripts/doctor.sh`
- `scripts/drive.sh <step-name> <expected-exit> <args...>`
- `scripts/render-all.sh`

All are executable and need bash. `drive.sh` and `render-all.sh` need `EVIDENCE`.
