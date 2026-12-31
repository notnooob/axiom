// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from "node:fs";
import { test, describe } from "@e2e-dev/web";
import { expect } from "e2e";
import type { Screen } from "e2e";
import { DEFAULT_SETTINGS } from "../features/cas/engine/evaluate";
import { shareFragment } from "../features/cas/files/share";
import { parse } from "../features/cas/math/ast";
import { astToRow } from "../features/cas/math/tree";
import { newPage, type GraphsPage } from "../features/cas/state/document";
import { installAssistant, keyWithAnswer, openCalculator, openGraphs, slowEngine, type Tools } from "./helpers";

/** Run in the page: a click on the graph, left of and under its middle, with the engine's next answer. */
function clickWithAnswer() {
  const post = Worker.prototype.postMessage as (this: Worker, m: unknown) => void;
  Element.prototype.setPointerCapture = () => undefined;
  let clicked = false;
  Worker.prototype.postMessage = function (this: Worker, m: unknown) {
    this.addEventListener("message", () => {
      if (clicked) return;
      clicked = true;
      const box = document.querySelector("canvas[role=img]")!.getBoundingClientRect();
      const at = { clientX: box.left + box.width * 0.3, clientY: box.top + box.height * 0.7, pointerId: 1, button: 0, bubbles: true, cancelable: true };
      for (const type of ["pointermove", "pointerdown", "pointerup"]) document.elementFromPoint(at.clientX, at.clientY)!.dispatchEvent(new PointerEvent(type, at));
    });
    post.call(this, m);
  };
}

/** menu ▸ Graph Entry/Edit ▸ Sequence ▸ Sequence: the next sequence's entry line. */
async function openSequence(screen: Screen) {
  await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
  await screen.getByRole("menuitem", /Graph Entry\/Edit$/).tap();
  await screen.getByRole("menuitem", "7 Sequence").tap();
  await screen.getByRole("menuitem", "1 Sequence").tap();
}

// The shell: adding a page, moving between pages, and the first thing a
// Graphs page does with the engine (plot a function).
describe("pages", () => {
  test("ctrl doc on Home starts a new document that asks for its first page", async ({ app, screen }) => {
    await app.open("/");
    await screen.getByRole("button", "New Calculator document").waitFor();
    const calculator = screen.getByRole("application", "CAS calculator");

    await calculator.press("Control+i");
    await screen.getByRole("menuitem", "1 Add Calculator").tap();

    await expect(screen.getByRole("status")).toContainText("Page 1.1, Calculator");
    await expect(screen.getByRole("button", /^Page 1\./)).toHaveCount(1);
  });

  test("My Documents lists an unsaved document first, and Enter opens it again", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await screen.getByRole("group", "Keypad").getByRole("button", "home").tap();
    await calculator.press("2");
    const documents = screen.getByRole("listbox", "My Documents");
    await documents.getByRole("option", /^Unsaved Document/).waitFor();

    await calculator.press("Enter");

    await expect(documents).toHaveCount(0);
    await expect(screen.getByRole("button", "Page 1.1")).toHaveCount(1);
  });

  for (const [how, saved] of [["Escape", false], ["Enter", true]] as const)
    test(`closing an unsaved document and answering its Save As with ${how} ${saved ? "saves and closes it" : "leaves it open and unsaved"}`, async ({ app, screen }) => {
      await openCalculator(app, screen);
      const calculator = screen.getByRole("application", "CAS calculator");
      for (const k of ["2", "+", "3", "Enter"]) await calculator.press(k);
      await screen.getByRole("status").filter({ hasText: "2+3. Result: 5" }).waitFor();
      await calculator.press("Control+k");
      await screen.getByRole("menuitem", /^1 File/).tap();
      await screen.getByRole("menuitem", /Close/).tap();
      await screen.getByRole("alertdialog", "Save Document").getByRole("button", "Yes").tap();
      await screen.getByRole("dialog", "Save As").waitFor();
      await calculator.pressSequentially("Quiz");
      await calculator.press(how);

      await expect(screen.getByRole("dialog", "Save As")).toHaveCount(0);
      // Closed, the document's page goes with it.
      await expect(screen.getByText("*Untitled")).toHaveCount(saved ? 0 : 1);
      await expect(screen.getByText(/^Saved as Quiz/).first()).toBeVisible({ visible: saved });
    });

  test("Python's icon asks to turn Python on, and opens a Python document once it has downloaded", async ({ app, screen }) => {
    await app.open("/");
    const icon = screen.getByRole("button", "New Python document");
    const ask = screen.getByRole("dialog", "Turn on Python");
    await icon.tap();
    await screen.getByRole("button", "Not now").tap();
    await ask.waitFor({ state: "hidden" });
    await icon.tap();

    await screen.getByRole("button", "Turn on Python").tap();

    await expect(ask).toBeHidden({ timeout: 60000 });
    await expect(screen.getByText("program.py")).toHaveCount(1);
  });

  test("adds a Graphs page from the page menu", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    await calculator.press("Control+i");
    await screen.getByRole("menuitem", "2 Add Graphs").tap();

    await expect(screen.getByRole("status")).toContainText("Page 1.2, Graphs");
    await expect(screen.getByRole("button", /^Page 1\./)).toHaveCount(2);
  });

  test("a polar graph is the problem's function r1(θ) on the Calculator, listed by var", async ({ app, screen }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    const keypad = screen.getByRole("group", "Keypad");
    await keypad.getByRole("button", "menu").tap();
    for (const k of ["3", "5", "2", "Enter"]) await calculator.press(k);
    await screen.getByRole("img", /^Graph of r1/).waitFor();
    await calculator.press("Control+i");
    await screen.getByRole("menuitem", "1 Add Calculator").tap();
    await screen.getByRole("status").filter({ hasText: "Page 1.2, Calculator" }).waitFor();

    await calculator.pressSequentially("r1(1)+1");
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("r1(1)+1. Result: 3");
    await keypad.getByRole("button", /^var/).tap();
    await expect(screen.getByRole("menuitem")).toHaveText([/r1$/]);
  });

  test("returns to the first page from its tab", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.press("Control+i");
    await screen.getByRole("menuitem", "2 Add Graphs").tap();
    await screen.getByRole("button", "Page 1.2").waitFor();

    await screen.getByRole("button", "Page 1.1").tap();

    await expect(screen.getByRole("status")).toContainText("Page 1.1, Calculator");
  });

  test("plots a function entered on a Graphs page", async ({ app, screen }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    await calculator.press("x");
    await calculator.press("^");
    await calculator.press("2");
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("Plotted f1(x)=x^(2)");
    await expect(screen.getByRole("img", /^Graph of f1\(x\)=x\^\(2\)/)).toBeVisible();
  });

  test("keeps the function just entered, and the next one apart from it, whenever the next is typed", async ({ app, screen, browser }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await browser.evaluate(keyWithAnswer, "7");
    await calculator.pressSequentially("x+1");
    // A 7 with every answer the engine gives while f1 is worked out and drawn.
    await browser.evaluate(() => void ((window as { engineAnswers?: string }).engineAnswers = "each"));
    await calculator.press("Enter");
    await expect(screen.getByRole("status")).toHaveText("Plotted f1(x)=x+1");
    await screen.getByText(/^7+$/).first().waitFor();
    await browser.evaluate(() => void delete (window as { engineAnswers?: string }).engineAnswers);

    await calculator.press("Enter");

    await expect(screen.getByRole("img", /^Graph of f1\(x\)=x\+1; f2\(x\)=7+/)).toBeVisible();
  });

  test("keeps a slider's typed value when a bound is clicked just as it's worked out", async ({ app, screen, browser }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.pressSequentially("a*x-1");
    await calculator.press("Enter");
    await screen.getByRole("dialog", "Create Sliders").waitFor();
    await calculator.press("Enter");
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Analyze Graph$/).tap();
    await screen.getByRole("menuitem", /Zero$/).tap();
    await screen.getByRole("button", "Type a value for a").tap();
    const value = screen.getByRole("textbox", "Value of a");
    await value.fill("2/3");
    await browser.evaluate(clickWithAnswer);

    await value.press("Enter");

    await expect(screen.getByText("upper bound?")).toBeVisible();
    await expect(screen.getByRole("group", /^Slider a, 0\.667/)).toBeVisible();
  });

  test("Esc ends a function still being worked out, with its line back to edit", async ({ app, screen, browser }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await browser.evaluate(slowEngine, 150);
    await calculator.pressSequentially("x+1");
    await calculator.press("Enter");
    await expect(screen.getByRole("status")).toHaveText("Working. Esc stops it.");

    await calculator.press("Escape");

    await expect(screen.getByRole("alertdialog", "Error")).toContainText("Break");
    await calculator.press("Enter");
    await calculator.press("Enter");
    await expect(screen.getByRole("status")).toHaveText("Plotted f1(x)=x+1", { timeout: 20_000 });
  });

  test("doc ▸ File ▸ Download .tns writes a Graphs page made here, with its function", async ({ app, screen, browser }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.press("x");
    await calculator.press("^");
    await calculator.press("2");
    await calculator.press("Enter");
    await screen.getByRole("status").waitFor();
    await screen.getByRole("group", "Keypad").getByRole("button", /^doc/).tap();
    await screen.getByRole("menuitem", /File$/).tap();

    const file = await browser.waitForDownload(() => screen.getByRole("menuitem", /Download \.tns/).tap());

    const { decodeTns } = await import("../features/cas/tns/decode");
    const problem = decodeTns(new Uint8Array(readFileSync(file.absolutePath))).xml.get("Problem1.xml") ?? "";
    expect(problem).toContain('type="TI.GeoGrapher"');
    expect(problem).toMatch(/<n>f1<\/n><p>x<\/p><v>x\^\(?2\)?<\/v>/);
    await expect(screen.getByText(/can't be written to \.tns/)).toHaveCount(0);
  });

  test("ctrl menu ▸ Graph Entry/Edit ▸ Parametric in 3D Graphing plots xp1, yp1 and zp1 of (t, u)", async ({ app, screen }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /View$/).tap();
    await screen.getByRole("menuitem", /3D Graphing$/).tap();
    await calculator.press("Enter");
    await calculator.press("Shift+F10");
    await screen.getByRole("menuitem", /Graph Entry\/Edit$/).tap();
    await screen.getByRole("menuitem", /Parametric$/).tap();

    for (const k of ["t", "Tab", "u", "Tab", "t", "+", "u", "Enter"]) await calculator.press(k);

    await expect(screen.getByRole("status")).toHaveText("Plotted xp1(t,u)=t, yp1(t,u)=u, zp1(t,u)=t+u");
  });

  test("the 3D parametric entry's … button opens 3D Plot Parameters with the handheld's ranges", async ({ app, screen }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /View$/).tap();
    await screen.getByRole("menuitem", /3D Graphing$/).tap();
    await calculator.press("Enter");
    await calculator.press("Shift+F10");
    await screen.getByRole("menuitem", /Graph Entry\/Edit$/).tap();
    await screen.getByRole("menuitem", /Parametric$/).tap();

    await screen.getByRole("button", "3D Plot Parameters").tap();

    const dialog = screen.getByRole("dialog", /3D Plot Parameters/);
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("2*π");
  });

  test("takes f1(x)=true*x and says it isn't drawn", async ({ app, screen }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    await calculator.pressSequentially("true*x");
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("f1(x)=true*x isn't drawn: true and false have no value");
  });

  const undrawn: [string, RegExp[], string[], string][] = [
    ["relation", [/Relation$/], ["y=true*x"], "rel1: y=true*x"],
    ["parametric curve", [/Parametric$/], ["true*t", "Tab", "t"], "x1(t)=true*t, y1(t)=t"],
    ["polar curve", [/Polar$/], ["true*3"], "r1(θ)=true*3"],
    ["sequence", [/Sequence$/, /1 Sequence$/], ["true*n"], "u1(n)=true*n"],
    ["differential equation", [/Diff Eq$/], ["true*x"], "y1'=true*x"],
  ];
  for (const [kind, menu, typed, graph] of undrawn)
    test(`takes a ${kind} with true in it and says it isn't drawn`, async ({ app, screen }) => {
      await openGraphs(app, screen);
      const calculator = screen.getByRole("application", "CAS calculator");
      await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
      await screen.getByRole("menuitem", /Graph Entry\/Edit$/).tap();
      for (const item of menu) await screen.getByRole("menuitem", item).tap();

      for (const k of typed) await (k === "Tab" ? calculator.press(k) : calculator.pressSequentially(k));
      await calculator.press("Enter");

      await expect(screen.getByRole("status")).toHaveText(`${graph} isn't drawn: true and false have no value`);
    });

  test("labels a relation with its equation laid out, without its name", async ({ app, screen, browser }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Graph Entry\/Edit$/).tap();
    await screen.getByRole("menuitem", /Relation$/).tap();

    for (const k of ["x", "/", "4", "+", "y", "=", "1", "Enter"]) await calculator.press(k);

    await screen.getByRole("status").filter({ hasText: "Plotted rel1: x/4+y=1" }).waitFor();
    // A fraction's line has no / in it.
    await expect.poll(() => browser.evaluate(() => document.querySelector('[data-gobj="label:rel1"]')?.textContent ?? "")).toMatch(/^x4\s*\+\s*y\s*=\s*1$/);
  });

  test("draws a sequence defined from another one", async ({ app, screen, browser }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await openSequence(screen);
    for (const k of ["n", "Enter"]) await calculator.press(k);
    await screen.getByRole("status").filter({ hasText: "Plotted u1(n)=n" }).waitFor();
    await openSequence(screen);

    for (const k of ["u", "1", "(", "n", "ArrowRight", "+", "1", "Enter"]) await calculator.press(k);

    await expect(screen.getByRole("status")).toHaveText("Plotted u2(n)=u1(n)+1");
    // A sequence has its label only once a term of it is drawn.
    await expect.poll(() => browser.evaluate(() => document.querySelector('[data-gobj="label:u2"]')?.textContent ?? "")).toMatch(/^u2\(n\)=u1/);
  });

  test("answers u1(5) on a Calculator page with the graphed sequence's term", async ({ app, screen }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await openSequence(screen);
    for (const k of ["2", "*", "u", "1", "(", "n", "-", "1", "Tab", "3", "Enter"]) await calculator.press(k);
    await screen.getByRole("status").filter({ hasText: "Plotted u1(n)=2*u1(n-1)" }).waitFor();
    await calculator.press("Control+i");
    await screen.getByRole("menuitem", "1 Add Calculator").tap();
    await screen.getByRole("status").filter({ hasText: "Page 1.2, Calculator" }).waitFor();

    for (const k of ["u", "1", "(", "5", "Enter"]) await calculator.press(k);

    await expect(screen.getByRole("status")).toHaveText("u1(5). Result: 48.");
  });

  test("refuses 5→u1 while u1 is graphed, as a protected variable", async ({ app, screen }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await openSequence(screen);
    for (const k of ["n", "Enter"]) await calculator.press(k);
    await screen.getByRole("status").filter({ hasText: "Plotted u1(n)=n" }).waitFor();
    await calculator.press("Control+i");
    await screen.getByRole("menuitem", "1 Add Calculator").tap();
    await screen.getByRole("status").filter({ hasText: "Page 1.2, Calculator" }).waitFor();

    for (const k of ["u", "1", ":", "=", "5", "Enter"]) await calculator.press(k);

    await expect(screen.getByRole("alertdialog", "Error")).toContainText("Variable is protected");
  });

  test("refuses a sequence that starts before n=0", async ({ app, screen }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await openSequence(screen);

    for (const k of ["n", "Tab", "Tab", "Backspace", "-", "3", "Enter"]) await calculator.press(k);

    await expect(screen.getByRole("alertdialog", "Error")).toContainText("Invalid n range");
  });

  for (const [saved, extra, shown] of [
    ["mid-trace", { tool: { kind: "trace", fn: 1, x: 0.9 } }, /0\.9 , -1\.73/],
    ["mid-trace with its table open", { tool: { kind: "trace", fn: 1, x: 0.9 }, table: true }, "-1.66667"],
    ["tracing a parametric curve", { tool: { kind: "trace", fn: 1, x: 0.9, curve: { kind: "par", n: 1, at: 1 } }, parametrics: [{ n: 1, x: "3*cos(t)", y: "3*sin(t)", xRow: [], yRow: [], tmin: 0, tmax: 6, tstep: 0.1 }] }, /1\.621 , 2\.524/],
  ] as [string, Partial<GraphsPage>, string | RegExp][])
    test(`a Graphs page saved ${saved} opens with its curve and the values there`, async ({ app, screen }) => {
      const graphs = { ...(newPage("graphs") as GraphsPage), editing: null, functions: [{ n: 1, text: "x^2/3-2", row: [] }], ...extra };
      await app.open(`/${shareFragment({ doc: { title: "traced", pages: [graphs], active: 0 }, settings: DEFAULT_SETTINGS, definitions: [] })}`);

      await expect(screen.getByText(shown)).toBeVisible();
      // A curve's label is placed on its samples: it shows only once the curve is drawn.
      await expect(screen.getByText(/^f1\(x\)=/)).toBeVisible();
    });

  test("Graph Trace stops at a zero and says so", async ({ app, screen }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    for (const k of ["x", "^", "2", "ArrowRight", "-", "4", "Enter"]) await calculator.press(k);
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Trace$/).tap();
    await screen.getByRole("menuitem", /Graph Trace$/).tap();
    await expect(screen.getByRole("status")).toHaveText("f1, x 0, y-intercept");

    for (let i = 0; i < 10; i++) await calculator.press("ArrowRight");

    await expect(screen.getByRole("status")).toHaveText("f1, x 2, zero");
  });

  test("Analyze Graph ▸ dy/dx leaves the slope at its point, and ctrl Z takes it off", async ({ app, screen }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    for (const k of ["x", "^", "2", "ArrowRight", "*", "0", ".", "7", "Enter"]) await calculator.press(k);
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Analyze Graph$/).tap();
    await screen.getByRole("menuitem", /dy\/dx$/).tap();
    await screen.getByText("position?").waitFor();
    for (let i = 0; i < 10; i++) await calculator.press("ArrowRight");
    await calculator.press("Enter");
    const status = screen.getByRole("status");
    await status.filter({ hasText: "dy/dx" }).waitFor();
    const said = await status.textContent();
    // The value stays beside its point once the tool has ended.
    const value = screen.getByText("2.8", { exact: true });
    const left = await value.count();

    await calculator.press("Control+z");

    expect(said).toBe("dy/dx of f1 at x 2: 2.8");
    expect(left).toBe(1);
    await expect(value).toHaveCount(0);
  });

  test("a zero follows its function when it's edited, hides with none between its bounds, comes back, and stays through a zoom", async ({ app, screen }) => {
    const text = "x^2-3";
    const graphs: GraphsPage = { ...(newPage("graphs") as GraphsPage), editing: null, functions: [{ n: 1, text, row: astToRow(parse(text)) }], marks: [{ kind: "point", fn: 1, x: Math.sqrt(3), y: 0, title: "zero", within: [0, 5] }] };
    await app.open(`/${shareFragment({ doc: { title: "marked", pages: [graphs], active: 0 }, settings: DEFAULT_SETTINGS, definitions: [] })}`);
    const calculator = screen.getByRole("application", "CAS calculator");
    const mark = (x: string) => screen.getByText(new RegExp(`^\\(\\s*${x},0\\s*\\)$`));
    await mark("1\\.732").waitFor();
    const edit = async (to: string) => {
      await calculator.press("Tab");
      await calculator.press("ArrowUp");
      for (let i = 0; i < 2; i++) await calculator.press("Backspace");
      for (const k of [...to, "Enter"]) await calculator.press(k);
    };

    await edit("-4");
    await mark("2").waitFor();
    await edit("+1");
    await mark("2").waitFor({ state: "hidden" });
    await edit("-1");
    await mark("1").waitFor();
    // And stays when the window changes under it.
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    for (const item of [/Window \/ Zoom/, /Quadrant 1/]) await screen.getByRole("menuitem", item).tap();
    await screen.getByText("Quadrant 1").waitFor({ state: "hidden" });

    await expect(mark("1")).toBeVisible();
  });

  test("Analyze Graph ▸ Zero on f1(x)={1,2,3}·x−2 asks which graph, and marks f1_2's", async ({ app, screen }) => {
    const text = "{1,2,3}*x-2";
    const graphs: GraphsPage = { ...(newPage("graphs") as GraphsPage), editing: null, functions: [{ n: 1, text, row: astToRow(parse(text)) }] };
    await app.open(`/${shareFragment({ doc: { title: "family", pages: [graphs], active: 0 }, settings: DEFAULT_SETTINGS, definitions: [] })}`);
    const calculator = screen.getByRole("application", "CAS calculator");
    // A graph for each number of the list, each with its own name.
    for (const name of ["f1_1", "f1_2", "f1_3"]) await screen.getByText(name).waitFor();
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    for (const item of [/Analyze Graph/, /Zero/]) await screen.getByRole("menuitem", item).tap();
    for (const k of ["ArrowDown", "Enter", "Enter"]) await calculator.press(k);
    for (let i = 0; i < 35; i++) await calculator.press("ArrowRight");

    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("zero, f1_2: (1, 0)");
  });

  test("f1(x)=a·x−2 draws a graph for each number of the list a, and follows the list as it changes", async ({ app, screen }) => {
    const text = "a*x-2";
    const graphs: GraphsPage = { ...(newPage("graphs") as GraphsPage), editing: null, functions: [{ n: 1, text, row: astToRow(parse(text)) }] };
    const pages = [newPage("calculator"), graphs];
    await app.open(`/${shareFragment({ doc: { title: "list", pages, active: 1 }, settings: DEFAULT_SETTINGS, definitions: ["a:=[1,2,3]"] })}`);
    const calculator = screen.getByRole("application", "CAS calculator");
    await screen.getByText("f1_3").waitFor();
    // Two graphs for a list of two.
    await calculator.press("Control+ArrowLeft");
    for (const k of "a:={2,4}") await calculator.press(k);
    await calculator.press("Enter");
    await screen.getByText("a:={2,4}. Result: {2,4}").waitFor();
    await calculator.press("Control+ArrowRight");
    await screen.getByText("f1_3").waitFor({ state: "hidden" });
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    for (const item of [/Analyze Graph/, /Zero/]) await screen.getByRole("menuitem", item).tap();
    for (const k of ["ArrowDown", "Enter", "Enter"]) await calculator.press(k);
    for (let i = 0; i < 35; i++) await calculator.press("ArrowRight");

    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("zero, f1_2: (0.5, 0)");
  });

  test("the Assistant's analyze_graph marks dy/dx on the graph of a family it names", async ({ app, screen, browser }) => {
    const text = "{1,2,3}*x-2";
    const graphs: GraphsPage = { ...(newPage("graphs") as GraphsPage), editing: null, functions: [{ n: 1, text, row: astToRow(parse(text)) }] };
    await app.open(`/${shareFragment({ doc: { title: "family", pages: [graphs], active: 0 }, settings: DEFAULT_SETTINGS, definitions: [] })}`);
    await screen.getByText("f1_2").waitFor();
    await installAssistant(browser, screen);

    const said = await browser.evaluate(async () => JSON.stringify(await (window as unknown as { tools: Tools }).tools.analyze_graph!.execute({ type: "dydx", fn: 1, member: 2, x: 3 })));

    expect(said).toContain("f1_2(x)");
    await expect(screen.getByRole("status")).toHaveText("dy/dx of f1_2 at x 3: 2");
  });

  test("draws a graph only on the domain given after |", async ({ app, screen }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    for (const k of ["x", "^", "2", "ArrowRight", "-", "4", "|", "x", ">", "-", "1", "Enter"]) await calculator.press(k);
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Trace$/).tap();
    await screen.getByRole("menuitem", /Graph Trace$/).tap();
    await expect(screen.getByRole("status")).toHaveText("f1, x 0, y-intercept");

    // x²−4 has a zero at −2, but not on x>−1.
    for (let i = 0; i < 10; i++) await calculator.press("ArrowLeft");

    await expect(screen.getByRole("status")).toHaveText("f1, x -2");
  });

  test("a problem inserted after reopening a document starts without the old problem's variables", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    for (const k of "a:=5") await calculator.press(k);
    await calculator.press("Enter");
    await screen.getByRole("group", "Keypad").getByRole("button", "home").tap();
    await calculator.press("2");
    await screen.getByRole("listbox", "My Documents").getByRole("option", /^Unsaved Document/).waitFor();
    await calculator.press("Enter");
    await calculator.press("Control+Shift+K");
    await screen.getByRole("dialog", "Command palette").getByRole("combobox", "Search commands").fill("Insert Problem");
    await screen.getByRole("dialog", "Command palette").getByRole("option", /Problem/).first().tap();
    await screen.getByRole("button", "Page 2.1").waitFor();

    await calculator.press("a");
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("a. Result: a");
  });

  test("a problem inserted between two takes the next number and the later one moves up with its variables", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    const palette = screen.getByRole("dialog", "Command palette");
    const insertProblem = async () => {
      await calculator.press("Control+Shift+K");
      await palette.getByRole("combobox", "Search commands").fill("Insert Problem");
      await palette.getByRole("option", /Problem/).first().tap();
    };
    await insertProblem();
    await screen.getByRole("button", "Page 2.1").waitFor();
    for (const k of "b:=7") await calculator.press(k);
    await calculator.press("Enter");
    await calculator.press("Control+ArrowLeft");
    await insertProblem();
    await screen.getByRole("button", "Page 3.1").waitFor();
    await calculator.press("Control+ArrowRight");

    await calculator.press("b");
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("b. Result: 7");
    await expect(screen.getByRole("button", /^Page \d\.1$/)).toHaveCount(3);
  });

  test("Analyze Conics ▸ Radius goes where it's clicked, one undo takes it off, and Asymptotes says a circle has none", async ({ app, screen, browser }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    const menu = screen.getByRole("group", "Keypad").getByRole("button", "menu");
    await menu.tap();
    for (const k of "32x^2") await calculator.press(k);
    await calculator.press("ArrowRight");
    for (const k of "+y^2") await calculator.press(k);
    await calculator.press("ArrowRight");
    for (const k of "=49") await calculator.press(k);
    await calculator.press("Enter");
    const box = (await screen.getByRole("img", /^Graph of/).boundingBox())!;
    await menu.tap();
    for (const item of [/Analyze Graph/, /Analyze Conics/, /Radius/]) await screen.getByRole("menuitem", item).tap();
    await screen.getByRole("status").filter({ hasText: "radius of rel1: 7. Click where it goes" }).waitFor();
    // On the graph, and then the keypad's 7 key.
    const sevens = screen.getByText("7", { exact: true });

    await browser.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.7);
    await browser.mouse.down();
    await browser.mouse.up();
    await browser.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2);

    const at = (await sevens.first().boundingBox())!;
    expect([(at.x - box.x) / box.width, (at.y - box.y) / box.height].map((v) => Math.round(v * 10) / 10)).toEqual([0.6, 0.7]);
    await calculator.press("Control+z");
    await expect(sevens).toHaveCount(1);
    // One that a circle hasn't got: said, with no error to put away.
    await menu.tap();
    for (const item of [/Analyze Graph/, /Analyze Conics/, /Asymptotes/]) await screen.getByRole("menuitem", item).tap();
    await expect(screen.getByText("No asymptotes to mark on a circle").first()).toBeVisible();
    await expect(screen.getByRole("alertdialog")).toHaveCount(0);
  });

  test("everything about a tilted hyperbola: labels with no room are left out, and one shows while the pointer is on its point", async ({ app, screen, browser }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    const menu = screen.getByRole("group", "Keypad").getByRole("button", "menu");
    await menu.tap();
    for (const k of "32x^2") await calculator.press(k);
    await calculator.press("ArrowRight");
    for (const k of "-x*y-3y^2") await calculator.press(k);
    await calculator.press("ArrowRight");
    for (const k of "=9") await calculator.press(k);
    await calculator.press("Enter");
    for (const [item, said] of [[/Vertices/, "vertex, rel1"], [/Foci/, "focus, rel1"], [/Axes of Symmetry/, "axis of symmetry"], [/Directrix/, "directrix"], [/Asymptotes/, "asymptote"], [/Latus Rectum/, "latus rectum"]] as const) {
      await menu.tap();
      for (const m of [/Analyze Graph/, /Analyze Conics/, item]) await screen.getByRole("menuitem", m).tap();
      await screen.getByRole("status").filter({ hasText: said }).waitFor();
    }
    // The marks' labels: which are seen, and how many pairs of those cover each other by more than their edges.
    const labels = () => {
      const all = [...document.querySelectorAll('[role="application"] .w-max.whitespace-nowrap')].filter((e) => /[√(=]/.test(e.textContent ?? ""));
      const seen = all.filter((e) => getComputedStyle(e).visibility !== "hidden").map((e) => e.getBoundingClientRect());
      const over = (a: DOMRect, b: DOMRect) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      const pairs = seen.flatMap((a, i) => seen.slice(i + 1).filter((b) => over(a, b) > 0.06 * Math.min(a.width * a.height, b.width * b.height)));
      return { all: all.length, seen: seen.length, pairs: pairs.length };
    };
    const box = (await screen.getByRole("img", /^Graph of/).boundingBox())!;
    const before = await browser.evaluate(labels);

    // The right vertex, about (2.89, −0.35): marked first, so left out first.
    await browser.mouse.move(box.x + box.width * ((10 + 2.89) / 20), box.y + box.height * ((20 / 3 + 0.35) / (40 / 3)));

    expect(before.pairs).toBe(0);
    expect(before.seen).toBeLessThan(before.all);
    await expect.poll(async () => (await browser.evaluate(labels)).seen).toBe(before.seen + 1);
  });

  test("a directrix whose exact equation is wider than the page is written small enough to read whole", async ({ app, screen, browser }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    const menu = screen.getByRole("group", "Keypad").getByRole("button", "menu");
    await menu.tap();
    for (const k of "327x^2") await calculator.press(k);
    await calculator.press("ArrowRight");
    for (const k of "-3x*y-5y^2") await calculator.press(k);
    await calculator.press("ArrowRight");
    for (const k of "+13x+11y=23") await calculator.press(k);
    await calculator.press("Enter");
    await menu.tap();
    for (const m of [/Analyze Graph/, /Analyze Conics/, /Directrix/]) await screen.getByRole("menuitem", m).tap();
    await screen.getByRole("status").filter({ hasText: "directrix" }).waitFor();

    /** How far each equation runs past the graph's sides, in px. */
    const past = () => {
      const graph = document.querySelector('[role="img"][aria-label^="Graph of"]')!.getBoundingClientRect();
      const equations = [...document.querySelectorAll('[role="application"] .w-max.whitespace-nowrap')].filter((e) => /^y=/.test(e.textContent ?? "")).map((e) => e.getBoundingClientRect());
      return equations.map((e) => Math.round(Math.max(0, graph.left - e.left, e.right - graph.right)));
    };

    await expect.poll(() => browser.evaluate(past)).toEqual([0, 0]);
  });

  test("a Geometry page's top bar shows its own angle, degrees, in a radian document", async ({ app, screen }) => {
    await app.open("/");

    await screen.getByRole("button", "New Geometry document").tap();

    await screen.getByRole("status").filter({ hasText: "Geometry" }).waitFor();
    // Geometry Angle is Degree on a new page, whatever the document's angle (checked on a real CX II CAS).
    await expect(screen.getByRole("button", "Degrees")).toBeVisible();
  });

  test("an = typed first in a column's formula row is the one already there", async ({ app, screen }) => {
    await app.open("/");
    await screen.getByRole("button", "New Lists & Spreadsheet document").tap();
    await screen.getByRole("status").filter({ hasText: "Lists & Spreadsheet" }).waitFor();
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.press("ArrowUp");
    for (const k of "=5") await calculator.press(k);
    await calculator.press("Enter");

    await calculator.press("ArrowUp");

    await expect(screen.getByLabel("Cell A")).toContainText(/=\s*5/);
    await expect(screen.getByLabel("Cell A")).not.toContainText(/=\s*=/);
  });
});
