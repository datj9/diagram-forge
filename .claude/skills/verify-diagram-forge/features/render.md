# Render a diagram

A user turns a JSON model into an SVG or a self-contained HTML page, in one of four themes, without losing an existing file.

## Sub-features

- `render-types` draws every registered type.
- `render-html` writes a standalone page.
- `render-theme` changes the look.
- `render-pipe` reads stdin and writes stdout.
- `render-safe` refuses to replace files.

## How to get to it (user POV)

- `diagram-forge render <model.json> <output.svg|output.html> [--theme <name>] [--force]`
- `diagram-forge render - - --format svg` in a pipe.
- `npm run render:demo` in the repo.

## Driving it with drive.sh

Preconditions: the baseline.

- **Every type.** Run `render-all.sh`. It prints `PASS rendered N of N types`. Open each affected PNG in `$EVIDENCE/gallery`.
- **HTML page.** `$D render-html 0 render examples/product-architecture.json "$EVIDENCE/page.html" --theme midnight`. The file starts with `<!doctype html>` and contains one `<svg`.
- **Theme.** `$D render-ocean 0 render examples/launch-roadmap.json "$EVIDENCE/ocean.svg" --theme ocean`. `cmp "$EVIDENCE/ocean.svg" docs/gallery/launch-roadmap.svg` is silent.
- **Bad theme.** `$D render-bad-theme 2 render examples/launch-roadmap.json "$EVIDENCE/never.svg" --theme neon`. stderr lists the valid names and `never.svg` does not exist.
- **Pipe.** `$D render-pipe 0 render - - --format svg < examples/product-architecture.json`. `render-pipe.stdout` starts with `<svg`.
- **Refuse to replace.** Repeat the Theme command as `$D render-refuse 1 ...`. stderr says to pass `--force`, and `ocean.svg` still equals the gallery file.
- **Refuse the input.** `cp examples/launch-roadmap.json "$EVIDENCE/work/model.svg"`, then `$D render-input 1 render "$EVIDENCE/work/model.svg" "$EVIDENCE/work/model.svg" --force`. `cmp` with the example is silent.

## Gotchas

- A layout that changes on purpose makes the gallery comparison fail until the goldens and `docs/gallery` are regenerated.
- The SVG names Arial and Georgia. PNG uses the bundled lookalikes, so letter shapes differ a little from a browser.
