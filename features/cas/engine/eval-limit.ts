// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Limits and series the way the handheld takes them, where Giac's own differ
 * (each checked on a real CX II CAS):
 *
 * - In Degree and Gradian mode: Giac's limit and series work only in
 *   radians, and refuse otherwise. The entry is worked out in radians with
 *   every angle turned into radians first (sin(x) is sin(x·π/180), sin⁻¹(x)
 *   is sin⁻¹(x)·180/π), so the answer is the same function's: in Degree mode
 *   limit(sin(x)/x,x,0) is π/180, and taylor(sin(x),x,3) is π·x/180−….
 * - A two-sided limit takes both sides as complex numbers do: one where a
 *   side's values stay complex is undef (limit(ln(x),x,0), where Giac says
 *   −∞), and one Giac can't take because a side goes through a negative base,
 *   (1+1/x)^x at 0, is the other side's limit if the values close in on it
 *   (1; x^(1/x) at 0 is undef).
 */
import { mapAst, parse, sym, type Ast } from "../math/ast";
import { print } from "../math/print";
import type { EvalResult, Giac, Settings } from "./evaluate";
import { toGiac } from "./translate";

type Run = (text: string, settings?: Partial<Settings>) => Promise<EvalResult>;

/** Giac's commands that refuse any angle unit but radians. */
const RADIANS_ONLY = new Set(["limit", "lim", "taylor", "series"]);
const TRIG = new Set(["sin", "cos", "tan", "csc", "sec", "cot"]);
const INVERSE = new Set(["sin⁻¹", "cos⁻¹", "tan⁻¹", "csc⁻¹", "sec⁻¹", "cot⁻¹"]);

const bin = (a: Ast, b: Ast): Ast => ({ k: "bin", op: "*", a, b });

/** An entry with a limit or a series, in Degree or Gradian mode, worked out in radians. */
export async function inRadians(input: Ast, giac: Giac, settings: Settings, run: Run): Promise<EvalResult | null> {
  if (settings.angle === "rad") return null;
  let found = false;
  mapAst(input, (x) => {
    if (x.k === "call" && RADIANS_ONLY.has(x.f)) found = true;
    return x;
  });
  if (!found) return null;
  const toRadians = parse(settings.angle === "deg" ? "π/180" : "π/200");
  const fromRadians = parse(settings.angle === "deg" ? "180/π" : "200/π");
  const rewritten = mapAst(input, (x) => {
    if (x.k === "call" && TRIG.has(x.f) && x.args.length === 1) return { ...x, args: [bin(x.args[0]!, toRadians)] };
    if (x.k === "call" && INVERSE.has(x.f) && x.args.length === 1) return bin(x, fromRadians);
    if (x.k === "bin" && x.op === "∠") return { ...x, b: bin(x.b, toRadians) };
    return x;
  });
  await giac("angle_radian:=1");
  try {
    return { ...(await run(print(rewritten), { angle: "rad" })), input };
  } finally {
    await giac(`angle_radian:=${settings.angle === "deg" ? 0 : 2}`);
  }
}

/** f's value at x = a+h as [real, imaginary], or null where there's none (an overflow, a pole). */
async function valueNear(giac: Giac, f: string, x: string, a: string, h: string): Promise<[number, number] | null> {
  const v = `evalf(subst(${f},${x},(${a})+(${h})))`;
  const out = (await giac(`[re(${v}),im(${v})]`)).trim();
  const m = /^\[([^,\]]+),([^,\]]+)\]$/.exec(out);
  if (!m) return null;
  const [re, im] = [Number(m[1]), Number(m[2])];
  return Number.isFinite(re) && Number.isFinite(im) ? [re, im] : null;
}

/** A side whose values stay complex as it closes in (ln(x) from the left: −23+π·i, then −25+π·i). */
const staysComplex = (far: [number, number] | null, near: [number, number] | null): boolean =>
  !!far && !!near && Math.abs(near[1]) > 1e-6 * (1 + Math.abs(near[0])) && Math.abs(near[1]) > Math.abs(far[1]) / 2;

const UNDEF = (input: Ast): EvalResult => ({ ok: true, input, output: sym("undef"), outputText: "undef" });

/** A two-sided limit at a point, checked side by side as the handheld takes it; null leaves it to Giac. */
export async function limitSides(input: Ast, giac: Giac, settings: Settings, run: Run): Promise<EvalResult | null> {
  if (input.k !== "call" || (input.f !== "limit" && input.f !== "lim") || input.args.length !== 3) return null;
  const [fa, xa, aa] = input.args as [Ast, Ast, Ast];
  if (xa.k !== "sym" || print(aa).includes("∞")) return null;
  let f: string, x: string, a: string;
  try {
    const ctx = { angle: settings.angle, mode: settings.mode };
    [f, x, a] = [toGiac(fa, ctx), toGiac(xa, ctx), toGiac(aa, ctx)];
  } catch {
    return null;
  }
  const near = async (h: string) => valueNear(giac, f, x, a, h).catch(() => null);
  const [l1, l2, r1, r2] = [await near("-1e-8"), await near("-1e-11"), await near("1e-8"), await near("1e-11")];
  const [left, right] = [staysComplex(l1, l2), staysComplex(r1, r2)];
  if (left !== right) return UNDEF(input);
  const twoSided = (await giac(`limit(${f},${x},${a})`)).trim();
  if (!/error/i.test(twoSided)) return null;
  // Giac can't take it from the left: the right's limit, if the left's values close in on it.
  const r = await run(print({ ...input, args: [fa, xa, aa, { k: "num", v: "1" }] }));
  if (!r.ok) return null;
  const want = Number((await giac(`evalf(${toGiac(r.output, { angle: settings.angle })})`)).trim());
  if (!Number.isFinite(want) || !l2) return UNDEF(input);
  const close = Math.abs(l2[0] - want) < 1e-3 * (1 + Math.abs(want)) && Math.abs(l2[1]) < 1e-3 * (1 + Math.abs(want));
  return close ? { ...r, input } : UNDEF(input);
}
