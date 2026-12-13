// SPDX-License-Identifier: GPL-3.0-or-later
import { test, describe } from "@e2e-dev/web";
import { expect } from "e2e";
import { openCalculator } from "./helpers";

// What only the browser can prove: a key goes through the shell, the Giac
// worker evaluates it and the screen shows what the handheld would. `npm test`
// runs no Giac, so these are the answers' own tests.
describe("calculator", () => {
  test("evaluates 2 + 2 from the keypad", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const keys = screen.getByRole("group", "Keypad");

    await keys.getByRole("button", "2").tap();
    await keys.getByRole("button", /^plus/).tap();
    await keys.getByRole("button", "2").tap();
    await keys.getByRole("button", /^enter/).tap();

    await expect(screen.getByRole("status")).toHaveText("2+2. Result: 4");
  });

  test("evaluates 7 × 6 from the computer keyboard", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    await calculator.press("7");
    await calculator.press("*");
    await calculator.press("6");
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("7*6. Result: 42");
  });

  test("keeps 1/3 exact on enter", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    await calculator.press("1");
    await calculator.press("/");
    await calculator.press("3");
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("1/3. Result: 1/3");
  });

  test("shows 1/3 as a six-digit decimal on ctrl+enter", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    await calculator.press("1");
    await calculator.press("/");
    await calculator.press("3");
    await calculator.press("Control+Enter");

    await expect(screen.getByRole("status")).toHaveText("1/3. Result: 0.333333");
  });

  test("deletes one character with del", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const keys = screen.getByRole("group", "Keypad");

    await keys.getByRole("button", "1").tap();
    await keys.getByRole("button", "2").tap();
    await keys.getByRole("button", "3").tap();
    await keys.getByRole("button", /^delete/).tap();
    await keys.getByRole("button", /^enter/).tap();

    await expect(screen.getByRole("status")).toHaveText("12. Result: 12");
  });

  test("opens the Calculator menu on the menu key", async ({ app, screen }) => {
    await openCalculator(app, screen);

    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();

    await expect(screen.getByRole("menu").getByRole("menuitem")).toHaveText([
      "1 Actions",
      "2 Number",
      "3 Algebra",
      "4 Calculus",
      "5 Probability",
      "6 Statistics",
      "7 Matrix & Vector",
      "8 Finance",
      "9 Functions & Programs",
    ]);
  });

  test("Recall Definition brings back f(x), so f(9) is still 81 after it's stored again", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    for (const k of ["Control+m", "1", "1", "f", "(", "x", "ArrowRight", "=", "x", "^", "2", "Enter"]) await calculator.press(k);
    for (const k of ["f", "(", "9", "Enter"]) await calculator.press(k);

    // menu 1 2 lists the defined names; enter picks f, and enter again stores what it put in the entry line.
    for (const k of ["Control+m", "1", "2", "Enter", "Enter"]) await calculator.press(k);
    for (const k of ["f", "(", "9", "Enter"]) await calculator.press(k);

    await expect(screen.getByRole("status")).toHaveText("f(9). Result: 81");
  });

  test("a leading minus works on the last answer, shown in place of ans", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    for (const k of ["x", "+", "1", "Enter", "-", "x", "Enter"]) await calculator.press(k);

    await expect(screen.getByRole("status")).toHaveText("x+1-x. Result: 1");
  });

  test("solves for a variable that holds a list, as its own", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    for (const line of ["{1,2}->x", "6-2x->f(x)", "solve(f(x)=-4,x)"]) {
      for (const k of line) await calculator.press(k);
      await calculator.press("Enter");
    }

    await expect(screen.getByRole("status")).toHaveText("solve(f(x)=-4,x). Result: x=5");
  });

  test("solves x/m+n=x/n+m as x=−m·n, the root put over one denominator", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    for (const k of "solve(x/m+n=x/n+m,x)") await calculator.press(k);
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("solve(x/m+n=x/n+m,x). Result: x=-m*n");
  });

  test("writes (1+3i)^0.5 as an exact root, its radicands factored", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    for (const k of ["(", "1", "+", "3", "*", "i", ")", "^", "0", ".", "5", "ArrowRight", "Enter"]) await calculator.press(k);

    await expect(screen.getByRole("status")).toHaveText("(1+3*i)^(0.5). Result: √(2*(√(10)+1))/2+√(2*(√(10)-1))/2*i");
  });

  test("works 3 and 5 out bit by bit as 1", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    for (const k of "3 and 5") await calculator.press(k);
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("3 and 5. Result: 1");
  });

  test("rounds intDiv(-7,2) toward zero to -3", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    for (const k of "intDiv(-7,2)") await calculator.press(k);
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("intDiv(-7,2). Result: -3");
  });

  test("lists domain( in the Catalog", async ({ app, screen }) => {
    await openCalculator(app, screen);

    await screen.getByRole("group", "Keypad").getByRole("button", /^Catalog/).tap();

    await expect(screen.getByRole("dialog", "Catalog").getByRole("option", "domain(")).toBeVisible();
  });

  test("converts 1_m to feet with ▶ from the Catalog's Units tab", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    for (const k of ["1", "_", "m"]) await calculator.press(k);

    await screen.getByRole("group", "Keypad").getByRole("button", /^Catalog/).tap();
    for (const k of ["3", "ArrowDown", "Enter", "_", "f", "t", "Enter"]) await calculator.press(k);

    await expect(screen.getByRole("status")).toHaveText("1_m▶_ft. Result: 3.28084*_ft");
  });

  test("fits the whole keypad on a phone's screen, letters and enter included", async ({ app, screen, browser }) => {
    await browser.setViewport({ width: 390, height: 844 });
    await openCalculator(app, screen);
    const keys = screen.getByRole("group", "Keypad");

    await keys.getByRole("button", "Up").waitFor();

    await expect(keys.getByRole("button", "z")).toBeInViewport();
    await expect(keys.getByRole("button", /^enter/)).toBeInViewport();
  });

  test("closes a bracket typed before 3+4 after the 4, so 2*(3+4) is 14", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    for (const k of "2*3+4") await calculator.press(k);

    for (const k of ["ArrowLeft", "ArrowLeft", "ArrowLeft", "(", "Enter"]) await calculator.press(k);

    await expect(screen.getByRole("status")).toHaveText("2*(3+4). Result: 14");
  });

  test("puts the keypad beside the screen on a phone on its side, enter in view", async ({ app, screen, browser }) => {
    await browser.setViewport({ width: 844, height: 390 });
    await openCalculator(app, screen);
    const keys = screen.getByRole("group", "Keypad");

    await keys.getByRole("button", "Up").waitFor();

    await expect(keys.getByRole("button", /^enter/)).toBeInViewport();
  });

  test("goes back a page with ctrl and the phone keypad's left arrow", async ({ app, screen, browser }) => {
    await browser.setViewport({ width: 390, height: 844 });
    await openCalculator(app, screen);
    const keys = screen.getByRole("group", "Keypad");
    await screen.getByRole("application", "CAS calculator").press("Control+i");
    await screen.getByRole("menuitem", /Calculator/).tap();
    await expect(screen.getByRole("status")).toHaveText("Page 1.2, Calculator");

    await keys.getByRole("button", /^ctrl/).tap();
    await keys.getByRole("button", /^Left/).tap();

    await expect(screen.getByRole("status")).toHaveText("Page 1.1, Calculator");
  });

  test("solves a system with zeros, one row per solution", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    for (const k of "zeros({x-2*y,x-2},x,y)") await calculator.press(k);
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("zeros({x-2*y,x-2},x,y). Result: [2,1]");
  });

  test("leaves a library call not yet refreshed as typed, lib\\obj", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    for (const k of "vslib\\area(3)") await calculator.press(k);
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("vslib\\area(3). Result: vslib\\area(3)");
  });

  test("defines a one-line Define LibPub function and uses it", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    for (const k of "Define LibPub sq(x)=x^2") await calculator.press(k);
    await calculator.press("Enter");
    await screen.getByRole("status").filter({ hasText: "Result: Done" }).waitFor();
    for (const k of "sq(3)") await calculator.press(k);
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("sq(3). Result: 9");
  });
  test("keeps x≠2 as it is while x has no value, ≠ picked from ctrl =", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    const keys = screen.getByRole("group", "Keypad");

    await calculator.press("x");
    await keys.getByRole("button", /^ctrl/).tap();
    await keys.getByRole("button", /^equals; ctrl: relations/).tap();
    await screen.getByRole("menuitem", "≠").tap();
    await calculator.press("2");
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("x≠2. Result: x≠2");
  });

  test("answers true for x≠2 once x holds 3", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    for (const k of "x:=3") await calculator.press(k);
    await calculator.press("Enter");
    await screen.getByRole("status").filter({ hasText: "Result: 3" }).waitFor();
    for (const k of "x≠2") await calculator.press(k);
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("x≠2. Result: true");
  });

  test("joins two strings with &", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    for (const k of '"x="&string(3)') await calculator.press(k);
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText('"x="&string(3). Result: "x=3"');
  });

  test("writes factor(x^2-1,x) from the entry line's Math Actions ▸ Try to Factor", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    for (const k of "x^2") await calculator.press(k);
    await calculator.press("ArrowRight");
    for (const k of "-1") await calculator.press(k);
    await calculator.press("Shift+F10");
    await screen.getByRole("menuitem", /Math Actions$/).tap();
    await screen.getByRole("menuitem", /Try to Factor \.\.\.$/).tap();
    await screen.getByRole("dialog", "Factor").waitFor();
    await calculator.press("Enter");
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText(/^factor\(x\^\(?2\)?-1,x\)\. Result: \(x-1\)[·*]?\(x\+1\)$/);
  });

  test("solves a history entry's equation from its Math Actions ▸ Solve", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    for (const k of "x^2") await calculator.press(k);
    await calculator.press("ArrowRight");
    for (const k of "+2x=3") await calculator.press(k);
    await calculator.press("Enter");
    await screen.getByRole("status").filter({ hasText: "Result:" }).waitFor();
    await calculator.press("ArrowUp");
    await calculator.press("Shift+F10");
    await screen.getByRole("menuitem", /Math Actions$/).tap();
    await screen.getByRole("menuitem", /Solve \.\.\.$/).tap();
    await screen.getByRole("dialog", "Solve").waitFor();
    await calculator.press("Enter");
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText(/^solve\(x\^\(?2\)?\+2[·*]?x=3,x\)\. Result: x=-3 or x=1$/);
  });
});
