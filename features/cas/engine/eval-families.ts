// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The general solutions of a sine, cosine or tangent equation, as the handheld
 * gives them (checked on a real CX II CAS):
 * - with one end to the domain, which n are in it: solve(sin(x)=−1,x)|x>0 is
 *   x=2·n1·π−π/2 and n1≥1;
 * - of an equation with a decimal in it, every one of them, in decimals:
 *   solve(sin(x)=0.3,x) is x=6.28319·n1+0.304693 or x=6.28319·n1+2.8369, where
 *   Giac gives the two of one period;
 * - zeros too: zeros(sin(x),x) is {n1·π}, and with |x>0 {piecewise(n1·π,n1≥1)}.
 */
import { bin, mapAst, num, sym, type Ast, type BinOp } from "../math/ast";
import { print } from "../math/print";
import { parts, places, waves } from "./eval-extremum";
import type { EvalResult, Giac, Settings } from "./evaluate";
import { format, shownDecimal } from "./format";
import { factorsOf, isSum, over, sum, terms, times, whole, type Term } from "./roots";
import { translate } from "./translate";

const conjuncts = (a: Ast): Ast[] => (a.k === "bin" && a.op === "and" ? [...conjuncts(a.a), ...conjuncts(a.b)] : [a]);
const join = (all: Ast[], op: BinOp): Ast => all.reduce((l, r) => bin(op, l, r));

/** The one n1, n2 … in a value with no other name in it. */
function counter(a: Ast): string | null {
  const names = new Set<string>();
  mapAst(a, (x) => (x.k === "sym" && !["π", "ℯ", "∞"].includes(x.name) && names.add(x.name), x));
  const [n] = names;
  return names.size === 1 && /^n\d+$/.test(n!) ? n! : null;
}

/** A family's values for n from `from`, as numbers (NaN where it isn't real). */
async function run(value: Ast, n: string, from: number, count: number, giac: Giac, settings: Settings): Promise<number[]> {
  const at = translate(mapAst(value, (x) => (x.k === "sym" && x.name === n ? sym("Fam_") : x)), settings).giac;
  const raw = (await giac(`evalf(makelist(unapply(subst(${at},Fam_,K_+(${from})),K_),0,${count - 1}))`)).trim();
  return raw.replace(/^(list)?\[|\]$/g, "").split(",").map((y) => Number(y.trim() || NaN));
}

type End = { op: string; at: number };

/** The conditions on x that one number each settles (x>0, π≤x, x≠2); null for any other. */
async function endsOf(cond: Ast, v: string, giac: Giac, settings: Settings): Promise<End[] | null> {
  const turned: Record<string, string> = { "<": ">", ">": "<", "≤": "≥", "≥": "≤", "≠": "≠" };
  const ends: End[] = [];
  for (const c of conjuncts(cond)) {
    if (c.k !== "bin" || !(c.op in turned)) return null;
    const [op, other] = c.a.k === "sym" && c.a.name === v ? [c.op, c.b] : c.b.k === "sym" && c.b.name === v ? [turned[c.op]!, c.a] : ["", c.a];
    const at = op ? Number((await giac(`evalf(${translate(other, settings).giac})`)).trim()) : NaN;
    if (!Number.isFinite(at)) return null;
    ends.push({ op, at });
  }
  return ends;
}

const meets = (x: number, e: End): boolean => {
  const gap = 1e-10 * Math.max(1, Math.abs(e.at));
  if (e.op === "≠") return Math.abs(x - e.at) > gap;
  if (e.op === ">") return x > e.at + gap;
  if (e.op === "<") return x < e.at - gap;
  return e.op === "≥" ? x >= e.at - gap : x <= e.at + gap;
};

/**
 * A solution's families with the n that meet the domain beside each, repeats
 * dropped (360·n−90 and 360·n+270). A family whose n don't run on from one
 * number, or that has another name in it, stays as it is.
 */
export async function familiesWithin(out: Ast, cond: Ast | null, v: string, giac: Giac, settings: Settings): Promise<Ast> {
  const all = parts(out);
  const ends = cond && (await endsOf(cond, v, giac, settings));
  const kept: Ast[] = [];
  const seen: { P: number; c: number }[] = [];
  for (const p of all) {
    const value = places(p, v)?.[0];
    const n = value && counter(value);
    if (!n) {
      kept.push(p);
      continue;
    }
    const [c, one, two] = (await run(value, n, 0, 3, giac, settings)) as [number, number, number];
    const P = one - c;
    const even = Math.abs(two - one - P) < 1e-9 * Math.abs(P);
    if (even) {
      const near = (x: number) => Math.abs(x - Math.round(x)) < 1e-9;
      if (seen.some((s) => Math.abs(Math.abs(s.P) - Math.abs(P)) < 1e-9 * Math.abs(P) && near((s.c - c) / P))) continue;
      seen.push({ P, c });
    }
    if (!ends) {
      kept.push(p);
      continue;
    }
    // Looked at around where the domain starts: x>1000 is n≥160.
    const mid = even ? Math.round((ends.find((e) => e.op !== "≠") ?? ends[0]!).at / P - c / P) : 0;
    const xs = await run(value, n, mid - 40, 81, giac, settings);
    const inside = xs.map((x) => Number.isFinite(x) && ends.every((e) => meets(x, e)));
    const [low, high] = [inside.indexOf(true), inside.lastIndexOf(true)];
    const holes = inside.flatMap((ok, i) => (!ok && i > low && i < high ? [i] : []));
    if (low < 0 || holes.length > 2 || (low > 0 && high < 80)) {
      kept.push(p);
      continue;
    }
    const say = (op: BinOp, i: number) => bin(op, sym(n), i + mid - 40 < 0 ? { k: "neg", a: num(40 - mid - i) } : num(i + mid - 40));
    kept.push(join([p, ...(low > 0 ? [say("≥", low)] : []), ...(high < 80 ? [say("≤", high)] : []), ...holes.map((i) => say("≠", i))], "and"));
  }
  return kept.length === all.length && kept.every((p, i) => p === all[i]) ? out : join(kept, "or");
}

/**
 * solve of a wave with a decimal in it, and zeros of one, from the exact
 * solve; null where that has no families (and for a domain with two ends,
 * which has its solutions listed).
 */
export async function waveSolutions(a: Ast, giac: Giac, settings: Settings, evaluate: (text: string) => Promise<EvalResult>, own: (a: Ast) => boolean): Promise<Ast | null> {
  const cond = a.k === "bin" && a.op === "|" ? a.b : null;
  let call = a.k === "bin" && a.op === "|" ? a.a : a;
  if (call.k !== "call" || !["solve", "zeros"].includes(call.f) || call.args.length !== 2 || call.args[1]!.k !== "sym") return null;
  const [given, x] = call.args as [Ast, Ast & { k: "sym" }];
  // An integral to the unknown isn't asked for: of a piecewise, Giac throws and the engine is lost.
  const integral = (y: Ast) => {
    let found = false;
    mapAst(y, (z) => {
      if (z.k === "call" && (z.f === "∫" || z.f === "integral") && z.args.length === 4) found = true;
      return z;
    });
    return found;
  };
  // A function of the student's own, by what's in it.
  const body = async (y: Ast): Promise<Ast> => {
    if (!own(y) || integral(y)) return y;
    const raw = await giac(translate(y, settings).giac);
    return /error|piecewise/i.test(raw) ? y : format(raw, { hint: "plain", digits: 12, angle: settings.angle });
  };
  const f = given.k === "bin" && given.op === "=" ? { ...given, a: await body(given.a), b: await body(given.b) } : await body(given);
  call = { ...call, args: [f, x] };
  if (!waves(f, x.name) || (call.f === "solve" && !(f.k === "bin" && f.op === "="))) return null;
  const isDecimal = (y: Ast) => y.k === "num" && /[.E]/.test(y.v);
  let decimal = false;
  const exact = mapAst(cond ? bin("|", call, cond) : call, (y) => {
    if (y.k !== "num" || !isDecimal(y)) return y;
    decimal = true;
    const [, whole, part = "", e = "0"] = /^(\d*)\.?(\d*)(?:E([-+]?\d+))?$/.exec(y.v) ?? [];
    const power = Number(e) - part.length;
    const digits = String(BigInt(`${whole ?? ""}${part}` || "0"));
    return whole === undefined || Math.abs(power) > 15 ? y : power < 0 ? bin("/", num(digits), num(`1${"0".repeat(-power)}`)) : num(`${digits}${"0".repeat(power)}`);
  });
  if (call.f === "solve" && !decimal) return null;
  const ends = cond && (await endsOf(cond, x.name, giac, settings));
  if (cond && (!ends || (ends.some((e) => /[>≥]/.test(e.op)) && ends.some((e) => /[<≤]/.test(e.op))))) return null;
  // The equation, and the domain, whose n are beside each family (familiesWithin).
  const [asked, under] = exact.k === "bin" && exact.op === "|" ? [exact.a, `|${print(exact.b)}`] : [exact, ""];
  const g = (asked as Ast & { k: "call" }).args[0]!;
  const r = await evaluate(`solve(${print(call.f === "zeros" ? bin("=", g, num(0)) : g)},${x.name})${under}`);
  if (!r.ok) return null;
  const found: Ast[][] = [];
  let family = false;
  let last: { n: string; c: number } | null = null;
  for (const p of parts(r.output)) {
    const [at, ...when] = conjuncts(p);
    let value = places(at!, x.name)?.[0];
    if (!value) return null;
    const n = counter(value);
    if (n) family = true;
    if (decimal) {
      const [c, one, two] = (await run(value, n ?? "", 0, 3, giac, settings)) as [number, number, number];
      const P = one - c;
      if (!Number.isFinite(P) || Math.abs(two - one - P) > 1e-9 * Math.abs(P)) return null;
      const step = bin("*", shownDecimal(P, settings.digits), sym(n ?? ""));
      // The period is a factor of 3.14159·(n1+0.147584), as in degrees and where the exact
      // solution is a product, but not where a whole turn is added: 6.28319·n1+0.304693.
      const pi = (y: Ast) => print(y).includes("π");
      const factor = settings.angle !== "rad" || !isSum(value) || (terms(value).some(({ t }) => pi(t)) && !terms(value).some(({ t }) => pi(t) && counter(t)));
      const beside = (y: number): Ast => shownDecimal(Math.abs(y), settings.digits);
      value = !n
        ? shownDecimal(c, settings.digits)
        : Math.abs(c) < 1e-12
          ? step
          : factor
            ? bin("*", shownDecimal(P, settings.digits), bin(c < 0 ? "-" : "+", sym(n), beside(c / P)))
            : bin(c < 0 ? "-" : "+", step, beside(c));
      // The two of a turn go up: 6.28319·n1−2.2661, then 6.28319·n1+0.266104.
      const before: boolean = !!last && !!n && last.n === n && last.c > c;
      last = n && !before ? { n, c } : null;
      if (before) {
        found.splice(-1, 0, [value, ...when]);
        continue;
      }
    }
    found.push([value, ...when]);
  }
  if (!family) return null;
  if (call.f === "solve") return join(found.map(([value, ...when]) => join([bin("=", x, value!), ...when], "and")), "or");
  return { k: "list", items: found.map(([value, ...when]) => (when.length ? { k: "call", f: "piecewise", args: [value!, join(when, "and")] } : value!)) };
}

/** Terms with their signs, and the number in front of the one with the counter. */
type Family = { period: Term; rest: Term[] };
function familyOf(value: Ast): Family | null {
  const n = counter(value);
  const ts = n && isSum(value) ? terms(value) : [];
  const at = ts.filter(({ t }) => counter(t));
  return at.length === 1 && !at[0]!.neg ? { period: at[0]!, rest: ts.filter((x) => x !== at[0]) } : null;
}
const fraction = (a: Ast): { n: bigint; d: bigint } | null => {
  const { top, below, sign } = factorsOf(a);
  const [n, d] = [top, below].map((xs) => xs.reduce<bigint | null>((m, x) => (m === null || whole(x) === null ? null : m * whole(x)!), 1n));
  return n == null || d == null ? null : { n: sign.neg ? -n : n, d };
};
const gcd = (m: bigint, n: bigint): bigint => (n ? gcd(n, m % n) : m < 0n ? -m : m);

/** 360·n1+30 as 30·(12·n1+1), 360·n1+180 as 180·(2·n1−1) and 2·n1+1/6, in radians, as (12·n1+1)/6. */
function degreesShared({ period, rest }: Family): Ast | null {
  const { top, below } = factorsOf(period.t);
  const name = top.find((x) => x.k === "sym" && x.name !== "π");
  const p = fraction(over(times(top.filter((x) => x !== name)), times(below)));
  const c = rest.length === 1 ? fraction(rest[0]!.t) : null;
  if (!name || !p || !c) return null;
  const d = (p.d * c.d) / gcd(p.d, c.d);
  const [P, C] = [(p.n * d) / p.d, ((rest[0]!.neg ? -c.n : c.n) * d) / c.d];
  const at = 2n * C === P ? -C : C;
  const g = gcd(P, at);
  if (g === 1n && d === 1n && at === C) return null;
  const inner = sum([{ neg: false, t: P === g ? name : times([num(String(P / g)), name]) }, { neg: at < 0n, t: num(String((at < 0n ? -at : at) / g)) }]);
  return over(g === 1n ? inner : times([num(String(g)), inner]), num(String(d)));
}

/** n1·π+sin⁻¹(1/3)/2 as (2·n1·π+sin⁻¹(1/3))/2, and with a cos⁻¹ twice each: (4·n1·π−2·cos⁻¹(1/3))/4. */
function overOne({ period, rest }: Family): Ast | null {
  const ts = [period, ...rest].map(({ neg, t }) => {
    const { top, below, sign } = factorsOf(t);
    const numbers = (xs: Ast[]) => xs.reduce((m, x) => m * (whole(x) ?? 1n), 1n);
    return { neg: neg !== sign.neg, n: numbers(top), d: numbers(below), top: top.filter((x) => whole(x) === null), below: below.filter((x) => whole(x) === null) };
  });
  const inverse = ts.find(({ top }) => top.some((x) => x.k === "call" && /⁻¹$/.test(x.f)));
  if (!inverse || ts.some((x) => x.below.length) || (ts[0]!.d === 1n && inverse.d === 1n)) return null;
  const cosine = inverse.top.some((x) => x.k === "call" && x.f === "cos⁻¹");
  const d = ts.reduce((m, x) => (m * x.d) / gcd(m, x.d), 1n) * (cosine ? 2n : 1n);
  return over(sum(ts.map((x) => ({ neg: x.neg, t: times([...((x.n * d) / x.d === 1n && x.top.length ? [] : [num(String((x.n * d) / x.d))]), ...x.top]) }))), num(String(d)));
}

/**
 * solve's and zeros's families in the handheld's form: of 2·n1·π±cos⁻¹(1/3)
 * the one with the minus first, in degrees the number both parts share in
 * front, and a fraction of an angle over one denominator.
 */
export function familiesWritten(out: Ast, angle: Settings["angle"]): Ast {
  const list = out.k === "list" ? out.items : parts(out);
  const at = (p: Ast): Ast | null => {
    const first = conjuncts(p)[0]!;
    return out.k === "list" ? (p.k === "call" && p.f === "piecewise" ? (p.args[0] ?? null) : p) : first.k === "bin" && first.op === "=" && first.a.k === "sym" ? first.b : null;
  };
  const values = list.map(at);
  if (values.some((x) => x && /\d\./.test(print(x)))) return out;
  const order = list.map((_, i) => i);
  for (let i = 0; i + 1 < list.length; i++) {
    const [p, q] = [values[i], values[i + 1]].map((x) => (x ? familyOf(x) : null));
    if (!p || !q || print(p.period.t) !== print(q.period.t) || p.rest.length !== q.rest.length) continue;
    const [a, b] = [p, q].map(({ rest }) => (rest.length === 1 ? fraction(rest[0]!.t) : null));
    const turn = fraction(mapAst(p.period.t, (x) => (counter(x) && x.k === "sym" ? num(1) : x)));
    const signed = (x: Family, f: { n: bigint; d: bigint }) => {
      const c = (x.rest[0]!.neg ? -1 : 1) * (Number(f.n) / Number(f.d));
      return turn && 2 * c === Number(turn.n) / Number(turn.d) ? -c : c;
    };
    const mirrored = p.rest.every((x, k) => print(x.t) === print(q.rest[k]!.t) && x.neg !== q.rest[k]!.neg);
    if (a && b ? signed(p, a) > signed(q, b) : mirrored && !p.rest[0]!.neg) {
      [order[i], order[i + 1]] = [order[i + 1]!, order[i]!];
      i++;
    }
  }
  const written = list.map((p, i) => {
    const f = values[i] && familyOf(values[i]!);
    const now = f && ((angle === "rad" ? overOne(f) : null) ?? degreesShared(f));
    if (!now) return p;
    if (out.k === "list") return p.k === "call" && p.f === "piecewise" ? { ...p, args: [now, ...p.args.slice(1)] } : now;
    const [first, ...when] = conjuncts(p);
    return join([{ ...(first as Extract<Ast, { k: "bin" }>), b: now }, ...when], "and");
  });
  if (written.every((x, i) => x === list[i]) && order.every((x, i) => x === i)) return out;
  const items = order.map((i) => written[i]!);
  return out.k === "list" ? { ...out, items } : join(items, "or");
}
