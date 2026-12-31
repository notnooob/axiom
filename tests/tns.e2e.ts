// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from "node:fs";
import { test, describe } from "@e2e-dev/web";
import { expect } from "e2e";
import type { App, Screen } from "e2e";
import { openCalculator, openGraphs } from "./helpers";
import { exportTns } from "../features/cas/tns/export";
import { decodeTns } from "../features/cas/tns/decode";
import { bmp565, png } from "../features/cas/tns/picture";
import { DEFAULT_SETTINGS } from "../features/cas/engine/evaluate";
import { DE_DEFAULTS, newPage, type CasDocument } from "../features/cas/state/document";
import { parse } from "../features/cas/math/ast";
import { astToRow } from "../features/cas/math/tree";
import { shareFragment } from "../features/cas/files/share";

/** A .tns of one Graphs page graphing f1(x)=x^2-3, written by Axiom's own export (never a TI file). */
function parabolaTns(): Buffer {
  const graphs = newPage("graphs");
  if (graphs.kind !== "graphs") throw new Error("unreachable");
  const doc: CasDocument = { title: "parabola", active: 0, pages: [{ ...graphs, editing: null, functions: [{ n: 1, text: "x^2-3", row: astToRow(parse("x^2-3")) }] }] };
  return Buffer.from(exportTns(doc, DEFAULT_SETTINGS).bytes);
}

/**
 * A .tns as the handheld writes one with variables: Graphs pages whose functions travel in the
 * problems' <sym> (Define f1(x)=…), a variable (a:=1) beside them, and a second problem with a
 * Graphs page of its own. Written by Axiom's own export (never a TI file).
 */
function twoProblemsTns(): Buffer {
  const graphs = (id: number, problem: number, texts: string[]) => {
    const g = newPage("graphs", problem);
    if (g.kind !== "graphs") throw new Error("unreachable");
    return { ...g, id, editing: null, functions: texts.map((text, i) => ({ n: i + 1, text, row: astToRow(parse(text)) })) };
  };
  // f1 has no piece for x≤0: undef there, as on the handheld.
  const doc: CasDocument = {
    title: "twoproblems",
    active: 0,
    pages: [graphs(901, 1, ["piecewise(2*sin(x),x>0)", "a*x"]), graphs(902, 2, ["x/2"])],
    pendingSym: { "1": ["a:=1"] },
  };
  return Buffer.from(exportTns(doc, DEFAULT_SETTINGS).bytes);
}

/** Each spreadsheet cell's background, found by the value it shows, read from the page. */
function fillsOf(values: string[]) {
  const cells = [...document.querySelectorAll<HTMLElement>("[role=application] div")].filter((d) => d.style.width && d.style.height);
  return values.map((v) => {
    const cell = cells.find((d) => d.textContent === v);
    return cell ? getComputedStyle(cell).backgroundColor : null;
  });
}

/** Home ▸ My Documents ▸ Upload a .tns, then open it. */
async function openTns(app: App, screen: Screen, name: string, file: Buffer) {
  await openCalculator(app, screen);
  const calculator = screen.getByRole("application", "CAS calculator");
  await screen.getByRole("group", "Keypad").getByRole("button", "home").tap();
  await calculator.press("2");
  const documents = screen.getByRole("listbox", "My Documents");
  await documents.waitFor();
  await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
  await screen.getByRole("menuitem", /Upload/).setInputFiles({ name: `${name}.tns`, mimeType: "application/octet-stream", buffer: file });
  await documents.getByRole("option", new RegExp(`^${name}`)).tap();
  await calculator.press("Enter");
  return calculator;
}

// .tns files both ways: opening one (its pages drawn once its definitions are
// in the engine) and writing one from pages made here.
describe("tns files", () => {
  test("a Graphs page opened from a .tns draws its function", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await screen.getByRole("group", "Keypad").getByRole("button", "home").tap();
    await calculator.press("2");
    const documents = screen.getByRole("listbox", "My Documents");
    await documents.waitFor();
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Upload/).setInputFiles({ name: "parabola.tns", mimeType: "application/octet-stream", buffer: parabolaTns() });
    await documents.getByRole("option", /^parabola/).tap();

    await calculator.press("Enter");

    await expect(screen.getByRole("img", /^Graph of f1\(x\)=x\^2-3/)).toBeVisible();
    // The curve's label is placed on its samples: it shows only once the curve is drawn.
    await expect(screen.getByText(/^f1\(x\)=/)).toBeVisible();
  });

  test("a function giving a list and a domain with or come back from a .tns as the page's own two functions", async ({ app, screen }) => {
    const graphs = newPage("graphs");
    if (graphs.kind !== "graphs") throw new Error("unreachable");
    const fns = ["x+{1,2,3}", "x+3|x<-4 or x>4"].map((text, i) => ({ n: i + 1, text, row: astToRow(parse(text)) }));
    const doc: CasDocument = { title: "families", active: 0, pages: [{ ...graphs, editing: null, functions: fns }] };
    const file = Buffer.from(exportTns(doc, DEFAULT_SETTINGS).bytes);
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await screen.getByRole("group", "Keypad").getByRole("button", "home").tap();
    await calculator.press("2");
    const documents = screen.getByRole("listbox", "My Documents");
    await documents.waitFor();
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Upload/).setInputFiles({ name: "families.tns", mimeType: "application/octet-stream", buffer: file });
    await documents.getByRole("option", /^families/).tap();

    await calculator.press("Enter");

    // One f1 for the whole family (not an f for each of its graphs), and the or kept whole in f2's domain.
    await expect(screen.getByRole("img", /^Graph of f1\(x\)=x\+\{1,2,3\}; f2\(x\)=piecewise\(x\+3,x<-4 or x>4\)\. /)).toBeVisible();
  });

  test("a sequence from a .tns gives its terms on a Calculator page, u1(5)", async ({ app, screen }) => {
    const graphs = newPage("graphs");
    if (graphs.kind !== "graphs") throw new Error("unreachable");
    const u1 = { n: 1, rhs: "2*u1(n-1)", row: astToRow(parse("2*u1(n-1)")), init: "3", initValues: [3], depth: 1, nmin: 1, nmax: 99, nstep: 1 };
    const doc: CasDocument = { title: "doubling", active: 0, pages: [{ ...graphs, editing: null, functions: [], sequences: [u1] }] };
    const calculator = await openTns(app, screen, "doubling", Buffer.from(exportTns(doc, DEFAULT_SETTINGS).bytes));
    await screen.getByRole("img", /^Graph of/).waitFor();
    await calculator.press("Control+i");
    await screen.getByRole("menuitem", "1 Add Calculator").tap();
    await screen.getByRole("status").filter({ hasText: "Page 1.2, Calculator" }).waitFor();

    for (const k of ["u", "1", "(", "5", "Enter"]) await calculator.press(k);

    await expect(screen.getByRole("status")).toHaveText("u1(5). Result: 48.");
  });

  test("doc ▸ File ▸ Download .tns writes a Geometry page made here, with nothing left out", async ({ app, screen, browser }) => {
    await app.open("/");
    await screen.getByRole("button", "New Geometry document").tap();
    await screen.getByRole("status").filter({ hasText: "Geometry" }).waitFor();
    await screen.getByRole("group", "Keypad").getByRole("button", /^doc/).tap();
    await screen.getByRole("menuitem", /File$/).tap();

    const file = await browser.waitForDownload(() => screen.getByRole("menuitem", /Download \.tns/).tap());

    const problem = decodeTns(new Uint8Array(readFileSync(file.absolutePath))).xml.get("Problem1.xml") ?? "";
    expect(problem).toContain('type="TI.GeoGrapher"');
    await expect(screen.getByText(/can't be written to \.tns/)).toHaveCount(0);
  });

  test("a Geometry page zoomed here goes into the .tns at its own zoom, not the nearer of 1 and 2", async ({ app, screen, browser }) => {
    await app.open("/");
    await screen.getByRole("button", "New Geometry document").tap();
    await screen.getByRole("status").filter({ hasText: "Geometry" }).waitFor();
    const keypad = screen.getByRole("group", "Keypad");
    // + zooms in a step: 32 cm across becomes 25.6, zoom 1.25.
    await keypad.getByRole("button", /^plus/).tap();
    await keypad.getByRole("button", /^doc/).tap();
    await screen.getByRole("menuitem", /File$/).tap();

    const file = await browser.waitForDownload(() => screen.getByRole("menuitem", /Download \.tns/).tap());

    const problem = decodeTns(new Uint8Array(readFileSync(file.absolutePath))).xml.get("Problem1.xml") ?? "";
    expect(problem).toContain("<gg:scle>1</gg:scle><gg:rscl>1.25</gg:rscl>");
  });

  test("a Geometry page's slider comes back from a .tns, and its Calculate reads it with the problem's variable", async ({ app, screen }) => {
    const geometry = newPage("geometry");
    if (geometry.kind !== "geometry") throw new Error("unreachable");
    const doc: CasDocument = {
      title: "slid",
      active: 0,
      pages: [{ ...geometry, objects: [{ id: "n1", kind: "calc", expr: "30*k+z", vars: { z: "=z" }, at: { x: 5, y: 5 } }], sliders: [{ name: "k", value: 2, min: -5, max: 5, step: "auto" }] }],
      pendingSym: { "1": ["z:=100"] },
    };

    await openTns(app, screen, "slid", Buffer.from(exportTns(doc, DEFAULT_SETTINGS).bytes));

    await expect(screen.getByRole("group", /^Slider k, 2/)).toBeVisible();
    await expect(screen.getByText(/^160$/)).toBeVisible();
  });

  test("a Geometry page's Set Conditions come back from a .tns, on a slider and on a stored measurement", async ({ app, screen }) => {
    const geometry = newPage("geometry");
    if (geometry.kind !== "geometry") throw new Error("unreachable");
    const shown = (id: string, expr: string, y: number, show: string) => ({ id, kind: "calc" as const, expr, vars: {}, at: { x: 5, y }, cond: { show } });
    const doc: CasDocument = {
      title: "conds",
      active: 0,
      pages: [
        {
          ...geometry,
          objects: [
            { id: "A", kind: "point", x: 0, y: 0 },
            { id: "B", kind: "point", x: 6, y: 0 },
            { id: "m1", kind: "measure", what: "length", of: ["A", "B"], store: "len" },
            shown("n1", "k+100", 6, "k>1"),
            shown("n2", "k+200", 4, "k>3"),
            shown("n3", "k+300", 2, "len>5"),
            shown("n4", "k+400", -2, "len>7"),
          ],
          sliders: [{ name: "k", value: 2, min: -5, max: 5, step: "auto" }],
        },
      ],
    };

    await openTns(app, screen, "conds", Buffer.from(exportTns(doc, DEFAULT_SETTINGS).bytes));

    await expect(screen.getByText(/^102$/)).toBeVisible();
    await expect(screen.getByText(/^302$/)).toBeVisible();
    await expect(screen.getByText(/^202$/)).toHaveCount(0);
    await expect(screen.getByText(/^402$/)).toHaveCount(0);
  });

  test("a Geometry page's analytic window from a .tns measures in its units, and hides with what's in it", async ({ app, screen }) => {
    const geometry = newPage("geometry");
    if (geometry.kind !== "geometry") throw new Error("unreachable");
    // As the handheld makes one: −10 to 10 across and ±20/3 up in a frame 9.6 cm by 7.104.
    const unit = { x: 20 / 9.6, y: 40 / 3 / 7.104 };
    const doc: CasDocument = {
      title: "window",
      active: 0,
      pages: [
        {
          ...geometry,
          analytic: true,
          unit,
          window: { xmin: -10, xmax: 10, ymin: -20 / 3, ymax: 20 / 3, xscl: 2, yscl: 2 },
          objects: [
            { id: "A", kind: "point", x: 3 / unit.x, y: 4 / unit.y, unit },
            { id: "c1", kind: "circle", centre: "A", r: 2 },
            { id: "m1", kind: "measure", what: "area", of: ["c1"], at: { x: 10, y: 6 } },
            { id: "B", kind: "point", x: 8, y: 0 },
            { id: "C", kind: "point", x: 12, y: 3 },
            { id: "m2", kind: "measure", what: "length", of: ["B", "C"] },
          ],
        },
      ],
    };
    const calculator = await openTns(app, screen, "window", Buffer.from(exportTns(doc, DEFAULT_SETTINGS).bytes));
    await expect(screen.getByText("12.57 u²")).toBeVisible();

    // menu ▸ View ▸ Hide Analytic Window.
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await calculator.press("2");
    await screen.getByRole("menuitem", /Hide Analytic Window$/).tap();

    await expect(screen.getByText("12.57 u²")).toHaveCount(0);
    await expect(screen.getByText("5 cm")).toBeVisible();
  });

  test("Zoom – Square makes a .tns's analytic window square, keeping its x range", async ({ app, screen }) => {
    const geometry = newPage("geometry");
    if (geometry.kind !== "geometry") throw new Error("unreachable");
    const unit = { x: 1.5, y: 1 };
    const doc: CasDocument = {
      title: "square",
      active: 0,
      pages: [
        {
          ...geometry,
          analytic: true,
          unit,
          window: { xmin: -6, xmax: 12, ymin: -3, ymax: 8, xscl: 2, yscl: 2 },
          objects: [
            { id: "A", kind: "point", x: 3 / unit.x, y: 4 / unit.y, unit },
            { id: "c1", kind: "circle", centre: "A", r: 2 },
          ],
        },
      ],
    };
    const calculator = await openTns(app, screen, "square", Buffer.from(exportTns(doc, DEFAULT_SETTINGS).bytes));
    await expect(screen.getByText("−3", { exact: true })).toBeVisible();

    // ctrl menu ▸ Window / Zoom ▸ Zoom – Square.
    await calculator.press("Control+Shift+m");
    await screen.getByRole("menuitem", /Window \/ Zoom$/).tap();
    await screen.getByRole("menuitem", /Zoom – Square$/).tap();

    await expect(screen.getByText("−4.5", { exact: true })).toBeVisible();
    await expect(screen.getByText("−3", { exact: true })).toHaveCount(0);
    await expect(screen.getByText("−6", { exact: true })).toBeVisible();
  });

  test("a .tns's Graphs & Geometry Settings are its pages': the angle in radians, to two places", async ({ app, screen }) => {
    const geometry = newPage("geometry");
    if (geometry.kind !== "geometry") throw new Error("unreachable");
    const doc: CasDocument = {
      title: "angles",
      active: 0,
      pages: [
        {
          ...geometry,
          gsettings: { digits: "Fix 2", geoAngle: "Radian" },
          objects: [
            { id: "A", kind: "point", x: 0, y: 0 },
            { id: "B", kind: "point", x: 5, y: 0 },
            { id: "R", kind: "transform", op: "rotation", of: "B", by: ["A"], amount: 60 },
            { id: "m1", kind: "measure", what: "angle", of: ["B", "A", "R"] },
          ],
        },
      ],
    };

    await openTns(app, screen, "angles", Buffer.from(exportTns(doc, DEFAULT_SETTINGS).bytes));

    await expect(screen.getByText("1.05 rad")).toBeVisible();
  });

  test("a Graphs page set to degrees traces sin(x) to a zero at 180 in a radian document, and its table stays in radians", async ({ app, screen }) => {
    const graphs = newPage("graphs");
    if (graphs.kind !== "graphs") throw new Error("unreachable");
    const doc: CasDocument = {
      title: "degrees",
      active: 0,
      pages: [{ ...graphs, editing: null, gsettings: { graphAngle: "Degree" }, window: { ...graphs.window, xmin: -360, xmax: 360, ymin: -3, ymax: 3 }, functions: [{ n: 1, text: "sin(x)", row: [] }] }],
    };
    await openTns(app, screen, "degrees", Buffer.from(exportTns(doc, DEFAULT_SETTINGS).bytes));
    const calculator = screen.getByRole("application", "CAS calculator");
    const menu = screen.getByRole("group", "Keypad").getByRole("button", "menu");
    await menu.tap();
    await screen.getByRole("menuitem", /Trace$/).tap();
    await screen.getByRole("menuitem", /Graph Trace$/).tap();
    const said = screen.getByRole("status");
    await expect(said).toHaveText(/^f1, x 0,/);

    for (let i = 0; i < 26; i++) await calculator.press("ArrowRight");

    await expect(said).toHaveText("f1, x 180, zero");
    await calculator.press("Escape");
    await calculator.press("Control+t");
    await expect(screen.getByText("0.841471")).toBeVisible();
  });

  test("x°/4 follows the angle a Graphs page and its table are in, also once the document's is changed", async ({ app, screen }) => {
    const graphs = newPage("graphs");
    if (graphs.kind !== "graphs") throw new Error("unreachable");
    const doc: CasDocument = {
      title: "marks",
      active: 0,
      pages: [{ ...graphs, editing: null, gsettings: { graphAngle: "Auto" }, functions: [{ n: 1, text: "x°/4", row: [] }] }],
    };
    const calculator = await openTns(app, screen, "marks", Buffer.from(exportTns(doc, { ...DEFAULT_SETTINGS, angle: "rad" }).bytes));
    await calculator.press("Control+t");
    const table = screen.getByRole("grid", "Function table");
    await expect(table.getByRole("gridcell", "0.004363")).toBeVisible();

    await screen.getByRole("button", "Radians. Switch to degrees").tap();

    await expect(table.getByRole("gridcell", "0.25")).toBeVisible();
    await calculator.press("Escape");
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Trace$/).tap();
    await screen.getByRole("menuitem", /Graph Trace$/).tap();
    for (let i = 0; i < 4; i++) await calculator.press("ArrowRight");
    await expect(screen.getByText(/0\.8 , 0\.2\b/)).toBeVisible();
  });

  test("a Graphs page whose functions come as the file's variables draws them on opening, one undefined for x≤0 too", async ({ app, screen }) => {
    await openTns(app, screen, "twoproblems", twoProblemsTns());

    // A curve's label is placed on its samples: it shows only once the curve is drawn.
    await expect(screen.getByText(/^f1\(x\)=/)).toBeVisible();
    await expect(screen.getByText(/^f2\(x\)=/)).toBeVisible();
  });

  test("a Graphs page in the file's second problem draws its function there", async ({ app, screen }) => {
    const calculator = await openTns(app, screen, "twoproblems", twoProblemsTns());
    await screen.getByText(/^f2\(x\)=/).waitFor();

    await calculator.press("Control+ArrowRight");

    await expect(screen.getByRole("status")).toContainText("Page 2.1");
    await expect(screen.getByText(/^f1\(x\)=/)).toBeVisible();
  });

  test("opening a file with variables and moving through its pages leaves it with nothing to save", async ({ app, screen }) => {
    const calculator = await openTns(app, screen, "twoproblems", twoProblemsTns());
    await screen.getByText(/^f2\(x\)=/).waitFor();

    await calculator.press("Control+ArrowRight");
    await screen.getByRole("status").filter({ hasText: "Page 2.1" }).waitFor();
    await screen.getByText(/^f1\(x\)=/).waitFor();
    await calculator.press("Control+ArrowLeft");
    await screen.getByRole("status").filter({ hasText: "Page 1.1" }).waitFor();

    // The title has no * before it, as on the handheld.
    await expect(screen.getByText(/^\*?twoproblems$/)).toHaveText("twoproblems");
  });

  test("a variable worked out from another goes into the .tns as its value, as the handheld stores it", async ({ app, screen, browser }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    for (const line of ["a:=5", "b:=a^2"]) {
      for (const k of line) await calculator.press(k);
      await calculator.press("Enter");
    }
    await expect(screen.getByRole("status")).toContainText("Result: 25");
    await screen.getByRole("group", "Keypad").getByRole("button", /^doc/).tap();
    await screen.getByRole("menuitem", /File$/).tap();

    const file = await browser.waitForDownload(() => screen.getByRole("menuitem", /Download \.tns/).tap());

    const problem = decodeTns(new Uint8Array(readFileSync(file.absolutePath))).xml.get("Problem1.xml") ?? "";
    expect(problem).toContain("<n>b</n><v>25</v>");
    expect(problem).not.toContain("<n>b</n><v>a^2</v>");
  });

  test("a function goes into the .tns as it was typed, as the handheld keeps it", async ({ app, screen, browser }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    for (const line of ["Define q(x)=x*k|k=2", "Define r(x)=x+x+1"]) {
      await calculator.pressSequentially(line);
      await calculator.press("Enter");
    }
    await screen.getByRole("status").filter({ hasText: "r(x)" }).waitFor();
    await screen.getByRole("group", "Keypad").getByRole("button", /^doc/).tap();
    await screen.getByRole("menuitem", /File$/).tap();

    const file = await browser.waitForDownload(() => screen.getByRole("menuitem", /Download \.tns/).tap());

    const problem = decodeTns(new Uint8Array(readFileSync(file.absolutePath))).xml.get("Problem1.xml") ?? "";
    expect(problem).toContain("<n>q</n><p>x</p><v>x*k|k=2</v>");
    expect(problem).toContain("<n>r</n><p>x</p><v>x+x+1</v>");
  });

  test("a Calculator page from a .tns shows a program's output above its Done, and an error as its message", async ({ app, screen }) => {
    const calc = newPage("calculator");
    if (calc.kind !== "calculator") throw new Error("unreachable");
    const entry = (input: string, more: object) => ({ id: 0, input: astToRow(parse(input)), inputText: input, output: [], outputText: "Done", ...more });
    const history = [entry("pr()", { display: [['"hello from pr"']] }), entry("√(-4)", { error: "Error: Non-real result" })];
    const doc: CasDocument = { title: "progout", active: 0, pages: [{ ...calc, history }] };
    await openTns(app, screen, "progout", Buffer.from(exportTns(doc, DEFAULT_SETTINGS).bytes));

    await expect(screen.getByText(/^hello from pr$/)).toBeVisible();
    await expect(screen.getByText(/^Error: Non-real result$/)).toBeVisible();
  });

  test("an empty Data & Statistics page from a .tns names no caption, though its problem has a list", async ({ app, screen }) => {
    const lists = newPage("lists");
    const data = newPage("datastats");
    if (lists.kind !== "lists" || data.kind !== "datastats") throw new Error("unreachable");
    const doc: CasDocument = { title: "nocaption", active: 0, pages: [{ ...lists, cols: [{ name: "time", cells: ["1", "2", "3"] }] }, data] };
    const calculator = await openTns(app, screen, "nocaption", Buffer.from(exportTns(doc, DEFAULT_SETTINGS).bytes));
    await screen.getByRole("status").filter({ hasText: "Page 1.1" }).waitFor();

    await calculator.press("Control+ArrowRight");

    // The file holds no caption, so the page shows "Caption: <none>" rather than time's values (checked on a real CX II CAS).
    await expect(screen.getByRole("img", /^Data and statistics: dot plot, caption none$/)).toBeVisible();
  });

  test("a Lists page from a .tns draws its cell, row and column colours, the cell's own over the row's", async ({ app, screen, browser }) => {
    const lists = newPage("lists");
    if (lists.kind !== "lists") throw new Error("unreachable");
    // A1 red, B2 light blue, the row of 82 and 52 yellow, column B green (A1 is row 2: the name and formula rows come first).
    const doc: CasDocument = {
      title: "colours",
      active: 0,
      pages: [{ ...lists, cols: [{ name: "a", cells: ["71", "82", "93"] }, { name: "b", cells: ["41", "52", "63"] }], styles: { "0:2": { fill: "#ff0000" }, "1:3": { fill: "#3399ff" } }, rowStyles: { 3: { fill: "#ffff00" } }, colStyles: { 1: { fill: "#008000" } } }],
    };
    const tns = Buffer.from(exportTns(doc, DEFAULT_SETTINGS).bytes);

    await openTns(app, screen, "colours", tns);

    await expect.poll(() => browser.evaluate(fillsOf, ["71", "82", "93", "41", "52", "63"])).toEqual(["rgb(255, 0, 0)", "rgb(255, 255, 0)", "rgba(0, 0, 0, 0)", "rgb(0, 128, 0)", "rgb(51, 153, 255)", "rgb(0, 128, 0)"]);
  });

  test("a differential equation edited here keeps the initial condition and the error tolerance Axiom doesn't show", async ({ app, screen, browser }) => {
    const graphs = newPage("graphs");
    if (graphs.kind !== "graphs") throw new Error("unreachable");
    const rhs = "0.2*y1*(5-y1)";
    const de = { n: 1, y: 1, rhs, row: astToRow(parse(rhs)), x0: 0, y0: 1, starts: [{ x0: 2, y0: -1 }] };
    const doc: CasDocument = { title: "logistic", active: 0, pages: [{ ...graphs, editing: null, des: [de], deSettings: { ...DE_DEFAULTS, method: "Runge-Kutta", tolerance: 0.005 } }] };
    const calculator = await openTns(app, screen, "logistic", Buffer.from(exportTns(doc, DEFAULT_SETTINGS).bytes));
    const keypad = screen.getByRole("group", "Keypad");
    await screen.getByRole("img", /^Graph of/).waitFor();
    // Diff Eq opens on a new d2; up goes to d1, its caret at the end.
    await keypad.getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Graph Entry/).tap();
    await screen.getByRole("menuitem", /Diff Eq/).tap();
    for (const k of ["ArrowUp", "+", "x", "Enter"]) await calculator.press(k);
    await screen.getByRole("status").filter({ hasText: "Plotted y1'" }).waitFor();
    await keypad.getByRole("button", /^doc/).tap();
    await screen.getByRole("menuitem", /File$/).tap();

    const file = await browser.waitForDownload(() => screen.getByRole("menuitem", /Download \.tns/).tap());

    const problem = decodeTns(new Uint8Array(readFileSync(file.absolutePath))).xml.get("Problem1.xml") ?? "";
    expect(problem).toContain("<n>y1p</n><p>x,y1</p><v>0.2*y1*(5-y1)+x</v>");
    // Runge-Kutta's tolerance, then one equation with two starts: x₀ 0 and 2, y₀ 1 and −1.
    expect(problem).toContain(",0.005,0,1,&quot;y1&quot;,2,0,2,1,−1,");
  });

  test("what Analyze Graph marked comes back from a .tns, a result its graph has since left hidden", async ({ app, screen }) => {
    const graphs = newPage("graphs");
    if (graphs.kind !== "graphs") throw new Error("unreachable");
    const doc: CasDocument = {
      title: "marked",
      active: 0,
      pages: [
        {
          ...graphs,
          editing: null,
          functions: [{ n: 1, text: "x^2-3", row: astToRow(parse("x^2-3")) }],
          marks: [
            { kind: "point", fn: 1, x: Math.sqrt(3), y: 0, title: "zero", within: [1, 3] },
            // The minimum of an older x^2-5, which the handheld would save and not show.
            { kind: "point", fn: 1, x: 0, y: -5, title: "minimum", within: [-1, 1] },
          ],
        },
      ],
    };

    await openTns(app, screen, "marked", Buffer.from(exportTns(doc, DEFAULT_SETTINGS).bytes));

    await screen.getByRole("img", /^Graph of/).waitFor();
    await expect(screen.getByText(/1\.732/)).toBeVisible();
    await expect(screen.getByText(/−5\)|-5\)/)).toHaveCount(0);
  });

  test("an older document's 3D graphs with a condition or max open and say why they aren't drawn", async ({ app, screen }) => {
    const graphs = newPage("graphs");
    if (graphs.kind !== "graphs") throw new Error("unreachable");
    const surfaces = ["x*y/3|x>0", "q(x)", "max(x,y)", "x+y"].map((text, i) => ({ n: i + 1, text, row: astToRow(parse(text)) }));
    const doc: CasDocument = { title: "conditional", active: 0, pages: [{ ...graphs, view: "3d", editing: null, surfaces }], pendingSym: { "1": ["Define q(x)=x*k|k=2"] } };

    await openTns(app, screen, "conditional", Buffer.from(exportTns(doc, DEFAULT_SETTINGS).bytes));

    await screen.getByRole("img", "3D graph").waitFor();
    await expect(screen.getByText(/^Not drawn: .* condition/)).toHaveCount(2);
    await expect(screen.getByText("Not drawn: a 3D graph can't use max(")).toBeVisible();
    await expect(screen.getByRole("alertdialog")).toHaveCount(0);
  });

  test("dy/dx comes back from a .tns as the slope beside its point", async ({ app, screen }) => {
    const graphs = newPage("graphs");
    if (graphs.kind !== "graphs") throw new Error("unreachable");
    const f1 = { n: 1, text: "x^2-3", row: astToRow(parse("x^2-3")) };
    const doc: CasDocument = { title: "slope", active: 0, pages: [{ ...graphs, editing: null, functions: [f1], marks: [{ kind: "slope", fn: 1, x: 1.234, y: 1.234 ** 2 - 3, value: 2.468 }] }] };

    await openTns(app, screen, "slope", Buffer.from(exportTns(doc, DEFAULT_SETTINGS).bytes));

    await screen.getByRole("img", /^Graph of/).waitFor();
    await expect(screen.getByText("2.468")).toBeVisible();
  });

  test("doc ▸ Insert ▸ Image puts a picture behind a graph, and it goes into the .tns as the handheld's bitmap", async ({ app, screen, browser }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    const keypad = screen.getByRole("group", "Keypad");
    // 60 × 30, red over blue.
    const rgba = new Uint8Array(60 * 30 * 4).map((_, i) => (i % 4 === 3 || i % 4 === (i < 60 * 15 * 4 ? 0 : 2) ? 255 : 0));

    await keypad.getByRole("button", /^doc/).tap();
    await screen.getByRole("menuitem", /Insert$/).tap();
    await screen.getByRole("menuitem", /Image/).setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from(png(60, 30, rgba)) });
    await screen.getByRole("status").filter({ hasText: "Image inserted" }).waitFor();
    await calculator.press("ArrowRight");
    await calculator.press("Escape");
    await keypad.getByRole("button", /^doc/).tap();
    await screen.getByRole("menuitem", /File$/).tap();
    const file = await browser.waitForDownload(() => screen.getByRole("menuitem", /Download \.tns/).tap());

    const tns = decodeTns(new Uint8Array(readFileSync(file.absolutePath)));
    const bmp = bmp565(tns.files.get("IMAGE1.BMP")!)!;
    expect([bmp.width, bmp.height, ...bmp.rgba.slice(0, 3), ...bmp.rgba.slice(-4, -1)]).toEqual([60, 30, 255, 0, 0, 0, 0, 255]);
    // Half the page across and centred, one step right, in the handheld's box 5 of its pixels round it.
    expect(tns.xml.get("Problem1.xml")).toMatch(/<gg:ratiox>0.254277<\/gg:ratiox>.*<gg:ratiow>0.531447<\/gg:ratiow>/);
  });

  test("a picture behind a plot goes into the .tns and comes back, a photo's JPEG as the handheld's bitmap", async ({ app, screen, browser }) => {
    // 16 × 16, red over blue.
    const jpeg =
      "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAQABADAREAAhEBAxEB/8QAFgABAQEAAAAAAAAAAAAAAAAAAAcI/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/EABYBAQEBAAAAAAAAAAAAAAAAAAAJB//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AM6MMVTAQJcZHQB//9k=";
    const data = newPage("datastats");
    if (data.kind !== "datastats") throw new Error("unreachable");
    const page = { ...data, image: { src: `data:image/jpeg;base64,${jpeg}`, x: 0.25, y: 0.2, w: 0.5, aspect: 1, page: true as const } };
    const keypad = screen.getByRole("group", "Keypad");
    const download = async () => {
      await keypad.getByRole("button", /^doc/).tap();
      await screen.getByRole("menuitem", /File$/).tap();
      const file = await browser.waitForDownload(() => screen.getByRole("menuitem", /Download \.tns/).tap());
      return readFileSync(file.absolutePath);
    };
    await app.open(`/${shareFragment({ doc: { title: "photo", pages: [page], active: 0 }, settings: DEFAULT_SETTINGS, definitions: [] })}`);
    await keypad.getByRole("button", /^doc/).waitFor();
    const first = await download();
    const calculator = await openTns(app, screen, "photo", first);
    await screen.getByRole("button", "Add x variable").waitFor();

    // Moved one step right, so its card is written afresh from what was read.
    await keypad.getByRole("button", "menu").tap();
    for (const item of [/Actions$/, /Select Image/]) await screen.getByRole("menuitem", item).tap();
    await calculator.press("ArrowRight");
    await calculator.press("Escape");
    const tns = decodeTns(new Uint8Array(await download()));

    const bmp = bmp565(tns.files.get("IMAGE1.BMP")!)!;
    const [top, bottom] = [bmp.rgba.slice(0, 3), bmp.rgba.slice(-4, -1)];
    expect([bmp.width, bmp.height, top[0]! > 240, top[2]! < 15, bottom[0]! < 15, bottom[2]! > 240]).toEqual([16, 16, true, true, true, true]);
    expect(tns.xml.get("Problem1.xml")).toMatch(/<\/dg:DG_GRAPH><dg:Image><dg:wdgt type="Image">.*<dg:ratiox>0.254277<\/dg:ratiox><dg:ratioy>0.176415<\/dg:ratioy><dg:ratiow>0.531447<\/dg:ratiow><dg:ratioh>0.797170<\/dg:ratioh>/);
  });

  test("Analyze Graph ▸ Analyze Conics ▸ Vertices marks an ellipse's two, exactly, and they go into the .tns", async ({ app, screen, browser }) => {
    const graphs = newPage("graphs");
    if (graphs.kind !== "graphs") throw new Error("unreachable");
    const text = "x^2/7+y^2/4=1";
    const doc: CasDocument = { title: "ellipse", active: 0, pages: [{ ...graphs, editing: null, relations: [{ n: 1, text, row: astToRow(parse(text)), op: "=" }] }] };
    await openTns(app, screen, "ellipse", Buffer.from(exportTns(doc, DEFAULT_SETTINGS).bytes));
    const keypad = screen.getByRole("group", "Keypad");
    await screen.getByRole("img", /^Graph of/).waitFor();

    await keypad.getByRole("button", "menu").tap();
    for (const item of [/Analyze Graph/, /Analyze Conics/, /Vertices/]) await screen.getByRole("menuitem", item).tap();
    const status = screen.getByRole("status");
    await status.filter({ hasText: "vertex" }).waitFor();
    const said = await status.textContent();
    await keypad.getByRole("button", /^doc/).tap();
    await screen.getByRole("menuitem", /File$/).tap();
    const file = await browser.waitForDownload(() => screen.getByRole("menuitem", /Download \.tns/).tap());

    expect(said).toBe("vertex, rel1: (√(7), 0). vertex, rel1: (-√(7), 0)");
    const problem = decodeTns(new Uint8Array(readFileSync(file.absolutePath))).xml.get("Problem1.xml") ?? "";
    expect(problem.match(/<gg:conic_vertices>|<gg:tge>[^<]*√\(7\)<\/gg:tge>/g)).toEqual(["<gg:conic_vertices>", "<gg:tge>√(7)</gg:tge>", "<gg:tge>−√(7)</gg:tge>"]);
  });

  test("Analyze Conics in Approximate mode writes an ellipse's vertices to the page's four digits", async ({ app, screen }) => {
    const graphs = newPage("graphs");
    if (graphs.kind !== "graphs") throw new Error("unreachable");
    const text = "x^2/7+y^2/4=1";
    const doc: CasDocument = { title: "approx", active: 0, pages: [{ ...graphs, editing: null, relations: [{ n: 1, text, row: astToRow(parse(text)), op: "=" }] }] };
    await openTns(app, screen, "approx", Buffer.from(exportTns(doc, { ...DEFAULT_SETTINGS, mode: "approx" }).bytes));
    await screen.getByRole("img", /^Graph of/).waitFor();

    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    for (const item of [/Analyze Graph/, /Analyze Conics/, /Vertices/]) await screen.getByRole("menuitem", item).tap();

    await expect(screen.getByRole("status")).toHaveText("vertex, rel1: (2.646, 0). vertex, rel1: (-2.646, 0)");
  });

  test("tvm., stat. and run1. variables in a .tns are there on the Calculator, and go into the file it's saved as beside a new regression's", async ({ app, screen, browser }) => {
    const made: CasDocument = {
      title: "dotted",
      active: 0,
      pages: [newPage("calculator")],
      pendingSym: { "1": ["tvm.n:=360.", "tvm.i:=5.5", "stat1.x̄:=4.5", "run1.time:={0,0.5,1}", "xs:={1,2,3,4}", "ys:={2,4,5,9}"] },
    };
    const calculator = await openTns(app, screen, "dotted", Buffer.from(exportTns(made, DEFAULT_SETTINGS).bytes));
    const enter = async (line: string, result: RegExp) => {
      for (const k of line) await calculator.press(k);
      await calculator.press("Enter");
      await screen.getByRole("status").filter({ hasText: result }).waitFor();
    };
    await enter("{tvm.n,tvm.i,stat1.n+1}", /Result: \{360\.,\s*5\.5,/);
    await enter("run1.time", /Result: \{0,\s*0\.5,\s*1\}/);
    await enter("LinRegMx xs,ys", /Linear Regression/);
    await screen.getByRole("group", "Keypad").getByRole("button", /^doc/).tap();
    await screen.getByRole("menuitem", /File$/).tap();

    const file = await browser.waitForDownload(() => screen.getByRole("menuitem", /Download \.tns/).tap());

    const problem = decodeTns(new Uint8Array(readFileSync(file.absolutePath))).xml.get("Problem1.xml") ?? "";
    const value = (name: string) => problem.split(`<n>${name}</n>`)[1]?.match(/<v>([^<]*)<\/v>/)?.[1];
    expect(["tvm.n", "tvm.i", "stat1.\uf003", "run1.time", "stat.m", "stat.b", "stat.resid"].map(value)).toEqual(["360.", "5.5", "4.5", "{0,0.5,1}", "2.2", "−0.5", expect.stringMatching(/^\{0\.3/)]);
  });
});
