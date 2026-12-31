// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A sum's logarithms put together as the handheld does it (each form checked
 * on a real CX II CAS): a number's joins the one with a letter in it where
 * what's in front of that divides what's in front of the number's,
 * ln(x)+ln(3) → ln(3·x), 2·ln(x)−2·ln(5) → 2·ln(x/5), ln(x)/2+ln(3) →
 * ln(9·x)/2, but 2·ln(x)+ln(3) stays; two numbers' are one, x+ln(2)−ln(3) →
 * x+ln(2/3), x·ln(2)+x·ln(3) → ln(6)·x; and ln(|x−1|)−ln(|x+1|) is
 * ln(|x−1|/|x+1|). ln(5)−ln(x) and ln(x)+ln(y) are left. A root or a power of
 * ℯ comes out of one alone: ln(3·√(x)) is ln(9·x)/2 and ln(2·ℯ^x) is x+ln(2).
 */
import { mapAst, num, type Ast } from "../math/ast";
import { print } from "../math/print";
import { canonical } from "./canonical";
import { content, decimal, factorsOf, isSum, letters, over, sum, terms, times, whole, type Term } from "./roots";

const isLog = (a: Ast): a is Extract<Ast, { k: "call" }> => a.k === "call" && (a.f === "ln" || a.f === "log") && a.args.length >= 1;
const gcd = (m: bigint, n: bigint): bigint => (n ? gcd(n, m % n) : m < 0n ? -m : m);
const isAbs = (a: Ast): boolean => a.k === "call" && a.f === "abs";
/** The largest number a logarithm is given. */
const MOST = 10n ** 12n;

/** n/d·(rest)·log(of): one term. key: what has to be the same for two to go together, the logarithm's base and what else is in front of it. */
type Log = { n: bigint; d: bigint; log: Extract<Ast, { k: "call" }>; of: Ast; number: { p: bigint; q: bigint } | null; free: boolean; rest: [Ast[], Ast[]]; key: string };

/** 3/5 or 9 as a fraction; null for anything else. */
function fraction(a: Ast): { p: bigint; q: bigint } | null {
  if (a.k === "bin" && a.op === "/") {
    const [p, q] = [whole(a.a), whole(a.b)];
    return p !== null && q !== null ? { p, q } : null;
  }
  const p = whole(a);
  return p === null ? null : { p, q: 1n };
}

function logOf({ neg, t }: Term): Log | null {
  const { top, below, sign } = factorsOf(t);
  const logs = top.filter(isLog);
  // ln(x)·ln(2) is the logarithm of 2 with ln(x) in front of it.
  const log = logs.find((x) => !letters(x.args[0]!)) ?? logs[logs.length - 1];
  if (!log || decimal(t) || print(log.args[0]!) === "ℯ") return null;
  const others: [Ast[], Ast[]] = [top.filter((x) => x !== log && whole(x) === null), below.filter((x) => whole(x) === null)];
  const product = (xs: Ast[]) => xs.reduce((m, x) => m * (whole(x) ?? 1n), 1n);
  const of = log.args[0]!;
  const n = product(top);
  return {
    n: neg !== sign.neg ? -n : n,
    d: product(below),
    log,
    of,
    number: fraction(of),
    free: !letters(of),
    rest: others,
    key: `${log.f}:${log.args[1] ? print(log.args[1]) : ""}:${others.map((xs) => xs.map((x) => print(x)).sort().join("*")).join("/")}`,
  };
}

const written = (l: Log, n: bigint, d: bigint, of: Ast): Term => {
  const g = gcd(n, d);
  const [p, q] = [(n < 0n ? -n : n) / g, d / g];
  const log: Ast = { ...l.log, args: [of, ...l.log.args.slice(1)] };
  return { neg: n < 0n, t: over(times([...(p === 1n ? [] : [num(String(p))]), ...l.rest[0], log]), times([...(q === 1n ? [] : [num(String(q))]), ...l.rest[1]])) };
};
/** p^m, or null where it's more than a logarithm should hold. */
const raised = (p: bigint, m: bigint): bigint | null => (p === 1n ? 1n : m > 60n || p ** m > MOST ? null : p ** m);

function together(a: Ast, inside = false): Ast {
  // (ln(2)+ln(3))·x: a sum of numbers' alone is worked out here only beside a letter.
  if (a.k === "bin" && a.op === "*" && letters(a)) {
    const [p, q] = [a.a, a.b].map((x) => (isSum(x) && !letters(x) ? together(x, true) : x)) as [Ast, Ast];
    return p === a.a && q === a.b ? a : { ...a, a: p, b: q };
  }
  if (!isSum(a) || (!inside && !letters(a))) return a;
  const ts = terms(a);
  if (ts.length > 60) return a;
  const logs = ts.map(logOf);
  const same = ofOne(ts, logs);
  if (same) return isSum(same) ? together(same, inside) : same;
  const out: (Term | null)[] = [...ts];
  let changed = false;
  for (const key of new Set(logs.flatMap((l) => l?.key ?? []))) {
    const mine = logs.flatMap((l, i) => (l && l.key === key ? [{ l, i }] : []));
    if (mine.length < 2) continue;
    // Of |u| and |v|, never negative, a difference is one logarithm.
    if (mine.length === 2 && mine.every(({ l }) => isAbs(l.of))) {
      const [p, q] = mine as [{ l: Log; i: number }, { l: Log; i: number }];
      if (p.l.n * q.l.d === -q.l.n * p.l.d) {
        const [up, down] = p.l.n > 0n ? [p, q] : [q, p];
        out[p.i] = written(up.l, up.l.n, up.l.d, over(up.l.of, down.l.of));
        out[q.i] = null;
        changed = true;
      }
      continue;
    }
    const numbers = mine.filter(({ l }) => l.free);
    if (!numbers.length) continue;
    // The last letter's that every number's goes into a whole number of times.
    const host = mine.filter(({ l }) => !l.free && l.n > 0n && numbers.every(({ l: k }) => (k.n * l.d) % (k.d * l.n) === 0n)).pop();
    if (host) {
      const { l } = host;
      let [p, q] = [1n, 1n];
      const [up, down]: [Ast[], Ast[]] = [[], []];
      let fits = true;
      for (const { l: k } of numbers) {
        const m = (k.n * l.d) / (k.d * l.n);
        const size = m < 0n ? -m : m;
        if (k.number) {
          const [x, y] = [raised(k.number.p, size), raised(k.number.q, size)];
          if (x === null || y === null) fits = false;
          else [p, q] = m > 0n ? [p * x, q * y] : [p * y, q * x];
        } else if (size === 1n) (m > 0n ? up : down).push(k.of);
        else fits = false;
      }
      if (!fits || p > MOST || q > MOST) continue;
      // ln(x/3)−ln(3) is ln(x/9).
      const own = factorsOf(l.of);
      for (const x of own.top) p *= whole(x) ?? 1n;
      for (const x of own.below) q *= whole(x) ?? 1n;
      const g = gcd(p, q);
      const of = over(times([num(String(p / g)), ...up, ...own.top.filter((x) => whole(x) === null)]), times([num(String(q / g)), ...down, ...own.below.filter((x) => whole(x) === null)]));
      out[host.i] = written(l, l.n, l.d, canonical(own.sign.neg ? { k: "neg", a: of } : of));
      for (const { i } of numbers) out[i] = null;
      changed = true;
    } else if (numbers.length > 1 && numbers.every(({ l }) => l.number)) {
      const d = numbers.reduce((m, { l }) => (m * l.d) / gcd(m, l.d), 1n);
      const ks = numbers.map(({ l }) => (l.n * d) / l.d);
      const g = ks.reduce((m, k) => gcd(m, k), 0n);
      const minus = ks.every((k) => k < 0n);
      let [p, q] = [1n, 1n];
      let fits = true;
      numbers.forEach(({ l }, i) => {
        const m = (minus ? -ks[i]! : ks[i]!) / g;
        const size = m < 0n ? -m : m;
        const [x, y] = [raised(l.number!.p, size), raised(l.number!.q, size)];
        if (x === null || y === null) fits = false;
        else [p, q] = m > 0n ? [p * x, q * y] : [p * y, q * x];
      });
      if (!fits || p > MOST || q > MOST) continue;
      const [one, c] = [numbers[0]!, gcd(p, q)];
      // x+log(2)+log(5) is x+1.
      const base = one.l.log.f === "log" ? (one.l.log.args[1] ? whole(one.l.log.args[1]) : 10n) : null;
      if (base && q === 1n && p === base) {
        const t = written(one.l, minus ? -g : g, d, num("1"));
        out[one.i] = { ...t, t: mapAst(t.t, (x) => (isLog(x) && print(x.args[0]!) === "1" ? num("1") : x)) };
      } else out[one.i] = p === q ? null : written(one.l, minus ? -g : g, d, over(num(String(p / c)), num(String(q / c))));
      for (const { i } of numbers.slice(1)) out[i] = null;
      changed = true;
    }
  }
  if (!changed) return a;
  const left = out.filter((x): x is Term => !!x);
  return left.length ? sum(left) : num("0");
}

const numberOrRoot = (x: Ast): boolean => whole(x.k === "call" && x.f === "√" ? x.args[0]! : x) !== null;
/** ln(3·x)−ln(2·x) as ln(3/2) and ln(3·x)+ln(x) as 2·ln(x)+ln(3): logarithms that differ by a number inside. */
function ofOne(ts: Term[], logs: (Log | null)[]): Ast | null {
  const parts = logs.map((l) => {
    if (!l || l.free || isAbs(l.of) || decimal(l.of)) return null;
    const c = content(l.of);
    return c.v ? { u: times([...c.shared, c.v]), p: c.p, q: c.q } : null;
  });
  for (let i = 0; i < ts.length; i++) {
    const mine = parts.flatMap((x, k) => (x && parts[i] && logs[k]!.key === logs[i]!.key && print(x.u) === print(parts[i]!.u) ? [k] : []));
    if (mine.length < 2 || mine[0] !== i) continue;
    const d = mine.reduce((m, k) => (m * logs[k]!.d) / gcd(m, logs[k]!.d), 1n);
    const ns = mine.map((k) => (logs[k]!.n * d) / logs[k]!.d);
    let [p, q] = [1n, 1n];
    for (const [j, k] of mine.entries()) {
      const n = ns[j]!;
      const [x, y] = [raised(parts[k]!.p, n < 0n ? -n : n), raised(parts[k]!.q, n < 0n ? -n : n)];
      if (x === null || y === null) return null;
      [p, q] = n > 0n ? [p * x, q * y] : [p * y, q * x];
    }
    if (p > MOST || q > MOST) return null;
    const g = gcd(p, q);
    [p, q] = [p / g, q / g];
    const l = logs[i]!;
    const n = ns.reduce((m, x) => m + x, 0n);
    const now: Term[] = [
      ...(n ? [written(l, n, d, parts[i]!.u)] : []),
      ...(p === q ? [] : [p === 1n ? written(l, -1n, d, num(String(q))) : written(l, 1n, d, over(num(String(p)), num(String(q))))]),
    ];
    // log(100·x)−log(x) is 2.
    if (q === 1n && l.log.f === "log" && !l.rest[0].length && !l.rest[1].length && d === 1n && /^10+$/.test(String(p)) && (!l.log.args[1] || print(l.log.args[1]) === "10")) now[now.length - 1] = { neg: false, t: num(String(String(p).length - 1)) };
    const left = ts.flatMap((x, k) => (k === i ? now : mine.includes(k) ? [] : [x]));
    return left.length ? sum(left) : num("0");
  }
  return null;
}

/** ln(3·√(x)) as ln(9·x)/2, ln(√(3)/2) as ln(3/4)/2, and ln(2·ℯ^x) as x+ln(2). */
function alone(a: Ast): Ast {
  if (!(a.k === "call" && a.f === "ln")) return a;
  const { top, below, sign } = factorsOf(a.args[0]!);
  if (sign.neg) return a;
  const isE = (x: Ast) => x.k === "sym" && x.name === "ℯ";
  const powers = top.flatMap((x): Ast[] => (isE(x) ? [num("1")] : x.k === "bin" && x.op === "^" && isE(x.a) ? [x.b] : []));
  if (powers.length) {
    const rest = over(times(top.filter((x) => !isE(x) && !(x.k === "bin" && x.op === "^" && isE(x.a)))), times(below));
    const part = fraction(rest);
    if (!letters(a) && !part && !factorsOf(rest).top.concat(factorsOf(rest).below).every(numberOrRoot)) return a;
    // ln(ℯ^2/4) is 2−2·ln(2).
    const last: Term[] = part?.p === 1n ? (part.q === 1n ? [] : [{ neg: true, t: { ...a, args: [num(String(part.q))] } }]) : [{ neg: false, t: alone({ ...a, args: [rest] }) }];
    return sum([...powers.map((t) => ({ neg: false, t })), ...last]);
  }
  const isRoot = (x: Ast): x is Extract<Ast, { k: "call" }> => x.k === "call" && x.f === "√";
  if (![...top, ...below].some(isRoot) || (letters(a) && !top.some((x) => isRoot(x) && letters(x))) || ![...top, ...below].every((x) => isRoot(x) || whole(x) !== null)) return a;
  const square = (xs: Ast[]) => times(xs.map((x) => (isRoot(x) ? x.args[0]! : num(String(whole(x)! ** 2n)))));
  if (!letters(a)) {
    if (![...top, ...below].every(numberOrRoot)) return a;
    const [p, q] = [square(top), square(below)].map((x) => factorsOf(x).top.reduce((m, y) => m * (whole(y) ?? 1n), 1n)) as [bigint, bigint];
    const g = gcd(p, q);
    const log = (n: bigint, d: bigint): Ast => ({ ...a, args: [over(num(String(n / g)), num(String(d / g)))] });
    // ln(√(2)/2) is −ln(2)/2.
    return p === g ? { k: "neg", a: over(log(q, p), num("2")) } : over(log(p, q), num("2"));
  }
  return over({ ...a, args: [canonical(over(square(top), square(below)))] }, num("2"));
}

/** An answer with its sums' logarithms put together. */
export function logsTogether(a: Ast): Ast {
  if (!/(ln|log)\(/.test(print(a))) return a;
  // A number's alone leaves the rest as it is: −ln(2)/2−(x−π/4)−(x−π/4)^2.
  const numbers = mapAst(a, (x) => {
    if (x.k === "call" && !letters(x)) return alone(x);
    return x.k === "bin" && (x.op === "+" || x.op === "-") && x.b.k === "neg" ? { ...x, op: x.op === "+" ? "-" : "+", b: x.b.a } : x;
  });
  if (letters(a) && print(numbers) !== print(a)) {
    const more = mapAst(numbers, (x) => together(alone(x)));
    return print(more) === print(numbers) ? numbers : canonical(more);
  }
  const out = mapAst(a, (x) => {
    // −ln(√(3)/2) is ln(4/3)/2.
    const half = x.k === "neg" && x.a.k === "bin" && x.a.op === "/" && x.a.a.k === "call" && x.a.a.f === "ln" ? x.a.a : null;
    const turned = half?.args[0]?.k === "bin" && half.args[0].op === "/" && !letters(half) ? half.args[0] : null;
    if (half && turned && fraction(turned)) return over({ ...half, args: [over(turned.b, turned.a)] }, (x as { a: { b: Ast } }).a.b);
    // (ln(3)+ln(5))/(2·ln(3)) is ln(15)/(2·ln(3)).
    if (x.k === "bin" && x.op === "/" && isSum(x.a) && !letters(x) && terms(x.a).every(({ t }) => isLog(t))) return { ...x, a: together(x.a, true) };
    return x.k === "neg" && x.a.k === "neg" ? x.a.a : together(alone(x));
  });
  return print(out) === print(a) ? a : canonical(out);
}
