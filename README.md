# Diagram Forge

**Validated JSON in. Presentation-ready SVG out. Nothing else.**

Diagram Forge compiles a small JSON model, or a Mermaid flowchart or sequence
diagram, into SVG, a self-contained HTML page, PNG or PDF. It makes no network
calls and produces byte-identical output for identical input, so diagrams live in
git and run in CI like any other build artifact.

It is **not** a full Mermaid replacement: it reads two Mermaid diagram kinds and
ignores their styling, because the theme decides the look.

## See it in action

<p align="center">
  <a href="docs/gallery/product-architecture.svg">
    <img src="docs/gallery/product-architecture.svg" alt="A midnight architecture diagram for a checkout platform" width="100%">
  </a>
</p>

<p align="center"><strong>Architecture</strong> · grouped components, semantic connections, and the <code>midnight</code> theme</p>

<p align="center">
  <a href="docs/gallery/launch-roadmap.svg">
    <img src="docs/gallery/launch-roadmap.svg" alt="An ocean-themed roadmap for Diagram Forge" width="100%">
  </a>
</p>

<p align="center"><strong>Roadmap</strong> · the same compiler in the <code>ocean</code> editorial family</p>

## What works today

**18 diagram types, each with its own drawing:**

| Type | Draws |
|---|---|
| `architecture` | grouped cards with routed connectors |
| `dataflow` | sources, processes, stores and sinks, left to right |
| `workflow` | swimlanes with decisions and start/end |
| `sequence` | lifelines, messages, dashed replies |
| `lifecycle` | states on a ring |
| `hierarchy` | tidy tree |
| `journey` | phases, steps and a satisfaction curve |
| `timeline` | dated entries on an axis |
| `roadmap` | phase columns or milestone cards |
| `comparison` | side-by-side columns with bullet points |
| `matrix`, `chart` | cards in a grid, value bars |
| `gantt` | tasks, progress, dependencies, milestones |
| `quadrant` | labelled points on a 2x2 |
| `sankey` | weighted flows |
| `er` | entities with crow's-foot relations |
| `class` | UML classes and relations |
| `c4` | context, container and component views |

Graphs are laid out automatically with elkjs: groups become outlined columns, lines
run at right angles around cards, and the page grows with the model. Text is
measured with real Arial- and Georgia-compatible font widths.

**Four themes** tuned for slides and docs, light and dark: `paper`, `midnight`,
`ocean`, `ember`. From code, `theme` also accepts your own validated tokens
(colours, fonts, radii, strokes); start from `THEMES.paper`.

**Validated before render.** Unknown types, missing titles, duplicate node ids,
edges pointing at unknown nodes, and empty datasets fail loudly with a message —
not a blank canvas:

```bash
$ node bin/diagram-forge.mjs check broken.json
✗ Duplicate node id "api" at nodes[2].
✗ edges[0] web → cache references an unknown node.

$ node bin/diagram-forge.mjs check examples/product-architecture.json
✓ architecture: Checkout platform is structurally valid
```

**Static, accessible SVG:** `role="img"` with linked `<title>` and `<desc>`. No
scripts, no animation, no network request.

## Try it

```bash
# render an example to a self-contained HTML file, then open it
node bin/diagram-forge.mjs render examples/product-architecture.json dist/product-architecture.html --theme midnight
open dist/product-architecture.html

# or emit raw SVG
node bin/diagram-forge.mjs render examples/product-architecture.json dist/product-architecture.svg --theme midnight

# PNG for slides, PDF for print
node bin/diagram-forge.mjs render examples/product-architecture.json dist/product-architecture.png --scale 3
node bin/diagram-forge.mjs render examples/product-architecture.json dist/product-architecture.pdf

# validate without rendering
node bin/diagram-forge.mjs check examples/product-architecture.json

# run the test suite
npm test
```

CLI behavior:

- `--help` and `--version` print usage and the package version.
- Use `-` as the input to read the model from stdin, or as the output to write
  to stdout.
- Output files must end in `.html`, `.svg`, `.png` or `.pdf`. For stdout, pick one
  with `--format`.
- `--scale` (PNG only, default 2, max 10) sets pixels per diagram unit.
- An existing output file is not overwritten unless you pass `--force`.
- Unknown `--theme` values are rejected (valid: `paper`, `midnight`, `ocean`,
  `ember`).

PNG and PDF use the bundled Arimo and Gelasio fonts, which match the widths of
Arial and Georgia. They cannot draw CJK or emoji; export stops and names those
characters. Use SVG or HTML for them.

The library is importable too:

```js
import { render, document, renderPng, renderPdf, validate, buildScene, importMermaid, modelSchema, THEMES } from 'diagram-forge';

const svg = render(model, { theme: 'ocean' });
const png = await renderPng(model, { scale: 3 });
```

### Import Mermaid

```bash
node bin/diagram-forge.mjs render flow.mmd flow.svg --title "Signup flow"
node bin/diagram-forge.mjs import flow.mmd model.json   # convert once, then edit the JSON
```

`graph`, `flowchart` and `sequenceDiagram` are supported. Unknown syntax stops with
a line number. Content that is understood but not drawn (notes, loops, dotted
links) is listed as a warning on stderr. Flowchart direction and styling are
ignored.

### Editor completion

```bash
node bin/diagram-forge.mjs schema > diagram-forge.schema.json
```

Add `"$schema": "./diagram-forge.schema.json"` to a model. The schema cannot see
unknown ids, duplicates or cycles, so run `check` as well.

## The model

```json
{
  "type": "architecture",
  "title": "Checkout platform",
  "subtitle": "One canonical model, many visual treatments",
  "nodes": [
    { "id": "web", "label": "Web app", "group": "Experience" },
    { "id": "api", "label": "Checkout API", "group": "Platform" }
  ],
  "edges": [{ "from": "web", "to": "api", "label": "HTTPS" }]
}
```

`architecture`, `dataflow`, `workflow`, `sequence`, `lifecycle`, `hierarchy` and
`journey` share `nodes` / `edges`. `timeline`, `roadmap`, `comparison`, `matrix` and
`chart` take 1 to 10 entries under `items`, `rows` or `series`. Optional extras:

- `architecture`: an edge may loop back to its own node.
- `workflow`: `node.kind` is `step`, `decision`, `start`, `end` or `store`; `group` is the lane.
- `dataflow`: `node.kind` is `source`, `process`, `store` or `sink`.
- `sequence`: `edge.kind: "reply"` is dashed; a message may go to its own sender.
- `journey`: `node.score` from 1 to 5; `group` is the phase.
- `hierarchy`: the first edge into a node is its tree edge, later ones are dashed; no cycles.
- Edge limits: `architecture` 300, `lifecycle` and `hierarchy` 1000; larger graphs take too long to lay out.
- `timeline`: `item.date`. `roadmap`: `item.phase`, `item.date`. `comparison`: `item.points`.

The other six have their own fields:

- `gantt`: `tasks: [{ id?, label, start, end | days, section?, progress?, after?, milestone? }]`,
  optional `today`. Dates are `YYYY-MM-DD`, `end` is inclusive.
- `quadrant`: `xAxis` and `yAxis` as `{ low, high, label? }`, `quadrants` (top left, top right,
  bottom left, bottom right), `items: [{ label, x, y }]` with x and y from 0 to 1.
- `sankey`: `nodes`, `links: [{ from, to, value }]`; no cycles.
- `er`: `entities: [{ id, label, attributes? }]`, `relations: [{ from, to, label?, cardinality }]`,
  for example `"1:0..N"`.
- `class`: `classes: [{ id, label, stereotype?, attributes?, methods? }]`,
  `relations: [{ from, to, kind, label? }]`.
- `c4`: `level`, `nodes: [{ id, label, kind, technology?, description?, boundary? }]`, `edges`.

See [`examples/`](examples) for a full model of several types, and `schema` for every rule.

## How it is built

```text
JSON or Mermaid → validate → type registry → layout (pure) → Scene → SVG → HTML
                                                                   → PNG, PDF
```

A layout returns a Scene: plain data that names theme tokens instead of colours.
Adding a type means one layout file and one row in `lib/types/registry.mjs`.

## Not built yet

- [ ] Importers for draw.io and Excalidraw, and more Mermaid diagram kinds.
- [ ] Automatic type recommender.
- [ ] Browser visual regression checks.
- [ ] A plugin API for types defined outside this repository.

## Requirements

Node >= 20. Layout uses `elkjs`, `d3-hierarchy` and `d3-sankey`. PNG and PDF use the
optional packages `@resvg/resvg-js` and `pdfkit`; everything else works without them.

## Contributing

`npm test` compares pinned renders byte-for-byte against `test/golden/`. After
an intentional output change, run `npm run test:update-golden`, review the diff, and
regenerate the two gallery SVGs:

```bash
node bin/diagram-forge.mjs render examples/product-architecture.json docs/gallery/product-architecture.svg --theme midnight --force
node bin/diagram-forge.mjs render examples/launch-roadmap.json docs/gallery/launch-roadmap.svg --theme ocean --force
```

To check a change the way a user would see it, follow
`.claude/skills/verify-diagram-forge/SKILL.md`.

A CI workflow draft lives in `docs/ci/test.yml`; copy it to
`.github/workflows/test.yml` to enable it.

## License and provenance

Diagram Forge is inspired by the MIT-licensed
[Diagram Design](https://github.com/cathrynlavery/diagram-design) and
[Archify](https://github.com/tt-a1i/archify) projects, which informed its product
direction. This repository is an original implementation; no code was copied.

MIT. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the open-source
projects that informed the product direction.
