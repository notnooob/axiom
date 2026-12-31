// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Antiderivatives that depend on what was integrated (each form checked on a
 * real CX II CAS): ∫√(5−3·x) is −2·(5−3·x)^(3/2)/9, ∫ln(5·x) is
 * x·ln(x)+(ln(5)−1)·x, ∫x²·cos(x) is 2·x·cos(x)+(x²−2)·sin(x) and
 * ∫x·ℯ^(3·x) is (x/3−1/9)·ℯ^(3·x). A number outside, 3·x·cos(x), comes out in
 * front of the whole answer. Pure; Giac's own antiderivative is `out`.
 */
import { mapAst, num, type Ast } from "../math/ast";
import { print } from "../math/print";
import { canonical, orderSum } from "./canonical";
import { spreadOut } from "./mixed";
import { content, factorsOf, isSum, over, powers, raised, sum, terms, times, whole, type Term } from "./roots";

const bin = (op: "+" | "-" | "*" | "/" | "^", a: Ast, b: Ast): Ast => ({ k: "bin", op, a, b });
const call = (f: string, a: Ast): Ast => ({ k: "call", f, args: [a] });
const isCall = (a: Ast, ...fs: string[]): a is Extract<Ast, { k: "call" }> => a.k === "call" && a.args.length === 1 && fs.includes(a.f);
const has = (a: Ast, test: (x: Ast) => boolean): boolean => {
  let found = false;
  mapAst(a, (x) => (test(x) && (found = true), x));
  return found;
};
const gcd = (m: bigint, n: bigint): bigint => (n ? gcd(n, m % n) : m < 0n ? -m : m);

/** n/d in lowest terms, d above 0. */
type Ratio = { n: bigint; d: bigint };
const ratio = (n: bigint, d = 1n): Ratio => {
  const g = gcd(n, d) || 1n;
  return d < 0n ? { n: -n / g, d: -d / g } : { n: n / g, d: d / g };
};
const mul = (a: Ratio, b: Ratio): Ratio => ratio(a.n * b.n, a.d * b.d);
const inverse = (a: Ratio): Ratio => ratio(a.d, a.n);
const ONE = ratio(1n);
/** n/d·xs, 1 left out. */
const term = ({ n, d }: Ratio, xs: Ast[], below: Ast[] = []): Term => {
  const m = n < 0n ? -n : n;
  return { neg: n < 0n, t: over(times([...(m === 1n && xs.length ? [] : [num(String(m))]), ...xs]), times([...(d === 1n ? [] : [num(String(d))]), ...below])) };
};
const signed = ({ neg, t }: Term): Ast => (neg ? { k: "neg", a: t } : t);

/** A factor or a term as its number and the rest of it. */
function numbered(a: Ast): { c: Ratio; top: Ast[]; below: Ast[] } {
  const { top, below, sign } = factorsOf(a);
  const product = (xs: Ast[]) => xs.reduce((n, x) => n * (whole(x) ?? 1n), 1n);
  return { c: ratio(sign.neg ? -product(top) : product(top), product(below)), top: top.filter((x) => whole(x) === null), below: below.filter((x) => whole(x) === null) };
}

/** A product with its numbers multiplied and what's above and below the bar cancelled: k·x/k² is x/k. */
function reduced(top: Ast[], below: Ast[], neg = false): Term {
  const m = numbered(over(times(top), times(below)));
  const [up, down] = [powers(m.top), powers(m.below)];
  const left = (ps: typeof up, qs: typeof up) => [...ps].flatMap(([key, { of, n }]) => raised(of, n - Math.min(n, qs.get(key)?.n ?? 0)));
  return term(neg ? ratio(-m.c.n, m.c.d) : m.c, left(up, down), left(down, up));
}

/** m·v+b with whole or fraction numbers. */
function line(u: Ast, v: string): { m: Ratio; b: Ratio } | null {
  const ts = spreadOut(u);
  if (!ts || ts.length > 2) return null;
  const at: { m?: Ratio; b?: Ratio } = {};
  for (const x of ts) {
    const { c, top, below } = numbered(signed(x));
    if (below.length || top.length > 1 || (top[0] && !(top[0].k === "sym" && top[0].name === v))) return null;
    at[top.length ? "m" : "b"] = c;
  }
  return at.m ? { m: at.m, b: at.b ?? ratio(0n) } : null;
}

/** The terms inside one bracket with what they share in front, and the sign of the first: −2·(3·x·cos(3·x)−sin(3·x))/9. */
function outside(ts: Term[]): Ast {
  const { p, q, shared, v } = content(sum(ts));
  const inner = terms(v ?? num("1"));
  const flip = inner[0]!.neg;
  return signed(term(ratio(flip ? -p : p, q), [...shared, sum(inner.map((x) => (flip ? { ...x, neg: !x.neg } : x)))]));
}

type Parts = { k: { c: Ratio; top: Ast[]; below: Ast[] }; top: Ast[]; below: Ast[]; alone: boolean };

/** √(u) and u^(3/2) of a line: a power of the same bracket, and x·√(x+1) is 2·(x+1)^(3/2)·(3·x−2)/15. */
function rootOfLine({ k, top, below }: Parts, v: string): Ast | null {
  if (below.length || top.length > 2) return null;
  const at = top.findIndex((x) => isCall(x, "√") || (x.k === "bin" && x.op === "^" && x.b.k === "bin" && x.b.op === "/" && whole(x.b.b) === 2n && whole(x.b.a) !== null));
  const x = top[at];
  if (!x) return null;
  const [u, p] = isCall(x, "√") ? [x.args[0]!, 1n] : [(x as Extract<Ast, { k: "bin" }>).a, whole(((x as Extract<Ast, { k: "bin" }>).b as Extract<Ast, { k: "bin" }>).a)!];
  // √(4−2·x) is √(−2·(x−2)), and keeps its brackets.
  const wide = spreadOut(u);
  const c = wide && wide.length > 1 ? content(sum(wide)) : null;
  // √(2·x) is √(2)·√(x).
  if (!wide || (!c && !print(wide[0]!.t).match(/^[^*/]+$/)) || (c && (c.p !== 1n || c.q !== 1n || c.shared.length))) return null;
  const by = (n: bigint) => bin("^", u, bin("/", num(String(n)), num("2")));
  const other = top.find((_, i) => i !== at);
  if (!other) {
    const mine = spreadOut(u)?.filter(({ t }) => has(t, (y) => y.k === "sym" && y.name === v));
    const m = mine?.length === 1 ? numbered(signed(mine[0]!)) : null;
    if (!m || m.below.length || m.top.length !== 1 || m.top[0]!.k !== "sym") return null;
    return signed(term(mul(k.c, mul(ratio(2n, p + 2n), inverse(m.c))), [...k.top, by(p + 2n)], k.below));
  }
  const [a, w] = [line(u, v), line(other, v)];
  if (!a || !w || a.m.n < 0n || !a.b.n || a.m.d !== 1n || a.b.d !== 1n || w.m.d !== 1n || w.b.d !== 1n) return null;
  // ∫(c·x+d)·u^(p/2) is 2·u^(p/2+1)·((p+2)·a·c·x−2·c·b+(p+4)·a·d)/(a²·(p+2)·(p+4)).
  const inner = [ratio((p + 2n) * a.m.n * w.m.n), ratio((p + 4n) * a.m.n * w.b.n - 2n * w.m.n * a.b.n)];
  const g = gcd(inner[0]!.n, inner[1]!.n);
  if (!inner[1]!.n) return null;
  const bracket = sum([term(ratio(inner[0]!.n / g), [{ k: "sym", name: v }]), term(ratio(inner[1]!.n / g), [])]);
  return canonical(signed(term(mul(k.c, ratio(2n * g, a.m.n * a.m.n * (p + 2n) * (p + 4n))), [...k.top, by(p + 2n), bracket], k.below)));
}

/** ln(m·x+b), and x^n·ln(m·x): the number inside is a logarithm of its own. */
function lnOfLine({ k, top, below, alone }: Parts, v: string): Ast | null {
  const log = top.find((x) => isCall(x, "ln"));
  if (!log || below.length || top.length > 2) return null;
  const at = line((log as Extract<Ast, { k: "call" }>).args[0]!, v);
  const other = [...powers(top.filter((x) => x !== log)).values()][0];
  if (!at || (other && !(other.of.k === "sym" && other.of.name === v))) return null;
  const X: Ast = { k: "sym", name: v };
  const n = BigInt((other?.n ?? 0) + 1);
  if (!at.b.n) {
    if (at.m.n < 0n || (alone && at.m.n === at.m.d)) return null;
    if (!alone) return canonical(signed(term(mul(k.c, ratio(1n, n * n)), [...k.top, ...raised(X, Number(n)), sum([term(ratio(n), [log]), term(ratio(-1n), [])])], k.below)));
    const { n: p, d: q } = at.m;
    const inside: Term = p === 1n ? { neg: true, t: canonical(call("ln", num(String(q)))) } : { neg: false, t: canonical(call("ln", over(num(String(p)), num(String(q))))) };
    const bracket = sum([{ neg: inside.neg, t: reduced([inside.t], [num(String(n))]).t }, term(ratio(-1n, n * n), [])]);
    return sum([term(ratio(1n, n), [...raised(X, Number(n)), call("ln", X)]), { neg: false, t: times([bracket, ...raised(X, Number(n))]) }]);
  }
  if (other) return null;
  // What the bracket shares is outside it: 2·x+4 is x+2, and ln(2) beside the x.
  const g = ratio(gcd(at.m.n * at.b.d, at.b.n * at.m.d), at.m.d * at.b.d);
  const [m, b] = [mul(at.m, inverse(g)), mul(at.b, inverse(g))];
  const down = m.n < 0n;
  if (down && g.n !== g.d) return null;
  const size = down ? ratio(-m.n) : m;
  const w = sum([term(size, [X]), term(down ? ratio(-b.n) : b, [])]);
  const first = term(inverse(size), [w, call("ln", down ? { k: "neg", a: w } : w)]);
  if (g.n === g.d) {
    const ts: Term[] = [first, { neg: true, t: X }];
    return alone ? sum(ts) : k.top.length || k.below.length || size.n !== 1n ? null : signed(term(k.c, [sum(ts)]));
  }
  if (!alone) return null;
  const own: Term = g.n === 1n ? { neg: true, t: canonical(call("ln", num(String(g.d)))) } : { neg: false, t: canonical(call("ln", over(num(String(g.n)), num(String(g.d))))) };
  return sum([first, { neg: false, t: times([sum([own, term(ratio(-1n), [])]), X]) }]);
}

/** ln(x²+9): x·ln(x²+9)+2·(3·tan⁻¹(x/3)−x), what the last two share in front of them. */
function lnOfSquare({ top, below, alone }: Parts, out: Ast): Ast | null {
  if (!alone || below.length || top.length !== 1 || !isCall(top[0]!, "ln")) return null;
  const ts = spreadOut(out);
  if (ts?.length !== 3) return null;
  const is = (f: string) => ts.find(({ t }) => factorsOf(t).top.some((x) => isCall(x, f)));
  const [log, angle] = [is("ln"), is("tan⁻¹")];
  const rest = ts.find((x) => x !== log && x !== angle);
  if (!log || !angle || !rest || log.neg || angle.neg || !rest.neg) return null;
  const { p, q, v } = content(sum([angle, rest]));
  if (p === 1n || !v) return null;
  return sum([log, term(ratio(p, q), [v])]);
}

/** Terms by the function in each, cos(u) before sin(u); null where one has another function of v in it. */
function wavesOf(ts: Term[], v: string): { f: Ast; ts: Term[]; degree: number }[] | null {
  const groups = new Map<string, { f: Ast; ts: Term[]; degree: number }>();
  for (const x of ts) {
    const { top, below, sign } = factorsOf(x.t);
    const f = top.find((y) => isCall(y, "sin", "cos"));
    const rest = top.filter((y) => y !== f);
    const p = powers(rest).get(v)?.n ?? 0;
    if (!f || below.some((y) => has(y, (z) => z.k === "sym" && z.name === v)) || [...powers(rest).keys()].some((key) => key !== v && has(rest.find((y) => print(y).includes(key)) ?? num("1"), (z) => z.k === "sym" && z.name === v))) return null;
    const key = print(f);
    const mine = groups.get(key) ?? { f, ts: [], degree: 0 };
    mine.ts.push({ neg: x.neg !== sign.neg, t: over(times(rest), times(below)) });
    mine.degree = Math.max(mine.degree, p);
    groups.set(key, mine);
  }
  const out = [...groups.values()].sort((p, q) => (p.f as Extract<Ast, { k: "call" }>).f.localeCompare((q.f as Extract<Ast, { k: "call" }>).f));
  return out.length === 2 && out[0]!.f.k === "call" && out[1]!.f.k === "call" && out[0]!.f.f !== out[1]!.f.f && print(out[0]!.f.args[0]!) === print(out[1]!.f.args[0]!) ? out : null;
}

/** A polynomial times sin(m·x) or cos(m·x): the cosines together and then the sines. */
function polynomialWaves({ top, below, alone }: Parts, v: string, out: Ast): Ast | null {
  if (below.length || top.length < 2 || top.filter((x) => isCall(x, "sin", "cos")).length !== 1 || top.some((x) => has(x, (y) => y.k === "call" && !isCall(y, "sin", "cos")) || (x.k === "bin" && x.op === "^" && whole(x.b) === null))) return null;
  const ts = spreadOut(out);
  const groups = ts && wavesOf(ts, v);
  if (!groups) return null;
  // Over a power of π it stays one fraction.
  if (groups.some((g) => g.ts.length > 1) && ts.some((x) => factorsOf(x.t).below.some((y) => whole(y) === null && has(y, (z) => z.k === "sym" && z.name === "π")))) return null;
  const leading = (g: (typeof groups)[number]) => g.ts.find((x) => (powers(factorsOf(x.t).top).get(v)?.n ?? 0) === g.degree)!;
  const spread = (xs: Term[]) => (xs.length === 1 ? null : orderSum(sum(xs.map(({ neg, t }) => ({ neg, t: canonical(t) }))), false));
  const both = (gs: typeof groups, factor: boolean): Term[] => {
    const most = Math.max(...gs.map((g) => g.degree));
    return gs.map(({ f, ts: xs, degree }) => {
      const whole1 = spread(xs);
      if (!whole1) return { neg: xs[0]!.neg, t: canonical(times([xs[0]!.t, f])) };
      if (degree === most || !factor) return { neg: false, t: times([whole1, f]) };
      // The part that was integrated again has its number and its x in front.
      const c = content(whole1);
      return { neg: false, t: canonical(signed(term(ratio(c.p, c.q), [...c.shared, c.v!, f]))) };
    });
  };
  if (alone) {
    const made = both(groups, true);
    return sum(made[0]!.neg && !made[1]!.neg ? [made[1]!, made[0]!] : made);
  }
  const c = content(sum(ts));
  if (!c.v) return null;
  const inner = wavesOf(spreadOut(c.v) ?? [], v);
  if (!inner) return null;
  const lead = leading(inner[0]!).neg;
  const made = both(lead ? inner.map((g) => ({ ...g, ts: g.ts.map((x) => ({ ...x, neg: !x.neg })) })) : inner, false);
  return signed(term(ratio(lead ? -c.p : c.p, c.q), [...c.shared, sum(made)]));
}

/** x·ℯ^(3·x) is (x/3−1/9)·ℯ^(3·x), and ℯ^x·sin(x) two terms, ℯ^x in each. */
function besidePower({ alone }: Parts, v: string, out: Ast): Ast | null {
  if (isSum(out)) return null;
  const { top, below, sign } = factorsOf(out);
  const mine = (x: Ast) => has(x, (y) => y.k === "sym" && y.name === v);
  const [power, bracket] = [top.find((x) => mine(x) && x.k === "bin" && x.op === "^" && mine(x.b)), top.find((x) => mine(x) && isSum(x))];
  if (!power || !bracket || power.k !== "bin" || below.some(mine) || top.filter(mine).length !== 2) return null;
  const others = top.filter((x) => x !== power && x !== bracket);
  const parts = terms(bracket).map(({ neg, t }) => {
    const f = factorsOf(t);
    const wave = f.top.find((x) => isCall(x, "sin", "cos")) as Extract<Ast, { k: "call" }> | undefined;
    return { wave, made: (xs: Ast[]): Term => reduced([...others, ...f.top.filter((x) => x !== wave), ...xs, ...(wave ? [wave] : [])], [...below, ...f.below], neg !== (sign.neg !== f.sign.neg)) };
  });
  const each = parts.map((x) => x.made([]));
  if (!parts.every((x) => x.wave)) return alone && !parts.some((x) => x.wave) ? times([sum(each), power]) : null;
  if (!alone) {
    const [first, ...rest] = [...each].sort((p, q) => print(p.t).indexOf("cos(") - print(q.t).indexOf("cos(")).sort((p, q) => Number(/sin\(/.test(print(p.t))) - Number(/sin\(/.test(print(q.t))));
    const c = content(sum([first!, ...rest]));
    if (!c.v) return null;
    const inner = terms(c.v);
    const flip = inner[0]!.neg;
    return signed(term(ratio(flip ? -c.p : c.p, c.q), [...c.shared, power, sum(inner.map((x) => (flip ? { ...x, neg: !x.neg } : x)))]));
  }
  const lead = (ts: Term[]) => (ts[0]!.neg && ts.length === 2 && !ts[1]!.neg ? [ts[1]!, ts[0]!] : ts);
  const plain = (x: Ast) => x.k === "sym";
  return !plain(parts[0]!.wave!.args[0]!) || plain(power.b) ? sum(lead(parts.map((x) => x.made([power])))) : times([sum(lead(each)), power]);
}

/** Powers of ln(x), and √(x)·ln(x): x·(ln(x)²−2·ln(x)+2). */
function lnPowers({ top, below }: Parts, v: string, out: Ast): Ast | null {
  const X = (x: Ast) => x.k === "sym" && x.name === v;
  const log = (x: Ast) => isCall(x, "ln") && X(x.args[0]!);
  const [ps, all] = [powers(top), [...top, ...below]];
  const mine = [...ps.values()].find((p) => log(p.of));
  const half = all.some((x) => (isCall(x, "√") && X(x.args[0]!)) || (x.k === "bin" && x.op === "^" && X(x.a) && x.b.k === "bin" && x.b.op === "/"));
  if (!mine || (mine.n < 2 && !half) || below.some((x) => !(isCall(x, "√") && X(x.args[0]!))) || !all.every((x) => log(x) || (x.k === "bin" && log(x.a)) || X(x) || (x.k === "bin" && X(x.a)) || (isCall(x, "√") && X(x.args[0]!)))) return null;
  const ts = spreadOut(out);
  const c = ts && ts.length > 1 ? content(sum(ts)) : null;
  return c?.v && c.shared.length ? canonical(signed(term(ratio(c.p, c.q), [...c.shared, c.v]))) : null;
}

/** tan(u)² and 1/tan(u)² over the cosine and the sine, and x over cos(u)² or sin(u)². */
function squaredTangent({ k, top, below, alone }: Parts, v: string): Ast | null {
  const [up, down] = [[...powers(top).values()], [...powers(below).values()]];
  const twice = (ps: typeof up, ...fs: string[]) => ps.find((p) => p.n === 2 && isCall(p.of, ...fs))?.of as Extract<Ast, { k: "call" }> | undefined;
  const X: Ast = { k: "sym", name: v };
  const tangent = up.length === 1 && !down.length ? twice(up, "tan") : undefined;
  const cot = (!up.length && down.length === 1 ? twice(down, "tan") : undefined) ?? (up.length === 1 && down.length === 1 && twice(up, "cos") && twice(down, "sin") && print(twice(up, "cos")!.args[0]!) === print(twice(down, "sin")!.args[0]!) ? twice(down, "sin") : undefined);
  const u = (tangent ?? cot)?.args[0];
  if (u) {
    const m = numbered(u);
    const [s, c] = [call("sin", u), call("cos", u)];
    if (m.below.length || m.c.n < 0n || m.top.filter((x) => x.k === "sym" && x.name === v).length !== 1 || m.top.some((x) => x.k !== "sym")) return null;
    const rest = m.top.filter((x) => !(x.k === "sym" && x.name === v));
    const long = term(ratio(m.c.n), [...rest, X, tangent ? c : s]);
    const short = term(ratio(m.c.d), [tangent ? s : c]);
    const inner = tangent ? sum([long, { ...short, neg: true }]) : sum([short, long]);
    return signed(term(mul(k.c, ratio(-1n, m.c.n)), [...k.top, inner], [...k.below, ...rest, tangent ? c : s]));
  }
  const of = up.length === 1 && up[0]!.n === 1 && up[0]!.of.k === "sym" && down.length === 1 && alone ? twice(down, "sin", "cos") : undefined;
  const m = of && line(of.args[0]!, v);
  if (!of || !m || m.b.n || m.m.d !== 1n || m.m.n < 0n) return null;
  const other = call(of.f === "sin" ? "cos" : "sin", of.args[0]!);
  const inner = sum([{ neg: false, t: times([of, call("ln", call("abs", of))]) }, term(ratio(of.f === "sin" ? -m.m.n : m.m.n), [X, other])]);
  return over(inner, times([...(m.m.n === 1n ? [] : [num(String(m.m.n ** 2n))]), of]));
}

/** The function before x·√(x²+4)/2, and cos(x)²/4 before x·sin(x)·cos(x)/2. */
function functionFirst({ top, below, alone }: Parts, v: string, out: Ast): Ast | null {
  const wide = spreadOut(out);
  const rooted = !below.length && top.filter((x) => isCall(x, "√")).length === 1 && top.every((x) => isCall(x, "√") || (x.k === "sym" ? x.name === v : x.k === "bin" && x.op === "^" && x.a.k === "sym"));
  const ts = rooted && wide && wide.length > 2 ? terms(out) : wide;
  if (!ts || ts.length < 2) return null;
  const factors = ({ t }: Term) => factorsOf(t).top;
  const squared = (x: Term) => factors(x).some((y) => y.k === "bin" && y.op === "^" && isCall(y.a, "cos")) && !factors(x).some((y) => y.k === "sym" && y.name === v);
  const waved = !rooted && !below.length && top.length === 2 && ts.length === 3 && top.some((x) => x.k === "sym") && top.some((x) => x.k === "bin" && x.op === "^" && isCall(x.a, "sin", "cos"));
  const first = rooted && ts.length === 2 ? ts.find((x) => factors(x).some((y) => isCall(y, "ln", "sin⁻¹")) && factors(x).every((y) => whole(y) !== null || isCall(y, "ln", "sin⁻¹"))) : waved ? ts.find(squared) : undefined;
  if (!first || (rooted && first.neg)) return null;
  const now = [first, ...ts.filter((x) => x !== first)].map(({ neg, t }) => ({ neg, t: canonical(t) }));
  return alone ? sum(now) : outside(now);
}

/** sin(a·x)·cos(b·x) and its like, by the sum and the difference of the angles: −(cos(3·x)+3·cos(x))/6 for sin(2·x)·cos(x). */
export function productOfWaves(f: Ast, v: string): Ast | null {
  const { top, below, sign } = factorsOf(f);
  const mine = (x: Ast) => has(x, (y) => y.k === "sym" && y.name === v);
  const waves = top.filter(mine) as Extract<Ast, { k: "call" }>[];
  if (waves.length !== 2 || below.some(mine) || !waves.every((x) => isCall(x, "sin", "cos"))) return null;
  const at = waves.map((x) => line(x.args[0]!, v));
  if (at.some((x) => !x || x.b.n || x.m.d !== 1n || x.m.n < 1n) || at[0]!.m.n === at[1]!.m.n) return null;
  const k = numbered(over(times(top.filter((x) => !mine(x))), times(below)));
  if (sign.neg) k.c = ratio(-k.c.n, k.c.d);
  // The sine first; of two alike, the larger angle.
  const swap = waves[0]!.f === waves[1]!.f ? at[0]!.m.n < at[1]!.m.n : waves[0]!.f === "cos";
  const [p, q] = (swap ? [1, 0] : [0, 1]).map((i) => ({ f: waves[i]!.f, m: at[i]!.m.n })) as [{ f: string; m: bigint }, { f: string; m: bigint }];
  const angle = (m: bigint): Ast => times([...(m === 1n || m === -1n ? [] : [num(String(m < 0n ? -m : m))]), { k: "sym", name: v }]);
  const [plus, minus] = [p.m + q.m, p.m - q.m];
  const mixed = p.f !== q.f;
  // sin·cos: −cos((a+b)·x)/(2·(a+b))−cos((a−b)·x)/(2·(a−b)); cos·cos and sin·sin the same with sines.
  const wave = (m: bigint, s: bigint) => term(mul(k.c, ratio(s, 2n * m)), [...k.top, call(mixed ? "cos" : "sin", angle(m))], k.below);
  return outside([wave(plus, mixed || p.f === "sin" ? -1n : 1n), wave(minus, mixed ? -1n : 1n)]);
}

/** The antiderivative of f by v in the form f gives it, or null where Giac's goes on as it is. */
export function integralByForm(f: Ast, v: string, out: Ast): Ast | null {
  const { top: up, below: down, sign } = factorsOf(f);
  // sec(x)² is 1/cos(x)², csc(x)² 1/sin(x)² and cot(x)² 1/tan(x)².
  const under = (x: Ast): Ast | null => (isCall(x, "sec", "csc", "cot") ? call(x.f === "sec" ? "cos" : x.f === "csc" ? "sin" : "tan", x.args[0]!) : x.k === "bin" && x.op === "^" && whole(x.b) !== null && under(x.a) ? { ...x, a: under(x.a)! } : null);
  const [top, below] = [up.filter((x) => !under(x)), [...down, ...up.flatMap((x) => under(x) ?? [])]];
  const mine = (x: Ast) => has(x, (y) => y.k === "sym" && y.name === v);
  const k = numbered(over(times(top.filter((x) => !mine(x))), times(below.filter((x) => !mine(x)))));
  if (sign.neg) k.c = ratio(-k.c.n, k.c.d);
  const p: Parts = { k, top: top.filter(mine), below: below.filter(mine), alone: k.c.n === ONE.n && k.c.d === ONE.d && !k.top.length && !k.below.length };
  if (!p.top.length && !p.below.length) return null;
  return (
    rootOfLine(p, v) ?? lnOfLine(p, v) ?? lnOfSquare(p, out) ?? polynomialWaves(p, v, out) ?? besidePower(p, v, out) ?? lnPowers(p, v, out) ?? squaredTangent(p, v) ?? functionFirst(p, v, out)
  );
}

/** A second or later derivative with a sine or a cosine in two terms has them together: 4·x·cos(x)+(2−x²)·sin(x). */
export function wavesTogether(out: Ast, v: string): Ast {
  if (!isSum(out) || !/(sin|cos)\(/.test(print(out))) return out;
  const ts = spreadOut(out);
  const groups = ts && ts.length > 2 ? wavesOf(ts, v) : null;
  if (!groups) return out;
  const made = groups.map(({ f, ts: xs }): Term => (xs.length === 1 ? { neg: xs[0]!.neg, t: canonical(times([xs[0]!.t, f])) } : { neg: false, t: times([orderSum(sum(xs.map(({ neg, t }) => ({ neg, t: canonical(t) }))), false), f]) }));
  return sum(made[0]!.neg && !made[1]!.neg ? [made[1]!, made[0]!] : made);
}

/** x·√(x+1)'s derivative has the root before the fraction, √(x+1)+x/(2·√(x+1)); √(x)·(x+3)'s is one fraction, 3·(x+1)/(2·√(x)). */
export function rootsOfProduct(out: Ast, v: string): Ast {
  if (!isSum(out)) return out;
  const ts = terms(out);
  if (ts.length !== 2 || ts.some((x) => x.neg)) return out;
  const rootOf = (xs: Ast[]) => xs.find((x) => isCall(x, "√"));
  const [p, q] = ts.map((x) => factorsOf(x.t)) as [ReturnType<typeof factorsOf>, ReturnType<typeof factorsOf>];
  const [r, s] = [rootOf(p.below) ?? rootOf(p.top), rootOf(q.top) ?? rootOf(q.below)];
  const X = (x: Ast) => x.k === "sym" && x.name === v;
  if (r && s && rootOf(p.below) && rootOf(q.top) && print(r) === print(s) && isSum((r as Extract<Ast, { k: "call" }>).args[0]!)) return sum([ts[1]!, ts[0]!]);
  // Over the root of the variable itself, with nothing else under it.
  const under = rootOf(p.below) ? p : rootOf(q.below) ? q : null;
  const other = under === p ? ts[1]! : ts[0]!;
  const root = under && (rootOf(under.below) as Extract<Ast, { k: "call" }>);
  if (!under || !root || !X(root.args[0]!) || under.below.some((x) => x !== root && whole(x) === null)) return out;
  const lifted = mapAst(times([other.t, root]), (x) => {
    if (x.k !== "bin" || x.op !== "*") return x;
    const fs = factorsOf(x);
    const half = fs.top.filter((y) => (isCall(y, "√") && X(y.args[0]!)) || (y.k === "bin" && y.op === "^" && X(y.a) && y.b.k === "bin" && y.b.op === "/" && whole(y.b.b) === 2n));
    if (half.length !== 2) return x;
    const n = half.reduce((m, y) => m + (y.k === "call" ? 1n : (whole(((y as Extract<Ast, { k: "bin" }>).b as Extract<Ast, { k: "bin" }>).a) ?? 0n)), 0n);
    return over(times([...fs.top.filter((y) => !half.includes(y)), ...raised({ k: "sym", name: v }, Number(n / 2n))]), times(fs.below));
  });
  if (has(lifted, (x) => isCall(x, "√"))) return out;
  const d = under.below.reduce((m, x) => m * (whole(x) ?? 1n), 1n);
  const above = spreadOut(sum([{ neg: false, t: times([num(String(d)), lifted]) }, { neg: false, t: times(under.top) }]));
  if (!above || above.some(({ t }) => factorsOf(t).below.length || factorsOf(t).top.some((x) => whole(x) === null && !X(x) && !(x.k === "bin" && x.op === "^" && X(x.a))))) return out;
  return canonical(over(orderSum(sum(above), false), times(under.below)));
}
