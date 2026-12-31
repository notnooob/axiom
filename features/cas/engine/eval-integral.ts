// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * An antiderivative as the handheld writes it (each form checked on a real
 * CX II CAS), where Giac's differs from it by a constant or by its form:
 * ∫(1/tan(x),x) is ln(|sin(x)|), ∫(cos(x)²,x) is sin(x)·cos(x)/2+x/2,
 * ∫(1/√(x²+4),x) is ln(√(x²+4)+x) and ∫(1/(x²−1),x) is one logarithm,
 * −ln(|x+1|/|x−1|)/2. Only an indefinite integral: two of these differ from
 * Giac's by a constant.
 */
import { mapAst, num, type Ast } from "../math/ast";
import { print } from "../math/print";
import { canonical, orderSum } from "./canonical";
import { integralByForm, productOfWaves } from "./integral-forms";
import { spreadOut } from "./mixed";
import { content, factorsOf, isSum, over, powers, sum, terms, times, whole, type Term } from "./roots";

const bin = (op: "+" | "-" | "*" | "/" | "^", a: Ast, b: Ast): Ast => ({ k: "bin", op, a, b });
const call = (f: string, a: Ast): Ast => ({ k: "call", f, args: [a] });
const abs = (a: Ast) => call("abs", a);
const has = (a: Ast, v: string): boolean => {
  let found = false;
  mapAst(a, (x) => (x.k === "sym" && x.name === v && (found = true), x));
  return found;
};

/** m of m·v+b, or null. */
function slope(u: Ast, v: string): Ast | null {
  const mine = spreadOut(u)?.filter(({ t }) => has(t, v));
  if (mine?.length !== 1) return null;
  const { top, below, sign } = factorsOf(mine[0]!.t);
  if (top.filter((x) => x.k === "sym" && x.name === v).length !== 1 || [...top, ...below].filter((x) => has(x, v)).length !== 1) return null;
  const m = over(times(top.filter((x) => !has(x, v))), times(below));
  return sign.neg !== mine[0]!.neg ? { k: "neg", a: m } : m;
}

/** k/sin(u), k/cos(u) and k/tan(u). */
function reciprocal(f: Ast, v: string): Ast | null {
  const { top, below, sign } = factorsOf(f);
  const of = below.find((x) => has(x, v));
  if (!of || of.k !== "call" || !["sin", "cos", "tan"].includes(of.f) || [...top, ...below].filter((x) => has(x, v)).length !== 1) return null;
  const u = of.args[0]!;
  const m = slope(u, v);
  if (!m) return null;
  const [s, c, one] = [call("sin", u), call("cos", u), num("1")];
  const inside = of.f === "tan" ? abs(s) : of.f === "sin" ? bin("/", abs(s), bin("+", c, one)) : { k: "neg" as const, a: bin("/", abs(c), bin("-", s, one)) };
  const by = factorsOf(m);
  const out = over(times([...top, ...by.below, call("ln", inside)]), times([...below.filter((x) => x !== of), ...by.top]));
  return sign.neg !== by.sign.neg ? { k: "neg", a: out } : out;
}

/** −ln(|√(x²+4)−x|) is ln(√(x²+4)+x) and a constant: the two brackets multiply to 4. */
function rootLogs(out: Ast, v: string): Ast {
  return mapAst(out, (x) => {
    const s = x.k === "call" && x.f === "ln" && x.args[0]!.k === "call" && x.args[0]!.f === "abs" ? x.args[0]!.args[0]! : null;
    if (!s || s.k !== "bin" || s.op !== "-" || s.a.k !== "call" || s.a.f !== "√") return x;
    const rest = spreadOut(bin("-", s.a.args[0]!, times([s.b, s.b])));
    if (!rest || rest.some(({ t }) => has(t, v))) return x;
    return { k: "neg", a: call("ln", bin("+", s.a, s.b)) };
  });
}

/** sin(2·x)/4 is sin(x)·cos(x)/2 where the integrand is of x, and cos(2·x)/8 is cos(x)²/4 and a constant. */
function halfAngles(out: Ast, f: Ast): Ast {
  const angles = (a: Ast) => {
    const at = new Map<string, Ast>();
    mapAst(a, (x) => (x.k === "call" && (x.f === "sin" || x.f === "cos") && at.set(print(canonical(x.args[0]!)), x.args[0]!), x));
    return at;
  };
  const [given, made] = [angles(f), angles(out)];
  if (given.size !== 1 || [...made.keys()].some((k) => given.has(k) && made.size > 2)) return out;
  const [u] = given.values();
  const double = print(canonical(times([num("2"), u!])));
  const twice = [...made.keys()].filter((k) => k === double || sameSum(k, double, made, u!));
  if (twice.length !== 1 || [...made.keys()].some((k) => k !== twice[0] && !given.has(k))) return out;
  const each = spreadOut(out);
  if (!each) return out;
  const is = (x: Ast, name: string) => x.k === "call" && x.f === name && print(canonical(x.args[0]!)) === twice[0];
  const ts: Term[] = [];
  for (const { neg, t } of each) {
    const { top, below, sign } = factorsOf(t);
    const at = top.findIndex((x) => is(x, "sin") || is(x, "cos"));
    const rest = top.filter((_, i) => i !== at);
    if (at < 0) {
      ts.push({ neg, t });
      continue;
    }
    // Only beside a number is the 1 of 2·cos(u)²−1 a constant.
    if (is(top[at]!, "cos") && rest.some((x) => whole(x) === null)) return out;
    const now = is(top[at]!, "sin") ? [num("2"), call("sin", u!), call("cos", u!)] : [num("2"), bin("^", call("cos", u!), num("2"))];
    ts.push({ neg: neg !== sign.neg, t: over(times([...now, ...rest]), times(below)) });
  }
  return sum(ts);
}
/** 2·x−2 for 2·(x−1). */
function sameSum(k: string, _double: string, made: Map<string, Ast>, u: Ast): boolean {
  const left = spreadOut(bin("-", made.get(k)!, times([num("2"), u])));
  return !!left && left.length === 0;
}

const gcd = (m: bigint, n: bigint): bigint => (n ? gcd(n, m % n) : m);

/** n/d·sin(u)^s·cos(u)^c, or n/d·x with x set. */
type Wave = { n: bigint; d: bigint; s: number; c: number; x?: boolean };
/** ∫sin(u)^m·cos(u)^n du by the reduction the handheld follows, a power of the sine at a time and then of the cosine. */
function waves(m: number, n: number): Wave[] {
  const one = (k: number, d: number, s: number, c: number): Wave => ({ n: BigInt(k), d: BigInt(d), s, c });
  const less = (k: number, d: number, rest: Wave[]) => rest.map((w) => ({ ...w, n: w.n * BigInt(k), d: w.d * BigInt(d) }));
  if (m === 1) return [one(-1, n + 1, 0, n + 1)];
  if (n === 1) return [one(1, m + 1, m + 1, 0)];
  if (m > 1) return [one(-1, m + n, m - 1, n + 1), ...less(m - 1, m + n, waves(m - 2, n))];
  return n ? [one(1, n, 1, n - 1), ...less(n - 1, n, waves(0, n - 2))] : [{ ...one(1, 1, 0, 0), x: true }];
}

/**
 * k·sin(u)^m·cos(u)^n: ∫(sin(x)^3,x) is (−sin(x)²/3−2/3)·cos(x), ∫(cos(x)^3,x)
 * is sin(x)·cos(x)²/3+2·sin(x)/3 and ∫(sin(x)·cos(x),x) is −cos(x)²/2. Terms
 * with the same power of the cosine share it; three or more with a sine in
 * each, and any with a number outside, are one product over one denominator.
 */
function wavePowers(f: Ast, v: string): Ast | null {
  const { top, below, sign } = factorsOf(f);
  const ps = powers(top.filter((x) => has(x, v)));
  const of = (name: string) => [...ps.values()].filter((p) => p.of.k === "call" && p.of.f === name);
  const [sines, cosines] = [of("sin"), of("cos")];
  const [m, n] = [sines[0]?.n ?? 0, cosines[0]?.n ?? 0];
  if (below.some((x) => has(x, v)) || sines.length > 1 || cosines.length > 1 || sines.length + cosines.length !== ps.size || m > 20 || n > 20) return null;
  const angles = [...sines, ...cosines].map((p) => (p.of as Extract<Ast, { k: "call" }>).args[0]!);
  const u = angles[0];
  if (!u || angles.some((a) => print(a) !== print(u)) || m + n < 2 || (m + n === 2 && m !== 1)) return null;
  const by = slope(u, v);
  if (!by) return null;

  const side = (xs: Ast[]) => ({ n: xs.reduce((k, x) => k * (whole(x) ?? 1n), 1n), rest: xs.filter((x) => whole(x) === null) });
  const [m1, k1, k2] = [factorsOf(by), side(top.filter((x) => !has(x, v))), side(below)];
  const [up, down] = [side(m1.below), side(m1.top)];
  const outside = k1.n !== 1n || k2.n !== 1n || k1.rest.length + k2.rest.length > 0 || sign.neg;
  const [S, C, X]: [Ast, Ast, Ast] = [call("sin", u), call("cos", u), { k: "sym", name: v }];
  const raise = (a: Ast, p: number): Ast[] => (p === 0 ? [] : p === 1 ? [a] : [bin("^", a, num(String(p)))]);
  const size = (k: bigint) => (k < 0n ? -k : k);

  // Each term with the slope and the number outside worked in, in lowest terms; the x of ∫1 has no slope under it.
  const all = waves(m, n).map((w): Wave => {
    const [a, b] = [w.n * k1.n * (w.x ? 1n : up.n) * (sign.neg ? -1n : 1n) * (m1.sign.neg && !w.x ? -1n : 1n), w.d * k2.n * (w.x ? 1n : down.n)];
    const g = gcd(size(a), b);
    return { ...w, n: a / g, d: b / g };
  });
  const letters = { top: [...k1.rest, ...up.rest], below: [...k2.rest, ...down.rest] };
  // A slope of letters under the sines and not under the x: only as separate terms.
  if (outside && up.rest.length + down.rest.length && all.some((w) => w.x)) return null;
  const term = (w: Wave, fs: Ast[], own = false): Term => {
    const [t, b] = own || w.x ? [[], []] : [letters.top, letters.below];
    const n = size(w.n);
    return { neg: w.n < 0n, t: over(times([...(n === 1n && t.length + fs.length ? [] : [num(String(n))]), ...t, ...fs]), times([...(w.d === 1n ? [] : [num(String(w.d))]), ...b])) };
  };
  /** The terms over one denominator, what they share outside: −sin(x)·(3·cos(x)⁴−cos(x)²−2)/15. */
  const product = (ws: Wave[], common: number, own = false): Term => {
    const d = ws.reduce((k, w) => (k * w.d) / gcd(k, w.d), 1n);
    const ns = ws.map((w) => (w.n * d) / w.d);
    const g = ns.reduce((k, x) => gcd(k, size(x)), 0n);
    const neg = ns[0]! < 0n;
    const cosine = Math.min(...ws.map((w) => (w.x ? 0 : w.c)));
    const inner = (s: number, c: number) =>
      sum(grouped(ws.map((w, i) => ({ ...w, n: (neg ? -ns[i]! : ns[i]!) / g, d: 1n, s: w.s - s, c: w.c - c })), true));
    return { ...term({ n: neg ? -g : g, d, s: 0, c: 0 }, [...raise(S, common), inner(common, cosine), ...raise(C, cosine)], own) };
  };
  /** Terms side by side, those with the same power of the cosine sharing it; own: inside a product, which has the letters outside. */
  const grouped = (ws: Wave[], own = false): Term[] => {
    const out: Term[] = [];
    for (const w of ws) {
      const mine = w.x ? [w] : ws.filter((x) => !x.x && x.c === w.c);
      if (mine[0] !== w) continue;
      const common = Math.min(...mine.map((x) => x.s));
      if (mine.length === 1 || !w.c) out.push(...mine.map((x) => term(x, x.x ? [X] : [...raise(S, x.s), ...raise(C, x.c)], own)));
      else if (common && (mine.length > 2 || own)) out.push(product(mine, common, own));
      else out.push({ neg: false, t: times([sum(mine.map((x) => term(x, raise(S, x.s), own))), ...raise(C, w.c)]) });
    }
    return out;
  };
  const shared = Math.min(...all.map((w) => (w.x ? 0 : w.s)));
  if (all.length > 1 && (outside || (all.length > 2 && shared))) return sum([product(all, shared)]);
  const ts = grouped(all);
  // 5·x/16 leads what's taken from it.
  return sum(ts.length === 2 && ts[0]!.neg && !ts[1]!.neg ? [ts[1]!, ts[0]!] : ts);
}

/** The number b/m of m·v+b, decimals and roots included, or null for anything else. */
function offset(u: Ast, v: string): { at: number; plain: boolean } | null {
  const m = slope(u, v);
  const rest = m && spreadOut(u)?.filter(({ t }) => !has(t, v));
  if (!m || !rest) return null;
  const number = (a: Ast): number => {
    const { top, below, sign } = factorsOf(a);
    const value = (x: Ast) => (x.k === "num" ? Number(x.v) : NaN);
    return ((sign.neg ? -1 : 1) * top.reduce((n, x) => n * value(x), 1)) / below.reduce((n, x) => n * value(x), 1);
  };
  const [k, b] = [number(m), rest.reduce((n, { neg, t }) => n + (neg ? -1 : 1) * number(t), 0)];
  return { at: b / k, plain: Number.isFinite(b / k) };
}

/**
 * Whether ln(|p|/|q|), p's logarithm being the one Giac adds, is −ln(|q|/|p|):
 * 1/((x−1)·(x+2)) is ln(|x−1|/|x+2|)/3 and 1/(x·(2−x)) is −ln(|x−2|/|x|)/2, but
 * a bracket multiplied out, or a number or a minus outside, has the larger
 * constant on top: 1/(x²−4) is −ln(|x+2|/|x−2|)/4.
 */
function turned(f: Ast, v: string, p: Ast, q: Ast): boolean {
  const { top, below, sign } = factorsOf(canonical(f));
  const [a, b] = [offset(p, v), offset(q, v)];
  const given = below.filter((x) => has(x, v));
  const alone = given.some((x) => x.k === "sym" || (x.k === "bin" && x.op === "^" && x.a.k === "sym"));
  // Of a sum of fractions the terms are as Giac has them.
  if (!given.length || isSum(canonical(f))) return false;
  if (!a?.plain || !b?.plain || alone || top.some((x) => has(x, v))) return sign.neg;
  const split = given.length > 1 && !sign.neg && below.every((x) => x.k !== "num");
  return split ? false : a.at < b.at;
}

/** a·ln(|p|)−b·ln(|q|) as one logarithm; √(2) or a letter in front of both stays there. */
function oneLog(out: Ast, f: Ast, v: string): Ast {
  type Log = { n: bigint; d: bigint; of: Ast; abs: boolean; top: Ast[]; below: Ast[] };
  const [logs, others]: [Log[], Term[]] = [[], []];
  const every = isSum(out) ? terms(out) : terms(out).flatMap(({ neg, t }) => (/ln\(.*ln\(/.test(print(t)) ? (spreadOut(t)?.map((x) => ({ neg: neg !== x.neg, t: x.t })) ?? [{ neg, t }]) : [{ neg, t }]));
  for (const { neg, t } of every) {
    const { top, below, sign } = factorsOf(t);
    const at = top.find((x) => x.k === "call" && x.f === "ln" && has(x, v));
    const rest = [...top.filter((x) => x !== at), ...below];
    if (!at || rest.some((x) => has(x, v))) {
      others.push({ neg, t });
      continue;
    }
    const n = top.reduce((m, x) => m * (whole(x) ?? 1n), 1n);
    const under = (at as Extract<Ast, { k: "call" }>).args[0]!;
    const size = under.k === "call" && under.f === "abs";
    // One of a quotient already is two.
    const [p, q] = under.k === "bin" && under.op === "/" ? [under.a, under.b].map((x) => (x.k === "call" && x.f === "abs" ? x.args[0]! : null)) : [];
    if (p && q) {
      const [m, w] = [neg !== sign.neg ? -n : n, { d: below.reduce((m, x) => m * (whole(x) ?? 1n), 1n), abs: true, top: top.filter((x) => x !== at && whole(x) === null), below: below.filter((x) => whole(x) === null) }];
      logs.push({ ...w, n: m, of: p }, { ...w, n: -m, of: q });
      continue;
    }
    // |x−2/3| is |3·x−2| and a constant.
    const inner = size ? under.args[0]! : under;
    const c = size && isSum(inner) ? content(orderSum(inner, false, false)) : null;
    logs.push({
      n: neg !== sign.neg ? -n : n,
      d: below.reduce((m, x) => m * (whole(x) ?? 1n), 1n),
      of: c?.v && c.q !== 1n && c.p === 1n && !c.shared.length ? c.v : inner,
      abs: size,
      top: top.filter((x) => x !== at && whole(x) === null),
      below: below.filter((x) => whole(x) === null),
    });
  }
  const lone = (l: Log) => print(over(times(l.top), times(l.below)));
  if (logs.length < 2 || logs.some((l) => lone(l) !== lone(logs[0]!))) return out;
  const d = logs.reduce((m, l) => (m * l.d) / gcd(m, l.d), 1n);
  const ks = logs.map((l) => (l.n * d) / l.d);
  const g = ks.reduce((m, k) => gcd(m, k < 0n ? -k : k), 0n);
  const mixed = ks.some((k) => k < 0n) && ks.some((k) => k > 0n);
  const pair = mixed && logs.length === 2 && ks[0] === -ks[1]!;
  if (logs[0]!.top.length + logs[0]!.below.length && !pair) return out;
  const [more, less] = ks[0]! > 0n ? [logs[0]!, logs[1]!] : [logs[1]!, logs[0]!];
  const minus = ks.every((k) => k < 0n) || (pair && turned(f, v, more.of, less.of));
  if (pair && more.abs && less.abs) [more.of, less.of] = alike(more.of, less.of, v);
  const size = (k: bigint) => (k < 0n ? -k : k);
  const single = ks.every((k) => size(k) === g);
  const side = (up: boolean): Ast[] => {
    const mine = logs.map((l, i) => ({ ...l, k: (minus ? -ks[i]! : ks[i]!) / g })).filter(({ k }) => (up ? k > 0n : k < 0n));
    const [odd, even] = [mine.filter(({ k, abs }) => abs && k % 2n), mine.filter(({ k, abs }) => !abs || !(k % 2n))];
    const raise = (of: Ast, k: bigint): Ast => (size(k) === 1n ? of : bin("^", of, num(String(size(k)))));
    const together = odd.every(({ k }) => size(k) === 1n) && (up || single);
    return [...even.map(({ of, k }) => raise(of, k)), ...(!odd.length ? [] : together ? [abs(times(odd.map(({ of }) => of)))] : odd.map(({ of, k }) => raise(abs(of), k)))];
  };
  const log = call("ln", over(times(side(true)), times(side(false))));
  const t = over(times([...(g === 1n ? [] : [num(String(g))]), ...logs[0]!.top, log]), times([...(d === 1n ? [] : [num(String(d))]), ...logs[0]!.below]));
  return sum([{ neg: minus, t }, ...others]);
}

/** |2·x−2·√(2)−2| over |2·x+2·√(2)−2| without the 2, and |a−x| as |x−a|. */
function alike(p: Ast, q: Ast, v: string): [Ast, Ast] {
  const [a, b] = [p, q].map((x) => {
    const ts = spreadOut(x);
    const c = ts && ts.length > 1 ? content(sum(ts)) : null;
    if (!c?.v || c.q !== 1n || c.shared.length) return { p: 1n, of: x };
    const neg = terms(c.v).find(({ t }) => has(t, v))?.neg;
    return { p: c.p, of: neg ? sum(terms(c.v).map((y) => ({ ...y, neg: !y.neg }))) : c.v };
  }) as [{ p: bigint; of: Ast }, { p: bigint; of: Ast }];
  return a.p === b.p ? [a.of, b.of] : [p, q];
}

/** 1/(p·x²−q) where √(p·q) isn't whole: −√(2)·ln(|√(2)·x+2|/|√(2)·x−2|)/4 for 1/(x²−2). */
function rootsApart(f: Ast, v: string): Ast | null {
  const { top, below, sign } = factorsOf(f);
  const at = below.find((x) => has(x, v));
  const [k, d] = [[...top], below.filter((x) => x !== at)];
  if (!at || !isSum(at) || [...k, ...d].some((x) => whole(x) === null)) return null;
  const ts = terms(at);
  const square = ts.find(({ t }) => has(t, v));
  const rest = ts.find((x) => x !== square);
  if (ts.length !== 2 || !square || !rest || square.neg || !rest.neg) return null;
  const s = factorsOf(square.t);
  const [q, letters] = [whole(rest.t), s.top.filter((x) => whole(x) === null)];
  if (!q || s.below.length || letters.length !== 1 || letters[0]!.k !== "bin" || letters[0]!.op !== "^" || letters[0]!.a.k !== "sym" || whole(letters[0]!.b) !== 2n) return null;
  const p = s.top.reduce((n, x) => n * (whole(x) ?? 1n), 1n);
  let [out, m] = [1n, p * q];
  for (let i = 2n; i * i <= m && i < 10000n; i++) while (m % (i * i) === 0n) [out, m] = [out * i, m / (i * i)];
  if (m === 1n) return null;
  const g = gcd(out, q);
  const root = call("√", num(String(m)));
  const lead = times([...(out === g ? [] : [num(String(out / g))]), root, { k: "sym", name: v }]);
  const b = num(String(q / g));
  // 1/(2·√(p·q)) is √(m)/(2·out·m).
  const [n, over1] = [k.reduce((x, y) => x * whole(y)!, 1n), d.reduce((x, y) => x * whole(y)!, 2n * out * m)];
  const c = gcd(n, over1);
  const made = over(times([...(n === c ? [] : [num(String(n / c))]), root, call("ln", over(abs(bin("+", lead, b)), abs(bin("-", lead, b))))]), num(String(over1 / c)));
  return sign.neg ? made : { k: "neg", a: made };
}

/** Two logarithms with the same decimal in front, of opposite signs, as one: −0.5·ln(|x−10.|/|x|). */
export function decimalLogs(f: Ast, v: string, out: Ast): Ast {
  const ts = spreadOut(out);
  if (!ts || ts.length > 2) return out;
  const logs = ts.map(({ neg, t }) => {
    const { top, below, sign } = factorsOf(t);
    const at = top.find((x) => x.k === "call" && x.f === "ln") as Extract<Ast, { k: "call" }> | undefined;
    const rest = top.filter((x) => x !== at);
    return at && !below.length && rest.length < 2 && rest.every((x) => x.k === "num") ? { neg: neg !== sign.neg, c: rest[0] ?? num("1"), of: at.args[0]! } : null;
  });
  const [one, two] = logs;
  if (!one || (ts.length === 2 && (!two || two.neg === one.neg || print(two.c) !== print(one.c)))) return out;
  const both = two ? [one.of, two.of] : one.of.k === "bin" && one.of.op === "/" ? [one.of.a, one.of.b] : [];
  const [p, q] = (one.neg ? both.reverse() : both) as [Ast, Ast];
  if (!p || !q || [p, q].some((x) => x.k !== "call" || x.f !== "abs")) return out;
  const minus = turned(f, v, (p as Extract<Ast, { k: "call" }>).args[0]!, (q as Extract<Ast, { k: "call" }>).args[0]!);
  const log = call("ln", minus ? over(q, p) : over(p, q));
  const t = one.c.k === "num" && Number(one.c.v) === 1 ? log : times([one.c, log]);
  return minus ? { k: "neg", a: t } : t;
}

/** ln(x²+4)/2 goes before tan⁻¹(x/2)/2, unless the angle has a bracket and the logarithm no fraction. */
function logFirst(out: Ast): Ast {
  if (!isSum(out)) return out;
  const ts = terms(out);
  const of = ({ t }: Term, f: string) => factorsOf(t).top.find((x) => x.k === "call" && x.f === f) as Extract<Ast, { k: "call" }> | undefined;
  const at = ts.findIndex((x) => !x.neg && of(x, "ln") && factorsOf(x.t).top.length < 3);
  if (at < 1) return out;
  const ratio = of(ts[at]!, "ln")!.args[0]!.k === "bin" && (of(ts[at]!, "ln")!.args[0]! as Extract<Ast, { k: "bin" }>).op === "/";
  const before = ts.slice(0, at);
  if (!before.every((x) => of(x, "tan⁻¹") && (ratio || !/[+-]/.test(print(of(x, "tan⁻¹")!))))) return out;
  return sum([ts[at]!, ...before, ...ts.slice(at + 1)]);
}

/** Giac's antiderivative out of f, by v, written so. */
export function integralWritten(f: Ast, v: string, out: Ast): Ast {
  // 3·sec(x) is 3/cos(x).
  const over1 = (x: Ast): Ast => (x.k === "call" && x.args.length === 1 && (x.f === "sec" || x.f === "csc") ? bin("/", num("1"), call(x.f === "sec" ? "cos" : "sin", x.args[0]!)) : x);
  const table = reciprocal(canonical(mapAst(f, over1)), v);
  if (table) return canonical(table);
  const waved = productOfWaves(canonical(f), v) ?? wavePowers(canonical(f), v);
  if (waved) return waved;
  const tidy = halfAngles(rootLogs(out, v), f);
  const formed = rootsApart(canonical(f), v) ?? integralByForm(canonical(f), v, tidy);
  if (formed) return formed;
  const now = oneLog(tidy, f, v);
  return logFirst(print(now) === print(out) ? out : canonical(now));
}
