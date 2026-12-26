# Export PNG and PDF

A user gets a sharp image for slides or a one-page vector PDF, with the same bytes on every run.

## Sub-features

- `export-png` writes a PNG at a chosen scale.
- `export-pdf` writes a vector page with selectable text.
- `export-same` gives identical bytes twice.
- `export-glyphs` names characters it cannot draw.

## How to get to it (user POV)

- `diagram-forge render <model> <output.png> [--scale <n>]`
- `diagram-forge render <model> <output.pdf>`
- `--format png|pdf` with `-` as the output.

## Driving it with drive.sh

Preconditions: the baseline, with `@resvg/resvg-js` and `pdfkit` reported ok by Doctor.

- **PNG.** `$D png 0 render examples/product-architecture.json "$EVIDENCE/a.png" --scale 3 --theme midnight`. `file "$EVIDENCE/a.png"` reports PNG with 3 times the `width` in the SVG. Open it and check that text is present.
- **Same bytes.** `$D png-again 0 render examples/product-architecture.json "$EVIDENCE/b.png" --scale 3 --theme midnight`, then `cmp "$EVIDENCE/a.png" "$EVIDENCE/b.png"` is silent. Do the same for PDF.
- **PDF.** `$D pdf 0 render examples/product-architecture.json "$EVIDENCE/a.pdf"`. The file starts with `%PDF-`. On macOS, `sips -s format png "$EVIDENCE/a.pdf" --out "$EVIDENCE/a-pdf.png"` makes it viewable. Open it.
- **Stdout.** `$D png-pipe 0 render examples/product-architecture.json - --format png`. `file "$EVIDENCE/png-pipe.stdout"` reports PNG.
- **Bad scale.** `$D png-scale 2 render examples/product-architecture.json "$EVIDENCE/never.png" --scale 0`. No file is written.
- **Unsupported characters.** `$D png-glyphs 1 render test/fixtures/journey.json "$EVIDENCE/never.png"`. stderr names each character and suggests SVG or HTML.

## Gotchas

- `test/fixtures/journey.json` holds CJK and emoji on purpose. Its exit 1 is correct.
- resvg drops text silently when a font is missing, so exit 0 alone does not prove a PNG. Look at it.
