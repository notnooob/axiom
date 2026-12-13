// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The angle and base conversions an entry can end in: ▶DMS, ▶DD, ▶Rad,
 * ▶Grad, ▶Base2, ▶Base10 and ▶Base16. Each is written as a real CX II CAS
 * writes it (checked there):
 *
 * - ▶DD, ▶Rad and ▶Grad take the value in the document's angle unit (a typed
 *   °, ʳ or ᵍ says otherwise) and give it in theirs, with the unit's mark:
 *   1▶DD in Radian mode is (180/π)°, 150°▶Rad is (5·π/6)ʳ, x▶Grad is (200·x/π)ᵍ,
 *   1.5▶DD is 85.9437°. A list is converted item by item.
 * - ▶DMS writes the angle as degrees, minutes and seconds. A decimal is split
 *   in decimals, the seconds in Float n (1.5 in Radian mode is 85°56'37.2094");
 *   a fraction of a degree exactly (π/7 is 25°42'(360/7)"); anything else as
 *   the handheld leaves it, iPart and fPart of the degrees (x is
 *   iPart(180·x/π)°iPart(60·fPart(180·x/π))'(60·fPart(60·fPart(180·x/π)))").
 *   Parts that come to 0 at the end are left off: π/4 is 45°, π/360 is 0°30'.
 * - ▶Base2 and ▶Base16 write a whole number as 0b…/0h… (64-bit two's
 *   complement, so −5 is 0hFFFFFFFFFFFFFFFB); ▶Base10 as a plain whole number.
 *   Anything else, a decimal (12.) or a fraction, is a domain error.
 */
import { num, type Ast, type BinOp } from "../math/ast";
import { print } from "../math/print";
import { dmsDecimal } from "./decimal";
import type { EvalResult, Settings } from "./evaluate";
import { baseText } from "./number-style";

const CONVERSIONS = new Set(["▶DMS", "▶DD", "▶Rad", "▶Grad", "▶Base2", "▶Base10", "▶Base16"]);

/** Evaluates text as a step of the entry, with the settings changed as given. */
type Run = (text: string, settings?: Partial<Settings>) => Promise<EvalResult>;

const DOMAIN = "Error: Domain error";

const bin = (op: BinOp, a: Ast, b: Ast): Ast => ({ k: "bin", op, a, b });
const post = (op: string, a: Ast): Ast => ({ k: "post", op, a });
const call = (f: string, ...args: Ast[]): Ast => ({ k: "call", f, args });

/** What one of the document's angle units is in another, as a factor to multiply by. */
function factor(from: Settings["angle"], to: Settings["angle"]): string | null {
  if (from === to) return null;
  const per = { rad: "π", deg: "180", grad: "200" };
  return `${per[to]}/${per[from]}`;
}

/** A whole number (12, −5), or null. */
function whole(a: Ast): bigint | null {
  if (a.k === "num" && /^-?\d+$/.test(a.v)) return BigInt(a.v);
  if (a.k === "neg") {
    const n = whole(a.a);
    return n === null ? null : -n;
  }
  return null;
}

/** An exact rational (3, −1/2, 360/7) as numerator and denominator, or null. */
function rational(a: Ast): [bigint, bigint] | null {
  const n = whole(a);
  if (n !== null) return [n, 1n];
  if (a.k === "neg") {
    const r = rational(a.a);
    return r && [-r[0], r[1]];
  }
  if (a.k === "bin" && a.op === "/") {
    const [p, q] = [whole(a.a), whole(a.b)];
    if (p !== null && q !== null && q !== 0n) return q < 0n ? [-p, -q] : [p, q];
  }
  return null;
}

const isDecimal = (a: Ast): boolean => a.k === "num" && /[.E]/.test(a.v);
/** A decimal answer as the handheld holds it, all 14 digits (what's shown is fewer). */
const decimalText = (a: Ast): string | null =>
  a.k === "num" && isDecimal(a) ? (a.full ?? a.v) : a.k === "neg" && a.a.k === "num" && isDecimal(a.a) ? `-${a.a.full ?? a.a.v}` : null;

/** Degrees, minutes and seconds side by side: 25°42'(360/7)". */
function dmsRow(parts: Ast[]): Ast {
  return parts.reduce((row, part) => bin("", row, part));
}

/** ▶DMS of one value already in degrees. */
async function toDms(deg: Ast, digits: number, run: Run): Promise<Ast> {
  const dec = decimalText(deg);
  if (dec !== null) {
    const p = dmsDecimal(dec.replace("E", "e"), digits);
    if (p) return dmsRow([num(`${p.sign}${p.d}°`), ...(p.m !== undefined ? [num(`${p.m}'`)] : []), ...(p.s !== undefined ? [num(`${p.s}"`)] : [])]);
  }
  const r = rational(deg);
  if (r) {
    const [n, q] = r;
    const sign = n < 0n ? "-" : "";
    const a = n < 0n ? -n : n;
    const d = a / q;
    // What's left of a degree, in minutes and then seconds, each over q.
    const m = ((a - d * q) * 60n) / q;
    const sNum = (a - d * q) * 3600n - m * 60n * q;
    const g = gcd(sNum, q);
    const [sp, sq] = [sNum / g, q / g];
    const parts: Ast[] = [num(`${sign}${d}°`)];
    if (m !== 0n || sp !== 0n) parts.push(num(`${m}'`));
    if (sp !== 0n) parts.push(sq === 1n ? num(`${sp}"`) : post('"', bin("/", num(String(sp)), num(String(sq)))));
    return dmsRow(parts);
  }
  // Not a number the handheld can split: its own iPart and fPart, left as they are,
  // but for the whole degrees of a constant, which it does work out (2 radians is 114°…).
  const degrees = await run(`iPart(${print(deg)})`);
  const d = degrees.ok && whole(degrees.output) !== null ? num(`${print(degrees.output)}°`) : post("°", call("iPart", deg));
  const minutes = bin("*", num(60), call("fPart", deg));
  return dmsRow([d, post("'", call("iPart", minutes)), post('"', bin("*", num(60), call("fPart", minutes)))]);
}

function gcd(a: bigint, b: bigint): bigint {
  a = a < 0n ? -a : a;
  while (b) [a, b] = [b, a % b];
  return a || 1n;
}

/** Item by item through a list (and a matrix's rows); null if any item gives null. */
async function each(a: Ast, f: (x: Ast) => Ast | null | Promise<Ast | null>): Promise<Ast | null> {
  if (a.k === "list") {
    const items: Ast[] = [];
    for (const x of a.items) {
      const y = await each(x, f);
      if (!y) return null;
      items.push(y);
    }
    return { k: "list", items };
  }
  if (a.k === "mat") {
    const rows: Ast[][] = [];
    for (const r of a.rows) {
      const row = await each({ k: "list", items: r }, f);
      if (!row || row.k !== "list") return null;
      rows.push(row.items);
    }
    return { k: "mat", rows };
  }
  return f(a);
}

const notReal = (a: Ast): boolean => /(^|[^A-Za-z])i([^A-Za-z]|$)/.test(print(a));

/**
 * `precise` gives a number's value from Giac to 20 digits: the usual route
 * shows π's multiples to 12, and the seconds need what the handheld holds,
 * 14 (335.11 radians is 19200°23'19.2215", not …19.2214").
 */
export async function angleBaseConversion(input: Ast, run: Run, settings: Settings, precise?: (text: string) => Promise<string | null>): Promise<EvalResult | null> {
  if (input.k !== "post" || !CONVERSIONS.has(input.op)) return null;
  const op = input.op;
  const ok = (output: Ast): EvalResult => ({ ok: true, input, output, outputText: print(output) });

  if (op.startsWith("▶Base")) {
    const r = await run(print(input.a));
    if (!r.ok) return { ...r, input };
    const out = await each(r.output, (x) => {
      const n = whole(x);
      if (n === null) return null;
      return op === "▶Base10" ? (n < 0n ? { k: "neg", a: num(String(-n)) } : num(String(n))) : num(baseText(n, op === "▶Base2" ? "bin" : "hex"));
    });
    return out ? ok(out) : { ok: false, input, error: DOMAIN };
  }

  const to = op === "▶Rad" ? "rad" : op === "▶Grad" ? "grad" : "deg";
  const f = factor(settings.angle, to);
  const text = f ? `(${print(input.a)})*${f}` : print(input.a);
  const r = await run(text);
  if (!r.ok) return { ...r, input };
  if (notReal(r.output)) return { ok: false, input, error: DOMAIN };
  let value = r.output;
  if (op === "▶DMS" && precise && decimalText(value) !== null) {
    const t = await precise(text);
    if (t && /^-?\d*\.?\d+(e[-+]?\d+)?$/i.test(t)) value = { k: "num", v: t.includes(".") ? t : `${t}.`, full: t };
  }
  const mark = op === "▶Rad" ? "ʳ" : op === "▶Grad" ? "ᵍ" : "°";
  const out = await each(value, (x) => (op === "▶DMS" ? toDms(x, settings.digits, run) : post(mark, x)));
  return out ? ok(out) : { ok: false, input, error: DOMAIN };
}
