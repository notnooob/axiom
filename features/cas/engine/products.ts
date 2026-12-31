// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Products as the handheld writes them (each form checked on a real CX II
 * CAS), where Giac leaves their factors apart.
 *
 * Powers with a letter in the exponent come together: ℯ^x·ℯ^2 is ℯ^(x+2),
 * 1/ℯ^x is ℯ^(−x), 2^x·3^x is 6^x and x^n·x is x^(n+1). A number to a power
 * gives up what it can, 2^(3·x+2) is 4·8^x and 2^(−2·x) is (1/4)^x, a decimal
 * in the exponent goes into the base, ℯ^(0.5·x) is (1.64872)^x (and Giac's
 * ℯ^(−0.0513·x) is the 0.95^x that was typed), and ℯ^(2·ln(x)+x) is x^2·ℯ^x.
 *
 * A factorial of a sum goes back to the letter's, (n+2)! is (n+1)·(n+2)·n!,
 * so that n!/(n−2)! is n·(n−1).
 */
import { num, type Ast } from "../math/ast";
import { print } from "../math/print";
import { orderProduct, orderSum } from "./canonical";
import { factorsOf, isSum, letters, over, powers, raised, sum, terms, times, whole, wholeDecimal, type Term } from "./roots";

// ── powers with a letter in the exponent ─────────────────────────────────────

const gcd = (m: bigint, n: bigint): bigint => (n === 0n ? (m < 0n ? -m : m) : gcd(n, m % n));
type Ratio = { p: bigint; q: bigint };
const ratio = (p: bigint, q: bigint): Ratio => {
  const g = gcd(p, q) || 1n;
  return q < 0n ? { p: -p / g, q: -q / g } : { p: p / g, q: q / g };
};
const DECIMAL = /^\d*\.\d*(E-?\d+)?$|^\d+E-?\d+$/;
/** An exponent as numbers times what's left of each term, x/2−y+1 as 1/2·x, −1·y and 1·1; a decimal's number is a double. */
type Exponent = Map<string, { of: Ast; n: Ratio | number }>;
const add = (a: Ratio | number, b: Ratio | number): Ratio | number => (typeof a === "number" || typeof b === "number" ? value(a) + value(b) : ratio(a.p * b.q + b.p * a.q, a.q * b.q));
const mul = (a: Ratio | number, b: Ratio | number): Ratio | number => (typeof a === "number" || typeof b === "number" ? value(a) * value(b) : ratio(a.p * b.p, a.q * b.q));
const value = (n: Ratio | number): number => (typeof n === "number" ? n : Number(n.p) / Number(n.q));
const isZero = (n: Ratio | number): boolean => (typeof n === "number" ? Math.abs(n) < 1e-12 : n.p === 0n);

function exponent(u: Ast, times1: Ratio | number, into: Exponent): void {
  for (const { neg, t } of terms(u)) {
    const { top, below, sign } = factorsOf(t);
    let n: Ratio | number = ratio(neg !== sign.neg ? -1n : 1n, 1n);
    const rest = (side: Ast[], bottom: boolean): Ast[] =>
      side.filter((x) => {
        if (x.k !== "num") return true;
        const v: Ratio | number = whole(x) !== null || x.v === "0" ? ratio(BigInt(x.v), 1n) : Number(x.full ?? x.v);
        n = mul(n, bottom ? (typeof v === "number" ? 1 / v : ratio(v.q, v.p)) : v);
        return false;
      });
    const up = rest(top, false).filter((x) => whole(x) !== 1n);
    const down = rest(below, true);
    // 0.7·(x+1) is 0.7·x+0.7.
    if (up.length === 1 && !down.length && isSum(up[0]!)) {
      exponent(up[0]!, mul(n, times1), into);
      continue;
    }
    const of = over(times(up), times(down));
    const key = print(of);
    const total = add(into.get(key)?.n ?? ratio(0n, 1n), mul(n, times1));
    into.set(key, { of, n: total });
  }
}
/** The number itself, its sign apart. */
const written = (n: Ratio | number): { neg: boolean; of: Ast[]; below: Ast[] } => {
  if (typeof n === "number") return { neg: n < 0, of: [num(decimalText(Math.abs(n)))], below: [] };
  const p = n.p < 0n ? -n.p : n.p;
  return { neg: n.p < 0n, of: p === 1n ? [] : [num(p.toString())], below: n.q === 1n ? [] : [num(n.q.toString())] };
};
const decimalText = (x: number): string => {
  const t = String(Number(x.toPrecision(15))).replace("e+", "E").replace("e", "E");
  return /[.E]/.test(t) ? t : `${t}.`;
};
const asExponent = (e: Exponent): Ast => {
  const ts = [...e.values()].filter((x) => !isZero(x.n)).map(({ of, n }): Term => {
    const w = written(n);
    const alone = print(of) === "1";
    return { neg: w.neg, t: over(orderProduct(times([...w.of, ...(alone && w.of.length ? [] : [of])])), times(w.below)) };
  });
  return ts.length ? orderSum(sum(ts), false) : num("0");
};

/** n as m^k with the largest k. */
function rootOf(n: bigint): { m: bigint; k: bigint } {
  for (let k = 60n; k > 1n; k--) {
    const m = BigInt(Math.round(Number(n) ** (1 / Number(k))));
    if (m > 1n && m ** k === n) return { m, k };
  }
  return { m: n, k: 1n };
}

type Base = { at: Ast; e: Exponent; mine: Ast[] };
const isE = (a: Ast) => a.k === "sym" && a.name === "ℯ";
/** A number to a power: 2, 3/4, 0.95 or √(2) (as 2 with half the power). */
function numberBase(a: Ast): { n: Ratio | number; half: boolean } | null {
  if (whole(a) !== null) return { n: ratio(whole(a)!, 1n), half: false };
  if (a.k === "num" && DECIMAL.test(a.v)) return { n: Number(a.full ?? a.v), half: false };
  if (a.k === "bin" && a.op === "/" && whole(a.a) !== null && whole(a.b) !== null) return { n: ratio(whole(a.a)!, whole(a.b)!), half: false };
  if (a.k === "call" && a.f === "√" && whole(a.args[0]!) !== null) return { n: ratio(whole(a.args[0]!)!, 1n), half: true };
  return null;
}

/** Whether something is a power this brings together: ℯ^x, 2^(x+1), (a^x)^2, √(2^x). */
function exponential(a: Ast): boolean {
  if (a.k === "call" && a.f === "√") return exponential(a.args[0]!);
  return a.k === "bin" && a.op === "^" && (letters(a.b) || (exponential(a.a) && (whole(a.b) !== null || positive(a.a))));
}
/** b^u with b above 0, so (b^u)^(1/2) is b^(u/2). */
const positive = (a: Ast): boolean => (a.k === "call" && a.f === "√" ? positive(a.args[0]!) : a.k === "bin" && a.op === "^" && (isE(a.a) || !!numberBase(a.a) || positive(a.a)));

function exponentials(top: Ast[], below: Ast[], apart: boolean): void {
  const bases = new Map<string, Base>();
  const read = (a: Ast, k: Ratio | number, mine: Ast): void => {
    if (a.k === "call" && a.f === "√" && (positive(a.args[0]!) || a.args[0]!.k === "sym")) return read(a.args[0]!, mul(k, ratio(1n, 2n)), mine);
    const pow = a.k === "bin" && a.op === "^" ? a : null;
    if (pow && exponential(pow.a) && !letters(pow.b)) {
      const e: Exponent = new Map();
      exponent(pow.b, k, e);
      const n = e.get("1");
      if (n && e.size === 1) return read(pow.a, n.n, mine);
    }
    // (ℯ^x)^y is ℯ^(x·y).
    if (pow && pow.a.k === "bin" && pow.a.op === "^" && isE(pow.a.a) && letters(pow.b)) return read({ ...pow, a: pow.a.a, b: { k: "bin", op: "*", a: pow.a.b, b: pow.b } }, k, mine);
    const [at, u] = pow ? [pow.a, pow.b] : [a, num("1")];
    const key = print(at);
    const b: Base = bases.get(key) ?? { at, e: new Map(), mine: [] };
    exponent(u, k, b.e);
    b.mine.push(mine);
    bases.set(key, b);
  };
  const minus = (n: Ratio): Ratio => ratio(-n.p, n.q);
  const one = ratio(1n, 1n);
  // expand's ℯ·ℯ^x stays, but not ℯ^x·ℯ^(−x).
  const kept = apart && [...top, ...below].filter((x) => exponential(x) && x.k === "bin" && isE(x.a)).length < 2;
  const candidate = (x: Ast) => !(x.k === "num" || x.k === "neg") && !(kept && /ℯ/.test(print(x)));
  for (const x of top) if (candidate(x)) read(x, one, x);
  for (const x of below) if (candidate(x)) read(x, minus(one), x);
  const taken = new Set<Ast>();
  const [high, low]: [Ast[], Ast[]] = [[], []];
  const put = (n: Ratio | number, at: Ast[]) => {
    if (typeof n === "number") at.push(num(decimalText(n)));
    else {
      high.push(num(n.p.toString()));
      if (n.q !== 1n) low.push(num(n.q.toString()));
    }
  };
  /** Numbers to the same power, 2^x·3^x, by what they're to the power of. */
  const same = new Map<string, { w: Ast; q: bigint; n: Ratio | number }>();
  const numbers = (n: Ratio | number, e: Exponent): boolean => {
    const c = e.get("1")?.n ?? ratio(0n, 1n);
    const rest = [...e.values()].filter((x) => print(x.of) !== "1" && !isZero(x.n));
    const [r] = rest;
    if (!r) return false;
    const out = (y: number): number => value(n) ** y;
    // 2^(x+1) is 2·2^x, but 2^(x+1/2) stays as it is.
    const exact = typeof n !== "number" && typeof c !== "number";
    let kept: Ratio | number = ratio(0n, 1n);
    if (exact && (c as Ratio).q !== 1n) {
      const k = rootOf((n as Ratio).p);
      if ((n as Ratio).q !== 1n || k.k % (c as Ratio).q !== 0n) kept = c;
    }
    if (rest.length > 1 || !isZero(kept)) {
      const left: Exponent = new Map([...e].filter(([key]) => key !== "1"));
      if (!isZero(kept)) left.set("1", { of: num("1"), n: kept });
      else if (!isZero(c)) constant(n, c);
      high.push({ k: "bin", op: "^", a: numberAst(n), b: asExponent(left) });
      return true;
    }
    if (!isZero(c)) constant(n, c);
    if (typeof n === "number" || typeof r.n === "number") {
      const key = `${print(r.of)} 1`;
      const was = same.get(key);
      const b = out(value(r.n));
      same.set(key, { w: r.of, q: 1n, n: was ? value(was.n) * b : b });
      return true;
    }
    const k = r.n.p < 0n ? -r.n.p : r.n.p;
    if (k > 30n) return false;
    // 8^(x/3) is 2^x.
    const [a, b] = [rootOf(n.p), rootOf(n.q)];
    const share = gcd(r.n.q, n.p === 1n ? b.k : n.q === 1n ? a.k : gcd(a.k, b.k));
    const base = ratio(n.p === 1n ? 1n : a.m ** (a.k / share), n.q === 1n ? 1n : b.m ** (b.k / share));
    const q = r.n.q / share;
    const up = r.n.p < 0n ? ratio(base.q ** k, base.p ** k) : ratio(base.p ** k, base.q ** k);
    const key = `${print(r.of)} ${q}`;
    const was = same.get(key);
    same.set(key, { w: r.of, q, n: was ? mul(was.n, up) : up });
    return true;
  };
  const constant = (n: Ratio | number, c: Ratio | number) => {
    if (typeof n === "number" || typeof c === "number") return put(value(n) ** value(c), high);
    if (c.q !== 1n) {
      const { m, k } = rootOf(n.p);
      return constant(ratio(m, 1n), ratio((k / c.q) * c.p, 1n));
    }
    const k = c.p < 0n ? -c.p : c.p;
    put(c.p < 0n ? ratio(n.q ** k, n.p ** k) : ratio(n.p ** k, n.q ** k), high);
  };
  const numberAst = (n: Ratio | number): Ast => (typeof n === "number" ? num(decimalText(n)) : over(num(n.p.toString()), num(n.q.toString())));

  for (const { at, e, mine } of bases.values()) {
    // ℯ^(2.·x) is ℯ^(2·x), where ℯ^(0.5·x) is a decimal's power.
    if (isE(at) || letters(at)) for (const x of e.values()) if (typeof x.n === "number" && wholeDecimal(x.n)) x.n = ratio(BigInt(Math.round(x.n)), 1n);
    const live = [...e.values()].filter((x) => !isZero(x.n));
    const free = !live.some((x) => letters(x.of));
    if (free && mine.length < 2) continue;
    const n = numberBase(at);
    if (!mine.some(exponential)) {
      // x^(1/3)·√(x) is x^(5/6): but whole powers and square roots are for canonical and roots.ts.
      if (!letters(at) || !mine.some((x) => x.k === "bin" && x.op === "^" && (x.b.k === "bin" || /\./.test(print(x.b))))) continue;
    }
    // ℯ^x·(1.6)^x is one decimal's power.
    const w0 = live.filter((x) => print(x.of) !== "1");
    if (isE(at) && w0.length === 1 && [...bases.values()].some((b) => typeof numberBase(b.at)?.n === "number" && b.e.has(print(w0[0]!.of)))) numbers(Math.E, e);
    else if (isE(at)) {
      // ln(x) in the exponent: ℯ^(2·ln(x)) is x^2, ℯ^(x·ln(2)) is 2^x.
      const left: Exponent = new Map();
      for (const x of live) {
        const f = factorsOf(x.of);
        const logs = f.top.filter((y) => y.k === "call" && y.f === "ln");
        const log = (logs.find((y) => y.k === "call" && letters(y.args[0]!)) ?? logs[0]) as Extract<Ast, { k: "call" }> | undefined;
        if (!log || (typeof x.n === "number" && f.top.length === 1)) {
          left.set(print(x.of), x);
          continue;
        }
        const others = f.top.filter((y) => y !== log);
        const u: Exponent = new Map();
        exponent(over(times(others), times(f.below)), x.n, u);
        const p = powerOf(log.args[0]!, asExponent(u));
        (p.below ? low : high).push(p.of);
      }
      const total = [...left.values()].filter((x) => !isZero(x.n));
      const c = left.get("1");
      const w = total.filter((x) => print(x.of) !== "1");
      // ℯ^(0.5·x) is (1.64872)^x, and ℯ^(x+0.5) 1.64872·ℯ^x.
      if (w.length === 1 && typeof w[0]!.n === "number") {
        if (c && !isZero(c.n)) put(Math.exp(value(c.n)), high);
        high.push({ k: "bin", op: "^", a: num(decimalText(Math.exp(w[0]!.n))), b: w[0]!.of });
      } else if (total.length) {
        if (c && typeof c.n === "number" && w.length) {
          put(Math.exp(c.n), high);
          left.delete("1");
        }
        high.push(...powersOf(at, asExponent(left)));
      }
    } else if (n && !free) {
      if (n.half) for (const x of e.values()) x.n = mul(x.n, ratio(1n, 2n));
      const log = live.length === 1 ? logIn(live[0]!, n.n) : null;
      if (log) high.push(log);
      else if (!numbers(n.n, e)) continue;
    } else if (n) constant(n.n, e.get("1")?.n ?? ratio(0n, 1n));
    else {
      const p = powerOf(at, asExponent(e));
      (p.below ? low : high).push(p.of);
    }
    for (const x of mine) taken.add(x);
  }
  for (const { w, q, n } of same.values()) {
    if (typeof n === "number") {
      high.push(...(Math.abs(n - 1) < 1e-13 ? [] : [{ k: "bin", op: "^", a: num(decimalText(n)), b: w } as Ast]));
      continue;
    }
    if (n.p === n.q) continue;
    const flip = n.p === 1n && rootOf(n.q).k === 1n;
    const b = flip ? ratio(n.q, 1n) : n;
    const { m, k } = q === 1n || b.q !== 1n ? { m: 0n, k: 1n } : rootOf(b.p);
    const e: Exponent = new Map();
    exponent(w, ratio(flip ? -k : k, q), e);
    high.push({ k: "bin", op: "^", a: m ? num(m.toString()) : numberAst(b), b: asExponent(e) });
  }
  if (!taken.size) return;
  for (const side of [top, below]) side.splice(0, side.length, ...side.filter((x) => !taken.has(x)));
  // The numbers, one above the bar and one below it.
  let [c, d, f] = [1n, 1n, 1];
  const plain = (side: Ast[], bottom: boolean) =>
    side.filter((x) => {
      const w = whole(x);
      if (w !== null) bottom ? (d *= w) : (c *= w);
      else if (x.k === "num" && x.v !== "0") f = bottom ? f / Number(x.full ?? x.v) : f * Number(x.full ?? x.v);
      else return true;
      return false;
    });
  const [up, down] = [plain([...top, ...high], false), plain([...below, ...low], true)];
  const g = gcd(c, d);
  [c, d] = [c / g, d / g];
  if (f !== 1) [f, c, d] = [(f * Number(c)) / Number(d), 1n, 1n];
  top.splice(0, top.length, ...(f !== 1 ? [num(decimalText(f))] : c === 1n && up.length ? [] : [num(c.toString())]), ...up);
  below.splice(0, below.length, ...(d === 1n ? [] : [num(d.toString())]), ...down);
}

/** 2^(ln(x)) is x^(ln(2)), and 2^(log(x,2)) x. */
function logIn({ of, n }: { of: Ast; n: Ratio | number }, base: Ratio | number): Ast | null {
  if (of.k !== "call" || typeof base === "number" || base.q !== 1n || typeof n === "number" || n.p !== 1n || n.q !== 1n) return null;
  const b = num(base.p.toString());
  if (of.f === "ln" && letters(of)) return { k: "bin", op: "^", a: of.args[0]!, b: { k: "call", f: "ln", args: [b] } };
  return of.f === "log" && print(of.args[1] ?? num("10")) === print(b) ? of.args[0]! : null;
}
const powersOf = (at: Ast, e: Ast): Ast[] => (e.k === "num" && e.v === "0" ? [] : e.k === "num" && e.v === "1" ? [at] : [{ k: "bin", op: "^", a: at, b: e }]);
/** at^e, below the bar for a negative number: x^(1/2) is √(x). */
function powerOf(at: Ast, e: Ast): { of: Ast; below: boolean } {
  const below = e.k === "neg" && !letters(e);
  const k = below ? (e as { a: Ast }).a : e;
  return { of: print(k) === "0" ? num("1") : print(k) === "1" ? at : /^(1\/2|0?\.50*)$/.test(print(k)) ? { k: "call", f: "√", args: [at] } : { k: "bin", op: "^", a: at, b: k }, below };
}

/**
 * ℯ^(x+h)−ℯ^x is (ℯ^h−1)·ℯ^x: what every term of a sum has in its power is
 * taken out, for powers of one number or letter. What's taken from one goes
 * with it, ℯ^(−x−h)−ℯ^(−x) being −(ℯ^h−1)·ℯ^(−x−h).
 */
export function sharedPowers(a: Ast): Ast {
  if (!/\^\([^()]*[+-]/.test(print(a))) return a;
  const walk = (x: Ast): Ast => {
    if (isSum(x)) return taken(x) ?? sum(terms(x).map(({ neg, t }) => ({ neg, t: walk(t) })));
    switch (x.k) {
      case "neg":
        return { ...x, a: walk(x.a) };
      case "bin":
        return { ...x, a: walk(x.a), b: walk(x.b) };
      case "call":
        return { ...x, args: x.args.map(walk) };
      case "list":
        return { ...x, items: x.items.map(walk) };
      default:
        return x;
    }
  };
  const taken = (x: Ast): Ast | null => {
    const each = terms(x).map(({ neg, t }) => {
      const { top, below, sign } = factorsOf(t);
      const at = top.filter((y) => y.k === "bin" && y.op === "^" && letters(y.b));
      if (at.length !== 1) return null;
      const power = at[0] as Extract<Ast, { k: "bin" }>;
      return { neg: neg !== sign.neg, base: power.a, of: terms(power.b).map((e) => ({ ...e, key: `${e.neg ? "-" : "+"}${print(e.t)}` })), top: top.filter((y) => y !== power), below };
    });
    const [first] = each;
    if (each.length < 2 || !first || each.some((e) => !e || print(e.base) !== print(first.base))) return null;
    const all = each as NonNullable<(typeof each)[number]>[];
    if (all.every((e) => e.of.length === first.of.length && e.of.every((y, i) => y.key === first.of[i]!.key))) return null;
    const common = first.of.filter((y) => all.every((e) => e.of.some((z) => z.key === y.key)));
    if (!common.some((y) => letters(y.t))) return null;
    // 2^(x+2)−2^x is a number of 2^x, worked out as one (exponentials).
    if (numberBase(first.base) && all.every((e) => e.of.every((y) => !letters(y.t) || common.some((z) => z.key === y.key)))) return null;
    const less = all.flatMap((e) => e.of.filter((y) => y.neg && letters(y.t) && !common.some((z) => z.key === y.key)));
    const out = [...common, ...less.filter((y, i) => less.findIndex((z) => z.key === y.key) === i)];
    const inner = all.map((e): Term => {
      const left: Term[] = [...e.of.filter((y) => !out.some((z) => z.key === y.key)), ...out.filter((y) => !e.of.some((z) => z.key === y.key)).map((y) => ({ neg: !y.neg, t: y.t }))];
      const of = left.length ? sum(left) : num("0");
      return { neg: e.neg, t: over(times([...e.top, ...powersOf(e.base, of)]), times(e.below)) };
    });
    // (ℯ−1)·ℯ^x and 3·(ℯ^h−1)·ℯ^x: a number comes last in the bracket, and one in every term is taken out.
    const g = inner.reduce((m, { t }) => gcd(m, factorsOf(t).below.length ? 1n : factorsOf(t).top.reduce((n, y) => n * (whole(y) ?? 1n), 1n)), 0n);
    const last = (t: Term) => (whole(t.t) !== null ? 1 : 0);
    const bracket = sum(
      [...inner].sort((p, q) => last(p) - last(q)).map(({ neg, t }) => {
        const { top } = factorsOf(t);
        const n = top.reduce((m, y) => m * (whole(y) ?? 1n), 1n) / g;
        const rest = top.filter((y) => whole(y) === null);
        return g === 1n ? { neg, t } : { neg, t: times(n === 1n && rest.length ? rest : [num(n.toString()), ...rest]) };
      }),
    );
    return times([...(g === 1n ? [] : [num(g.toString())]), bracket, { k: "bin", op: "^", a: first.base, b: sum(out) }]);
  };
  return walk(a);
}

/** A sum's ℯ^u and ℯ^(−u), each times the same, as the handheld writes them: 3·ℯ^x+3·ℯ^(−x) is 6·cosh(x), ℯ^x−ℯ^(−x) 2·sinh(x). numbers: ℯ^3−ℯ^(−3) too, as in a definite integral. */
export function hyperbolic(a: Ast, numbers = false): Ast {
  if (!isSum(a)) return a;
  const each = terms(a).map(({ neg, t }) => {
    const { top, below, sign } = factorsOf(t);
    const at = top.findIndex((x) => x.k === "bin" && x.op === "^" && isE(x.a) && (numbers || letters(x.b)));
    const u = at < 0 ? null : (top[at] as Extract<Ast, { k: "bin" }>).b;
    const e: Exponent = new Map();
    if (u) exponent(u, ratio(1n, 1n), e);
    const rest = top.filter((_, i) => i !== at);
    return { neg: neg !== sign.neg, t, e, rest, below, key: `${rest.map((x) => print(x)).join("*")}/${below.map((x) => print(x)).join("*")}` };
  });
  const [i, j] = each.reduce<[number, number]>(
    (found, p, m) => (found[0] >= 0 || !p.e.size ? found : [m, each.findIndex((q, n) => n > m && q.key === p.key && q.e.size === p.e.size && [...p.e].every(([k, x]) => q.e.has(k) && isZero(add(x.n, q.e.get(k)!.n))))]),
    [-1, -1],
  );
  if (i < 0 || j < 0) return a;
  // u is the one of the two that doesn't start with a minus.
  const lead = terms(asExponent(each[i]!.e))[0]!.neg ? j : i;
  const [p, q] = [each[lead]!, each[lead === i ? j : i]!];
  const f: Ast = { k: "call", f: p.neg === q.neg ? "cosh" : "sinh", args: [asExponent(p.e)] };
  const half = p.below.findIndex((x) => x.k === "num" && x.v === "2");
  const made: Term = { neg: p.neg, t: orderProduct(half < 0 ? over(times([num("2"), ...p.rest, f]), times(p.below)) : over(times([...p.rest, f]), times(p.below.filter((_, m) => m !== half)))) };
  const others = each.filter((x) => x !== p && x !== q).map(({ neg, t }): Term => ({ neg: neg, t }));
  return others.length ? sum([made, ...others]) : made.neg ? { k: "neg", a: made.t } : made.t;
}

// ── factorials ───────────────────────────────────────────────────────────────

const isFactorial = (a: Ast): a is Extract<Ast, { k: "post" }> => a.k === "post" && a.op === "!";
/** The furthest a factorial is taken apart: (n+20)!. */
const MOST = 20;

/** u as v+k, with k its whole number and v the rest; null where v is only taken away, (5−x)!. */
function shifted(u: Ast): { v: Term[]; k: number } | null {
  const ts = terms(u);
  const v = ts.filter((x) => x.t.k !== "num");
  const k = ts.filter((x) => x.t.k === "num").reduce((n, x) => n + (x.neg ? -1 : 1) * Number((x.t as { v: string }).v), 0);
  return v.length && v.length < ts.length && v.some((x) => !x.neg) && Number.isInteger(k) && Math.abs(k) <= MOST ? { v, k } : null;
}

/** (n+2)! as (n+1)·(n+2)·n!, and (n−1)! as n!/n. (n−3)! stays, but for one beside an n! that it cancels with. */
function factorials(top: Ast[], below: Ast[]): void {
  // The factorials there are, by the letters in them: n for n! and (n−3)!.
  const of = (x: Ast) => print(sum(shifted(x)?.v ?? terms(x)));
  const all = [...powers([...top, ...below]).values()].flatMap((x) => (isFactorial(x.of) ? [of(x.of.a)] : []));
  const open = (side: Ast[], other: Ast[]) => {
    for (const { of: x, n } of powers(side.splice(0)).values()) {
      const at = isFactorial(x) ? shifted(x.a) : null;
      if (!at || at.k === 0 || (at.k < -2 && all.filter((x) => x === print(sum(at.v))).length < 2)) {
        side.push(...raised(x, n));
        continue;
      }
      const v = sum(at.v);
      const step = (i: number): Ast => (i === 0 ? v : sum([...at.v, { neg: i < 0, t: num(String(Math.abs(i))) }]));
      side.push(...raised({ k: "post", op: "!", a: v }, n));
      if (at.k > 0) for (let i = 1; i <= at.k; i++) side.push(...raised(step(i), n));
      else for (let i = 0; i > at.k; i--) other.push(...raised(step(i), n));
    }
  };
  open(top, below);
  open(below, top);
}

/** The factors as powers of what they are, with what's both above the bar and below it taken away from both. */
function cancelled(top: Ast[], below: Ast[]): void {
  const [high, low] = [powers(top.filter((x) => whole(x) === null)), powers(below.filter((x) => whole(x) === null))];
  for (const [k, p] of high) {
    const q = low.get(k);
    if (!q) continue;
    const n = Math.min(p.n, q.n);
    p.n -= n;
    q.n -= n;
  }
  const back = (side: Ast[], m: typeof high) => side.splice(0, side.length, ...side.filter((x) => (whole(x) ?? 1n) !== 1n), ...[...m.values()].flatMap(({ of, n }) => raised(of, n)));
  back(top, high);
  back(below, low);
}

/**
 * A product, a fraction, a power or a factorial with its like factors brought
 * together. `apart`: expand's answer, which keeps ℯ·ℯ^x and (ℯ^x)^2.
 */
export function likeFactors(a: Ast, apart = false): Ast {
  const single = isFactorial(a) || exponential(a);
  if (!single && !(a.k === "bin" && ["*", "/", "^"].includes(a.op))) return a;
  // ((n+1)·n!)^2 is (n+1)^2·(n!)^2.
  const k = a.k === "bin" && a.op === "^" && !exponential(a) ? Number(whole(a.b) ?? 0n) : 1;
  const { top, below, sign } = factorsOf(k === 1 || a.k !== "bin" ? a : a.a);
  const all = [...top, ...below];
  // x^0.5 is √(x).
  if (a.k === "bin" && a.op === "^" && a.b.k === "num" && Number(a.b.v) === 0.5 && letters(a.a)) return { k: "call", f: "√", args: [a.a] };
  const exponents = k === 1 && all.some((x) => exponential(x) || (all.length > 1 && x.k === "bin" && x.op === "^" && x.b.k === "bin" && letters(x.a)));
  const before: string = exponents ? print(over(times(top), times(below))) : "";
  if (exponents) exponentials(top, below, apart);
  const has = k > 0 && all.some((x) => isFactorial(x) || (x.k === "bin" && x.op === "^" && isFactorial(x.a)));
  if (!has) {
    if (!exponents) return a;
    const made = over(times(top), times(below));
    return print(made) === before ? a : sign.neg ? { k: "neg", a: made } : made;
  }
  for (const side of [top, below]) {
    const n = side.reduce((m, x) => m * (whole(x) ?? 1n), 1n);
    side.splice(0, side.length, num(String(n ** BigInt(k))), ...[...powers(side.filter((x) => whole(x) === null)).values()].flatMap(({ of, n: m }) => raised(of, m * k)));
  }
  factorials(top, below);
  cancelled(top, below);
  const made = over(times(top), times(below));
  return sign.neg && k % 2 ? { k: "neg", a: made } : made;
}
