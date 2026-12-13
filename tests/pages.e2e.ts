// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from "node:fs";
import { test, describe } from "@e2e-dev/web";
import { expect } from "e2e";
import { openCalculator, openGraphs } from "./helpers";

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
