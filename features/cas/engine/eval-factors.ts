// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * factor() of a polynomial with a decimal in it, or in Approximate mode,
 * where the handheld splits over the decimals (each checked on a real CX II
 * CAS): factor(x²−2.) is (x−1.41421)·(x+1.41421), factor(x³−2.) is
 * (x−1.25992)·(x²+1.25992·x+1.5874). Giac's own decimal factors lose the
 * second of two roots ±r (x⁴−1. is x·(x−1.)·(x²+1.) to it) and spread out a
 * repeated one ((x−1.)³), and in Approximate mode it stops at the rationals.
 *
 * So the polynomial is factored exactly first, which keeps what repeats
 * together, and each factor split at its roots after. What the handheld
 * leaves whole stays whole: x⁴+1. and x⁶−1.'s x²+x+1, since xⁿ±c is taken
 * apart as squares and cubes and no further.
 */
import { splitTop } from "./domain";
import type { Giac } from "./evaluate";

/** A polynomial in one letter, lowest power first, the leading one 1. */
type Poly = number[];
type Complex = { re: number; im: number };

const mul = (a: Complex, b: Complex): Complex => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re });
const sub = (a: Complex, b: Complex): Complex => ({ re: a.re - b.re, im: a.im - b.im });
const div = (a: Complex, b: Complex): Complex => {
  const m = b.re * b.re + b.im * b.im;
  return { re: (a.re * b.re + a.im * b.im) / m, im: (a.im * b.re - a.re * b.im) / m };
};
const size = (a: Complex): number => Math.hypot(a.re, a.im);
const at = (p: Poly, x: Complex): Complex => p.reduceRight<Complex>((s, c) => ({ re: s.re * x.re - s.im * x.im + c, im: s.re * x.im + s.im * x.re }), { re: 0, im: 0 });

/** Every root of a polynomial without repeated ones (Durand–Kerner), or null if they don't settle. */
export function rootsOf(p: Poly): Complex[] | null {
  const n = p.length - 1;
  const reach = 1 + Math.max(...p.slice(0, n).map((c, i) => Math.abs(c) ** (1 / (n - i))));
  let zs = Array.from({ length: n }, (_, i): Complex => ({ re: reach * Math.cos((2 * Math.PI * i) / n + 0.4), im: reach * Math.sin((2 * Math.PI * i) / n + 0.4) }));
  for (let round = 0; round < 500; round++) {
    let moved = 0;
    zs = zs.map((z, i) => {
      const step = div(at(p, z), zs.reduce<Complex>((d, w, j) => (j === i ? d : mul(d, sub(z, w))), { re: 1, im: 0 }));
      moved = Math.max(moved, size(step) / (size(z) || 1));
      return sub(z, step);
    });
    if (!Number.isFinite(moved)) return null;
    if (moved < 1e-15) break;
    if (round === 499 && moved > 1e-12) return null;
  }
  return zs;
}

/** x^n+c in the handheld's steps: a difference of squares, then a sum or difference of odd powers, then squares of numbers. */
function binomial(n: number, c: number): Poly[] {
  const power = (constant: number, k: number): Poly => [constant, ...Array<number>(k - 1).fill(0), 1];
  if (n === 1) return [power(c, 1)];
  if (n % 2 === 0 && c < 0) return [...binomial(n / 2, -Math.sqrt(-c)), ...binomial(n / 2, Math.sqrt(-c))];
  let odd = n;
  while (odd % 2 === 0) odd /= 2;
  if (odd > 1) {
    // y^p+c with y = x^(n/p) is (y+r)·(y^(p−1)−r·y^(p−2)+…), r the p-th root of c.
    const [k, r] = [n / odd, Math.sign(c) * Math.abs(c) ** (1 / odd)];
    const rest: Poly = Array<number>(k * (odd - 1) + 1).fill(0);
    for (let i = 0; i < odd; i++) rest[k * i] = (-r) ** (odd - 1 - i);
    return [...binomial(k, r), rest];
  }
  const s = Math.sqrt(c);
  if (n === 4 && s > 1.5 && Math.abs(s - Math.round(s)) < 1e-9 * s) return [[s, -Math.sqrt(2 * s), 1], [s, Math.sqrt(2 * s), 1]];
  return [power(c, n)];
}

/** A polynomial that is one factor over the rationals, split over the decimals. */
export function splitUp(p: Poly): Poly[] | null {
  const n = p.length - 1;
  if (n < 2) return [p];
  const used = p.map((c, i) => (i && c ? i : 0)).filter(Boolean);
  const step = used.reduce((a, b) => (b ? gcd(a, b) : a), 0);
  if (used.length === 1) return binomial(n, p[0]!);
  if (step > 1) {
    // A polynomial in x^step: its real factors first, each then one in x.
    const inner = splitUp(p.filter((_, i) => i % step === 0));
    if (!inner) return null;
    if (!(step === 2 && inner.length === 1 && n === 4))
      return inner.flatMap((q) => (q.length === 2 ? binomial(step, q[0]!) : [q.flatMap((c, i) => (i ? [...Array<number>(step - 1).fill(0), c] : [c]))]));
  }
  const roots = rootsOf(p);
  if (!roots) return null;
  const real = roots.filter((z) => Math.abs(z.im) <= 1e-9 * (size(z) || 1));
  const upper = roots.filter((z) => z.im > 1e-9 * (size(z) || 1));
  if (real.length + 2 * upper.length !== n) return null;
  return [...real.map((z): Poly => [-z.re, 1]), ...upper.map((z): Poly => [z.re * z.re + z.im * z.im, -2 * z.re, 1])];
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

const written = (x: number): string => {
  const s = String(Number(x.toPrecision(14)));
  return /[.e]/.test(s) ? s : `${s}.0`;
};
/** The polynomial in Giac's writing, x^2+1.25992104989*x+1.58740105197; of two letters x and y, with y making up the degree. */
const inGiac = (p: Poly, x: string, y?: string): string =>
  p
    .map((c, i) => {
      if (Math.abs(c) < 1e-13 * Math.max(...p.map(Math.abs))) return "";
      const powers = [[x, i], [y, p.length - 1 - i]].filter(([v, k]) => v && k).map(([v, k]) => (k === 1 ? `${v}` : `${v}^${k}`));
      const number = Math.abs(Math.abs(c) - 1) < 1e-13 && powers.length ? [] : [written(Math.abs(c))];
      return `${c < 0 ? "-" : "+"}${[...number, ...powers].join("*")}`;
    })
    .reverse()
    .join("")
    .replace(/^\+/, "");

const items = (raw: string): string[] => splitTop(raw.trim().replace(/^(list|seq|poly1)?\[|\]$/g, ""), ",").map((s) => s.trim());

/** An expression of one letter as a polynomial in it, whatever its leading coefficient; null if it isn't one. */
async function polyOf(expr: string, x: string, giac: Giac): Promise<Poly | null> {
  if ((await giac(`is_polynomial(${expr},${x})`)).trim() !== "true") return null;
  const p = items(await giac(`evalf(symb2poly(${expr},${x}))`)).map(Number).reverse();
  return p.length > 1 && p.every(Number.isFinite) ? p : null;
}

/** Whether a polynomial's leading coefficient was typed without a decimal point. */
async function wholeLead(expr: string, letters: string[], giac: Giac): Promise<boolean> {
  return /^-?\d+$/.test((await giac(`lcoeff(${expr},${letters[0]!})`)).trim());
}
/** A polynomial's coefficients where every one is a whole number, lowest power first, and the powers whose number was typed with a decimal point; null for any other. */
async function wholeTerms(expr: string, x: string, giac: Giac): Promise<{ terms: Poly; decimal: Set<number> } | null> {
  if ((await giac(`is_polynomial(${expr},${x})`)).trim() !== "true") return null;
  const cs = items(await giac(`symb2poly(${expr},${x})`)).reverse();
  const terms = cs.map(Number);
  return terms.length > 1 && terms.every((c) => Number.isInteger(c) && Math.abs(c) < 1e9) ? { terms, decimal: new Set(cs.flatMap((c, i) => (/[.e]/.test(c) ? [i] : []))) } : null;
}

/** Two lists of factors, each with its powers written out, that are the same but for their order. */
const alike = (a: number[], b: number[]): boolean => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]!) <= 1e-8 * Math.max(1, Math.abs(v)));

/**
 * What factors(expr) should give, as Giac writes it, [factor, power, …].
 * Null where Giac's own (`raw`) is right, or where this can't say. With a
 * letter named, factor(x⁴−1.,x), only a polynomial in that letter alone.
 * approx: in Approximate mode every number is a decimal, a whole one too.
 */
export async function decimalFactors(expr: string, raw: string, giac: Giac, named?: string, approx = false): Promise<string | null> {
  const exact = (await giac(`factors(exact(${expr}))`)).trim();
  if (!/^(list)?\[/.test(exact) || /undef|rror/.test(exact)) return null;
  let pairs = items(exact);
  const letters = items(await giac(`lname(${exact})`)).filter(Boolean);
  if (pairs.length % 2 || !letters.length || (named && letters.join() !== named)) return null;
  // xⁿ+c itself, before it's in exact factors: x⁵−1. is (x−1.)·(x⁴+x³+x²+x+1.).
  if (letters.length === 1 && pairs.length > 2) {
    const whole = await polyOf(`ratnormal(exact(${expr}))`, letters[0]!, giac);
    if (whole && whole[0] && whole.filter(Boolean).length === 2) pairs = [`exact(${expr})`, "1"];
  }
  const theirs = named ? [] : items(raw);
  const out: [string, number][] = [];
  let front = 1;
  const wholes = letters.length === 1 && !approx ? await wholeTerms(expr, letters[0]!, giac) : null;
  if (wholes) {
    const { terms: cs, decimal } = wholes;
    const [n, lead, last] = [cs.length - 1, cs[cs.length - 1]!, cs[0]!];
    const common = cs.reduce((a, b) => gcd(a, Math.abs(b)), 0);
    // 2.·x²−4·x+2: taken out, its decimal leaves the rest exact.
    if (decimal.size === 1 && decimal.has(n) && common === Math.abs(lead) && lead !== 1) return `[${lead},1,${items(await giac(`factors(exact((${expr})/(${lead})))`)).join(",")}]`;
    if (common === 1 && cs.filter(Boolean).length === 2 && last && Math.abs(lead) > 1) {
      // 4·x²−9. from the roots of its two terms, (2·x−3.)·(2·x+3.); 5·x²−7. and 2·x+3. are left.
      const [a, c] = [Math.round(Math.abs(lead) ** (1 / n)), Math.round(Math.abs(last) ** (1 / n))];
      const apart = (n === 2 && lead * last < 0) || n === 3;
      if (apart && lead > 0 && !decimal.has(n) && a ** n === lead && c ** n === Math.abs(last)) {
        const [x, sign] = [letters[0]!, last < 0 ? "-" : "+"];
        return n === 2 ? `[${a}*${x}-${c}.0,1,${a}*${x}+${c}.0,1]` : `[${a}*${x}${sign}${c}.0,1,${a * a}*${x}^2${last < 0 ? "+" : "-"}${a * c}*${x}+${c * c}.0,1]`;
      }
      if (n === 1 || !decimal.has(n)) return `[${expr},1]`;
    }
  }
  for (let k = 0; k < pairs.length; k += 2) {
    const [f, times] = [pairs[k]!, Number(pairs[k + 1])];
    if (!Number.isInteger(times)) return null;
    const names = items(await giac(`lname(${f})`)).filter(Boolean);
    if (!names.length) {
      front *= Number(await giac(`evalf(${f})`)) ** times;
      continue;
    }
    const [x, y] = names as [string, string?];
    // Of two letters, one whose terms are all of one degree goes the same way: x²−2·y².
    const one = names.length === 1 ? f : `subst(${f},${y}=1)`;
    const p = names.length <= 2 ? await polyOf(names.length === 1 ? f : await giac(one), x, giac) : null;
    if (!p || (names.length === 2 && (await giac(`ratnormal(${y}^${p.length - 1}*subst(${one},${x}=${x}/${y})-(${f}))`)).trim() !== "0")) {
      // In ℯ^x, sin(x) or more letters, Giac's own decimal factors; the product is checked below.
      const found = items(await giac(`evalf(factors(evalf(${f})))`));
      if (found.length % 2) return null;
      for (let i = 0; i < found.length; i += 2) out.push([found[i]!, times * Number(found[i + 1])]);
      continue;
    }
    const lead = p[p.length - 1]!;
    const parts = splitUp(p.map((c) => c / lead));
    if (!parts) return null;
    // Nothing to take apart, so nothing to take out: 2·x²+3. stays.
    if (parts.length === 1 && p.length > 2 && pairs.length === 2 && times === 1) return `[${await giac(/\d\./.test(expr) ? `expand(${expr})` : `evalf(expand(${expr}))`)},1]`;
    front *= lead ** times;
    out.push(...parts.map((q): [string, number] => [inGiac(q, x, y), times]));
  }
  // A whole number typed as one stays one: 3·x²−6. is 3·(x−1.41421)·(x+1.41421).
  const numbers = theirs.flatMap((f, i) => (i % 2 === 0 && /^-?[\d.]+$/.test(f) ? [f] : []));
  // So is a leading one, 2·x²+3.5·x being 2·x·(x+1.75).
  const typed = numbers.length > 0 && numbers.every((f) => !f.includes("."));
  if (Math.abs(front - 1) > 1e-13) out.unshift([Number.isInteger(front) && (typed || (!approx && (await wholeLead(expr, letters, giac)))) ? String(front) : written(front), 1]);
  // Both lists at one point: the product has to be the entry, and the same factors are left to Giac.
  const point = letters.map((v, i) => `${v}=${[0.7312, 1.3817, 0.4139, 1.9071, 0.2713][i % 5]! + i}`).join(",");
  const values = items(await giac(`evalf(subst([${[expr, ...out.map(([f]) => f), ...theirs.filter((_, i) => i % 2 === 0)].join(",")}],[${point}]))`)).map(Number);
  if (!values.every(Number.isFinite)) return null;
  const listed = (vs: number[], times: number[]) => vs.flatMap((v, i) => Array<number>(Math.abs(times[i]!)).fill(times[i]! < 0 ? 1 / v : v)).sort((a, b) => a - b);
  const mine = listed(values.slice(1, out.length + 1), out.map(([, t]) => t));
  const given = listed(values.slice(out.length + 1), theirs.filter((_, i) => i % 2).map(Number));
  const product = mine.reduce((a, b) => a * b, 1);
  if (Math.abs(product - values[0]!) > 1e-8 * Math.max(1, Math.abs(product)) || (theirs.length <= 2 * out.length && alike(mine, given) && (numbers.length !== 1 || typed || /\./.test(out[0]![0])))) return null;
  return `[${out.map(([f, t]) => `${f},${t}`).join(",")}]`;
}
