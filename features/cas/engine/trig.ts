// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * sin, cos and tan of one angle brought together, as the handheld brings them
 * (each rule checked on a real CX II CAS), and sinh, cosh and tanh:
 *
 * - in a product, tan(u)·cos(u) is sin(u), sin(u)²/cos(u)² is tan(u)² and
 *   sin(2·u)/cos(u) is 2·sin(u), where sin(u)/cos(u)² stays;
 * - in a sum, sin(u)²+cos(u)² is 1 and 1−sin(u)² is cos(u)², each times
 *   anything: x−x·sin(u)², tan(u)²+1, tan(u)+1/tan(u), 1/cos(u)−cos(u), and
 *   sin(u)⁴−cos(u)⁴ is sin(u)²−cos(u)²;
 * - other numbers of them leave one square: 3·sin(u)²+2·cos(u)² is sin(u)²+2,
 *   cos(u)²−sin(u)² is 2·cos(u)²−1, and 3−2·sin(u)² is 2·cos(u)²+1.
 */
import { call, mapAst, num, type Ast } from "../math/ast";
import { print } from "../math/print";
import { canonical } from "./canonical";
import { factorsOf, isSum, over, raised, sum, terms, times, whole, type Term } from "./roots";

/** Of one angle: how many of sin, cos and tan are multiplied; h for the hyperbolic ones. */
type Trig = { u: Ast; h: boolean; s: number; c: number; t: number };
/** n/d · trig · the rest, each to a power (below the bar when negative). */
type Part = { n: bigint; d: bigint; trig: Map<string, Trig>; rest: Map<string, { of: Ast; n: number }> };

const NAMES: Record<string, ["s" | "c" | "t", boolean]> = { sin: ["s", false], cos: ["c", false], tan: ["t", false], sinh: ["s", true], cosh: ["c", true], tanh: ["t", true] };
const gcd = (m: bigint, n: bigint): bigint => (n ? gcd(n, m % n) : m < 0n ? -m : m);
const key = (a: Ast) => print(canonical(a));

function parted(a: Ast, neg = false): Part {
  const { top, below, sign } = factorsOf(a);
  const p: Part = { n: neg !== sign.neg ? -1n : 1n, d: 1n, trig: new Map(), rest: new Map() };
  for (const [xs, side] of [[top, 1], [below, -1]] as const)
    for (const x of xs) {
      const k = whole(x);
      if (k !== null) {
        side > 0 ? (p.n *= k) : (p.d *= k);
        continue;
      }
      if (x.k === "num" && Number(x.v) === 0) p.n = 0n;
      const e = x.k === "bin" && x.op === "^" ? whole(x.b) : null;
      const [of, n] = e !== null && e < 100n && x.k === "bin" ? [x.a, side * Number(e)] : [x, side];
      const f = of.k === "call" && of.args.length === 1 ? NAMES[of.f] : undefined;
      if (f && of.k === "call") {
        const at = `${f[1] ? "h" : ""}${print(of.args[0]!)}`;
        const t = p.trig.get(at) ?? { u: of.args[0]!, h: f[1], s: 0, c: 0, t: 0 };
        p.trig.set(at, { ...t, [f[0]]: t[f[0]] + n });
      } else p.rest.set(key(of), { of, n: (p.rest.get(key(of))?.n ?? 0) + n });
    }
  return p;
}

/** tan as sin over cos, so every one of an angle is a power of those two. */
const plainly = (p: Part): Part => ({ ...p, trig: new Map([...p.trig].map(([k, { s, c, t, ...x }]) => [k, { ...x, s: s + t, c: c - t, t: 0 }])) });

function written(p: Part): Term {
  const g = gcd(p.n, p.d) || 1n;
  const [n, d] = [(p.n < 0n ? -p.n : p.n) / g, p.d / g];
  const [top, below]: [Ast[], Ast[]] = [[], []];
  const put = (of: Ast, k: number) => (k > 0 ? top : below).push(...raised(of, Math.abs(k)));
  for (const { of, n: k } of p.rest.values()) put(of, k);
  for (const { u, h, s, c, t } of p.trig.values()) {
    const of = (f: string): Ast => ({ k: "call", f: h ? `${f}h` : f, args: [u] });
    if (!t && s && s === -c) put(of("tan"), s);
    else for (const [f, k] of [["sin", s], ["cos", c], ["tan", t]] as const) put(of(f), k);
  }
  return { neg: p.n < 0n, t: p.n === 0n ? num("0") : over(times([...(n === 1n && top.length ? [] : [num(String(n))]), ...top]), times(d === 1n ? below : [num(String(d)), ...below])) };
}

/** A product or quotient of them; null where nothing in it comes together. */
function product(p: Part): Part | null {
  let made = false;
  const trig = new Map(p.trig);
  let { n, d } = p;
  // sin(2·u) beside what it's made of.
  for (const [at, w] of p.trig) {
    if (w.h || !w.s || w.c || w.t) continue;
    for (const [k, v] of trig) {
      if (k === at || v.h || key({ k: "bin", op: "*", a: num("2"), b: v.u }) !== key(w.u)) continue;
      if (!(v.t || (w.s > 0 ? v.s < 0 || v.c < 0 : v.s > 0 || v.c > 0))) continue;
      trig.delete(at);
      trig.set(k, { ...v, s: v.s + w.s, c: v.c + w.s });
      w.s > 0 ? (n *= 2n ** BigInt(w.s)) : (d *= 2n ** BigInt(-w.s));
      made = true;
      break;
    }
  }
  for (const [k, v] of trig) {
    if (v.t ? !v.s && !v.c : !v.s || v.s !== -v.c) continue;
    made = true;
    trig.set(k, { ...v, s: v.s + v.t, c: v.c - v.t, t: 0 });
  }
  return made ? { ...p, n, d, trig } : null;
}

/** What a term is besides its number and one angle's sin and cos. */
function others(p: Part, at: string): string {
  const { neg: _, t } = written({ ...p, n: 1n, d: 1n, trig: new Map([...p.trig].filter(([k]) => k !== at)) });
  return key(t);
}
const hasTrig = (p: Part, at: string) => [...p.trig].some(([k, v]) => k !== at && (v.s || v.c));

/** One pair of a sum's terms made simpler, or null. */
function pair(ps: Part[]): Part[] | null {
  const at = new Set(ps.flatMap((p) => [...p.trig.keys()]));
  for (const k of at) {
    const h = ps.find((p) => p.trig.has(k))!.trig.get(k)!;
    const of = (p: Part) => p.trig.get(k) ?? { ...h, s: 0, c: 0 };
    const as = (p: Part, n: bigint, d: bigint, s: number, c: number): Part => ({ ...p, n, d, trig: new Map([...p.trig, [k, { ...h, s, c, t: 0 }]]) });
    const names = ps.map((p) => others(p, k));
    for (const [i, p] of ps.entries())
      for (const [j, q] of ps.entries()) {
        if (i === j) continue;
        const [x, y] = [of(p), of(q)];
        const left = ps.filter((_, m) => m !== i && m !== j);
        const alike = names[i] === names[j];
        const [a, b] = [p.n * q.d, q.n * p.d];
        // sin²+cos², and cosh²−sinh².
        if (alike && x.s === y.s + 2 && y.c === x.c + 2 && (h.h ? a === -b : a === b)) return [...left, as(q, q.n, q.d, y.s, x.c)];
        if (h.h) continue;
        // 1−sin² and 1−cos².
        if (alike && a === -b && x.c === y.c && x.s === y.s + 2) return [...left, as(q, q.n, q.d, y.s, y.c + 2)];
        if (alike && a === -b && x.s === y.s && x.c === y.c + 2) return [...left, as(q, q.n, q.d, y.s + 2, y.c)];
        // sin⁴−cos⁴ is sin²−cos².
        if (alike && a === -b && x.s === 4 && !x.c && !y.s && y.c === 4) return [...left, as(p, p.n, p.d, 2, 0), as(q, q.n, q.d, 0, 2)];
        const [sin2, cos2] = [(z: Trig) => z.s === 2 && !z.c, (z: Trig) => !z.s && z.c === 2];
        if (hasTrig(p, k) || hasTrig(q, k)) continue;
        if (sin2(x) && cos2(y)) {
          const d = p.d * q.d;
          if (!alike) continue;
          const size = (n: bigint) => (n < 0n ? -n : n);
          return a > 0n === b > 0n && size(a) > size(b) ? [...left, as(p, a - b, d, 2, 0), as(p, q.n, q.d, 0, 0)] : [...left, as(p, b - a, d, 0, 2), as(p, p.n, p.d, 0, 0)];
        }
        // 3−2·sin², where the number left is smaller.
        if (alike && (sin2(x) || cos2(x)) && !y.s && !y.c) {
          const [now, then] = [b < 0n ? -b : b, a + b < 0n ? -a - b : a + b];
          if (then < now) return [...left, as(p, -p.n, p.d, x.c, x.s), as(p, a + b, p.d * q.d, 0, 0)];
        }
      }
  }
  return null;
}

/** a·sin²+b·cos² as (b−a)·cos²+a, once nothing else comes together. */
function unlike(ps: Part[]): Part[] | null {
  const at = [...new Set(ps.flatMap((p) => [...p.trig.keys()]))];
  if (at.length !== 1) return null;
  const k = at[0]!;
  const having = ps.filter((p) => p.trig.has(k));
  const [p, q] = having.length === 2 ? [having.find((x) => x.trig.get(k)!.s === 2 && !x.trig.get(k)!.c), having.find((x) => x.trig.get(k)!.c === 2 && !x.trig.get(k)!.s)] : [];
  if (!p || !q || p.trig.get(k)!.h) return null;
  const v = q.trig.get(k)!;
  const bracket = canonical(sum([written({ ...q, trig: new Map() }), written({ ...p, n: -p.n, trig: new Map() })]));
  return [{ n: 1n, d: 1n, trig: new Map([[k, v]]), rest: new Map([[key(bracket), { of: bracket, n: 1 }]]) }, { ...p, trig: new Map() }, ...ps.filter((x) => !having.includes(x))];
}

/** Terms alike as one. */
function gathered(ps: Part[]): Part[] {
  const out = new Map<string, Part>();
  for (const p of ps) {
    const k = key(written({ ...p, n: 1n, d: 1n }).t);
    const q = out.get(k);
    out.set(k, q ? { ...q, n: q.n * p.d + p.n * q.d, d: q.d * p.d } : p);
  }
  return [...out.values()].filter((p) => p.n);
}

function added(ts: Term[]): Ast | null {
  let ps = ts.map(({ neg, t }) => plainly(parted(t, neg)));
  if (!ps.some((p) => p.trig.size)) return null;
  let next = pair(ps) ?? unlike(ps);
  if (!next) {
    // 1−tan(u)² is (2·cos(u)²−1)/cos(u)².
    const [p, q] = ts.length === 2 ? ps : [];
    const k = p && q ? [...p.trig.keys(), ...q.trig.keys()] : [];
    const tan = k.length === 1 ? [p!, q!].find((x) => x.trig.size)! : null;
    const v = tan?.trig.get(k[0]!);
    if (!tan || !v || v.h || v.s !== 2 || v.c !== -2 || tan.rest.size || (tan === p ? q! : p!).rest.size) return null;
    const one = tan === p ? q! : p!;
    const cos: Trig = { ...v, s: 0, c: 2 };
    const top = added([written({ ...tan, trig: new Map([[k[0]!, { ...v, s: 2, c: 0 }]]) }), written({ ...one, trig: new Map([[k[0]!, cos]]) })]);
    return top && over(top, written({ n: 1n, d: 1n, rest: new Map(), trig: new Map([[k[0]!, cos]]) }).t);
  }
  for (let guard = 0; next && guard < 30; guard++) {
    ps = gathered(next);
    next = ps.some((p) => p.rest.size && [...p.rest.values()].some((r) => isSum(r.of))) ? null : pair(ps);
  }
  ps = unlike(ps) ?? ps;
  return ps.length ? sum(ps.map(written)) : num("0");
}

/** cos(u)·(cos(u)+1)+sin(u)², multiplied out where that brings two together: the derivative of sin(u)/(1+cos(u)). */
function opened(ts: Term[]): Ast | null {
  let any = false;
  const out = ts.flatMap(({ neg, t }) => {
    const { top, below, sign } = factorsOf(t);
    const at = top.findIndex(isSum);
    if (at < 0 || top.length !== 2 || below.length || !/^cosh?\(/.test(print(top[1 - at]!))) return [{ neg, t }];
    any = true;
    return terms(top[at]!, neg !== sign.neg).map((x) => ({ neg: x.neg, t: times([top[1 - at]!, x.t]) }));
  });
  return any ? added(out) : null;
}

/** cos(u)²·(tan(u)²+2·tan(u)+1), as Giac writes (sin(u)+cos(u))², multiplied through. */
function through(xs: Ast[]): Ast[] {
  for (const x of xs) {
    const p = parted(x);
    const [[k, v] = [], more] = [...p.trig];
    if (!k || !v || more || p.rest.size || v.s || v.t || v.c < 1) continue;
    for (const y of xs) {
      if (!isSum(y)) continue;
      const each = terms(y).map(({ neg, t }) => plainly(parted(t, neg)));
      if (!each.some((q) => (q.trig.get(k)?.c ?? 0) < 0) || each.some((q) => (q.trig.get(k)?.c ?? 0) + v.c < 0)) continue;
      const s = sum(each.map((q) => written({ ...q, trig: new Map([...q.trig, [k, { ...(q.trig.get(k) ?? { ...v, c: 0 }), c: (q.trig.get(k)?.c ?? 0) + v.c }]]) })));
      return [s, ...xs.filter((z) => z !== x && z !== y)];
    }
  }
  return xs;
}

/** An expression with its trig functions brought together, itself where none are. */
export function trigTogether(a: Ast): Ast {
  const text = print(a);
  if (!/(sin|cos|tan)h?\(/.test(text)) return a;
  // sec(x)² comes as (1/cos(x))², cot(x)² as (cos(x)/sin(x))².
  const isTrig = (x: Ast) => x.k === "call" && /^(sin|cos|tan)$/.test(x.f);
  if (/\)\^\d/.test(text))
    a = mapAst(a, (x) => {
      if (!(x.k === "bin" && x.op === "^" && whole(x.b) !== null && x.a.k === "bin" && x.a.op === "/" && isTrig(x.a.b) && (isTrig(x.a.a) || whole(x.a.a) === 1n))) return x;
      return { ...x.a, a: isTrig(x.a.a) ? { ...x, a: x.a.a } : x.a.a, b: { ...x, a: x.a.b } };
    });
  const walk = (x: Ast): Ast => {
    if (isSum(x)) {
      const was = terms(x);
      const now = was.flatMap(({ neg, t }) => {
        const y = walk(t);
        return y === t ? [{ neg, t }] : terms(y, neg);
      });
      return added(now) ?? opened(now) ?? (now.length === was.length && now.every((y, i) => y.t === was[i]!.t) ? x : sum(now));
    }
    if (x.k === "bin" && (x.op === "*" || x.op === "/")) {
      const { top, below, sign } = factorsOf(x);
      const [up, down] = [through(top).map(walk), through(below).map(walk)];
      const changed = up.length !== top.length || down.length !== below.length || [...up, ...down].some((y, i) => y !== [...top, ...below][i]);
      const p = parted(changed ? over(times(up), times(down)) : x);
      if (changed && sign.neg) p.n = -p.n;
      const made = product(p) ?? (changed ? p : null);
      if (!made) return x;
      const { neg, t } = written(made);
      return neg ? { k: "neg", a: t } : t;
    }
    switch (x.k) {
      case "neg":
      case "not":
      case "post": {
        const y = walk(x.a);
        return y === x.a ? x : { ...x, a: y };
      }
      case "bin": {
        const [p, q] = [walk(x.a), walk(x.b)];
        return p === x.a && q === x.b ? x : { ...x, a: p, b: q };
      }
      case "call": {
        const args = x.args.map(walk);
        return args.every((y, i) => y === x.args[i]) ? x : { ...x, args };
      }
      case "list": {
        const items = x.items.map(walk);
        return items.every((y, i) => y === x.items[i]) ? x : { ...x, items };
      }
      case "mat":
        return { ...x, rows: x.rows.map((r) => r.map(walk)) };
      default:
        return x;
    }
  };
  return walk(a);
}

/** The coefficients, by power of cos(u), of cos(n·u), or of what's beside sin(u) in sin(n·u). */
function multiple(n: number, sine: boolean): bigint[] {
  let [before, now]: bigint[][] = [[1n], sine ? [0n, 2n] : [0n, 1n]];
  for (let k = 1; k < (sine ? n - 1 : n); k++) [before, now] = [now!, [0n, ...now!.map((c) => 2n * c)].map((c, i) => c - (before![i] ?? 0n))];
  return now!;
}

/**
 * tExpand's sines and cosines of 3·u and more, as the handheld expands them: the
 * highest power of the cosine gives up a square, cos(3·x) being
 * cos(x)−4·sin(x)²·cos(x) and sin(5·x) −16·sin(x)³·cos(x)²+4·sin(x)·cos(x)²+sin(x)
 * (up to cos(8·x), checked on a real CX II CAS). The rest is Giac's to expand.
 */
export function multipleAngles(a: Ast): Ast {
  return mapAst(a, (x) => {
    if (x.k !== "call" || (x.f !== "sin" && x.f !== "cos") || x.args.length !== 1) return x;
    const sine = x.f === "sin";
    const { top, below, sign } = factorsOf(x.args[0]!);
    const n = Number(top.reduce((m, t) => m * (whole(t) ?? 1n), 1n));
    const rest = top.filter((t) => whole(t) === null);
    if (rest.length !== 1 || isSum(rest[0]!) || below.length || n < (sine ? 5 : 3) || n > 20) return x;
    const [s, c] = [call("sin", rest[0]!), call("cos", rest[0]!)];
    const by = multiple(n, sine);
    const lead = by.pop()!;
    const p = by.length;
    by[p - 2] = (by[p - 2] ?? 0n) + lead;
    const term = (k: bigint, sines: number, cosines: number): Term => ({ neg: k < 0n, t: times([num(String(k < 0n ? -k : k)), ...raised(s, sines), ...raised(c, cosines)]) });
    const out = sum([term(-lead, sine ? 3 : 2, p - 2), ...by.flatMap((k, i) => (k ? [term(k, sine ? 1 : 0, i)] : []))]);
    return sine && sign.neg ? { k: "neg", a: out } : out;
  });
}

/** tExpand's terms, those with the most sines and cosines multiplied first and of as many the most cosines: −16·sin(x)²·cos(x)³−4·cos(x)³+5·cos(x). */
export function byDegree(ts: Term[]): Term[] {
  const degree = ({ t }: Term, names: string[]) => factorsOf(t).top.reduce((n, x) => {
    const [of, k] = x.k === "bin" && x.op === "^" ? [x.a, Number(whole(x.b) ?? 0n)] : [x, 1];
    return of.k === "call" && names.includes(of.f) && !/^\d+$/.test(print(of.args[0]!)) ? n + k : n;
  }, 0);
  const all = ["sin", "cos"];
  return [...ts].sort((p, q) => degree(q, all) - degree(p, all) || degree(q, ["cos"]) - degree(p, ["cos"]));
}
