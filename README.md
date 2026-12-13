<div align="center">
  <img src="./public/icon.svg" width="72" alt="">
  <h1>Axiom</h1>
  <p><strong>A free TI-Nspire™ CX II CAS-style calculator that runs entirely in your browser.</strong><br>
  The same Home screen, menus, keys and answers, on a laptop or a phone, and it opens and saves your <code>.tns</code> files.</p>
  <p><a href="https://useaxiom.app"><strong>Open Axiom</strong></a> · <a href="CHANGELOG.md">What's new</a> · <a href="PRIVACY.md">Privacy</a> · <a href="LICENSE">GPL-3.0-or-later</a></p>
</div>

<img src="./assets/readme/calculator.png" width="100%" alt="Axiom in a browser window, with a phone in front of its corner. In the window, the keypad sits beside the calculator screen, on page 1.1 of a document called Worked examples: solve x² − 5x + 6 = 0 gives x = 2 or x = 3; the derivative of x³·sin(x) gives x³·cos(x) + 3x²·sin(x); the limit of sin(x)/x as x → 0 gives 1; and factor x³ − 6x² + 11x − 6 gives (x − 3)(x − 2)(x − 1). On the phone, the same document's Graphs page shows f1(x) = x² − 5x + 6 and f2(x) = 2·sin(x) + 1, with the compact keypad and QWERTY letters under the screen.">

Axiom is a computer algebra system (CAS) for students who use a TI-Nspire CX II CAS in class. It puts the handheld's documents, pages, menus and keys in a browser tab: no account and no install, and once loaded it works offline. Its maths is done by [Giac](https://www-fourier.univ-grenoble-alpes.fr/~parisse/giac.html), compiled to WebAssembly. It grew from [VCE Hub's open-source CAS](https://github.com/vcehub/cas).

**Status:** early and in active development (see [What's new](CHANGELOG.md)). The Calculator, Graphs, 3D Graphing, Geometry, Lists, Data & Statistics, Notes and Python work today. Read [Limits](#limits) before you rely on it.

## Why Axiom

- **It works like the handheld your class uses.** Menus, key sequences, dialogs and wording follow the CX II CAS, so "menu 3 1" means the same thing here. Every one of the Calculator's 346 menu items is built, and 282 of 282 commands typed as a student would type them give the handheld's answer ([benchmark](docs/cas-benchmark.md), regenerated on every deploy).
- **Your files come with you, both ways.** `.tns` documents open here, and save back as the handheld's own: Calculator history, Graphs, Geometry, Lists, Data & Statistics, Notes, Python, programs, variables and Document Settings, each checked on a real CX II CAS. A TI-Nspire on a USB cable shows up in Chrome or Edge, so you can open a document from the handheld and save it back.
- **Nothing to sign up for, nothing sent away.** There's no account, no analytics and no server holding your work. Documents stay in your browser. The only optional connections are the ones you turn on yourself ([how it works](#how-it-works)).
- **It works offline, installs as an app and fits a phone.** After the first visit, the whole calculator runs with no connection (Python too, once you turn it on). Installed, it opens `.tns` and `.py` files from your computer. On a phone, a compact keypad fits under the screen.

**Use something else when:** you're sitting an exam (Axiom isn't an approved device, so use your handheld), you need Lua programs (they don't run), or a `.tns` you save here must carry 3D graphs, sequences or differential equations (they can't be written yet).

## What's in it

Everything the handheld does lives in the core:

<img src="./assets/readme/apps.png" width="100%" alt="Nine screens from one document. Graphs: f1(x) = x² − 5x + 6 and f2(x) = 2·sin(x) + 1, with Graph Trace stopped at the parabola's minimum, (2.5, −0.25). 3D Graphing: the saddle z1(x,y) = (x² − y²)/4 in its box. Geometry: triangle ABC with its perpendicular bisectors meeting at O, its circumcircle, angle A of 47.45° and area 64 cm². Lists & Spreadsheet: columns hours and score. Data & Statistics: a scatter plot of score against hours with a regression line. Notes: a ball's height h(t) = 20t − 5t², with maths boxes in 2D giving t = 0 or t = 4 and an average speed of 10 m/s. Python: Pascal's triangle printed in the Shell. Calculator: 60 mph converted to 96.5606 kph, 100 °C to 212 °F, 70 kg times 9.8 m/s² as 686 N, and 4 ft times 3 ft as 1.11484 m². Calculator: the ctrl menu's Math Actions on x² − 6x + 5, offering Try to Factor, Complete the Square, Find Roots of Polynomial and Find Zeros.">

| App | What it does |
|---|---|
| **Calculator** | Exact and decimal answers, `solve`, calculus, matrices, probability, statistics, finance, units of measure and `Define`. Math Actions (ctrl+menu) factors, solves or completes the square for you. All 346 Calculator menu items are built, and every Document Setting works. |
| **Graphs** | Functions, relations, inequalities, parametric curves and differential equations. Sliders, Graph Trace that stops at zeros and extrema, Analyze Graph, the function table, scatter plots of lists, and curves you can drag into shape. |
| **3D Graphing** | Surfaces z(x,y) and parametric surfaces, with rotation, views, z Trace and sliders. |
| **Geometry** | Points, lines, circles and polygons, built from one another, plus constructions and transformations. Measurements follow when you drag a point, and can be stored as variables. |
| **Lists & Spreadsheet** | Named columns become lists for the whole problem. Cell and column formulas, fill down, cells stored as variables, Data Capture and colours. |
| **Data & Statistics** | Dot, box, histogram (split by category too), normal probability, scatter and XY-line plots, with regressions, r², a movable line and a picture behind the plot. |
| **Notes** | Text with maths boxes, drawn in 2D, that work out and define variables. |
| **Python** | An editor and Shell on [Pyodide](https://pyodide.org), with `ti_system`, `ti_draw`, `ti_plotlib` and `ti_image`. It downloads once you turn it on. |
| **Program Editor** | TI-Basic functions and programs, stored with `Define`. |
| **Home and files** | Scratchpad, My Documents with folders, Recent, drag-and-drop upload, and Back Up Everything as a zip. |
| **Press-to-Test** | Home ▸ Settings ▸ Press-to-Test: separate storage, chosen commands switched off, add-ons off, and a lock on the screen. |

The keys are the handheld's: <kbd>Ctrl</kbd>+<kbd>M</kbd> for the menu, <kbd>Ctrl</kbd>+<kbd>K</kbd> for the document menu, <kbd>Ctrl</kbd>+<kbd>I</kbd> to add a page and <kbd>Esc</kbd> to step back. Settings ▸ Keyboard shortcuts lists the rest. <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>K</kbd> opens a command palette that reaches every menu command, page, variable and setting. You can give a command your own alias or shortcut, or hide it.

**Share** puts the whole document in a link. The document sits after the `#`, the part of an address browsers never send to a server. You can share it by copying the link, through the share sheet or email, or as a QR code. The same panel saves the document as `.axiom` (lossless) or `.tns`, for the handheld and TI's software.

### Make it yours

<img src="./assets/readme/themes.png" width="100%" alt="The same Worked examples page in four of Axiom's nine themes: Paper (a white calculator on a cream page, with words for its controls), Island (a dark device under one small island at the top that opens into every control), Deck (the keypad under the screen, where an add-on opens in the keypad's place) and Graphite (an activity bar down the left, beside a dark blue-grey device).">

The gear opens Settings, where you can pick one of nine themes and one of four maths typefaces: Libertinus, STIX Two, Source Serif or Literata. Each theme places the keypad, screen and controls its own way, and opens add-ons its own way too: Paper pulls them out like index tabs, Island gathers every control into one island, and Deck opens them in the keypad's place. **Profiles** save your Document Settings together with a look, so swapping between, say, Methods and General Maths takes one click. Interaction sounds are made in the browser and can be turned off in Handheld Setup.

On a phone, the first visit asks which keypad you'd like: the compact one, which fits under the screen, or the handheld's own, with ABC or QWERTY letters. The ⌨ key brings up the phone's keyboard to type straight into the calculator.

## Add-ons

<img src="./assets/readme/addons.png" width="100%" alt="The Add-ons store: shelves down the side (Discover, Installed, Liked, Packs, then the categories AI, Study, Teaching, Accessibility, Export & share and Hardware), a search box, and the Featured spotlight: the Assistant's banner, its key on graph paper beside a calculator entry it has ringed and its reply, then its name, tagline and Install button, with tabs for Assistant, Practice and Presenter.">

Anything the handheld doesn't do is an add-on. **Browse add-ons** (the **+** after your add-on icons) opens a store, and an add-on downloads only when you install it. After that it works offline. Each add-on's page lists what it may do in plain words, and removing one can delete what it kept. Add-ons never change the handheld's menus, keys or answers, and Press-to-Test switches them off.

| Add-on | What it does |
|---|---|
| **Assistant** | An AI tutor that works the calculator with you ([below](#the-assistant)). |
| **Practice** | Endless derivative, antiderivative, equation, expanding and fraction questions, marked by the engine. |
| **Key Coach** | Names a command; you find it in the real Calculator menu. Cards come back by spaced repetition. |
| **Formula Sheets** | Six reference sheets, from algebra to finance. Insert any formula into the entry line. |
| **Lessons** | Record the keys you press, tidy them into steps, and share a link that plays them back. |
| **Teacher Kit** | Write a quiz, print it or send it as a link, and mark the codes students send back. |
| **Worksheet Export** | A document as a printable handout, Markdown, LaTeX or a Jupyter notebook. |
| **Presenter** | The calculator full screen, with keycaps, a laser pointer and a connected handheld's screen. |
| **Snapshot** | The screen as a titled card for a slide or chat. |
| **Read Aloud** | The entry line, history or Notes read aloud, with the maths turned into words. |
| **Handheld Extended** | For the USB link: file manager, live screen, sync, backup and diagnostics. |

**Packs** is a tab in the store that stays off until you switch it on. A pack is a script from a GitHub repo that adds commands, key combinations and forms. It runs in a sandbox with no network, and reaches the calculator only through the permissions it declares. [docs/packs.md](docs/packs.md) is the guide for writing one.

## The assistant

<img src="./features/cas/addons/ai/screenshots/1.webp" width="100%" alt="It works the calculator with you: the Assistant panel beside a Graphs page. Asked to sketch y = x³ − 6x² + 9x and find its turning points exactly, it worked on the calculator in 7 steps, starting a document with Graphs and adding a Calculator page. The graph marks the local maximum (1,4) and local minimum (3,0), and the reply cites the solve entry on page 1.2 that found x = 1 or x = 3.">

The Assistant is an optional add-on that works the calculator the way you would. It makes the pages, types the entries, plots the graphs, and cites the calculator entries its answer came from. You choose how much it does with four modes:

- **Solve** does the question.
- **Exam** shows the menu keys and the lines to write on paper.
- **Guide** coaches one step at a time while you press the keys.
- **Check** marks your working, on the calculator or in a photo.

It can ring the spot on your own work where something went wrong. **Undo changes** puts the calculator back as it was before a reply.

Bring your own key for Anthropic, OpenAI, Google, OpenRouter or any OpenAI-compatible endpoint (a local server works). The key stays in your browser and goes only to that provider. The same 28 tools are offered to browser agents through [WebMCP](https://webmachinelearning.github.io/webmcp/) where the browser supports it.

## How it works

<img src="./assets/readme/how-it-works.svg" width="100%" alt="Diagram. Inside your browser tab, the Axiom page talks to Giac (WebAssembly, in a worker), Python (Pyodide, in a worker), Packs (a QuickJS sandbox in a worker, only if switched on) and My Documents (IndexedDB plus the offline copy). Outside the tab: a static host that serves the files once; and, dashed because each is optional, an AI provider used by the Assistant with your key, GitHub for packs and What's new, and a TI-Nspire on a USB cable. Share links carry the document after the #, which no server sees.">

Axiom is a static site. Each entry goes from the page (React and TypeScript) to Giac in a Web Worker, and Python goes to Pyodide in another. Documents live in IndexedDB, and a service worker keeps the calculator, your add-ons and (once it's on) Python for offline use. `.tns` files are read and written in the page itself: the ZIP container, TI's encryption and its compressed XML, ported from [TnsTools](https://github.com/MaksimirKurtov/TnsTools). The handheld link speaks TI's USB protocol over WebUSB, ported from [libnspire](https://github.com/Vogtinator/libnspire). [PRIVACY.md](PRIVACY.md) lists every case in which anything leaves your device.

## Limits

- **Some things can't be written to `.tns` yet:** sequences, differential equations, 3D graphs and custom plots on Graphs pages, and coordinates and sliders on Geometry pages. Saving names anything it leaves out.
- Graphs and Geometry objects that the importer can't follow are left out of an imported page, and you're told how many.
- Lua programs (most handheld games) don't run. They keep their page and data.
- Ndless programs can be stored and downloaded, but never run (they're ARM code for the handheld).
- Some `.tns` files use a compression case the decoder doesn't know yet. Opening one shows the error.
- The USB link needs Chrome or Edge (WebUSB). It has been checked on a CX II.

## Run it yourself

You need [Node.js](https://nodejs.org) 22.12 or newer, and a connection the first time.

```bash
git clone https://github.com/notnooob/axiom.git
cd axiom
npm install
npm run dev       # http://localhost:5173
```

The first `npm run dev` downloads Giac's WebAssembly build (19 MB, checked against the SHA-256 in [`public/cas/giac/SOURCE.md`](public/cas/giac/SOURCE.md)) and copies Pyodide into `public/`. After that, nothing is fetched from outside.

To publish your own copy, run `npm run build` and serve `dist/` from any static host. Paths are relative, so a subfolder works. Python's live keys and `input()` need cross-origin isolation: [`public/_headers`](public/_headers) sets it where the host reads that file (Cloudflare, Netlify). On other hosts, such as GitHub Pages, the service worker ([`public/sw.js`](public/sw.js)) sets it.

```bash
npm test          # unit tests (no browser, no Giac)
npm run test:e2e  # the browser suite
npm run bench     # every Calculator command through the real engine → docs/cas-benchmark.md
npm run build     # typecheck, then build to dist/
```

[AGENTS.md](AGENTS.md) maps the code for contributors and coding agents. [DESIGN.md](DESIGN.md) covers how the interface looks, moves and sounds. The `.tns` tests can also run against your own documents, which must never be committed: `AXIOM_TNS_CORPUS=path/to/Documents.zip npm test`.

## Credits

Axiom is an independent project derived from [**VCE Hub's open-source CAS**](https://github.com/vcehub/cas) (Copyright © 2026 VCE Hub, GPL-3.0-or-later), and it isn't affiliated with VCE Hub. The calculator, its engine wiring, its menus, Graphs and the screen design come from that project. Axiom adds the Home screen and files, `.tns` support, Geometry, Lists & Spreadsheet, Data & Statistics, Notes, Python, the handheld link, add-ons and the assistant.

It also stands on [Giac](https://www-fourier.univ-grenoble-alpes.fr/~parisse/giac.html) by Bernard Parisse and Renée De Graeve, [Pyodide](https://pyodide.org), [TnsTools](https://github.com/MaksimirKurtov/TnsTools), [libnspire](https://github.com/Vogtinator/libnspire), [QuickJS](https://bellard.org/quickjs/), [beUI](https://beui.dev), [amicro](https://github.com/Subhan-code/Amicro--Micro-transitions-), the [AI SDK](https://ai-sdk.dev), [KaTeX](https://katex.org), [cuelume](https://cuelume.dev), and the Libertinus, STIX Two, Source Serif, Literata, Source Sans 3 and Outfit fonts. Licences and details are in [NOTICE.md](NOTICE.md).

## License

GNU General Public License, version 3 or later: see [LICENSE](LICENSE). You may use, study, share and change Axiom. If you distribute it, changed or not, you must do so under the same licence and with its source. Giac's build is GPL too, and its corresponding source is linked from [`public/cas/giac/SOURCE.md`](public/cas/giac/SOURCE.md).

TI-Nspire is a trademark of Texas Instruments. Axiom is not affiliated with or endorsed by Texas Instruments, or by the VCAA (VCE is its registered trademark).
