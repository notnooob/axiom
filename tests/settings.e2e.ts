// SPDX-License-Identifier: GPL-3.0-or-later
import { test, describe } from "@e2e-dev/web";
import { expect } from "e2e";
import { openCalculator, openGraphs } from "./helpers";

// Document Settings reach the engine: Display Digits is the number format the
// answer is written to, not a display-only preference.
describe("settings", () => {
  test("shows 1/3 to twelve digits after Display Digits is Float12", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.press("Control+k");
    await screen.getByRole("menuitem", /^7 Settings & Status/).tap();
    await screen.getByRole("menuitem", /^2 Document Settings/).tap();
    const settings = screen.getByRole("dialog", "Document Settings");
    await settings.getByRole("button", "Float 6").tap();
    await screen.getByRole("listbox", "Display Digits").getByRole("option", "Float 12").tap();
    await settings.getByRole("button", "OK").tap();

    await calculator.press("1");
    await calculator.press("/");
    await calculator.press("3");
    await calculator.press("Control+Enter");

    await expect(screen.getByRole("status")).toHaveText("1/3. Result: 0.333333333333");
  });

  test("shows 1/3 to two places after Display Digits is Fix 2", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.press("Control+k");
    await screen.getByRole("menuitem", /^7 Settings & Status/).tap();
    await screen.getByRole("menuitem", /^2 Document Settings/).tap();
    const settings = screen.getByRole("dialog", "Document Settings");
    await settings.getByRole("button", "Float 6").tap();
    await screen.getByRole("listbox", "Display Digits").getByRole("option", "Fix 2").tap();
    await settings.getByRole("button", "OK").tap();

    await calculator.press("1");
    await calculator.press("/");
    await calculator.press("3");
    await calculator.press("Control+Enter");

    await expect(screen.getByRole("status")).toHaveText("1/3. Result: 0.33");
  });

  test("works sin(100) out as 1 after Angle is Gradian", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.press("Control+k");
    await screen.getByRole("menuitem", /^7 Settings & Status/).tap();
    await screen.getByRole("menuitem", /^2 Document Settings/).tap();
    const settings = screen.getByRole("dialog", "Document Settings");
    await settings.getByRole("button", "Radian").tap();
    await screen.getByRole("listbox", "Angle").getByRole("option", "Gradian").tap();
    await settings.getByRole("button", "OK").tap();

    for (const k of ["s", "i", "n", "(", "1", "0", "0", ")"]) await calculator.press(k);
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("sin(100). Result: 1");
  });

  // Giac works limits in radians only; in Degree mode the handheld's sin(x)/x → π/180.
  test("works limit(sin(x)/x,x,0) out as π/180 after Angle is Degree", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.press("Control+k");
    await screen.getByRole("menuitem", /^7 Settings & Status/).tap();
    await screen.getByRole("menuitem", /^2 Document Settings/).tap();
    const settings = screen.getByRole("dialog", "Document Settings");
    await settings.getByRole("button", "Radian").tap();
    await screen.getByRole("listbox", "Angle").getByRole("option", "Degree").tap();
    await settings.getByRole("button", "OK").tap();

    for (const k of "limit(sin(x)/x,x,0)") await calculator.press(k);
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("limit(sin(x)/x,x,0). Result: π/180");
  });

  // The handheld works a function's derivative out as it's called, not as it's defined.
  test("works g(60) of g(x)=derivative(sin(x),x) out in degrees after Angle is Degree", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.pressSequentially("Define g(x)=derivative(sin(x),x)");
    await calculator.press("Enter");
    await calculator.press("Control+k");
    await screen.getByRole("menuitem", /^7 Settings & Status/).tap();
    await screen.getByRole("menuitem", /^2 Document Settings/).tap();
    const settings = screen.getByRole("dialog", "Document Settings");
    await settings.getByRole("button", "Radian").tap();
    await screen.getByRole("listbox", "Angle").getByRole("option", "Degree").tap();
    await settings.getByRole("button", "OK").tap();

    await calculator.pressSequentially("g(60)");
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("g(60). Result: π/360");
  });

  test("works u1(60) of a sequence u1(n)=derivative(sin(n),n) out in degrees after Angle is Degree", async ({ app, screen }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Graph Entry\/Edit$/).tap();
    await screen.getByRole("menuitem", "7 Sequence").tap();
    await screen.getByRole("menuitem", "1 Sequence").tap();
    await calculator.pressSequentially("derivative(sin(n),n)");
    await calculator.press("Enter");
    await screen.getByRole("status").filter({ hasText: "Plotted u1(n)" }).waitFor();
    await calculator.press("Control+i");
    await screen.getByRole("menuitem", "1 Add Calculator").tap();
    await screen.getByRole("status").filter({ hasText: "Page 1.2, Calculator" }).waitFor();
    await calculator.press("Control+k");
    await screen.getByRole("menuitem", /^7 Settings & Status/).tap();
    await screen.getByRole("menuitem", /^2 Document Settings/).tap();
    const settings = screen.getByRole("dialog", "Document Settings");
    await settings.getByRole("button", "Radian").tap();
    await screen.getByRole("listbox", "Angle").getByRole("option", "Degree").tap();
    await settings.getByRole("button", "OK").tap();

    await calculator.pressSequentially("u1(60)");
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("u1(60). Result: π/360");
  });

  test("shows 1_m in feet after Unit System is Eng/US", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.press("Control+k");
    await screen.getByRole("menuitem", /^7 Settings & Status/).tap();
    await screen.getByRole("menuitem", /^2 Document Settings/).tap();
    const settings = screen.getByRole("dialog", "Document Settings");
    await settings.getByRole("button", "SI").tap();
    await screen.getByRole("listbox", "Unit System").getByRole("option", "Eng/US").tap();
    await settings.getByRole("button", "OK").tap();

    for (const k of ["1", "_", "m", "Enter"]) await calculator.press(k);

    await expect(screen.getByRole("status")).toHaveText("1_m. Result: 3.28084*_ft");
  });

  // Exact mode works a decimal stored before it was switched on as a fraction too, as the handheld does.
  test("solves with a function's stored 4.5 as 9/2 after Calculation Mode is Exact", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.pressSequentially("Define f(x)=a*(x-25)^2");
    await calculator.press("ArrowRight");
    await calculator.pressSequentially("+4.5");
    await calculator.press("Enter");
    await calculator.press("Control+k");
    await screen.getByRole("menuitem", /^7 Settings & Status/).tap();
    await screen.getByRole("menuitem", /^2 Document Settings/).tap();
    const settings = screen.getByRole("dialog", "Document Settings");
    await settings.getByRole("button", "Auto").tap();
    await screen.getByRole("listbox", "Calculation Mode").getByRole("option", "Exact").tap();
    await settings.getByRole("button", "OK").tap();

    await calculator.pressSequentially("solve(f(50)=0,a)");
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("solve(f(50)=0,a). Result: a=-9/1250");
  });

  test("writes normCdf(0,1) as a fraction after Calculation Mode is Exact", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.press("Control+k");
    await screen.getByRole("menuitem", /^7 Settings & Status/).tap();
    await screen.getByRole("menuitem", /^2 Document Settings/).tap();
    const settings = screen.getByRole("dialog", "Document Settings");
    await settings.getByRole("button", "Auto").tap();
    await screen.getByRole("listbox", "Calculation Mode").getByRole("option", "Exact").tap();
    await settings.getByRole("button", "OK").tap();

    await calculator.pressSequentially("normcdf(0,1)");
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("normcdf(0,1). Result: 17067236995603/50000000000000");
  });

  // A typed number shows in the document's mode, as the handheld shows it; the cell keeps what was typed (checked on a real CX II CAS).
  test("shows 1/2 typed in a Lists cell as 0.5 after Calculation Mode is Approximate", async ({ app, screen }) => {
    await app.open("/");
    await screen.getByRole("button", "New Lists & Spreadsheet document").tap();
    await screen.getByRole("status").filter({ hasText: "Lists & Spreadsheet" }).waitFor();
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.press("Control+k");
    await screen.getByRole("menuitem", /^7 Settings & Status/).tap();
    await screen.getByRole("menuitem", /^2 Document Settings/).tap();
    const settings = screen.getByRole("dialog", "Document Settings");
    await settings.getByRole("button", "Auto").tap();
    await screen.getByRole("listbox", "Calculation Mode").getByRole("option", "Approximate").tap();
    await settings.getByRole("button", "OK").tap();

    for (const k of ["1", "/", "2", "Enter"]) await calculator.press(k);

    await expect(calculator).toContainText(/0\s*\.\s*5/);
  });

  // The first visit on a phone asks which keypad (screen/keypad-choice.tsx); ?welcome asks on any device.
  test("keeps Classic and QWERTY after they're picked in the keypad chooser", async ({ app, screen }) => {
    await app.open("/?welcome");
    const chooser = screen.getByRole("dialog", "Choose your keypad");
    await chooser.getByRole("button", /^Classic/).tap();
    await chooser.getByRole("button", /^QWERTY/).tap();
    await screen.getByRole("button", "Settings").tap();
    const settings = screen.getByRole("dialog", "Settings");

    await expect(chooser).toBeHidden();
    await expect(settings.getByRole("radio", "Classic")).toBeChecked();
    await expect(settings.getByRole("radio", "QWERTY")).toBeChecked();
  });
});

// The first visit on a phone (screen/keypad-choice.tsx), which `?welcome` opens anywhere.
describe("the keypad asked about on a first visit", () => {
  test("each choice is one button with none inside it, and Enter takes the default letters", async ({ app, screen, browser }) => {
    await browser.setViewport({ width: 390, height: 844 });
    await app.open("/?welcome");
    const chooser = screen.getByRole("dialog", "Choose your keypad");
    await chooser.getByRole("button", /^Compact Smaller keys/).waitFor();
    const nested = await browser.evaluate(() => document.querySelectorAll("button button").length);

    await chooser.getByRole("button", /^Compact Smaller keys/).tap();
    await chooser.getByRole("button", /^ABC Default/).press("Enter");

    await expect(chooser).toHaveCount(0);
    expect(nested).toBe(0);
    expect(await browser.evaluate(() => JSON.parse(localStorage.getItem("axiom.setup")!))).toMatchObject({ keypadStyle: "Compact", keypad: "ABC" });
  });
});
