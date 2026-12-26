# Design influences

Diagram Forge is an original implementation. Its product direction was informed by
two MIT-licensed projects:

- `cathrynlavery/diagram-design` — broad editorial diagram vocabulary and
  brand-conscious output.
- `tt-a1i/archify` — typed diagram specifications and verification-oriented
  technical diagrams.

No source code, templates, assets, or generated output from either project is
included in this repository. If future changes copy material from either
project, retain the corresponding MIT copyright and license notice.

# Bundled fonts

`assets/fonts/` contains Arimo and Gelasio, each under the SIL Open Font License
1.1. Their licences are next to the font files. The width tables in
`lib/font-metrics/` are generated from these fonts.

# Dependencies

These are installed from npm and not copied into this repository: `elkjs`
(EPL-2.0 OR GPL-3.0-or-later), `d3-hierarchy` (ISC), `d3-sankey` (BSD-3-Clause),
`@resvg/resvg-js` (MPL-2.0) and `pdfkit` (MIT).
