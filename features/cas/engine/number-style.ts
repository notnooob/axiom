// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The Document Settings that change how a number is written rather than what
 * it is: Display Digits' Fix n, Exponential Format (Scientific, Engineering)
 * and Base (Hex, Binary). Each was checked in TI's software:
 *
 * - Fix 2: 2. is 2.00, 1234567.891 is 1234567.89, never more than 12 digits
 *   (123456789012. keeps no places, 1234567890123. is 1.23E12), and a number
 *   below 10^−2 goes to scientific form with 2 places (0.004 is 4.00E−3).
 * - Scientific: Float 6 keeps 6 digits, trailing zeros dropped (12345. is
 *   1.2345E4, 0.5 is 5.E−1); Fix 2 keeps 2 places (5.00E−1).
 * - Engineering: the exponent a multiple of 3 (12345. is 12.345E3, 0.5 is
 *   500.E−3; with Fix 2, 12.3E3: Fix n keeps n+1 digits).
 * - Hex and Binary write whole numbers (not decimals or fractions' parts) as
 *   64-bit two's complement: −5 is 0hFFFFFFFFFFFFFFFB and 2^70 is 0h0.
 */
import type { Ast } from "../math/ast";

export type NumberStyle = { fix?: number; exp?: "normal" | "sci" | "eng" };

let style: NumberStyle = {};
/**
 * The style decimals are written in, from the entry's settings: evaluate()
 * sets it for each entry and puts back what was there (the plain style the
 * graphs' tables and sliders use) when it's done. Returns what was there.
 */
export function setNumberStyle(s: NumberStyle): NumberStyle {
  const was = style;
  style = s;
  return was;
}

/**
 * A decimal in the current style, or null for plain Float n. `round(sig)`
 * gives its first `sig` digits rounded and the power of ten of the first;
 * `p0` is that power before rounding. The sign is the caller's.
 */
export function styled(round: (sig: number) => { s: string; p: number }, p0: number, digits: number): string | null {
  const { fix, exp = "normal" } = style;
  if (fix === undefined && exp === "normal") return null;
  // Scientific or engineering form: Fix n keeps n places (zeros too), Float n its digits without trailing zeros.
  const exponential = (sig: number, keepZeros: boolean, eng: boolean): string => {
    const r = round(sig);
    let mant = keepZeros ? r.s : r.s.replace(/0+$/, "") || "0";
    const e = eng ? Math.floor(r.p / 3) * 3 : r.p;
    const whole = r.p - e + 1;
    if (mant.length < whole) mant = mant.padEnd(whole, "0");
    return `${mant.slice(0, whole)}.${mant.slice(whole)}E${e}`;
  };
  if (exp !== "normal") return fix === undefined ? exponential(digits, false, exp === "eng") : exponential(fix + 1, true, exp === "eng");
  const n = fix!;
  // Too small to show in n places, or more than the screen's 12 digits: scientific form with n places.
  if (p0 < -n || p0 + 1 > 12) return exponential(n + 1, true, false);
  const places = Math.min(n, 12 - Math.max(p0 + 1, 1));
  const r = round(p0 + 1 + places);
  if (r.p < 0) return `0.${"0".repeat(-r.p - 1)}${r.s}`.padEnd(2 + places, "0").slice(0, 2 + places);
  const whole = r.s.slice(0, r.p + 1).padEnd(r.p + 1, "0");
  return `${whole}.${r.s.slice(r.p + 1).padEnd(places, "0").slice(0, places)}`;
}

const TWO64 = 1n << 64n;

/** A whole number as the handheld's 0h…/0b… literal: 64-bit two's complement. */
export function baseText(n: bigint, base: "hex" | "bin"): string {
  const u = ((n % TWO64) + TWO64) % TWO64;
  return base === "hex" ? `0h${u.toString(16).toUpperCase()}` : `0b${u.toString(2)}`;
}

/** A 0h…/0b… literal's value, read as 64-bit two's complement as the handheld reads it (0hFFFFFFFFFFFFFFFB is −5). */
export function baseValue(text: string): bigint {
  const u = BigInt(text.startsWith("0h") ? `0x${text.slice(2)}` : `0b${text.slice(2)}`) % TWO64;
  return u >= 1n << 63n ? u - TWO64 : u;
}

/**
 * The answer with each whole number written in the base: in lists, matrices,
 * sums and exponents (x^0hA), but not a fraction's parts (1/2 stays) or a
 * decimal, as the handheld writes them.
 */
export function inBase(a: Ast, base: "hex" | "bin"): Ast {
  const whole = (x: Ast): bigint | null => (x.k === "num" && /^\d+$/.test(x.v) ? BigInt(x.v) : x.k === "neg" && x.a.k === "num" && /^\d+$/.test(x.a.v) ? -BigInt(x.a.v) : null);
  const go = (x: Ast): Ast => {
    const n = whole(x);
    if (n !== null) return { k: "num", v: baseText(n, base) };
    switch (x.k) {
      case "bin":
        // A fraction of whole numbers is left as it is: 1/2, not 0h1/0h2.
        if (x.op === "/" && whole(x.a) !== null && whole(x.b) !== null) return x;
        return { ...x, a: go(x.a), b: go(x.b) };
      case "neg":
        return { ...x, a: go(x.a) };
      case "call":
        return { ...x, args: x.args.map(go) };
      case "list":
        return { ...x, items: x.items.map(go) };
      case "mat":
        return { ...x, rows: x.rows.map((r) => r.map(go)) };
      default:
        return x;
    }
  };
  return go(a);
}
