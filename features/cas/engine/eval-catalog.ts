// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The Catalog's functions that are about how something is written or kept,
 * which Giac can't say, worked out before the entry goes to it (each checked
 * on a real CX II CAS): getType, getVarInfo, format, exp▶list and ▶logbase; and rk23's
 * method, which the handheld's answers were matched to digit for digit.
 */
import { bin, num, parse, sym, type Ast } from "../math/ast";
import { print } from "../math/print";
import { isRelation } from "./conditions";
import { PartError } from "./eval-parts";
import { numericValue, unrounded } from "./format";
import { decodeSource, sourceVar } from "./program";
import { giacName, userName } from "./translate";

type Giac = (cmd: string) => Promise<string>;
type Call = Extract<Ast, { k: "call" }>;

const DOMAIN = "Error: Domain error";
const KIND = "Error: Wrong kind of input";
const text = (v: string): Ast => ({ k: "str", v });

/** Those worked out with the entry's strings (textCalls), so a one-line function with one is put in as typed. */
export const WRITTEN = new Set(["getType", "format", "exp▶list"]);

/** What a variable holds, in the handheld's words. row(n) is the mark of a matrix of one row. */
export async function kindOf(name: string, giac: Giac, row: (name: string) => string): Promise<Ast> {
  if (name.startsWith("_")) return text("NONE");
  const N = giacName(name);
  const type = (await giac(`type(${N})`)).trim();
  if (type === "func") return text("FUNC");
  const value = (await giac(`string(${N})`)).trim().replace(/^"|"$/g, "");
  // A program is only its text.
  if (type === "identifier" && value === N) return text(/=\s*Prgm\b/i.test(decodeSource(await giac(sourceVar(name))) ?? "") ? "PRGM" : "NONE");
  if (type === "string") return text("STR");
  if (type === "vector") {
    const matrix = (await giac(`ifte(size(${N})>0 and type(${N}[0])==DOM_LIST,1,${row(N)})`)).trim() === "1";
    return text(matrix ? "MAT" : "LIST");
  }
  return text(["integer", "rational", "real"].includes(type) && !/^(true|false)$/.test(value) ? "NUM" : "EXPR");
}

/** What each of these variables holds, all in one go: for the var key's list, which has every variable of the problem. */
export async function kindsOf(names: string[], giac: Giac): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!names.length) return out;
  const each = (name: string) => {
    const n = giacName(name);
    const list = `ifte(cas_row_${n}_==1,2,ifte(size(${n})==0,1,ifte(type(${n}[0])==DOM_LIST,2,1)))`;
    // A name with no value is a program's: the engine keeps only its text.
    return `ifte(type(${n})==DOM_FUNC,3,ifte(type(${n})==DOM_LIST,${list},ifte(type(${n})==DOM_STRING,4,ifte(string(${n})=="true" or string(${n})=="false",5,ifte(type(${n})==DOM_INT or type(${n})==DOM_RAT or type(${n})==DOM_FLOAT,0,ifte(string(${n})=="${n}",6,5))))))`;
  };
  const kinds = (await giac(`[${names.map(each).join(",")}]`)).replace(/^\s*(list)?\[|\]\s*$/g, "").split(",");
  names.forEach((n, i) => out.set(n, ["NUM", "LIST", "MAT", "FUNC", "STR", "EXPR", "PRGM"][Number(kinds[i])] ?? "EXPR"));
  return out;
}

/** getVarInfo(): a row for each of the problem's variables, functions and programs: its name, its type, the library it's from (none) and 1 if it's locked. */
export async function varInfo(giac: Giac, locked: ReadonlySet<string>): Promise<Ast> {
  const all = (await giac("VARS")).split(/[[\],\s]+/).filter(Boolean);
  // The engine's own names end in _ or have a capital; a program is only its source's.
  const own = all.map(userName).filter((n) => !/_$|[A-Z]/.test(n));
  const sources = all.filter((n) => /^src_\w+_$/.test(n));
  const kept = sources.length ? await giac(`[${sources.join(",")}]`) : "";
  const programs = [...kept.matchAll(/"[^"]*"/g)].flatMap((m) => /^\s*Define\s+(?:Lib(?:Pub|Priv)\s+)?([^\s(=]+)[^=]*=\s*Prgm\b/i.exec(decodeSource(m[0]) ?? "")?.[1]?.toLowerCase() ?? []);
  const names = [...new Set([...own, ...programs])].sort();
  if (!names.length) return text("NONE");
  const kinds = await kindsOf(names, giac);
  return { k: "mat", rows: names.map((n) => [sym(n), text(kinds.get(n)!), text(""), num(locked.has(n) ? "1" : "0")]) };
}

/** The kind of a value given to a function, as its answer reads. */
export function kindOfValue(a: Ast): Ast {
  const nested = a.k === "list" && a.items[0]?.k === "list";
  const number = (x: Ast): boolean => x.k === "num" || (x.k === "neg" && number(x.a)) || (x.k === "bin" && x.op === "/" && number(x.a) && number(x.b));
  return text(a.k === "mat" || nested ? "MAT" : a.k === "list" ? "LIST" : a.k === "str" ? "STR" : number(a) ? "NUM" : "EXPR");
}

/**
 * format(value,"f3"): a number as text, f with that many digits after the
 * point, s in scientific form, e in engineering form (the exponent a multiple
 * of 3, the digits counted after the first), g in thousands; r and a character
 * after any of them is written for the point. A half is rounded away from 0 on
 * the 14 digits the handheld keeps: 1.005 to 2 is 1.01.
 */
export function formatted(value: Ast, spec: string | null): Ast {
  const v = numericValue(unrounded(value));
  if (!Number.isFinite(v)) throw new PartError(KIND);
  if (spec === null) return text(print(value));
  const m = /^(?:([fseg])(\d{1,2}))?(?:(?:^|,)r(.))?$/iu.exec(spec);
  if (!m || (!m[1] && !m[3]) || Number(m[2] ?? 0) > 12) throw new PartError(DOMAIN);
  const style = m[1]?.toLowerCase();
  const places = Number(m[2] ?? 0);
  // The number as c·10^e, and that rounded to a digit's place.
  const [head, tail] = Math.abs(v).toExponential(13).split("e") as [string, string];
  const c = BigInt(head.replace(".", ""));
  const e = Number(tail) - 13;
  const at = (p: number) => {
    const cut = p - e;
    if (cut <= 0) return c * 10n ** BigInt(-cut);
    const unit = 10n ** BigInt(cut);
    return (c + unit / 2n) / unit;
  };
  const point = m[3] ?? ".";
  const written = (n: bigint, d: number) => {
    const s = n.toString().padStart(d + 1, "0");
    return [s.slice(0, s.length - d), s.slice(s.length - d)] as const;
  };
  const sign = v < 0 ? "-" : "";
  if (!style) {
    const shown = print(value).replace(".", point);
    return text(shown);
  }
  if (style === "f" || style === "g") {
    const [whole, rest] = written(at(-places), places);
    return text(`${sign}${style === "g" ? whole.replace(/\B(?=(\d{3})+$)/g, ",") : whole}${point}${rest}`);
  }
  let p = v === 0 ? 0 : Number(tail);
  // 9.99 to one digit is 10., which moves the point.
  if (at(p - places).toString().length > places + 1) p++;
  const lead = style === "e" ? ((p % 3) + 3) % 3 : 0;
  const after = Math.max(0, places - lead);
  const digits = at(p - places) * (lead > places ? 10n ** BigInt(lead - places) : 1n);
  const [whole, rest] = written(digits, after);
  return text(`${sign}${whole}${point}${rest}E${p - lead}`);
}

/**
 * exp▶list(solve(…),x): the values of x in a condition's answers, or a row of
 * values for each answer of several variables. An answer that holds only under
 * a condition of its own is a value with it, as solve(x²=a,x)'s are.
 */
export function valuesIn(answer: Ast, of: Ast): Ast {
  const names = of.k === "list" ? of.items : [of];
  if (!names.length || names.some((n) => n.k !== "sym")) throw new PartError("Error: Expected a variable name");
  const split = (a: Ast, op: string): Ast[] => (a.k === "bin" && a.op === op ? [...split(a.a, op), ...split(a.b, op)] : [a]);
  const rows: Ast[][] = [];
  for (const term of split(answer, "or")) {
    const parts = split(term, "and");
    const value = (n: Ast) => parts.find((p) => p.k === "bin" && p.op === "=" && print(p.a) === print(n)) as Extract<Ast, { k: "bin" }> | undefined;
    const found = names.map(value);
    if (found.some((p) => !p)) continue;
    const rest = parts.filter((p) => !found.includes(p as never) && isRelation(p));
    const given = (x: Ast): Ast => (rest.length ? { k: "call", f: "piecewise", args: [x, rest.reduce((p, q) => bin("and", p, q))] } : x);
    rows.push(found.map((p) => given(p!.b)));
  }
  // The answers' rows come last one first.
  return of.k === "list" && rows.length ? { k: "mat", rows: rows.reverse() } : { k: "list", items: rows.map((r) => r[0]!) };
}

/** What's in the brackets after ▶logbase or ▶approxFraction, or null for another conversion or none. */
export function conversionArg(a: Ast, name: "▶logbase" | "▶approxFraction"): Ast | null {
  if (a.k !== "post" || !a.op.startsWith(`${name}(`)) return null;
  return parse(a.op.slice(name.length + 1, -1));
}

/** An answer's logs all to one base: ln(x)▶logbase(10) is log(x,10)/log(ℯ,10). */
export function toBase(a: Ast, base: Ast): Ast {
  const same = (p: Ast, q: Ast) => print(p) === print(q);
  // log(x) is to base 10.
  const log = (x: Ast): Ast => (same(x, base) ? num("1") : { k: "call", f: "log", args: print(base) === "10" ? [x] : [x, base] });
  const go = (x: Ast): Ast => {
    // ln(x)/ln(5), as log(x,5) is written by now, is log(x,2)/log(5,2).
    if (x.k === "bin" && x.op === "/" && [x.a, x.b].every((y) => y.k === "call" && y.f === "ln")) return bin("/", log(go((x.a as Call).args[0]!)), log(go((x.b as Call).args[0]!)));
    if (x.k === "call" && (x.f === "ln" || x.f === "log") && x.args[0]) {
      const from = x.f === "ln" ? sym("ℯ") : (x.args[1] ?? num("10"));
      return same(from, base) ? x : bin("/", log(go(x.args[0])), log(from));
    }
    switch (x.k) {
      case "bin":
        return { ...x, a: go(x.a), b: go(x.b) };
      case "neg":
      case "not":
      case "post":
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

/**
 * rk23's answers at each step from x0 to x1: Bogacki and Shampine's third
 * order steps, whose size follows the error. The first is a hundredth of the
 * way and none is more than a fifth; one whose error is over the tolerance is
 * taken again, smaller. What's between two steps is the cubic with their
 * values and slopes. From where a slope isn't a number on, the answers are undef.
 */
export async function rungeKutta(
  slopes: (x: number, y: number[]) => Promise<number[] | null>,
  [x0, x1]: [number, number],
  start: number[],
  step: number,
  tolerance: number,
): Promise<{ xs: number[]; rows: number[][] }> {
  const way = Math.sign(x1 - x0);
  const range = Math.abs(x1 - x0);
  const count = Math.floor(range / Math.abs(step) + 1e-9);
  const at = (k: number) => x0 + k * way * Math.abs(step);
  // The last answer's place is where the steps end: 0.9 for 0.3 at a time from 0 to 1.
  const end = at(count);
  const xs = [x0];
  const rows = start.map((v) => [v]);
  const undefined_ = () => {
    for (let k = xs.length; k <= count; k++) {
      xs.push(at(k));
      for (const r of rows) r.push(NaN);
    }
    return { xs, rows };
  };
  let [x, y, h] = [x0, start, range / 100];
  let k1 = await slopes(x, y);
  for (let tries = 0; xs.length <= count; tries++) {
    if (!k1 || tries > 20000) return undefined_();
    const last = h >= Math.abs(end - x);
    const size = last ? Math.abs(end - x) : h;
    const s = way * size;
    const from = (ks: number[][], by: number[]) => y.map((v, i) => v + s * ks.reduce((sum, k, j) => sum + by[j]! * k[i]!, 0));
    const k2: number[] | null = await slopes(x + s / 2, from([k1], [1 / 2]));
    const k3: number[] | null = k2 && (await slopes(x + 0.75 * s, from([k2], [3 / 4])));
    if (!k2 || !k3) return undefined_();
    const next = from([k1, k2, k3], [2 / 9, 1 / 3, 4 / 9]);
    const k4 = await slopes(x + s, next);
    if (!k4) return undefined_();
    const a: number[] = k1;
    const error = Math.max(...y.map((v, i) => Math.abs(s * ((-5 / 72) * a[i]! + k2[i]! / 12 + k3[i]! / 9 - k4[i]! / 8)) / Math.max(Math.abs(v), 1)));
    const factor = error === 0 ? 2 : 0.8 * (tolerance / error) ** (1 / 3);
    if (error > tolerance) {
      h = size * Math.max(factor, 0.1);
      continue;
    }
    const to = last ? end : x + s;
    for (let X = at(xs.length); xs.length <= count && (X - to) * way <= 1e-9 * range; X = at(xs.length)) {
      const t = (X - x) / s;
      const w = t * t * (3 - 2 * t);
      xs.push(X);
      y.forEach((v, i) => rows[i]!.push(v * (1 - w) + next[i]! * w + s * (t * (1 - t) ** 2 * a[i]! - t * t * (1 - t) * k4[i]!)));
    }
    [x, y, k1] = [to, next, k4];
    h = Math.min(range / 5, size * Math.min(2, factor));
  }
  return { xs, rows };
}
