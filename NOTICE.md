# Notices

## Axiom

Axiom is an independent project derived from VCE Hub's open-source CAS, https://github.com/vcehub/cas (Copyright (C) 2026 VCE Hub, GPL-3.0-or-later). Axiom's source is at https://github.com/notnooob/axiom.

- The original calculator: Copyright (C) 2026 VCE Hub.
- Axiom's modifications: Copyright (C) 2026 the Axiom contributors. Changed from November 2026: the Home screen, My Documents and the document model; `.tns` import and export (Graphs & Geometry pages read into Graphs and Geometry, and Graphs, Geometry and Data & Statistics pages written as the handheld's own; Document Settings, page layouts, problem names, the problem's variables and libraries, Notes formatting and templates, and the handheld's own characters, both ways); the Lists & Spreadsheet, Data & Statistics, Notes, Geometry and Python apps; the assistant, AI mode and WebMCP tools; add-ons (the add-on store, loading the assistant on request, Key Coach, Lessons, Practice, Formula Sheets, Teacher Kit, Worksheet Export, Presenter, Snapshot and Read Aloud); Packs (the store's Packs tab, third-party packs from git repos, their sandbox, and the shell's Packs submenu, key combinations and dialogs for them); working offline and installing as an app (the service worker, its build step, the web app manifest and its icons); the Calculator's χ² and F distributions, cubic, quartic and median-median regressions, t procedures, 1-Prop z Test and cash-flow functions; the two-sample, two-proportion, χ², F, regression t, ANOVA and multiple-regression procedures, sinusoidal and logistic regressions and the correlation matrix; functions and programs (Func, Prgm and their control, transfer, I/O and Mode commands), the Program Editor dialogs, libraries, Lock and Recall Definition; LU and QR, cylindrical and spherical vectors, and dbd; the radian and gradian marks; units of measure, ▶ conversion to units and the Catalog's Units tab; the doc menu's Edit, View (Page Sorter), Problem and Page Layout (split-screen pages), and the doc, My Documents and Python menus laid out as the handheld's; the menus' icons; in Graphs, polar curves, sequences, equation templates, bounded area, the zooms and traces, the actions menu, analyze conics, 3D graphing, path plot, the geometry tools and labels placed clear of each other and the axes; the Geometry app's point on, tangent, vector, arc, rectangle, regular polygon, conic, locus, compass and measurement transfer constructions; interaction sounds; the settings (Handheld Setup's keypad layout, keypad, start-up, animation and sound options, Document Settings' Make Default, and the assistant's behaviour settings); copying maths as LaTeX or MathML and pasting LaTeX; share links and their QR codes, saving back to an opened file and the share target; What's new (the changelog in `CHANGELOG.md`, read from main); Press-to-Test; Data & Statistics' Hide Text and background images, and its pointer (hover labels, clicked and boxed selections); hovering over graphs in Graphs and objects in Geometry; the Calculator's domain(), display of decimals below 1, and the handheld's normal forms for logs, powers of ℯ, products, trig derivatives and exact trig values; the Calculator's angle and base conversions (▶DMS, ▶DD, ▶Rad, ▶Grad, ▶Base), degree-minute-second entry, limits in degree and gradian mode, bitwise logic on integers, exact complex square roots and eigenvalue order; Python's `ti_image`; the connected handheld (WebUSB), its screen, backup and diagnostics (Handheld Extended); the apps' context menus, and every app's menus greyed by state as the handheld's; the Calculator's and Notes' Math Actions; the function table (Graphs and Lists & Spreadsheet), the Plane Geometry and 3D Graphing menus and 3D Graphing's tools; Pin, and context menus that follow the pointer in Graphs, Geometry and Data & Statistics; Lists & Spreadsheet's linked cells and data capture; the dialogs' layout; Data & Statistics' captions, axes, split histograms and categorical charts and its plots' windows; the command palette; the Program Editor page; the interface around the screen and the assistant's chat, moved onto beUI's components; the page's themes, maths faces and settings profiles; the loading screens; the privacy notice (`PRIVACY.md`, at `/privacy`) and the page's footer; the feedback board (`feedback/`); the Axiom name and branding.

Everything in this repository is licensed under the GNU General Public License, version 3 or later (`LICENSE`), except where a file says otherwise. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License for more details.

## Giac

Giac, by Bernard Parisse and Renée De Graeve, Institut Fourier, Université Grenoble Alpes. GNU General Public License, version 3 or later. The build the calculator loads (`giacwasm.js`, giac 1.9.0-996) is not stored in this repository: `scripts/fetch-giac.mjs` downloads it from our unmodified mirror on this repository's GitHub releases, or else from the Giac authors' site, and checks its SHA-256 before `npm run dev` and `npm run build`. Its corresponding source is attached to VCE Hub's `giac-1.9.0` release, and `public/cas/giac/SOURCE.md` records where it came from. Giac's source lists the libraries it includes and their licences.

## Used by the calculator, under their own licences

- React, Vite, Tailwind CSS, Motion, Floating UI, TanStack Virtual, fflate, crypto-js, clsx, tailwind-merge: MIT
- idb-keyval: Apache 2.0
- quickjs-emscripten (`quickjs-emscripten-core`, `@jitl/quickjs-wasmfile-release-sync`), https://github.com/justjake/quickjs-emscripten, MIT, with QuickJS by Fabrice Bellard and Charlie Gordon, MIT: runs packs' scripts (the Packs add-on only)
- Lucide icons: ISC
- Fonts: see Fonts, below

## Trademarks

TI-Nspire is a trademark of Texas Instruments. Neither Axiom nor VCE Hub is affiliated with Texas Instruments. VCE is a registered trademark of the VCAA, which does not endorse this calculator. "Axiom" names this derived, independent project; it is not VCE Hub's product, and VCE Hub does not endorse it.

## beUI

`components/motion/`, `components/agents/`, the helpers they use in `lib/` (everything there but `utils.ts`), and the beUI tokens in `src/index.css`, come from beUI, https://beui.dev (https://github.com/starc007/ui-components), under the MIT licence. Axiom's changes are marked `Axiom:` in comments or are typing fixes.

```
MIT License

Copyright (c) 2026 Saurabh Chauhan

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## amicro

`src/hooks/use-web-haptics.ts` and `src/lib/presets.ts` come from amicro, https://github.com/Subhan-code/Amicro--Micro-transitions-, under the MIT licence:

```
MIT License

Copyright (c) 2026 SYED  SUBHAN UDDIN

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## TnsTools

`features/cas/tns/container.ts`, `method13.ts` and `tixc.ts` are ported from TnsTools, https://github.com/MaksimirKurtov/TnsTools, under the MIT licence (Copyright (c) its contributors; see that repository's LICENSE). The port fixes one encoder case (text starting with a space after a repeated tag), and reads and writes documents with more than 256 tag names (a closing tag spelt out in full).

## libnspire

`features/cas/link/wire.ts`, `transport.ts`, `navnet.ts` and `screenshot.ts` are ported to TypeScript from libnspire, https://github.com/Vogtinator/libnspire (Daniel Tang and its contributors), under the GNU General Public License, version 3 or later: the CX II's NNSE framing and handshake (`src/cx2.cpp`), NavNet packets (`src/packet.c`, `src/data.c`), the file, folder and device-information services (`src/services/`), and the screen's run-length decoding (`src/services/screenshot.c`). The port reads USB through WebUSB rather than libusb, and keeps one reader running so acknowledgements and the handshake are answered whoever is waiting.

## Pyodide

Python runs on Pyodide, https://pyodide.org, under the Mozilla Public License 2.0 (with Python's own PSF licence for the standard library). It is copied unmodified from the `pyodide` npm package into `public/pyodide/` at build time.

## The assistant's interface

- shadcn's Tailwind layer (`shadcn/tailwind.css`) and CLI, https://ui.shadcn.com, MIT; the CLI installs beUI's components.
- The AI SDK (`ai`, `@ai-sdk/*`), https://ai-sdk.dev, Apache License 2.0.
- Streamdown and `@streamdown/math`, https://streamdown.ai, Apache License 2.0.
- Shiki, https://shiki.style, MIT (code blocks); tw-animate-css, MIT.
- cuelume, https://cuelume.dev, MIT (interaction sounds, synthesised with Web Audio).

## The feedback board's editor

The feedback board (`feedback/`) writes posts and comments with Tiptap (`@tiptap/*`), https://tiptap.dev, MIT, built on ProseMirror, https://prosemirror.net, MIT; shows them with Streamdown, above; and drags the roadmap's cards with dnd kit (`@dnd-kit/*`), https://dndkit.com, MIT.

## KaTeX

The assistant's replies are typeset with KaTeX, https://katex.org, under the MIT licence; its stylesheet and fonts are bundled with the site, unmodified.

## Fonts

STIX Two Text and STIX Two Math, Source Serif 4, Literata and Libertinus Serif and Libertinus Math (the screen's maths faces), Source Sans 3 (the screen) and Outfit (the page), all under the SIL Open Font License 1.1, bundled through Fontsource.
