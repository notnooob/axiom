// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * ▶DMS, ▶DD, ▶Rad and ▶Grad as a real CX II CAS shows them on its screen, in
 * each angle mode. Through the engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/eval-convert
 */
import { beforeAll, describe, expect, it } from "vitest";
import { print } from "../math/print";
import { DEFAULT_SETTINGS, evaluate, type Giac, type Settings } from "./evaluate";

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
let giac: Giac;
describe.skipIf(!on)("An angle converted", () => {
  beforeAll(async () => {
    // @ts-expect-error a plain script, without types
    giac = (await (await import("../../../scripts/node-engine.ts")).nodeEngine()).giac;
  });
  const DEG: Partial<Settings> = { angle: "deg" };
  const GRAD: Partial<Settings> = { angle: "grad" };
  it.each<[string, string, Partial<Settings>?]>([
    ["1.5▶DMS", "85°56'37.2094\""],
    ["1.5▶DD", "85.9437°"],
    ["1.5▶Rad", "(1.5)ʳ"],
    ["1.5▶Grad", "(95.493)ᵍ"],
    ["1▶Rad", "1ʳ"],
    ["x▶Rad", "xʳ"],
    ["(-3)▶Rad", "-3ʳ"],
    ["√(2)▶Rad", "(√(2))ʳ"],
    ["45°▶Rad", "(π/4)ʳ"],
    ["π/4▶DMS", "45°"],
    ["π/4▶Grad", "50ᵍ"],
    ["1.5°▶DMS", "1°30'"],
    ["tan⁻¹(2.)▶DMS", "63°26'5.81576\""],
    ["0.▶DMS", "0°"],
    ["{1.5,π/6}▶DMS", "{85°56'37.2094\",30°}"],
    ["{1.5,π/6}▶DD", "{85.9437°,30°}"],
    ["1.5▶Rad", "(0.02618)ʳ", DEG],
    ["1.5▶Grad", "(1.66667)ᵍ", DEG],
    ["(1/3)▶DMS", "0°20'", DEG],
    ["1.5▶DMS", "1°21'", GRAD],
    ["1.5▶DD", "1.35°", GRAD],
    ["1.5▶Rad", "(0.023562)ʳ", GRAD],
    ["(1/3)▶DMS", "0°18'", GRAD],
  ])("%s is %s %o", async (entry, want, set = {}) => {
    const r = await evaluate(entry, giac, { settings: { ...DEFAULT_SETTINGS, ...set } });
    expect(r.ok ? print(r.output) : r.error).toBe(want);
  });
});
