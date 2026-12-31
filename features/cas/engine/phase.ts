// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The angle in sin, cos and tan as the handheld writes it (checked on a real
 * CX II CAS): multiplied out, its first letter positive, and with what's added
 * brought into the first quarter turn, so sin(2·(x−π/6)) is −cos(2·x+π/6),
 * cos(1−x) is cos(x−1) and, in degrees, sin(x+120) is cos(x+30). A number
 * alone goes below an eighth of a turn, sin(4·π/7) → cos(π/14). cosh and sinh
 * are only multiplied out.
 */
import { mapAst, num, sym, type Ast } from "../math/ast";
import { print } from "../math/print";
import { canonical, orderSum, placed } from "./canonical";
import type { Settings } from "./evaluate";
import { spreadOut } from "./mixed";
import { decimal, letters, over, sum, terms, times, type Term } from "./roots";

const CO: Record<string, string> = { sin: "cos", cos: "sin" };
const minus = (a: Ast): Ast => (a.k === "neg" ? a.a : { k: "neg", a });

/** Whether it's made of numbers, letters and arithmetic, with no i, ∞ or unit in it. */
function plain(a: Ast): boolean {
  let ok = true;
  mapAst(a, (x) => {
    if (!["num", "sym", "neg", "bin", "call"].includes(x.k) || (x.k === "sym" && (/^[i∞_]/.test(x.name) && (x.name.length === 1 || x.name[0] === "_"))) || (x.k === "bin" && !["+", "-", "*", "/", "^"].includes(x.op))) ok = false;
    return x;
  });
  return ok;
}

function rewritten(f: string, u: Ast, angle: Settings["angle"]): Ast | null {
  if (!plain(u)) return null;
  const all = spreadOut(u);
  if (!all?.length) return null;
  const circular = f === "sin" || f === "cos" || f === "tan";
  const radians = angle === "rad";
  // What's beside the letters: a fraction of π, or in degrees any whole number or fraction.
  if (circular && !radians && (decimal(u) || all.some((t) => !t.letters && /π/.test(print(t.t))))) return null;
  const turn = circular ? all.find((t) => t.ratio && t.pi === radians) : undefined;
  const others: Term[] = all.filter((t) => t !== turn).map(({ neg, t }) => ({ neg, t }));
  let rest = others.length ? terms(orderSum(canonical(sum(others)), false, false)) : [];
  // Of a half turn: 1/3 for π/3, and for 60 degrees.
  let [n, d] = turn ? [turn.neg ? -turn.ratio!.n : turn.ratio!.n, turn.ratio!.d * (radians ? 1n : angle === "deg" ? 180n : 200n)] : [0n, 1n];
  if (turn?.neg && turn.ratio!.n < 0n) n = -n;
  let negative = false;
  if (rest.length ? rest[0]!.neg : n < 0n) {
    if (f === "sinh") return null;
    rest = rest.map(({ neg, t }) => ({ neg: !neg, t }));
    n = -n;
    negative = f === "sin" || f === "tan";
  }
  // k quarter turns, and what's left of n/d.
  const k = circular ? (2n * n - (((2n * n) % d) + d) % d) / d : 0n;
  n = 2n * n - k * d;
  d *= 2n;
  // Exact values (sin(π/12)) are Giac's.
  if (!rest.length && n === 0n) return null;
  let quarter = Number(((k % 4n) + 4n) % 4n);
  let name = f;
  let under = false;
  if (f === "tan") {
    if (quarter % 2) [under, negative] = [true, !negative];
  } else {
    if (quarter % 2) name = CO[f]!;
    if (f === "sin" ? quarter > 1 : quarter === 1 || quarter === 2) negative = !negative;
  }
  if (!rest.length && 4n * n > d) {
    n = d / 2n - n;
    if (f === "tan") under = !under;
    else name = CO[name]!;
  }
  // n/d of a half turn, written in the document's angle.
  const unit = radians ? 1n : angle === "deg" ? 180n : 200n;
  const [p, q] = [n * unit, d];
  const g = ((a: bigint, b: bigint) => { while (b) [a, b] = [b, a % b]; return a; })(p, q);
  const top = String(p / g);
  const phase: Term[] = n === 0n ? [] : [{ neg: false, t: over(radians ? times(top === "1" ? [sym("π")] : [num(top), sym("π")]) : num(top), num(String(q / g))) }];
  const inner = orderSum(canonical(sum([...rest.filter(({ t }) => letters(t)), ...phase, ...rest.filter(({ t }) => !letters(t))])), false, false);
  if (!negative && !under && name === f && print(inner) === print(u)) return null;
  const call: Ast = { k: "call", f: name, args: [inner] };
  const out = under ? over(num("1"), call) : call;
  return negative ? minus(out) : out;
}

/** An answer with every such angle in it written so. */
export function phased(a: Ast, angle: Settings["angle"]): Ast {
  if (!/(sin|cos|tan|sinh|cosh)\(/.test(print(a))) return a;
  const changed = new Set<Ast>();
  const touched = (x: Ast): boolean =>
    x.k === "call" ? x.args.some((y) => changed.has(y)) : x.k === "bin" ? changed.has(x.a) || changed.has(x.b) : x.k === "neg" || x.k === "post" || x.k === "not" ? changed.has(x.a) : false;
  const out = mapAst(a, (x) => {
    let y: Ast | null = null;
    if (x.k === "call" && x.args.length === 1 && ["sin", "cos", "tan", "sinh", "cosh"].includes(x.f)) y = rewritten(x.f, x.args[0]!, angle);
    if (!y && touched(x)) {
      // (−cos(u))²: an even power has no sign.
      const m = x.k === "bin" && x.op === "^" && x.a.k === "neg" && x.b.k === "num" && /^\d+$/.test(x.b.v) ? Number(x.b.v) : null;
      const p = x as Extract<Ast, { k: "bin" }>;
      y = placed(m === null ? x : m % 2 ? { k: "neg", a: { ...p, a: (p.a as { a: Ast }).a } } : { ...p, a: (p.a as { a: Ast }).a });
    }
    if (!y) return x;
    changed.add(y);
    return y;
  });
  return changed.size ? out : a;
}
