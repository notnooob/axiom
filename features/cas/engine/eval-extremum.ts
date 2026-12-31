// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * fMin and fMax of a function that repeats: sin(x) has its least value at
 * every (4·n−1)·π/2, not at one of them (checked on a real CX II CAS). One
 * period is searched as fMin(…)|0≤x≤T is, and each place found is written with
 * its period.
 *
 * The handheld also puts x=−∞ and x=∞ beside the places for some of these
 * (sin(x)^2, abs(sin(x))), and not for others (sin(x)^3); those aren't places
 * the value is reached, so they're left out.
 *
 * x·sin(x) has no greatest value: its peaks keep growing. The handheld answers
 * with one of them (x=673.873); here that's an error, as is any answer a look
 * along the curve finds a better place than.
 */
import { bin, mapAst, num as numeral, parse, type Ast } from "../math/ast";
import { print } from "../math/print";
import { familyText, frac, type PiFrac } from "./domain";
import type { Giac, Settings } from "./evaluate";
import { translate } from "./translate";

const TRIG = new Set(["sin", "cos", "tan", "sec", "csc", "cot"]);
const PERIOD = { rad: "2*pi", deg: "360", grad: "400" };

/** Whether `test` is true of any part of the expression. */
const has = (a: Ast, test: (x: Ast) => boolean): boolean => {
  let found = false;
  mapAst(a, (x) => {
    if (test(x)) found = true;
    return x;
  });
  return found;
};
export const uses = (a: Ast, v: string): boolean => has(a, (x) => x.k === "sym" && x.name === v);

const fraction = (x: number, largest: number, within = 1e-9): PiFrac | null => {
  for (let q = 1; q <= largest; q++) if (Math.abs(Math.round(x * q) - x * q) < within * q) return frac(Math.round(x * q), q);
  return null;
};
/** Giac can write a value it worked out with its decimal beside it, 2*pi=6.28318530718. */
export const exact = (raw: string): string => raw.replace(/=.*/, "").trim();
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));

/**
 * What the function divides by, tan(x)'s cos(x) included: where one is 0 the
 * function has a pole or a gap, and either can be the place (tan(x) at π/2,
 * sin(x)/x at 0).
 */
export function divisors(f: Ast): Ast[] {
  const found: Ast[] = [];
  mapAst(f, (x) => {
    if (x.k === "bin" && x.op === "/") found.push(x.b);
    if (x.k === "bin" && x.op === "^" && (x.b.k === "neg" || (x.b.k === "num" && x.b.v.startsWith("-")))) found.push(x.a);
    if (x.k === "call" && ["tan", "sec"].includes(x.f)) found.push({ ...x, f: "cos" });
    if (x.k === "call" && ["cot", "csc"].includes(x.f)) found.push({ ...x, f: "sin" });
    return x;
  });
  return found;
}

/**
 * The period of a function of x only inside sines, cosines and tangents of
 * a·x+b, as Giac text and a number; null for one that doesn't repeat (x+sin(x),
 * sin(x²), sin(x)+sin(√(2)·x)) or has another name in it.
 */
async function periodOf(f: Ast, v: string, giac: Giac, settings: Settings, num: (e: string) => Promise<number>): Promise<{ text: string; n: number } | null> {
  const args: Ast[] = [];
  const outside = mapAst(f, (x) => (x.k === "call" && TRIG.has(x.f) && uses(x, v) ? (args.push(x.args[0]!), numeral(1)) : x));
  // An outer sine of a sine isn't a·x+b, and fails below.
  if (!args.length || has(outside, (x) => x.k === "sym" && !["π", "ℯ"].includes(x.name))) return null;
  const slopes: { text: string; n: number }[] = [];
  for (const a of args) {
    if (has(a, (x) => x.k === "sym" && x.name !== v && !["π", "ℯ"].includes(x.name))) return null;
    const at = (n: string) => `subst(${translate(a, settings).giac},${translate({ k: "sym", name: v }, settings).giac},${n})`;
    const text = exact(await giac(`normal(${at("1")}-(${at("0")}))`));
    const [n, far] = [await num(text), await num(`${at("7")}-(${at("4")})`)];
    if (!Number.isFinite(n) || !n || !(Math.abs(far - 3 * n) < 1e-9 * Math.abs(n))) return null;
    slopes.push({ text, n });
  }
  const [first] = slopes as [{ text: string; n: number }];
  const ratios = slopes.map((s) => fraction(Math.abs(s.n / first.n), 60));
  if (ratios.includes(null)) return null;
  const all = ratios as PiFrac[];
  const L = all.reduce((l, r) => (l * r.q) / gcd(l, r.q), 1);
  const common = all.reduce((g, r) => gcd(g, (r.p * L) / r.q), 0);
  const text = exact(await giac(`normal(${PERIOD[settings.angle]}*${L}/(abs(${first.text})*${common}))`));
  const n = await num(text);
  return Number.isFinite(n) && n > 0 ? { text, n } : null;
}

/** The places in x=a or x=b, or null when the answer isn't a list of them. */
export function places(a: Ast, v: string): Ast[] | null {
  if (a.k === "bin" && a.op === "or") {
    const [l, r] = [places(a.a, v), places(a.b, v)];
    return l && r && [...l, ...r];
  }
  return a.k === "bin" && a.op === "=" && a.a.k === "sym" && a.a.name === v ? [a.b] : null;
}

/**
 * Every place a repeating function is least (greatest), with n for any whole
 * number, given the search of one period; null when it doesn't repeat. A
 * condition with one end (x>0) goes on n: x=(4·n1−1)·π/2 and n1≥1.
 */
export async function periodicExtremum(
  f: Ast,
  v: string,
  ends: { lo: { n: number; closed: boolean } | null; hi: { n: number; closed: boolean } | null },
  within: (T: Ast) => Promise<Ast | null>,
  write: (raw: string, n: number) => Promise<Ast>,
  giac: Giac,
  settings: Settings,
  num: (e: string) => Promise<number>,
  count: () => Promise<number>,
): Promise<Ast | null> {
  const T = await periodOf(f, v, giac, settings, num);
  if (!T) return null;
  const one = await within(await write(T.text, 0));
  const found = one && places(one, v);
  if (!found?.length) return null;
  const at: { x: string; n: number }[] = [];
  for (const y of found) {
    const x = translate(y, settings).giac;
    at.push({ x, n: await num(x) });
  }
  if (at.some((p) => !Number.isFinite(p.n))) return null;
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6 * T.n;
  // 0 and T are one place, and places evenly spaced are one family (cos(x)^2's π/2 and 3π/2).
  let kept = at.filter((p, i) => !at.slice(0, i).some((q) => near(p.n, q.n) || near(Math.abs(p.n - q.n), T.n))).sort((p, q) => p.n - q.n);
  const even = kept.every((p, i) => !i || near(p.n - kept[i - 1]!.n, T.n / kept.length));
  const k = even ? kept.length : 1;
  if (even) kept = kept.slice(0, 1);
  const P = { text: `(${T.text})/${k}`, n: T.n / k };
  const decimal = has(f, (x) => x.k === "num" && /[.E]/.test(x.v));
  const out: Ast[] = [];
  for (const p of kept) {
    // The place nearest 0, below it where two are as near: (4·n−1)·π/2, (2·n−1)·π.
    const r = p.n / P.n;
    const whole = Math.floor(r + 0.5 + 1e-6);
    const c = p.n - whole * P.n;
    const name = `n${await count()}`;
    const share = fraction(c / P.n, 180, decimal ? 1e-6 : 1e-9);
    const inPi = fraction(P.n / Math.PI, 720);
    let value: Ast;
    if (share && inPi && !decimal) value = parse(familyText(name, inPi, frac(share.p * inPi.p, share.q * inPi.q)));
    else if (share) {
      const step = await write(`${decimal ? "evalf" : "normal"}((${P.text})/${share.q})`, 0);
      const inner = `${share.q === 1 ? "" : `${share.q}*`}${name}${share.p ? `${share.p < 0 ? "-" : "+"}${Math.abs(share.p)}` : ""}`;
      const s = print(step);
      const [top, under] = step.k === "bin" && step.op === "/" ? [print(step.a), `/${print(step.b)}`] : [s, ""];
      value = parse(top === "1" ? (under ? `(${inner})${under}` : inner) : `${top}*${share.p ? `(${inner})` : inner}${under}`);
    } else value = await write(/\d\.\d/.test(p.x) ? `(${P.text})*n_1+(${c})` : `normal((${P.text})*n_1+(${p.x})-(${whole})*(${P.text}))`, Number(name.slice(1)));
    let place: Ast = bin("=", { k: "sym", name: v }, value);
    const limit = (end: number, closed: boolean, up: boolean) => {
      const e = (end - c) / P.n;
      const near = Math.round(e);
      const m = Math.abs(e - near) < 1e-9 ? (closed ? near : near + (up ? 1 : -1)) : up ? Math.ceil(e) : Math.floor(e);
      place = bin("and", place, parse(`${name}${up ? "≥" : "≤"}${m}`));
    };
    if (ends.lo) limit(ends.lo.n, ends.lo.closed, true);
    if (ends.hi) limit(ends.hi.n, ends.hi.closed, false);
    out.push(place);
  }
  return out.reduce((l, r) => bin("or", l, r));
}

/** Thrown where no place can be stood behind as the least (greatest). */
export class NoExtremum extends Error {
  constructor(f: string, x: string) {
    super(`Error: No ${f === "fMin" ? "minimum" : "maximum"} found. Try limits, as in |0≤${x}≤10`);
  }
}

/** Whether a sine, cosine or tangent has x in it. */
export const waves = (f: Ast, v: string): boolean => has(f, (x) => x.k === "call" && TRIG.has(x.f) && uses(x, v));

type Look = (from: number, step: number, count: number) => Promise<number[]>;

/** Whether the curve goes below `best` (above, for fMax) somewhere: along a bounded domain, or far out along one with no end. */
export async function beaten(best: number, sign: number, lo: number, hi: number, look: Look): Promise<boolean> {
  const runs: [number, number, number][] = [];
  if (Number.isFinite(lo) && Number.isFinite(hi)) runs.push([lo, (hi - lo) / 2000, 2000]);
  else {
    const dirs = [...(hi === Infinity ? [1] : []), ...(lo === -Infinity ? [-1] : [])];
    const base = Number.isFinite(lo) ? lo : Number.isFinite(hi) ? hi : 0;
    for (const d of dirs) runs.push([base, 0.05 * d, 10000], [base + 1e4 * d, 0.1 * d, 300], [base + 1e6 * d, 0.1 * d, 300]);
  }
  const limit = sign * best - 1e-6 * Math.max(1, Math.abs(best));
  for (const r of runs) if ((await look(...r)).some((y) => Number.isFinite(y) && sign * y < limit)) return true;
  return false;
}

/** Whether a wave really goes to −∞ (∞, for fMax) that way: x+sin(x) does, x·sin(x)^2 comes back to 0 however far out. */
export async function goesTo(sign: number, dir: 1 | -1, look: Look): Promise<boolean> {
  let last = Infinity;
  for (const far of [1e3, 1e5, 1e7]) {
    const ys = (await look(far * dir, 0.1, 200)).filter(Number.isFinite).map((y) => sign * y);
    const [best, worst] = [Math.min(...ys), Math.max(...ys)];
    if (!(worst < Math.min(last, 0)) || worst / best < 0.01) return false;
    last = worst;
  }
  return true;
}

export type Family = { v: Ast; n: string; at: { k: number; x: number; inside: boolean; wins: boolean }[] };

/**
 * The places of families that aren't evenly spaced (sin(x²)'s √((4·n+1)·π/2)),
 * from which of the whole numbers tried win: every one, or every m-th, in from
 * where the place is real and in the domain. Null when they fit no such rule.
 */
export async function familyPlaces(fams: Family[], v: string, write: (a: Ast) => Promise<Ast | null>): Promise<{ out: Ast[]; at: number[] } | null> {
  const found: { fam: Family; m: number; r: number; at: number[]; limits: [number | null, number | null] }[] = [];
  for (const fam of fams) {
    const ks = fam.at.filter((p) => p.inside);
    const wins = ks.filter((p) => p.wins);
    if (!wins.length) continue;
    const [low, high] = [ks[0]!.k, ks[ks.length - 1]!.k];
    if (high - low + 1 !== ks.length || wins.length < 2) return null;
    const m = [1, 2, 3, 4].find((q) => ks.every((p) => p.wins === ((p.k - wins[0]!.k) % q === 0)));
    if (!m) return null;
    const rest = ((wins[0]!.k % m) + m) % m;
    const r = rest > m / 2 ? rest - m : rest;
    const ends = [low > fam.at[0]!.k, high < fam.at[fam.at.length - 1]!.k];
    if (ends[0] && ends[1]) return null;
    found.push({ fam, m, r, at: wins.map((p) => p.x), limits: [ends[0] ? (wins[0]!.k - r) / m : null, ends[1] ? (wins[wins.length - 1]!.k - r) / m : null] });
  }
  // A family inside another (0 and every other multiple of π beside n·π) goes, compared as far out as both reach.
  const reach = Math.min(...found.map((f) => Math.max(...f.at.map(Math.abs)))) * (1 + 1e-9);
  const near = (f: { at: number[] }) => f.at.filter((x) => Math.abs(x) <= reach);
  const close = (p: number, q: number) => Math.abs(p - q) < 1e-6 * Math.max(1, Math.abs(q));
  const kept: typeof found = [];
  for (const f of [...found].sort((p, q) => near(q).length - near(p).length)) if (!kept.some((g) => near(f).every((x) => g.at.some((y) => close(x, y))))) kept.push(f);
  const out: Ast[] = [];
  for (const f of kept) {
    const n: Ast = { k: "sym", name: f.fam.n };
    const step: Ast = f.m === 1 && !f.r ? n : parse(`(${f.m}*${f.fam.n}+(${f.r}))`);
    const place = await write(mapAst(f.fam.v, (x) => (x.k === "sym" && x.name === f.fam.n ? step : x)));
    if (!place) return null;
    let one = bin("=", { k: "sym", name: v }, place);
    if (f.limits[0] !== null) one = bin("and", one, parse(`${f.fam.n}≥${f.limits[0]}`));
    if (f.limits[1] !== null) one = bin("and", one, parse(`${f.fam.n}≤${f.limits[1]}`));
    out.push(one);
  }
  return { out, at: kept.flatMap((f) => f.at) };
}

const flip = (f: string) => (f === "fMin" ? "fMax" : "fMin");
/** The parts of a or b or c. */
export const parts = (a: Ast): Ast[] => (a.k === "bin" && a.op === "or" ? [...parts(a.a), ...parts(a.b)] : [a]);

/**
 * fMin and fMax of a wave with something round it that doesn't move the
 * places: a·sin(b·x)+c, √(sin(x)+1), ln(…), ℯ^(…). The part inside is searched
 * and the places carried out, with the sign of a parameter beside them:
 * fMin(a·sin(x),x) is x=(4·n1−1)·π/2 and a>0 or x=(4·n2+1)·π/2 and a<0, where
 * the handheld gives every peak and trough. Giac's own solve of these stops
 * with an error, or never.
 */
export async function peeledExtremum(
  f: Ast,
  want: string,
  v: string,
  conditions: Ast[],
  run: (f: Ast, want: string) => Promise<Ast | null>,
  value: (f: Ast) => Promise<number>,
  zeros: (f: Ast) => Promise<Ast | null>,
  normal: (f: Ast) => Promise<Ast>,
): Promise<Ast | null> {
  const names = (a: Ast) => {
    const out = new Set<string>();
    mapAst(a, (x) => (x.k === "sym" && x.name !== v && !["π", "ℯ", "i", "∞"].includes(x.name) && out.add(x.name), x));
    return [...out];
  };
  const fixed = (a: Ast) => !uses(a, v);
  const stated = (k: Ast, op: string) => conditions.some((c) => c.k === "bin" && ((c.op === op && print(c.a) === print(k) && print(c.b) === "0") || (c.op === (op === ">" ? "<" : ">") && print(c.b) === print(k) && print(c.a) === "0")));
  /** b's places for k·b (or b/k). */
  const scaled = async (k: Ast, b: Ast, w: string): Promise<Ast | null> => {
    if (!names(k).length) {
      const n = await value(k);
      return n ? step(b, n > 0 ? w : flip(w)) : null;
    }
    const sides: Ast[] = [];
    for (const [op, other, way] of [[">", "<", w], ["<", ">", flip(w)]] as const) {
      if (stated(k, other)) continue;
      const at = await step(b, way);
      if (!at) return null;
      sides.push(...parts(at).map((p) => bin("and", p, bin(op, k, numeral(0)))));
    }
    return sides.length ? sides.reduce((l, r) => bin("or", l, r)) : null;
  };
  const step = async (a: Ast, w: string): Promise<Ast | null> => {
    if (a.k === "neg") return step(a.a, flip(w));
    if (a.k === "bin" && ["+", "-"].includes(a.op)) {
      if (fixed(a.b)) return step(a.a, w);
      if (fixed(a.a)) return step(a.b, a.op === "+" ? w : flip(w));
    }
    if (a.k === "bin" && a.op === "*") {
      if (fixed(a.a)) return scaled(a.a, a.b, w);
      if (fixed(a.b)) return scaled(a.b, a.a, w);
    }
    if (a.k === "bin" && a.op === "/" && fixed(a.b)) return scaled(a.b, a.a, w);
    if (a.k === "bin" && a.op === "^" && a.a.k === "sym" && a.a.name === "ℯ") return step(a.b, w);
    if (a.k === "call" && ["√", "ln", "log"].includes(a.f) && a.args.length === 1 && !names(a).length) {
      const g = a.args[0]!;
      const at = await step(g, w);
      const one = at && places(parts(at)[0]!, v)?.[0];
      if (!at || !one) return null;
      // Real there? If the least isn't, it's least where the inside reaches 0; if the greatest isn't, it's real nowhere.
      const there = await value(mapAst(g, (x) => (x.k === "sym" && x.name === v ? mapAst(one, (y) => (y.k === "sym" && /^n\d+$/.test(y.name) ? numeral(0) : y)) : x)));
      return there >= -1e-12 ? at : w === "fMin" ? zeros(g) : null;
    }
    const args: Ast[] = [];
    const bare = mapAst(a, (x) => (x.k === "call" && TRIG.has(x.f) && uses(x, v) ? (args.push(x.args[0]!), { ...x, args: [{ k: "sym", name: v }] }) : x));
    const [arg] = args;
    if (!names(a).length || !arg) return print(a) === print(f) && w === want ? null : run(a, w);
    // sin(b·x+c) is sin(u), and x is (u−c)/b: only for the one angle, with no x outside it.
    if (names(bare).length || args.some((x) => print(x) !== print(arg)) || uses(mapAst(a, (x) => (x.k === "call" && TRIG.has(x.f) ? numeral(1) : x)), v) || conditions.some((c) => uses(c, v))) return null;
    const put = (x: Ast) => mapAst(arg, (y) => (y.k === "sym" && y.name === v ? x : y));
    const c = await normal(put(numeral(0)));
    const b = await normal(bin("-", put(numeral(1)), put(numeral(0))));
    if (print(b) === "0" || print(await normal(bin("-", arg, bin("+", bin("*", b, { k: "sym", name: v }), c)))) !== "0") return null;
    const at = await run(bare, w);
    const shift = await normal(bin("/", c, b));
    // (4·n1−1)·π/2 over b is (4·n1−1)·π/(2·b), and over 1/k it's (4·n1−1)·π·k/2.
    const over = async (u: Ast): Promise<Ast> => {
      if (print(b) === "1") return u;
      if (!names(b).length && !(b.k === "num" && /^\d+$/.test(b.v))) return normal(bin("/", u, b));
      const [top, under] = u.k === "bin" && u.op === "/" ? [u.a, u.b] : [u, numeral(1)];
      const [p, q] = b.k === "bin" && b.op === "/" ? [b.a, b.b] : [b, numeral(1)];
      const [n, d] = [print(q) === "1" ? top : bin("*", top, q), print(under) === "1" ? p : names(p).length ? bin("*", under, p) : await normal(bin("*", under, p))];
      return print(d) === "1" ? n : bin("/", n, d);
    };
    const out: Ast[] = [];
    for (const p of at ? parts(at) : []) {
      const [u] = places(p, v) ?? [];
      if (!u) return null;
      const under = await over(u);
      const x = print(shift) === "0" ? under : shift.k === "neg" ? bin("+", shift.a, under) : bin("-", under, shift);
      out.push(bin("=", { k: "sym", name: v }, x));
    }
    return out.length ? out.reduce((l, r) => bin("or", l, r)) : null;
  };
  return step(f, want);
}
