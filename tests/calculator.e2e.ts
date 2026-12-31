// SPDX-License-Identifier: GPL-3.0-or-later
import { test, describe } from "@e2e-dev/web";
import { expect } from "e2e";
import { keyWithAnswer, openCalculator, slowEngine } from "./helpers";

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

  // The handheld keeps a definition as typed, though the engine has put the 2 in already.
  test("Recall Definition brings back q(x):=x*k|k=2 with its condition", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.pressSequentially("Define q(x)=x*k|k=2");
    await calculator.press("Enter");

    for (const k of ["Control+m", "1", "2", "Enter", "Enter"]) await calculator.press(k);

    await expect(screen.getByRole("status")).toHaveText("Define q(x)=x*k|k=2. Result: Done");
    await expect(calculator).toContainText(/k\s*=\s*2[\s\S]*k\s*=\s*2/);
  });

  // The handheld keeps the condition, whatever x is given after.
  test("answers x+y|w with 3 after w:=x=1 and y=2, though x is then given 5", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    for (const line of ["w:=x=1 and y=2", "x:=5", "x+y|w"]) {
      await calculator.pressSequentially(line);
      await calculator.press("Enter");
    }

    await expect(screen.getByRole("status")).toHaveText("x+y|w. Result: 3");
  });

  // A function may Disp on the handheld, and what it shows is above the answer.
  test("shows what a function Disps above its answer", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.pressSequentially('Define f(x)=Func:Disp "in",x:Return x+1:EndFunc');
    await calculator.press("Enter");
    await screen.getByRole("status").filter({ hasText: "Done" }).waitFor();
    await calculator.pressSequentially("f(3)+1");
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toContainText("Result: 5");
    await expect(calculator).toContainText(/in\s*3/);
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

  test("refuses x|l[1], a list's item for the condition", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.pressSequentially("l:={x=1,2}");
    await calculator.press("Enter");
    await screen.getByRole("status").filter({ hasText: "Result: {x=1,2}" }).waitFor();

    await calculator.pressSequentially("x|l[1]");
    await calculator.press("Enter");

    await expect(screen.getByRole("alertdialog", "Error")).toContainText("Store it in a variable first");
  });

  test("refuses dim(65), a number where dim takes text, a list or a matrix", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    await calculator.pressSequentially("dim(65)");
    await calculator.press("Enter");

    await expect(screen.getByRole("alertdialog", "Error")).toContainText("Expected text, a list or a matrix");
  });

  test("lists domain( in the Catalog", async ({ app, screen }) => {
    await openCalculator(app, screen);

    await screen.getByRole("group", "Keypad").getByRole("button", /^Catalog/).tap();

    await expect(screen.getByRole("dialog", "Catalog").getByRole("option", "domain(")).toBeVisible();
  });

  test("works 5 nand 3 out bit by bit, nand picked from the Catalog", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    await calculator.press("5");
    await screen.getByRole("group", "Keypad").getByRole("button", /^Catalog/).tap();
    const nand = screen.getByRole("dialog", "Catalog").getByRole("option", "nand");
    await nand.tap();
    await calculator.press("Enter");
    await calculator.press("3");
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("5 nand 3. Result: -2");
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
  test("reads [1,2;3,4] as a matrix with a row after the semicolon", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    for (const k of "[1,2;3,4]") await calculator.press(k);
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("[1,2;3,4]. Result: [[1,2][3,4]]");
  });

  test("refuses rows of different lengths, [1,2;3], as a Syntax error", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    for (const k of "[1,2;3]") await calculator.press(k);
    await calculator.press("Enter");

    await expect(screen.getByRole("alertdialog", "Error")).toContainText("Syntax");
  });

  test("gives every place sin(x) is least, not one of them", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    for (const k of "fMin(sin(x),x)") await calculator.press(k);
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("fMin(sin(x),x). Result: x=(4*n1-1)*π/2");
  });

  test("says there's no maximum where a wave's peaks keep growing", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    for (const k of "fMax(x*sin(x),x)") await calculator.press(k);
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toContainText("No maximum found");
  });

  test("gives every solution of a sine equation with a decimal", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    for (const k of "solve(sin(x)=0.3,x)") await calculator.press(k);
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("solve(sin(x)=0.3,x). Result: x=6.28319*n1+0.304693 or x=6.28319*n1+2.8369");
  });

  test("works gcd out for each number in a list", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    for (const k of "gcd({12,18},6)") await calculator.press(k);
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("gcd({12,18},6). Result: {6,6}");
  });

  test("answers sign(0) with ±1 and works on with it", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    for (const k of "sign(0)") await calculator.press(k);
    await calculator.press("Enter");
    await screen.getByRole("status").filter({ hasText: "Result: ±1" }).waitFor();
    for (const k of "*3") await calculator.press(k);
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toContainText("Result: ±3");
  });

  test("keeps the 2 of 2x+0.5 exact", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    for (const k of "2x+0.5") await calculator.press(k);
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("2x+0.5. Result: 2*x+0.5");
  });

  test("multiplies two matrices cell by cell with .*", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    for (const k of "[1,2].*[3,4]") await calculator.press(k);
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toContainText("Result: [3,8]");
  });

  test("writes sin(x)cos(x)'s derivative with one square, 2cos(x)²−1", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    for (const k of "derivative(sin(x)*cos(x),x)") await calculator.press(k);
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toContainText("Result: 2*(cos(x))^2-1");
  });

  // The handheld drops what's typed while it works; here it waits its turn. Either way no two lines run together.
  test("finds a density's median, then gives ∞ for an integral past a pole", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    const status = screen.getByRole("status");

    // The first used to lose the engine, and the second was undef.
    for (const k of "solve(integral(piecewise(x/8,0<x and x<4,0),x,0,m)=0.5,m)") await calculator.press(k);
    await calculator.press("Enter");
    await expect(status).toContainText("Result: m=2.82843");
    for (const k of "integral(1/(x-2.5)/(x-2.5),x,1,3)") await calculator.press(k);
    await calculator.press("Enter");

    await expect(status).toContainText("Result: ∞");
  });

  test("takes a second entry typed while the first is being worked out as an entry of its own", async ({ app, screen, browser }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await browser.evaluate(slowEngine, 60);

    await calculator.pressSequentially("x:=5");
    await calculator.press("Enter");
    await calculator.pressSequentially("x+100");
    await calculator.press("Enter");
    await calculator.pressSequentially("x*3");
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("x*3. Result: 15");
    await expect(calculator).toContainText(/\+\s*100[\s\S]*105/);
  });

  // The answer is worked out, but React hasn't drawn it: a key then went on the end of the line just entered.
  test("takes a key pressed as the answer arrives as the start of the next entry", async ({ app, screen, browser }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await browser.evaluate(keyWithAnswer, "7");
    const enter = async (n: number) => {
      await calculator.pressSequentially(`x:=${n}`);
      await calculator.press("Enter");
      await expect(screen.getByRole("status")).toHaveText(`x:=${n}. Result: ${n}`);
    };
    // Once the engine is up: how many answers it gives for such a line, then the key with the last of the next one's.
    await enter(4);
    await browser.evaluate(() => void ((window as { engineAnswers?: string }).engineAnswers = "count"));
    await enter(5);
    await browser.evaluate(() => void ((window as { engineAnswers?: string }).engineAnswers = "press"));
    await enter(6);
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("7. Result: 7");
  });

  test("stops a program that never ends at Esc, and answers the next entry", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    for (const line of ["n:=1", "Define q()=Prgm:While n>0:n:=n+1:EndWhile:EndPrgm"]) {
      await calculator.pressSequentially(line);
      await calculator.press("Enter");
    }
    await calculator.pressSequentially("q()");
    await calculator.press("Enter");
    await expect(screen.getByRole("status")).toHaveText("Working. Esc stops it.");

    await calculator.press("Escape");
    await expect(screen.getByRole("status")).toHaveText("Error: Break");
    for (const k of ["Enter", "Control+a", "Backspace", "2", "+", "2", "Enter"]) await calculator.press(k);

    await expect(screen.getByRole("status")).toHaveText("2+2. Result: 4");
  });

  test("keeps what the Finance Solver worked out in tvm.fv and the rest, listed by var and there when it's opened again", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    const solver = screen.getByRole("dialog", "Finance Solver");

    // Menu 8 1: N 10, I 5, PV −1000, Pmt 0, and Enter on FV.
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    for (const k of ["8", "1"]) await calculator.press(k);
    for (const k of ["1", "0", "Tab", "5", "Tab", "-", "1", "0", "0", "0", "Tab", "0", "Tab", "Enter"]) await calculator.press(k);
    await expect(solver).toContainText("1628.8946267774");
    await calculator.press("Escape");
    await screen.getByRole("group", "Keypad").getByRole("button", /^var/).tap();
    await expect(screen.getByRole("menuitem")).toHaveCount(8);
    await screen.getByRole("menuitem", /tvm\.fv/).tap();
    await calculator.press("Enter");
    await expect(screen.getByRole("status")).toHaveText("tvm.fv. Result: 1628.89");

    // Stored by hand, tvm.n is what the form opens with.
    for (const k of [..."tvm.n:=20", "Enter"]) await calculator.press(k);
    await expect(screen.getByRole("status")).toHaveText("tvm.n:=20. Result: 20");
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    for (const k of ["8", "1"]) await calculator.press(k);
    await expect(solver).toContainText("N: 20");
    await expect(solver).toContainText("FV: 1628.89");
  });

  test("var lists each stat. variable a regression left, and types the one picked", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    const status = screen.getByRole("status");
    await calculator.pressSequentially("LinRegBx {1,2,3},{2,4,5}");
    await calculator.press("Enter");
    await status.filter({ hasText: "LinRegBx" }).waitFor();
    await screen.getByRole("group", "Keypad").getByRole("button", /^var/).tap();
    await screen.getByRole("menuitem", "stat.resid, list").waitFor();

    // Up from the first goes round to the last: yreg, xreg, values, stat, results, resid, then the equation.
    for (let i = 0; i < 7; i++) await calculator.press("ArrowUp");
    await status.filter({ hasText: "stat.regeqn, function. 6 of 12" }).waitFor();
    await calculator.press("Enter");
    await calculator.pressSequentially("2");
    await calculator.press("Enter");

    await expect(status).toHaveText("stat.regeqn(2). Result: 3.66667");
  });
});
