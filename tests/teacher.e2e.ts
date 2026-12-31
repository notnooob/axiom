// SPDX-License-Identifier: GPL-3.0-or-later
import { test, describe } from "@e2e-dev/web";
import { expect } from "e2e";
import { encodeReport, fingerprint, type Item, type Quiz } from "../features/cas/addons/teacher/quiz";

const quiz: Quiz = {
  title: "Roots",
  items: [
    { id: 1, kind: "answer", q: "Solve (x-2)(x-3)=0.", a: "2,3" },
    { id: 2, kind: "answer", q: "Expand 2(x+1).", a: "2x+2" },
  ],
};
/** A student's code whose first answer, evaluated, would store 5 in x. */
const code = encodeReport({
  fp: fingerprint(quiz),
  name: "Sam",
  answers: [
    { id: 1, v: "x:=5,3" },
    { id: 2, v: "2(x+1)" },
  ],
});

describe("Teacher Kit", () => {
  // The document is in Radian, as a new one is: sin(30) there is −0.988, not the 1/2 the question means.
  test("a question set to degrees is marked in degrees whatever the document's Angle Mode", async ({ app, screen, browser }) => {
    const asked: Item = { id: 1, kind: "answer", q: "Find the exact value of sin(30).", a: "1/2" };
    const given = encodeReport({ fp: fingerprint({ title: "Trig", items: [{ ...asked, unit: "deg" }] }), name: "Sam", answers: [{ id: 1, v: "sin(30)" }] });
    await app.open("/");
    await browser.evaluate((q: Quiz) => {
      localStorage.setItem("axiom.addons", JSON.stringify(["teacher"]));
      localStorage.setItem("axiom.teacher", JSON.stringify(q));
    }, { title: "Trig", items: [asked] });
    await app.open("/");
    await screen.getByRole("button", "New Calculator document").tap();
    await screen.getByRole("button", "Teacher Kit").first().tap();
    const panel = screen.getByRole("complementary", "Teacher Kit");
    await panel.getByRole("group", "Question 1 angles").getByRole("button", "Degrees").tap();
    await panel.getByRole("tab", "Collect").tap();
    await panel.getByRole("textbox", "Student's code").fill(given);
    await panel.getByRole("button", "Add student").tap();

    await expect(panel.getByRole("button", /^Sam/)).toHaveText(/1\/1/, { timeout: 60_000 });
  });

  test("a student's answer that stores a variable is left to the teacher, and stores nothing", async ({ app, screen, browser }) => {
    await app.open("/");
    await browser.evaluate((q: Quiz) => {
      localStorage.setItem("axiom.addons", JSON.stringify(["teacher"]));
      localStorage.setItem("axiom.teacher", JSON.stringify(q));
    }, quiz);
    await app.open("/");
    await screen.getByRole("button", "New Calculator document").tap();
    const keypad = screen.getByRole("group", "Keypad");
    await keypad.getByRole("button", "2").waitFor();
    await screen.getByRole("button", "Teacher Kit").first().tap();
    const panel = screen.getByRole("complementary", "Teacher Kit");
    await panel.getByRole("tab", "Collect").tap();
    await panel.getByRole("textbox", "Student's code").fill(code);
    await panel.getByRole("button", "Add student").tap();
    const student = panel.getByRole("button", /^Sam/);
    await student.waitFor({ timeout: 60_000 });
    await panel.getByRole("button", "Close Teacher Kit").tap();
    await keypad.getByRole("button", /^X\b/i).first().tap();
    await keypad.getByRole("button", /^enter/).tap();
    await screen.getByRole("status").getByText(/^x\. Result/).waitFor({ timeout: 60_000 });
    await screen.getByRole("button", "Teacher Kit").first().tap();

    await expect(screen.getByRole("status")).toHaveText(/^x\. Result: x/);
    await expect(student).toHaveText(/1 to mark.*1\/2/);
  });
});
