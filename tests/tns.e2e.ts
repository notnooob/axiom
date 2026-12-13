// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from "node:fs";
import { test, describe } from "@e2e-dev/web";
import { expect } from "e2e";
import type { App, Screen } from "e2e";
import { openCalculator } from "./helpers";
import { exportTns } from "../features/cas/tns/export";
import { decodeTns } from "../features/cas/tns/decode";
import { DEFAULT_SETTINGS } from "../features/cas/engine/evaluate";
import { newPage, type CasDocument } from "../features/cas/state/document";
import { parse } from "../features/cas/math/ast";
import { astToRow } from "../features/cas/math/tree";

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
});
