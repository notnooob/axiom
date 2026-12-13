// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { engineUp } from "./check";

describe("engineUp", () => {
  // A quiz with two answers the engine marks: the second check finds it busy with the first.
  it("takes a busy engine as up, so a second check waits its turn", () => {
    expect(engineUp("ready")).toBe(true);
    expect(engineUp("busy")).toBe(true);
  });
  it("refuses while it loads or after it failed", () => {
    expect(engineUp("loading")).toBe(false);
    expect(engineUp("failed")).toBe(false);
  });
});
