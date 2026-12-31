// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the handheld does with a whole matrix where Giac goes value by value,
 * or writes pages of roots (each checked on a real CX II CAS):
 * - √, ln, sin, 2^m, m^(1/2) … of a square matrix are the matrix's own
 *   function, always in decimals: √([[2,1][1,2]]) times itself is
 *   [[2,1][1,2]]. One that isn't square, or can't be put in diagonal form
 *   ([[1,1][0,1]]), has none; nor has any in degrees or gradians.
 * - sum, product, mean, median, max, min, cumulativeSum and the standard
 *   deviations and variances of a matrix go down its columns, a row's too:
 *   sum([3,8]) is [[3,8]].
 */
import { isCommand, mapAst, num, sym, type Ast } from "../math/ast";
import { print } from "../math/print";
import { isRelation } from "./conditions";
import { eigenvalues } from "./eigen";
import { boxed, defines, eachCall, has, isBox, namesIn, PartError, type Held } from "./eval-parts";
import type { EvalResult, Settings } from "./evaluate";
import { numericValue, shownDecimal, unrounded } from "./format";
import { giacName } from "./translate";

type Run = (text: string) => Promise<EvalResult>;
type Mat = Extract<Ast, { k: "mat" }>;
type Z = { re: number; im: number };

const KIND = "Error: Wrong kind of input";
const SQUARE = "Error: Needs a square matrix";
const DIMENSION = "Error: Dimension error";
const DOMAIN = "Error: Domain error";

const z = (re: number, im = 0): Z => ({ re, im });
const plus = (a: Z, b: Z) => z(a.re + b.re, a.im + b.im);
const minus = (a: Z, b: Z) => z(a.re - b.re, a.im - b.im);
const by = (a: Z, b: Z) => z(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const over = (a: Z, b: Z) => {
  const d = b.re * b.re + b.im * b.im;
  return z((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d);
};
const size = (a: Z) => Math.hypot(a.re, a.im);
const I = z(0, 1);
const ONE = z(1);
const exp = (a: Z) => z(Math.exp(a.re) * Math.cos(a.im), Math.exp(a.re) * Math.sin(a.im));
const ln = (a: Z) => z(Math.log(size(a)), a.im === 0 && a.re < 0 ? Math.PI : Math.atan2(a.im, a.re));
const root = (a: Z) => {
  const r = size(a);
  return a.im === 0 ? (a.re < 0 ? z(0, Math.sqrt(-a.re)) : z(Math.sqrt(a.re))) : z(Math.sqrt((r + a.re) / 2), Math.sign(a.im) * Math.sqrt((r - a.re) / 2));
};
const half = (a: Z) => z(a.re / 2, a.im / 2);
const sinh = (a: Z) => half(minus(exp(a), exp(minus(z(0), a))));
const cosh = (a: Z) => half(plus(exp(a), exp(minus(z(0), a))));
const sin = (a: Z) => over(sinh(by(I, a)), I);
const cos = (a: Z) => cosh(by(I, a));
const asinh = (a: Z) => ln(plus(a, root(plus(by(a, a), ONE))));
const acosh = (a: Z) => ln(plus(a, by(root(plus(a, ONE)), root(minus(a, ONE)))));
const atanh = (a: Z) => half(minus(ln(plus(ONE, a)), ln(minus(ONE, a))));
const asin = (a: Z) => over(asinh(by(I, a)), I);
const acos = (a: Z) => minus(z(Math.PI / 2), asin(a));
const atan = (a: Z) => over(atanh(by(I, a)), I);
const under = (f: (a: Z) => Z) => (a: Z) => over(ONE, f(a));
const at = (f: (a: Z) => Z) => (a: Z) => f(over(ONE, a));

const OF: Record<string, (a: Z) => Z> = {
  "√": root, ln, exp, sinh, cosh, sin, cos,
  tan: (a) => over(sin(a), cos(a)), tanh: (a) => over(sinh(a), cosh(a)),
  csc: under(sin), sec: under(cos), cot: (a) => over(cos(a), sin(a)),
  csch: under(sinh), sech: under(cosh), coth: (a) => over(cosh(a), sinh(a)),
  "sin⁻¹": asin, "cos⁻¹": acos, "tan⁻¹": atan, "sinh⁻¹": asinh, "cosh⁻¹": acosh, "tanh⁻¹": atanh,
  "csc⁻¹": at(asin), "sec⁻¹": at(acos), "cot⁻¹": (a) => minus(z(Math.PI / 2), atan(a)),
  "csch⁻¹": at(asinh), "sech⁻¹": at(acosh), "coth⁻¹": at(atanh),
};

/** The commands that go down a matrix's columns, and how many rows they need. */
const COLUMNS: Record<string, number> = { sum: 1, product: 1, mean: 1, median: 1, max: 1, min: 1, cumulativeSum: 1, stDevSamp: 2, stDevPop: 2, varSamp: 2, varPop: 2 };

/** The commands Giac takes a matrix of the wrong shape for, or gives a list back for one of one row. */
const SHAPED = new Set(["rowDim", "colDim", "trace", "diag", "subMat", "ref", "rref", "list▶mat"]);

/** Whether an entry has one of these in it, so its names are looked up. */
export const ofMatrix = (x: Ast): boolean => (x.k === "call" && (x.f in OF || x.f in COLUMNS || x.f === "log" || x.f === "root" || SHAPED.has(x.f) || (x.f === "index" && x.args.length === 2))) || (x.k === "bin" && x.op === "^" && x.b.k !== "num");

/** f of a square matrix, from its eigenvalues l₁, l₂ … : Σ f(lᵢ)·Π(m−lⱼ)/(lᵢ−lⱼ), which is what V·f(D)·V⁻¹ comes to. */
function applied(m: number[][], f: (a: Z) => Z): Z[][] {
  const n = m.length;
  const found = eigenvalues(m);
  if (!found) throw new PartError(KIND);
  const scale = Math.max(1, ...m.flat().map(Math.abs));
  // One that's there twice comes out twice, a little apart.
  const groups: Z[][] = [];
  for (const v of found) {
    const g = groups.find((q) => size(minus(q[0]!, v)) < 1e-6 * scale);
    if (g) g.push(v);
    else groups.push([v]);
  }
  const values = groups.map((g) => {
    const s = g.reduce(plus);
    return z(s.re / g.length, Math.abs(s.im) < 1e-12 * scale ? 0 : s.im / g.length);
  });
  const less = (v: Z) => m.map((row, i) => row.map((x, j) => (i === j ? minus(z(x), v) : z(x))));
  const product = (a: Z[][], b: Z[][]) => a.map((row) => b[0]!.map((_, j) => row.reduce((s, x, k) => plus(s, by(x, b[k]![j]!)), z(0))));
  const one = m.map((row, i) => row.map((_, j) => z(Number(i === j))));
  // It has a diagonal form when Π(m−lᵢ), each once, is nothing.
  const left = values.reduce((p, v) => product(p, less(v)), one);
  if (left.flat().some((v) => size(v) > 1e-5 * scale ** values.length)) throw new PartError("Error: This matrix has no diagonal form");
  let out = m.map((row) => row.map(() => z(0)));
  values.forEach((v, i) => {
    let p = one;
    let c = f(v);
    values.forEach((w, j) => {
      if (j === i) return;
      p = product(p, less(w));
      c = over(c, minus(v, w));
    });
    out = out.map((row, a) => row.map((x, b) => plus(x, by(c, p[a]![b]!))));
  });
  const top = Math.max(...out.flat().map(size));
  const tidy = (x: number) => (Math.abs(x) < 1e-13 * Math.max(top, 1) ? 0 : x);
  return out.map((row) => row.map((x) => z(tidy(x.re), tidy(x.im))));
}

/** A matrix of numbers, or an error. */
function numbers(a: Mat): number[][] {
  if (a.rows.length !== a.rows[0]!.length) throw new PartError(SQUARE);
  const m = a.rows.map((r) => r.map((x) => numericValue(unrounded(x))));
  if (m.flat().some((x) => !Number.isFinite(x))) throw new PartError(KIND);
  return m;
}

/** The entry with every function of a matrix worked out in its place. */
export async function matrixCalls(a: Ast, held: Held, run: Run, settings: Settings): Promise<Ast> {
  if (defines(a)) return a;
  // m^(1/2) and 2^m go the same way as √(m).
  const POWER = "^";
  const powers = mapAst(a, (x) => (x.k === "bin" && x.op === "^" && (boxed(x.a, held) || boxed(x.b, held)) ? { k: "call", f: POWER, args: [x.a, x.b] } : x.k === "call" && x.f === "root" && x.args.length === 2 && boxed(x.args[0]!, held) ? { k: "call", f: POWER, args: [x.args[0]!, { k: "bin", op: "/", a: num("1"), b: x.args[1]! }] } : x));
  const show = (m: Z[][]): Ast => {
    if (m.flat().some((x) => Number.isNaN(x.re) || Number.isNaN(x.im))) return { k: "mat", rows: m.map((r) => r.map(() => sym("undef"))) };
    if (settings.complex === "real" && m.flat().some((x) => x.im)) throw new PartError("Error: The result isn't a real number");
    const d = (x: number) => shownDecimal(x, settings.digits);
    const i = (x: number): Ast => ({ k: "bin", op: "*", a: d(Math.abs(x)), b: sym("i") });
    return { k: "mat", rows: m.map((r) => r.map((x) => (!x.im ? d(x.re) : !x.re ? (x.im < 0 ? { k: "neg", a: i(x.im) } : i(x.im)) : { k: "bin", op: x.im < 0 ? "-" : "+", a: d(x.re), b: i(x.im) }))) };
  };
  const value = async (x: Ast, approx: boolean, bound: Set<string>): Promise<Ast | null> => {
    if (!boxed(x, held) || namesIn(x).some((n) => bound.has(n))) return null;
    const r = await run(approx ? `approx(${print(x)})` : print(x));
    if (!r.ok) throw new PartError(r.error);
    return r.output;
  };
  const out = await eachCall(powers, async (c, bound) => {
    const [x, y] = c.args;
    if (c.f === POWER) {
      const back: Ast = { k: "bin", op: "^", a: x!, b: y! };
      const [base, power] = [await value(x!, true, bound), await value(y!, true, bound)];
      if (base?.k === "mat" && power?.k === "mat") throw new PartError(DOMAIN);
      if (power?.k === "mat") {
        if (base) return back;
        const m = numbers(power);
        const b = await run(`approx(${print(x!)})`);
        const n = b.ok ? numericValue(unrounded(b.output)) : NaN;
        if (!Number.isFinite(n)) throw new PartError(DOMAIN);
        if (settings.angle !== "rad") throw new PartError(DOMAIN);
        return show(applied(m, (l) => (n ? exp(by(l, ln(z(n)))) : z(NaN))));
      }
      if (base?.k !== "mat" || power) return back;
      const p = await run(`approx(${print(y!)})`);
      const n = p.ok ? numericValue(unrounded(p.output)) : NaN;
      if (Number.isInteger(n)) return { ...back, b: n < 0 ? { k: "neg", a: num(String(-n)) } : num(String(n)) };
      if (!Number.isFinite(n)) throw new PartError(KIND);
      const m = numbers(base);
      if (settings.angle !== "rad") throw new PartError(DOMAIN);
      // An odd root of a negative number is the real one, as (−8)^(1/3) is −2.
      const odd = settings.complex === "real" && Math.abs(1 / n - Math.round(1 / n)) < 1e-12 && Math.round(1 / n) % 2 !== 0;
      return show(applied(m, (l) => (odd && !l.im ? z(Math.sign(l.re) * Math.abs(l.re) ** n) : l.re || l.im ? exp(by(z(n), ln(l))) : z(0))));
    }
    // [3,8][1] is that row, all of it.
    if (c.f === "index" && x && y?.k === "num" && c.args.length === 2 && ((x.k === "mat" && x.rows.length === 1) || (x.k === "sym" && held.rows?.has(giacName(x.name))))) {
      if (Number(y.v) !== 1) throw new PartError(DIMENSION);
      return x;
    }
    // A row of a larger one is a matrix of one row, so m*m[1] has the wrong sizes.
    if (c.f === "index" && x?.k === "mat" && y?.k === "num" && c.args.length === 2 && x.rows[Number(y.v) - 1]) return { k: "mat", rows: [x.rows[Number(y.v) - 1]!] };
    if (c.f in COLUMNS && x) {
      if ((c.f === "max" || c.f === "min") && y) return c;
      const m = await value(x, false, bound);
      if (m?.k === "list" && (c.f === "sum" || c.f === "product")) places(c, m.items.length);
      if (m?.k !== "mat") return c;
      return columns(c, m, y ? ((await value(y, false, bound)) ?? y) : undefined, run);
    }
    if (SHAPED.has(c.f) && x) {
      const m = await value(x, false, bound);
      return m ? shaped(c, m, run) : c;
    }
    if (!(c.f in OF || c.f === "log") || !x) return c;
    const m = await value(x, true, bound);
    if (m?.k !== "mat") return c;
    const n = numbers(m);
    if (settings.angle !== "rad") throw new PartError(DOMAIN);
    if (c.f !== "log") return show(applied(n, OF[c.f]!));
    const b = y ? await run(`approx(${print(y)})`) : null;
    const base = b ? (b.ok ? numericValue(unrounded(b.output)) : NaN) : 10;
    if (!(base > 0) || base === 1) throw new PartError(DOMAIN);
    return show(applied(n, (l) => over(ln(l), z(Math.log(base)))));
  });
  // Whatever wasn't one goes back to a power.
  const plain = mapAst(out, (x): Ast => (x.k === "call" && x.f === POWER ? { k: "bin", op: "^", a: x.args[0]!, b: x.args[1]! } : x));
  return unrounded(plain);
}

/** trace, diag, subMat, ref, rref or list▶mat given m, with its shape checked; one row stays a matrix. */
async function shaped(c: Extract<Ast, { k: "call" }>, m: Ast, run: Run): Promise<Ast> {
  const width = c.args[1] ? numericValue(unrounded(c.args[1])) : NaN;
  if (c.f === "list▶mat") return m.k === "list" && m.items.length && width >= m.items.length ? { k: "mat", rows: [Array.from({ length: width }, (_, i) => (m.items[i] ? unrounded(m.items[i]!) : num("0")))] } : c;
  if (m.k !== "mat") return c;
  const [rows, columns] = [m.rows.length, m.rows[0]!.length];
  if (c.f === "rowDim" || c.f === "colDim") return num(String(c.f === "rowDim" ? rows : columns));
  if ((c.f === "trace" || (c.f === "diag" && rows > 1)) && rows !== columns) throw new PartError(SQUARE);
  if (c.f === "subMat") {
    const [top, left, bottom, right] = [1, 1, rows, columns].map((n, i) => (c.args[i + 1] ? numericValue(unrounded(c.args[i + 1]!)) : n)) as [number, number, number, number];
    if (Math.max(top, bottom) > rows || Math.max(left, right) > columns) throw new PartError(DOMAIN);
    // The last row given first is the same rows.
    if (top > bottom || left > right) return { k: "mat", rows: m.rows.slice(Math.min(top, bottom) - 1, Math.max(top, bottom)).map((r) => r.slice(Math.min(left, right) - 1, Math.max(left, right)).map(unrounded)) };
  }
  if ((c.f === "ref" || c.f === "rref") && rows === 1) {
    const lead = m.rows[0]!.findIndex((x) => numericValue(x) !== 0);
    if (lead < 0) return m;
    const r = await run(print({ k: "list", items: m.rows[0]!.map((x) => ({ k: "bin", op: "/", a: unrounded(x), b: unrounded(m.rows[0]![lead]!) })) }));
    return r.ok && r.output.k === "list" ? { k: "mat", rows: [r.output.items] } : c;
  }
  return c;
}

/** Where sum(list,first,last) starts and ends; null when that isn't known yet. */
function places(c: Extract<Ast, { k: "call" }>, count: number): [number, number] | null {
  const place = (a: Ast | undefined, none: number) => (a ? numericValue(unrounded(a)) : none);
  const [from, to] = [place(c.args[1], 1), place(c.args[2], count)];
  if (!Number.isInteger(from) || !Number.isInteger(to)) return null;
  if (count && (from < 1 || to > count || from > to)) throw new PartError(DOMAIN);
  return [from, to];
}

/**
 * A function of the student's own given a list or a matrix, as what was typed
 * for it with that in its place, where its parts take it whole: 2^x of a
 * matrix, and f({−1,2}) of a piecewise function, whose x<0 is false of a list,
 * so its last value alone can be the answer (undef without one).
 */
export async function givenWhole(a: Ast, held: Held, own: (name: string) => Promise<{ params: string[]; body: Ast } | null>): Promise<Ast> {
  if (defines(a)) return a;
  return eachCall(a, async (c, bound) => {
    if (isCommand(c.f) || c.f === "index" || !c.args.some((x) => boxed(x, held)) || namesIn(c).some((n) => bound.has(n))) return c;
    const f = await own(c.f);
    if (!f || f.params.length !== c.args.length) return c;
    const mat = (x: Ast) => x.k === "mat" || (x.k === "sym" && !!(held.matrices?.has(giacName(x.name)) || held.rows?.has(giacName(x.name))));
    const tests = (x: Ast) => x.k === "call" && (x.f === "when" || x.f === "piecewise");
    const given = f.params.filter((_, i) => boxed(c.args[i]!, held));
    const names = (x: Ast) => namesIn(x).some((n) => given.includes(n));
    if (!has(f.body, (x) => (tests(x) && names(x)) || (c.args.some(mat) && ofMatrix(x) && names(x)))) return c;
    const put = mapAst(f.body, (x) => (x.k === "sym" && f.params.includes(x.name) ? c.args[f.params.indexOf(x.name)]! : x));
    const one = (x: Ast) => boxed(x, held);
    return mapAst(put, (x) => (isRelation(x) && one(x.a) !== one(x.b) ? sym(String(x.op === "≠")) : x));
  });
}

/** sum(m), sum(m,first,last), mean(m,how often) … : one value for each column. */
async function columns(c: Extract<Ast, { k: "call" }>, m: Mat, second: Ast | undefined, run: Run): Promise<Ast> {
  let rows = m.rows;
  if (c.f === "sum" || c.f === "product") {
    const range = places(c, rows.length);
    if (!range) return c;
    rows = rows.slice(range[0] - 1, range[1]);
    second = undefined;
  }
  if (rows.length < COLUMNS[c.f]!) throw new PartError(DIMENSION);
  if (second && (second.k !== "mat" || second.rows.length !== rows.length || second.rows[0]!.length !== rows[0]!.length)) throw new PartError(isBox(second) ? "Error: Sizes do not match" : KIND);
  const list = (rs: Ast[][], j: number): Ast => ({ k: "list", items: rs.map((r) => unrounded(r[j]!)) });
  const down = await Promise.all(
    rows[0]!.map(async (_, j) => {
      const r = await run(print({ k: "call", f: c.f, args: [list(rows, j), ...(second ? [list((second as Mat).rows, j)] : [])] }));
      if (!r.ok) throw new PartError(r.error);
      return r.output;
    }),
  );
  if (c.f !== "cumulativeSum") return { k: "mat", rows: [down] };
  return { k: "mat", rows: rows.map((_, i) => down.map((d) => (d.k === "list" ? d.items[i]! : d))) };
}
