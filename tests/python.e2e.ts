// SPDX-License-Identifier: GPL-3.0-or-later
import { test, describe } from "@e2e-dev/web";
import { expect } from "e2e";

// Python and the problem's variables: ti_system's store_value and the rest (what they do checked on a real CX II CAS).
describe("python", () => {
  test("store_value and store_list make variables the Calculator has, and eval_function works a stored function out", async ({ app, screen }) => {
    await app.open("/");
    await screen.getByRole("button", "New Python document").tap();
    await screen.getByRole("button", "Turn on Python").tap();
    const program = screen.getByRole("textbox", "Python program program.py");
    await program.waitFor({ timeout: 60000 });
    const calculator = screen.getByRole("application", "CAS calculator");
    const status = screen.getByRole("status");
    await program.fill('from ti_system import *\nstore_value("pq", 3)\nstore_list("pl", [1, 2.5])\nprint(recall_value("pq") + 1, recall_list("pl"))\nprint("g is", eval_function("g", 4))\n');
    await calculator.press("Control+i");
    await screen.getByRole("menuitem", "1 Add Calculator").tap();
    await status.filter({ hasText: "Page 1.2, Calculator" }).waitFor();
    await calculator.pressSequentially("g(x):=x^2");
    await calculator.press("Enter");
    await status.filter({ hasText: "Done" }).waitFor();
    await screen.getByRole("button", "Page 1.1").tap();
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Run$/).tap();

    await screen.getByRole("menuitem", /Run \(Ctrl\+R\)/).tap();

    await expect(screen.getByText("4 [1, 2.5]")).toBeVisible({ timeout: 60000 });
    await expect(screen.getByText("g is 16")).toBeVisible();
    await screen.getByRole("button", "Page 1.2").tap();
    await status.filter({ hasText: "Page 1.2, Calculator" }).waitFor();
    await calculator.pressSequentially("pq*pl");
    await calculator.press("Enter");
    await expect(status).toHaveText(/pq\*pl\. Result: \{3,\s*7\.5\}/);
  });
});
