# Axiom changelog

<!--
  What's new reads this file from the release branch (features/cas/screen/changelog.ts), so a
  release's notes are right as soon as it's tagged. The newest release goes first.

  - A release is one `## ` heading:  ## [v0.4.0](compare link) — 2026-12-01
    The version is linked to the changes since the release before it; the date
    after the dash is the day it shipped.
  - "Uncommitted" is the next release's notes: what changed, where it lives (menu
    path, key, file or app) and what it replaced, technical rather than
    promotional. A dev build's What's new opens on them; a release build never
    shows them, and a release rewrites them for the student.
  - A release's pictures live in a folder of its own, assets/changelog/v<version>/: its hero
    is hero.png, and any other picture its notes show sits beside it. The draft's go in the
    next version's folder (assets/changelog/v0.5.0/), renamed at release if the number
    changes. A relative path is read from the repo on the release branch.
  - The first image in a release, alone on its line before its first `### `, is the hero
    above its title: ![what it shows, tile by tile](assets/changelog/v0.4.0/hero.png)
  - Any other picture alone on its line opens full size on a click: one is a figure with
    its caption under it, several on a line (or on lines in a row) are a gallery, with
    arrows through them when one is open. A title in quotes is the caption:
      ![Paper, with its tabs out](assets/changelog/v0.5.0/paper.webp "Paper")
    Under a list item (indented) or at the end of its text, a picture belongs to that
    item: in a section drawn as cards it sits across the top of the card, which then
    takes the whole row. A picture in the middle of a sentence stays where it is.
  - Everything else is ordinary GitHub markdown: headings, lists, tables, code,
    quotes, task lists.
  - An add-on is an ordinary markdown link to `#addon:<id>` — `[Lessons](#addon:lessons)`
    draws its name with a preview on hover, and either the name or the preview
    opens its listing in Add-ons.
  - Something live is one line of its own (features/cas/screen/changelog-embeds.tsx):
      :::keys Ctrl+Shift+↓      the keys as keycaps
      :::release v0.3.0         turns to that release's notes
      :::file src/main.tsx      a file in the repo's release branch, opened on GitHub
      :::board 12               under a note that answers a post on the feedback board:
                                "Asked for on the board", opening that post
    Outside a list (an embed ends the list it interrupts). A `- [x] …` task line
    is drawn with beUI's checkbox and reads as a record, not a to-do.
-->

## Uncommitted

## [v0.6.0](https://github.com/notnooob/axiom/compare/v0.5.0...v0.6.0) — 2026-12-31

![Axiom 0.6: every solution of a sine equation in the Calculator; a Data & Statistics plot with its regression line, and the stat. variables it leaves in the var menu; a family of four graphs from one function; an ellipse with its exact foci and vertices; a folder that backs your documents up; and Practice with its ten topics and a question answered, round the words Axiom 0.6, answers you can count on](assets/changelog/v0.6.0/hero.png)

We're excited to bring you Axiom 0.6, just in time for the new year. We put thousands of entries through a real CX II CAS and through Axiom, side by side, and fixed most of what didn't match, so the answers you practise with are much closer to the ones you'll see in the exam room. Draw a regression line and its results are there in every app, as `stat.r`, `stat.RegEqn` and the rest. Undo now works in spreadsheets and plots, your documents can back themselves up to a folder, and a whole Graphs page, sequences and 3D included, opens on your handheld. Here's what's new.

### Results you can use anywhere

- **A regression's results are variables:** Show a regression on a Data & Statistics plot and `stat.r`, `stat.r²`, `stat.RegEqn`, `stat.Resid` and the others are ready on your Calculator page, just as on the handheld. They follow the plot's data.
- **The var menu shows everything:** Press **var** to see every variable in the problem, each with an icon for what it holds: a number, a list, a matrix, a function, a program or text. Pick one to type it.
- **Every statistics command leaves its results:** One-variable statistics, tests, confidence intervals, ANOVA and all the regressions. `f1(x):=stat.RegEqn(x)` even follows your next regression.
- **Keep more than one set:** Each result in a spreadsheet has its own group, `stat1.`, `stat2.` and so on. In the Calculator, `CopyVar stat.,stat1.` keeps a set for later.
- **More that you can name:** The Finance Solver keeps its values as `tvm.n`, `tvm.pmt` and the rest. Plot Function, Plot Value and the movable line in Data & Statistics are `f1`, `v1` and `m1`. Polar, parametric, relation and 3D graphs work in the Calculator as `r1(θ)`, `x1(t)`, `rel1(x,y)` and `z1(x,y)`.
- **Python joins in:** `store_value`, `store_list`, `recall_value`, `recall_list` and `eval_function` share variables between your program and the calculator.

### Answers like the handheld's

- **The handheld's own form:** Many more answers are written the way the handheld writes them. `tan(x)·cos(x)` is sin(x), derivatives keep their brackets, and typing one decimal no longer turns every other number in the answer into one.
- **Every solution, not just the first:** `solve(sin(x)=0.3,x)` gives the whole family, and with a domain it tells you which n count. `fMin` and `fMax` of a repeating function give every place too.
- **Solve that shows its conditions:** `solve(y=(x-0.5)^2+3,x)` comes with y≥3, and no solution that breaks its own condition is ever shown.
- **Conditions you can keep:** Store `x=1 and y=2` or a whole `solve(…)` in a variable, then use it with `x+y|w`. Conditions join up as well: `x>1 and x<5` is 1<x<5.
- **About 80 more Catalog functions:** `nand`, `nor`, `⇒`, `getType`, `format`, `ifFn`, `centralDiff`, `avgRC`, `invBinom`, `rk23` and more, each with its own Catalog entry.
- **Quicker matrices:** Type `[1,2;3,4]`. The element-by-element operators `.+ .− .* ./ .^` work, and so does `u1(5)` for a term of a sequence you've graphed.
- **Type as fast as you like:** Anything you type while the calculator is working waits its turn, so nothing is lost or run together. **Esc** stops a long calculation or program.
- **Algebra and calculus in the handheld's form:** Factored answers, logarithms put together as one, antiderivatives, tangent and normal lines, and general trig solutions now read as they do on the handheld.

### Graphs and Geometry

- **A family of graphs from one function:** `f1(x)={1,2,3}·x` draws a graph for each number, up to 16. Use a list variable, and the family follows it as you change it.
- **Pictures behind your graph:** Put a photo on a Graphs or Geometry page with **doc ▸ Insert ▸ Image**, then fit a curve to it.
- **Marks that follow the graph:** Zeros, maximums, intersections, areas and slopes move with the graph when you edit it or drag a slider. **dy/dx** leaves its point and slope on the page.
- **Colour that means something:** **Set Conditions** can now pick an object's line and fill colour from an expression, on functions, relations, curves, sequences, drawings, text and 3D graphs.
- **Exact conics:** **Analyze Conics** gives exact answers such as (√(7),0), with axes, directrices and asymptotes labelled with their equations.
- **Plane Geometry is its own space:** It keeps its own drawings in cm, apart from what's drawn on the graph, as on the handheld.
- **Transformed shapes have their own points:** Reflect or rotate a triangle and its corners come too, named A′, B′ and C′.
- **Numbers, names and colours match the handheld's:** New graphs take its colour order, points and measurements sit where it puts them, and Display Digits has Auto.
- **Labels where you click:** Label a line, circle or shape and its name goes where you point. Drag it to move it.
- **Conditions on the axes:** Set Conditions can show, hide or colour the axes, their names and their numbers.
- **Relations look right:** A relation's label shows its equation with real fractions and powers.

### Your work is safer

- **Undo in spreadsheets and plots:** **Ctrl+Z** and **Ctrl+Y** now work on Lists & Spreadsheet and Data & Statistics pages, one step at a time. Your lists go back too, so graphs and calculations follow. What you draw on a graph can be undone as well.

:::board 8

- **Automatic backup to a folder:** Pick a folder in **Settings ▸ Backup**, and Axiom keeps a copy of every saved document there, a few seconds after each save. It never deletes anything in that folder. To restore, drop the files back onto Axiom. This needs Chrome or Edge on a computer.

:::board 11

- **A nudge when you need one:** If you have work that isn't backed up, Axiom reminds you, at most every two weeks. You can turn that off in the same place.
- **Paste from Excel or Google Sheets:** A copied column or block now fills one cell per value, with **Ctrl+V** or the menus' Paste.

:::board 9

### Your .tns files and your handheld

- **The rest of a Graphs page:** Sequences, differential equations, 3D graphs, drawings, pictures, Analyze Graph's results and conditions now save to .tns and open on a TI-Nspire. Sliders move your graphs there too.

:::board 10

- **More of a Geometry page:** Coordinates, equations, sliders, measurement transfers, conics and conditions go across, and still follow what they're built on.
- **Nothing gets overwritten by surprise:** Before Axiom saves over a document on your handheld, it checks whether that copy has changed, and asks. Sync shows documents that changed on both sides, and documents you rename or move stay linked.
- **Two files that froze the handheld are fixed:** a dot chart of categories and a histogram split by categories.

### Practice and Teacher Kit

- **[Practice](#addon:practice) covers ten topics:** Trigonometry, Logarithms, Probability, Statistics and Matrices join the first five.

:::board 12

- **Learn from your mistakes:** A question you get wrong waits in **Review** until you answer it right without looking.
- **[Teacher Kit](#addon:teacher) sets the angle:** Give a question Radians or Degrees, and every answer is marked in that unit, whatever the student's calculator is set to.

### Fixed

- Integrals to ∞ or past a pole give ∞, −∞ or undef. `∫(1/x^2,x,-1,∞)` was −1.
- Piecewise functions work in limits, sums, derivatives and integrals, so you can solve for a median.
- Binomial, geometric and Poisson probabilities are 0 for what can't happen.
- `factor(x^4-1.)` no longer loses a factor, and `cPolyRoots` no longer loses complex roots.
- `nSolve` gives the same answer every time, and never gives a root of ℯ^x=0.
- Real mode refuses every answer that isn't real.
- Products to ∞ are worked out as limits: `Π((k+1)/k,k,1,∞)` is ∞.
- `tangentLine(log(x),x,2)` works, and a variable called e stays e in a sum of fractions.
- Units work inside your own functions: with `g(x):=2_m*x`, `g(3)` is 6 m.
- `nCr`, `nPr`, `gcd` and the distributions work through a list.
- A function with ° in it, or with a derivative or integral, is right after the angle setting changes.
- A graph that uses your own variable is right whatever the variable is called.
- A sequence can use another sequence.
- A Graphs page with its own Graphing Angle is drawn and traced in it.
- What you draw on a graph follows both axes, so a circle becomes an ellipse when the scales differ.
- Several loci on one page no longer freeze Axiom.
- A document shared while tracing opens with its curves.
- Settings and the add-on store can be reached at every width in every theme, and add-ons open beside the screen on a phone held sideways.
- Faded text is easier to read in every theme, above all in Paper.
- Tab stays inside an open dialog, and closing it puts you back where you were.
- Escape at Save As keeps your document open.
- When one of several files can't be read, the others are still added.
- Many more details of .tns files come through both ways: labels and where they sit, axes and settings, programs with ʳ or ᵍ, and plots of lists worked out from others.
- A menu opened just as another closes no longer stays invisible.
- `v_i:=2.5` stored 2, as did any name ending in `_d`, `_f`, `_i`, `_l`, `_s` or `_v`.
- Square matrices work in functions such as `√` and `sin`, and the t distribution takes fractional degrees of freedom.
- Exact mode gives fractions from `normCdf`, `eigVl` and unit conversions.
- A spreadsheet cell linked to a variable no longer rounds it.
- Dragging a label or measurement on a Geometry page is one undo step.

### Good to know

- **`[[1,2],[3,4]]` is now a Syntax error,** as on the handheld. Type `[1,2;3,4]` or `[[1,2][3,4]]`. Practice and Teacher Kit still accept it.
- **Transformations take the centre, mirror or vector first,** then the shape, as on the handheld.
- **More is refused, as on the handheld:** `true*3`, storing over a graphed function, `i` or `π` as a variable, and a function given the wrong kind of value, such as `dim(65)`. Saved documents still open and work. A program that uses `i` as a variable needs it renamed before you store it again.
- **Geometry Angle on Auto follows your document's angle,** so an angle stored on a Radian page is now in radians.
- **A few things still can't go to .tns,** such as a second page's different differential equations. Axiom names anything it leaves out when you save.
- **Deleting a graph deletes its function,** as on the handheld, so `f1(2)` no longer works once f1's graph is gone.

### Under the hood

- Engine: a function's typed definition is kept beside it as `src_<name>_` (`engine/eval-source.ts`), and conditions are `engine/conditions.ts`, `eval-conditions.ts` and `eval-given.ts`. The Catalog's additions are `engine/catalog-functions.ts` and `eval-catalog.ts`. How an answer is written has files of its own (`mixed.ts`, `phase.ts`, `trig.ts`, `eval-quotient.ts`, `eval-derivative.ts`, `eval-integral.ts`).
- `scripts/check-cas-correctness.mjs` loads the calculator through Vite, and `npm test` runs a short version of it.
- Handheld: `link/seen.ts` remembers what the handheld's file was when both sides last matched, and every write there reads the file back first.
- Undo: `state/undo.ts` records a sheet's and a plot's steps, and `settleUndo` in `cas-app.tsx` brings the engine's variables back in step. Spreadsheet recalculation and variable-following (`recalcLists`, `followLists`) share one queue, and an out-of-date run no longer writes over newer cells.
- Backup: `files/backup-plan.ts`, `files/backup-folder.ts`, `files/backup.ts` and `screen/backup-settings.tsx`; Back Up Everything shares the first. PRIVACY.md and /privacy cover the folder.
- `.tns`: `tns/geographer-write.ts` writes sequences, custom plots and the problem's system of differential equations, `tns/graph3d.ts` writes and reads 3D Graphing, `tns/marks.ts` what Analyze Graph, Conics and dy/dx marked, and `tns/geometry-write.ts` a Geometry page and what's drawn on a graph; `tns/geographer.ts` reads them. Hidden objects an export adds are in `HELPER_COLOUR`, and `withoutHelpers` folds them back.
- Geometry: `resolve()` in `geometry/model.ts` works a locus out from only what its traced point depends on. `graphAngleOf` and `geoAngleOf` are the only places a page's angle is worked out, and `CasEngine.giacIn(angle)` runs commands in it.
- Graphs: `graphs/surd.ts` holds exact square-root arithmetic for `graphs/conics.ts`, and `refused3d` in `graphs/view3d.ts` says what a 3D graph can't use.
- `engine/eval-families.ts` (every solution of a trig equation), `engine/eval-extremum.ts` (`fMin` and `fMax`) and `engine/eval-parts.ts` (`expr`, `string`, functions over a list) are new. `scripts/check-cas-correctness.mjs` runs as it is again, expects what the handheld answers for a stored variable, and checks `fMin` and `fMax` of repeating functions.
- The first-visit keypad chooser (`screen/keypad-choice.tsx`) is valid markup.
- Practice: marking is in `practice/mark.ts`, and `AXIOM_BENCH=1 npx vitest run features/cas/addons/practice/mark` checks it on the real engine.
- Statistics: `engine/stat-members.ts` is what a statistics command leaves. The document keeps one line for each group, and running it makes every variable. `data/stat-vars.ts` gives a plot's regression as its command, `data/plotted.ts` names what else is plotted, and `graphs/variables.ts` lists a page's graphs as functions. The var menu is `menus/variables.ts`.
- `engine/eval-arguments.ts` is the table of what each Catalog function takes, checked only as an entry is typed. `engine/eval-square.ts` works out functions of a matrix, and `engine/eigen.ts` gives eigenvectors the handheld's signs.
- `.tns`: dotted variables (`stat.`, `tvm.`, `run1.`) go both ways through `tns/sym.ts`.
- `scripts/make-release-hero.mjs` draws 0.6.0's hero from the running app.

## [v0.5.0](https://github.com/notnooob/axiom/compare/v0.4.1...v0.5.0) — 2026-12-13

![Axiom 0.5: units of measure converted in the Calculator; Math Actions in the ctrl menu; a saddle in 3D Graphing; a Graphs page traced to its maximum and a Geometry construction, both of which now save to .tns; Notes maths boxes drawn in 2D; and the compact keypad on a phone, round the words Axiom 0.5, closer to the handheld](assets/changelog/v0.5.0/hero.png)

We're excited to bring you Axiom 0.5, our closest step yet to the real handheld. The Calculator now knows units of measure and every Document Setting, Math Actions works your expressions out from the ctrl menu, 3D Graphing is fully built, and every app's menus and dialogs match the TI-Nspire's. Graphs, Geometry and Data & Statistics pages now save to .tns, so your work opens on a handheld the way you left it. And Axiom finally fits your phone. Here's what's new.

### Closer to the handheld

- **Units of measure:** Type a unit after a number (`9.8_m/_s^2`, `1_ft`) and the answer comes back in your document's unit system, using named units like newtons and joules where they fit. **▶** converts to the units you name (`60_mph▶_kph`), and **tmpCnv** converts temperatures. Every unit and constant the handheld has is here, in the Catalog's Units tab.
- **Math Actions:** Press ctrl+menu on an expression, an equation or a whole number, in the Calculator or in a Notes maths box. Axiom offers what fits: factor it, complete the square, find its roots or zeros, or solve it, exactly or numerically. Each action opens the handheld's dialog and writes the command for you, ready to run. An equation in x and y can also be graphed straight away.
- **Every Document Setting:** Fix 0–12 digits, Gradian, Scientific and Engineering notation, the Exact Arithmetic and Off CAS modes, cylindrical and spherical vectors, Hex and Binary, and US units. Each one works the way it does on the handheld.
- **Conversions:** ▶DMS, ▶DD, ▶Rad, ▶Grad, ▶Base2, ▶Base10 and ▶Base16 all work. You can type angles as `12°30'15"`, numbers as `0hFF` or `0b101`, and join strings with `&`.
- **Menus and dialogs like the handheld's:** The doc, My Documents and Python menus are laid out as the handheld's, with its icons. Items are greyed exactly where the handheld greys them. Dialogs put each label beside its box, so Window Settings fits without scrolling. ctrl+menu (or a right-click) opens a menu for whatever is under the pointer.
- **Answers in the handheld's own form:** Exact answers for complex square roots, simpler solve answers, bitwise `and`/`or`, and many more answers now come out the way the handheld writes them. Each was checked on a real CX II CAS.

### Graphs in 2D and 3D

- **3D Graphing, fully built:** Rotate, auto-rotate, every view, the box and axes, transparency and wireframes, sliders that reshape a surface, and z Trace. Parametric surfaces are new too.
- **Graph Trace stops where it matters:** Tracing a graph now stops at each zero, minimum, maximum and y-intercept, and names it.
- **The function table:** It opens and works as the handheld's, in Graphs and in Lists & Spreadsheet. Pick a function for each column, and set Independent or Dependent to Ask so you type the values yourself.
- **Pin, zoom and axes:** Pin a graph or text so it can't be dragged. Zoom In and Zoom Out ask for a centre. Axis ticks and window values read as the handheld's.

### Notes, Lists and Data

- **Notes maths in 2D:** Maths boxes show stacked fractions, roots and powers, with the input in blue and the answer in green, and you edit them like the Calculator's entry line. **Ctrl+/** starts a box.
- **Lists & Spreadsheet:** Store a cell as a variable with the var key, so it follows the variable everywhere in the problem. **Data Capture** records a variable as it changes. Whole columns and rows take a colour, and Sort and Generate Sequence have the handheld's dialogs.
- **Data & Statistics:** Split a histogram by category. Bins, windows, axes and category colours now match the handheld's.
- **Geometry:** A new page is the handheld's size, measurements show 4 digits, and the top bar shows the page's own angle.

### Your .tns files

- **Save Graphs, Geometry and Data & Statistics pages:** **doc ▸ File ▸ Download .tns** and **Share ▸ .tns file** now write these pages as the handheld's own. Graphs, sliders, constructions, plots and regressions open on a TI-Nspire and work there. If something can't be written yet, Axiom tells you what. Saving as .tns is no longer marked experimental.

:::board 4

- **The whole document goes with them:** Document Settings, page layouts, problem names, variables, Notes formatting and Program Editor programs. A file you open and save back no longer comes out garbled.
- **Opens far more of TI's files:** Templates, sliders, regressions, Notes formatting, spreadsheet formulas and colours, Python programs and libraries now come across when you open a TI file.

### On your phone

- **A keypad that fits:** On phones and portrait tablets, a compact keypad fits entirely under the screen. On your first visit you choose Compact or the handheld's Classic keypad, then ABC or QWERTY letters. You can change it later in Settings.
- **Your phone's own keyboard:** The ⌨ key brings up your device's keyboard to type straight into the calculator.
- **A lighter first visit:** Python now downloads only when you turn it on, which saves 13.5 MB for anyone who doesn't use it.

### Make it yours

- **Nine themes, re-laid out:** Each theme now places its controls and opens add-ons its own way. Paper pulls add-ons out like index tabs, Island gathers everything into one island at the top, and Deck opens an add-on where the keypad sits. Panels can dock on the left too.
  ![Paper: a white calculator on cream, its add-ons as index tabs on the device's edge](assets/changelog/v0.5.0/theme-paper.webp "Paper") ![Island: one island at the top that opens into every control](assets/changelog/v0.5.0/theme-island.webp "Island") ![Deck: the keypad under the screen, add-ons opening in its place](assets/changelog/v0.5.0/theme-deck.webp "Deck") ![Graphite: an activity bar down the left](assets/changelog/v0.5.0/theme-graphite.webp "Graphite")
- **A redrawn add-on store:** Every add-on has a new icon in its own colour, a banner and captioned screenshots.

### Also new

- **Report a bug:** It's at the foot of the page, and it opens the feedback board with a bug report started for you, including Axiom's version and your browser.
- **Source:** Opens Axiom's code on GitHub.

:::board 5

- **What's new, redesigned:** A timeline of releases, pictures that open full size, and notes linked to the board posts that asked for them.

:::board 6

- **The feedback board:** Tag a post as a bug report, a feature request or a general enquiry. Write in formatted text, drop in pictures, and edit or delete your own posts. Each post shows its history.
- **My Documents** lists an unsaved document first, and **ctrl doc** on the Home screen starts a new document.

### Fixed

- Exact mode turns stored decimals into fractions too, as the handheld does.
- Limits, taylor and series work in Degree and Gradian mode.
- A variable that holds a value no longer breaks solve and the other solvers.
- zeros and cZeros solve a system of equations. Thanks, Aushua.
- A new problem starts with no variables after you open a document. Thanks, Aushua.
- Recall Definition brings back what you typed, so the function still works.
- A bracket typed before existing maths closes after it, as on the handheld.
- Pressing − on an empty line subtracts from the last answer.
- `x≠2` and inequalities stay as you typed them, and `=` compares strings and lists.
- A Graphs function restricted with `|` is drawn only on its domain.
- A Graphs page opened from a file or a link draws its curves.
- Opening a document or moving between its pages no longer marks it unsaved.
- A Program Editor program saved as .tns keeps its name on the handheld.
- Teacher Kit marks every maths answer in a quiz, not just the first.
- Formula Sheets keeps capital letters, and shows derivatives as d/dx.
- What's new scrolls on a phone.

### Good to know

- **doc menu keys have moved** to match the handheld: doc 5 is now Page Layout, doc 7 is Settings & Status, and Problem is doc A. In Home ▸ Settings, Restore Factory Defaults is now 8.
- **Page Layouts 4–7** now use the handheld's numbers. Pages you grouped before open in the handheld's arrangement, and nothing is lost.
- **Some things can't go to .tns yet:** sequences, differential equations, 3D graphs and custom plots on Graphs pages, and coordinates and sliders on Geometry pages. Axiom names anything it left out when you save.
- **Python asks first:** If you've used Python before, Axiom asks you once to turn it on again.

### Under the hood

- The .tns code is split by card (`tns/geographer-write.ts`, `tns/geometry-write.ts`, `tns/datagrapher.ts`, `notes/tns.ts`, `tns/sym.ts`, `tns/ti-text.ts`). Pages you haven't touched are written back byte for byte (`rawCards`). Every change was checked both ways on a real CX II CAS. The "(experimental)" label is gone from doc ▸ File ▸ Download .tns and the Share panel's .tns file.
- Units are SI values times plain symbols, so Giac never sees a unit (`engine/units.ts`). Conversions are in `engine/eval-convert.ts`, and number styles in `engine/number-style.ts`.
- New pure models, each with tests: `graphs/view3d.ts`, `graphs/targets.ts`, `menus/math-actions.ts`, `menus/graphs-context.ts`, `table/fn-table.ts`, `notes/math-row.ts`.
- Pyodide is the `python` entry in `precache.json`. The app chunk is preloaded from the HTML, and `/assets/*` is cached as immutable.
- `release` is the production branch, and What's new reads from it. New tools: `scripts/probe-engine.ts`, the TI oracle (`scripts/oracle/`), `make-banners.mjs` and `make-addon-shots.mjs`; `scripts/make-release-hero.mjs` draws 0.5.0's hero from the running app, and `scripts/readme-shots.mjs` retakes the README's pictures for 0.5 (a phone beside the window, nine apps including 3D Graphing, units and Math Actions, and the Paper, Island, Deck and Graphite themes). e2e runs on Windows and without a `.env`.
- The feedback board gains an `events` table, post tags and `delete_post` for agents. Tiptap and dnd kit are used only by the board.

## [v0.4.1](https://github.com/notnooob/axiom/compare/v0.4.0...v0.4.1) — 2026-12-05

![Axiom 0.4.1: the feedback board's requests with their votes, a reply from Axiom in a discussion, a two-word name instead of an account, the Feedback link under the calculator, and the roadmap's Planned, In progress and Completed columns, round the words Axiom 0.4.1, the feedback board](assets/changelog/v0.4.1/hero.png)

Axiom 0.4.1 is a small update with a big ear: there's now a place to tell us what Axiom should do next. Suggest a feature, vote for the ones you want, and follow along as they're planned and built.

### Your say in what comes next

- **The feedback board:** **Feedback**, at the foot of the page beside Privacy, opens feedback.useaxiom.app in a new tab. Sum your idea up in a few words, add a description and screenshots if you like, and the board shows similar requests as you type, so a good idea gets another vote rather than a second post.
- **Vote and discuss:** Vote for the requests you want, and comment on and reply to them. The board shows how many people voted, never who. Filter by status, search, and sort by Trending, Most wanted, Most discussed or Recent.
- **Hear back from Axiom:** Replies from the team are signed Axiom. Every request shows where it stands: Under review, Planned, In progress, Completed, or Rejected with the reason why.
- **The roadmap:** The **Roadmap** tab shows what's Planned, what's In progress and what was recently Completed.
- **No account needed:** There's nothing to sign up for. The board makes up a two-word name for you, such as "Tidy Otter", and your browser keeps it for next time. A quick check from Cloudflare runs while you post a new request, then gets out of the way.

### Good to know

- **Your work still stays on your device.** The calculator sends nothing to the board. The board is a website of its own, and what you post there is public, so leave out your name and school. The privacy notice now explains what the board keeps and how to have a post removed. Press-to-Test hides the Feedback link.

### Under the hood

- The feedback board is `feedback/`: a second Cloudflare Worker (`axiom-feedback`), separate from the calculator's. Posts, comments and votes are in D1 and attachments in R2. Each browser's random id is hashed into its name (`feedback/shared/names.ts`), and the Worker confirms Cloudflare Turnstile's token before saving a new post, refusing posts rather than skipping the check without its keys (`verifyHuman` in `feedback/worker/index.ts`). The maintainer signs in at the unlinked `/admin` as Axiom to comment, edit titles, set statuses, delete, and drag roadmap cards (Alt+arrows from the keyboard).
- The board's agent API, behind the `AGENT_TOKEN` bearer token, reads every post, comment, status and roadmap column, and comments, posts and edits as Axiom. It never deletes. It is an MCP server at `/mcp` (`board_overview`, `list_posts`, `get_post`, `get_roadmap`, `export_board`, `add_comment`, `create_post`, `update_post`; `feedback/worker/agent.ts`) with the same tools as JSON under `/api/agent/`. The site and agents change posts through the same checks (`feedback/worker/writes.ts`). Deployment, from the Cloudflare dashboard or the CLI, is in `feedback/README.md`.
- The footer's Feedback link is in `screen/footer.tsx` (`tests/footer.e2e.ts`). `PRIVACY.md` gains "The feedback board" under "When information leaves your device", and `src/privacy.tsx`'s summary lists the board.
- `npm run feedback:dev`, `feedback:build` and `feedback:deploy` run the board locally (D1 and R2 simulated), build it, and deploy it through `@cloudflare/vite-plugin`. `wrangler`, `@cloudflare/vite-plugin` and `@cloudflare/workers-types` are new dev dependencies. The root `.gitignore` allows `feedback/wrangler.jsonc`, which holds no account IDs, secrets or domain.
- `scripts/make-release-hero.mjs` now draws 0.4.1's hero from a sample board it fills through the board's own API.

## [v0.4.0](https://github.com/notnooob/axiom/compare/v0.3.0...v0.4.0) — 2026-12-05

![Axiom 0.4: Analyze Graph marking a maximum, a zero and a minimum; the command palette; nine themes; the Add-ons store; sharing a document as a link; endless practice; and a TI-Nspire on a cable, round the words Axiom 0.4](assets/changelog/v0.4.0/hero.png)

We're excited to bring you Axiom 0.4, our biggest update yet. Axiom now talks to a real TI-Nspire over a USB cable, its menus match the handheld's in every app, a whole document fits in one link, and an add-on store lets you choose the extras you want. Here's what's new.

### Your handheld, on a cable

- **Open and save on the handheld:** Plug a TI-Nspire CX II into your computer and open **Handheld** in the header (in Chrome or Edge). You'll see its folders and files and how full it is. **Open** brings a document into Axiom, and **Save** writes it back to the handheld.
- **Send files across:** Send the document you have open, or files from your computer, to the handheld. You can also rename, copy and delete files and make folders, all from the keyboard if you like.
- [Handheld Extended](#addon:handheld-extended): It goes further, with the handheld's own screen live, so you can save it, record it or put it on a projector. It also drags files across, keeps documents in step on both sides, and backs up the whole handheld as one zip.

### Even closer to the handheld

- **Menus like the handheld's:** Every app's menus now match the handheld's, and each app has a context menu (ctrl then menu), so the keys you learn here work on the real thing.
- **Program Editor:** write TI-Basic functions and programs on a page beside your work, then check, store and run them. They travel in `.tns` files too.
- **Answers in the handheld's own forms:** `domain()` is new, `solve()` understands more of the handheld's forms, and exact answers are written the way the handheld writes them.
- **Graphs:** drag a line, parabola or sine wave to reshape it, and watch its function rewrite as you go. Hovering a graph names it.
- **Data & Statistics:** It has the handheld's pointer. Hover to read a point, click to select points, and drag a point to change the data behind it. You can also put a picture behind a plot (**doc ▸ Insert ▸ Image…**) and hide the page's text.
- **Lists & Spreadsheet:** select a block of cells with Shift and the arrows, then copy, cut, paste or empty it in one go. Columns can be moved and resized, formulas take ranges such as `a1:b3`, and statistics run straight from the sheet, recalculating as the data changes.
- **Notes:** Format text in fonts, sizes and colours, places sliders in the text, and gives maths boxes the handheld's options.
- **Geometry:** It names the object under the pointer, as the handheld does.
- **Python:** The `ti_image` module is here.
- **Press-to-Test:** Home ▸ Settings ▸ Press-to-Test… locks the calculator for a test. It keeps a separate set of documents and switches off the commands you choose and every add-on. Ending it brings your own documents back.
- **Touchpad and menus:** The touchpad's click works a dialog's checkboxes, lists and buttons. Long menus and dialogs show the handheld's scroll marks.

### Share and save

- **A document in a link:** **Share**, under the screen, puts a whole document in a link. The document travels inside the link itself, so nothing is uploaded anywhere. You can copy the link, send it from your device's share sheet or by email, or show it as a QR code.
- **Axiom files and backups:** Save a document as an **Axiom file**, which keeps everything, or as a `.tns` file. **My Documents ▸ Back Up Everything** saves all your documents in one zip.
- **More of your `.tns` files:** Files with Graphs & Geometry pages now open as Graphs and Geometry pages. If something on a page can't be brought across, Axiom tells you how many objects were left out. Larger documents open and save correctly too.
- **The installed app:** Axiom opens `.tns` and `.py` files from your computer and takes them from the share sheet on a phone. **Save** writes back to the file you opened.
- **LaTeX and MathML:** **doc ▸ Edit ▸ Copy as LaTeX** and **Copy as MathML** copy your maths for documents and websites. LaTeX pasted into the calculator turns back into maths.

### Add-ons

The new **Add-ons** store (the puzzle in the header) holds everything the handheld doesn't do. An add-on downloads only when you install it, then works offline. Each one says in plain words what it's allowed to do, and removing one can tidy away what it kept.

- [Practice](#addon:practice): endless derivative, antiderivative, equation, expanding and fraction questions, marked by the calculator itself, with hints and streaks.
- [Key Coach](#addon:keycoach): names a command and you find it in the real Calculator menu. Cards come back by spaced repetition until you know where everything lives.
- [Formula Sheets](#addon:formulas): six reference sheets, from algebra to finance. Insert any formula straight into the entry line.
- [Lessons](#addon:lessons): record the keys you press, tidy them into steps, and share a link that plays them back key by key.
- [Teacher Kit](#addon:teacher): write a quiz, print it or send it as a link. Students answer in a bar beside the calculator. Their answer codes mark choices and maths answers for you, and leave written answers and working for you to read.
- [Worksheet Export](#addon:worksheet): turn a document into a printable handout, or into Markdown, LaTeX or a Jupyter notebook.
- [Presenter](#addon:presenter): the calculator full screen for a class, with keycaps, a laser pointer and a connected handheld's screen.
- [Snapshot](#addon:snapshot): the screen as a tidy card for a slide or a chat.
- [Read Aloud](#addon:read-aloud): hear the entry line, the history or a Notes page, with the maths read as words.
- [Assistant](#addon:ai): the AI tutor is now an add-on. Its replies cite the calculator entries they came from (click one to see it ringed on the page), it names the documents it makes, and each chat is titled by its topic.
- **Packs:** Commands, key combinations and forms from GitHub repos (Add-ons ▸ Packs, off until you switch it on), run in a sandbox that can only reach what each pack declares.

### Make it yours

- **Themes and maths faces:** Nine themes lay out the keypad, screen and controls in different ways, and four maths faces set the type: Libertinus, STIX Two, Source Serif and Literata. Pick both in Settings (the gear).
- **Profiles:** **Profiles** in the header save your Document Settings with a theme and a maths face, so you can switch between subjects in one click.
- **Command palette:** It opens on any screen and reaches every menu command, page, variable and setting. Give a command your own alias or shortcut, or hide it:

:::keys Ctrl+Shift+K

- **Sounds:** Keys, menus and dialogs now make soft sounds. You can turn them off, or change the volume, in Settings.

### Also new

- **What's new:** This window. The version next to Axiom opens it, and it opens once by itself after an update. Each release shows its features as cards with a row of sections to jump between, and its picture opens full size with zoom.
- **Privacy:** A page at the foot of the window explains what Axiom does with your information. It opens on a map of where everything lives (what stays on your device, and the short list of what can ever leave it), then the full notice in numbered sections with a contents list that follows you as you read.
- **A new loading screen:** On your first visit, Axiom's seven apps light up one by one in their own colours as the maths engine downloads, beside a progress bar. After that it starts straight from your device.

### Fixed

- The keypad's **ctrl** and **shift** click like every other key, only one is on at a time, and they light up when you hold them on your keyboard.
- Dialog dropdowns no longer cut off their text, and long dialogs keep their fields clear of the scrollbar.
- History no longer clips an italic last letter, and a cell's maths shrinks to fit instead of being cut off.
- Graph labels keep clear of each other and the axes. Three page tabs keep clear of the title, and their arrows go to the previous and next page.
- Shift+F10 opens the Calculator's context menu.
- Lists & Spreadsheet keeps column A and the formula row in view after you scroll back.
- A long document title keeps both its ends in view.

### Under the hood

- Every add-on is a chunk of its own under `features/cas/addons/<id>/`, listed apart from the core in `precache.json` (`scripts/precache.mjs`). The service worker keeps only the installed ones.
- The interface moved from amicro to beUI components, and every control now has the same focus, hover, pressed and disabled states. Transitions respect reduced motion.
- Share links are packed and deflated against a frozen dictionary (`files/share-dictionary.ts`), leaving out what a document holds twice.
- The handheld link (`features/cas/link/`) is ported from libnspire and was checked on a real CX II. `?simcalc` puts a simulated calculator on the cable in development.
- Packs run in QuickJS in a worker (`features/cas/addons/packs/`).
- Code blocks load only the syntax highlighting they use.
- `/privacy` (`src/privacy.tsx`) cuts `PRIVACY.md` at its `##` headings into numbered sections, with a sticky contents list on wide screens that marks the section in view (an IntersectionObserver), after an opening drawn in React: where everything is kept, what leaves and when, what is never collected and what you control.
- The first visit's loading screen (`LoadingScreen` in `screen/dialogs.tsx`) lights the Home screen's app tiles (`HOME_APPS` in `files/home.tsx`) by the download's share, over a progress bar in Axiom's blue; the boot splash in `index.html` draws the same mark and name with an indeterminate bar.
- What's new draws a section's list as cards (`cardsOf` in `features/cas/screen/changelog.ts`): an item's bold lead or add-on link is its title, and an add-on's card wears its store tile. Fixed is a compact list, Under the hood a fold, and the modal is wider and taller (`screen/changelog-panel.tsx`).
- An end-to-end suite (`tests/*.e2e.ts`) drives the real app in Chromium.
- The README was rewritten with real screenshots (`scripts/readme-shots.mjs`), and release heroes are made by `scripts/make-release-hero.mjs`. `package.json`'s `homepage` is now `https://useaxiom.app`.

### Good to know

- [x] Press-to-Test still switches every add-on and pack off
- [x] My Documents survives the browser's clean-ups once you allow it (Settings ▸ Documents)
- [x] Axiom is still not an exam device: in an exam, use your handheld

> Packs are code written by other people. Axiom asks before Packs is switched on, a pack can only reach the calculator through the permissions its listing names, and Press-to-Test switches every pack off.

---

## [v0.3.0](https://github.com/notnooob/axiom/compare/v0.1.0...v0.3.0) — 2026-11-22

Axiom 0.3 filled in most of the handheld's menus, and made Axiom something you can install.

### Added

- **Statistics:** the rest of the handheld's tests, intervals and regressions, including sinusoidal and logistic regressions with residuals. Lists & Spreadsheet gained the full Statistics menu.
- **Calculator:** functions, programs and libraries, LU and QR decompositions, and the matrix dialog.
- **Graphs:** polar curves, sequence plots, equation templates, bounded area, analyze conics, the Actions menu, zoom box, user and data zooms, trace all and trace step, 3D graphing, path plots, and the geometry tools on a graph.
- **Data & Statistics:** dot, bar and pie charts, summary lists, sorting, labels, shading under a function, graph trace, variable bins, split categories, sliders and histogram scale.
- **Lists & Spreadsheet:** the Insert and Table menus, the cell line with its arrows, and `name:=` formulas.
- **Geometry:** hide and show, attributes, text, coordinates and equations, and the analytic window.
- **The doc menu:** Edit, the page sorter, problems and page layout.
- **Install as an app:** Use Axiom offline, with a QWERTY keypad layout and Handheld Setup options for the keypad, start-up and animations.
- **Settings:** Document Settings can become the default for new documents. Dialog dropdowns open as lists, as on the handheld.

### Fixed

- A save that fails now says so instead of hanging.
- `.tns` export keeps imported pages and functions.
- After the engine restarts, commands wait until your definitions are back.
- `log` typed with one argument is shown as log base 10.
