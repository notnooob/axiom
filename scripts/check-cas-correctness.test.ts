// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The correctness check still runs. It loads the calculator's own modules outside the app and calls
 * them by hand, so an import it can't follow, or a function that answers in a new shape, would
 * otherwise go unseen until someone next needed it.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

it("check-cas-correctness.mjs loads the engine and checks one input of a few kinds", { timeout: 120_000 }, () => {
  // One kind for each module it calls: the engine, Analyze Graph, the plot samples, the Finance Solver.
  const run = spawnSync(process.execPath, [at("./check-cas-correctness.mjs"), "--n", "1", "--only", "solve,analyze,graph-samples,finance"], { encoding: "utf8" });
  // Without Giac (npm test needs none) it stops once the modules are loaded, and says why.
  const said = existsSync(at("../public/cas/giac/1.9.0/giacwasm.js")) ? /^all +4\/4$/m : /^Giac isn't downloaded yet/m;
  expect(run.stdout, run.stderr).toMatch(said);
});
