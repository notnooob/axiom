// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { parse } from "../../math/ast";
import { formProblem } from "./mark";
import { fraction, piTimes, poly, question, TOPICS, type Question, type Topic } from "./questions";

/** The generator's own syntax as JavaScript: always explicit *, so a few swaps do it. Test-only. */
function fn(text: string): (x: number) => number {
  const js = text
    // JavaScript won't take -x**2: a leading minus becomes (-1)*.
    .replace(/(^|[(+*/^-])-/g, "$1(-1)*")
    .replace(/ℯ/g, "Math.E")
    .replace(/\^/g, "**")
    .replace(/\b(sin|cos)\(/g, "Math.$1(")
    .replace(/\bln\(/g, "Math.log(");
  return new Function("x", `return ${js};`) as (x: number) => number;
}
const d = (f: (x: number) => number, x: number) => (f(x + 1e-6) - f(x - 1e-6)) / 2e-6;
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-4 * (1 + Math.abs(b));

function right(q: Question): boolean {
  const pts = [0.37, 1.29, 2.11];
  const math = q.math!;
  if (q.topic === "derivative") return pts.every((x) => near(fn(q.answer)(x), d(fn(math), x)));
  if (q.topic === "integral") return pts.every((x) => near(d(fn(q.answer), x), fn(math)(x)));
  if (q.topic === "equation") {
    const [l, r] = math.split("=");
    return q.values!.every((v) => near(fn(l!)(Number(v)), fn(r!)(Number(v))));
  }
  return pts.every((x) => near(fn(q.answer)(x), fn(math)(x)));
}

// ————— the five later topics —————
// Each kind of question is known by its words, and its answer checked from what the student is
// shown, never by the formula that made it: by sampling, scanning, counting outcomes or integrating.

/** Linear maths as a number, or a function of x: trig in radians, u° as degrees. */
function f(text: string): (x: number) => number {
  const js = text
    .replace(/(\d+(?:\.\d+)?)°/g, "($1*π/180)")
    .replace(/(^|[(+*/^,-])-/g, "$1(-1)*")
    .replace(/ℯ/g, "Math.E")
    .replace(/π/g, "Math.PI")
    .replace(/θ/g, "x")
    .replace(/√\(/g, "Math.sqrt(")
    .replace(/\b(sin|cos|tan)\(/g, "Math.$1(")
    .replace(/\blog\(/g, "LOG(")
    .replace(/\bln\(/g, "Math.log(")
    .replace(/\^/g, "**");
  return new Function("LOG", "x", `return ${js};`).bind(null, (u: number, b = 10) => Math.log(u) / Math.log(b)) as (x: number) => number;
}
const value = (text: string) => f(text)(NaN);
/** Every x in [lo, hi] where the two sides meet, found by scanning for a change of sign (or a touch) and closing in. */
function solutions(equation: string, lo: number, hi: number, steps = 7001): number[] {
  const [l, r] = equation.split("=").map(f) as [(x: number) => number, (x: number) => number];
  const g = (x: number) => l(x) - r(x);
  const out: number[] = [];
  const h = (hi - lo) / steps;
  for (let i = 0; i < steps; i++) {
    let [a, b] = [lo + i * h, lo + (i + 1) * h];
    if (!(g(a) * g(b) <= 0)) continue;
    for (let k = 0; k < 80; k++) {
      const m = (a + b) / 2;
      if (g(a) * g(m) <= 0) b = m;
      else a = m;
    }
    // A pole changes sign too, but nothing is equal there.
    if (Math.abs(g(a)) < 1e-6) out.push(a);
  }
  return out;
}
const same = (a: number[], b: number[]) => a.length === b.length && [...a].sort((x, y) => x - y).every((x, i) => near(x, [...b].sort((p, q) => p - q)[i]!));
/** The numbers in a sentence, in order: fractions, decimals, a true minus sign. */
const numbers = (s: string) => (s.replace(/−/g, "-").match(/-?\d+(?:\.\d+)?(?:\/\d+)?/g) ?? []).map(value);
/** The normal curve's area, by Simpson's rule. */
function area(mu: number, sd: number, lo: number, hi: number): number {
  const [a, b] = [Math.max(lo, mu - 9 * sd), Math.min(hi, mu + 9 * sd)];
  const p = (x: number) => Math.exp(-(((x - mu) / sd) ** 2) / 2) / (sd * Math.sqrt(2 * Math.PI));
  const h = (b - a) / 2000;
  let s = p(a) + p(b);
  for (let i = 1; i < 2000; i++) s += p(a + i * h) * (i % 2 ? 4 : 2);
  return (s * h) / 3;
}
/** Each number of successes' probability, one trial at a time. */
function trials(n: number, p: number): number[] {
  let d = [1];
  for (let t = 0; t < n; t++) d = Array.from({ length: d.length + 1 }, (_, k) => (d[k] ?? 0) * (1 - p) + (d[k - 1] ?? 0) * p);
  return d;
}
const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
const data = (text: string) => text.slice(1, -1).split(",").map(Number);
const mat = (text: string) => text.slice(2, -2).split("][").map((r) => r.split(","));
const matNum = (text: string) => mat(text).map((r) => r.map(value));
const times = (a: number[][], b: number[][]) => a.map((r) => b[0]!.map((_, j) => sum(r.map((x, i) => x * b[i]![j]!))));
const sameMat = (a: number[][], b: number[][]) => a.length === b.length && a.every((r, i) => r.length === b[i]!.length && r.every((x, j) => near(x, b[i]![j]!)));
/** A determinant by elimination. */
function det(m: number[][]): number {
  const a = m.map((r) => [...r]);
  let d = 1;
  for (let i = 0; i < a.length; i++) {
    const p = a.findIndex((r, k) => k >= i && Math.abs(r[i]!) > 1e-9);
    if (p < 0) return 0;
    if (p !== i) [a[i], a[p], d] = [a[p]!, a[i]!, -d];
    d *= a[i]![i]!;
    for (let k = i + 1; k < a.length; k++) {
      const c = a[k]![i]! / a[i]![i]!;
      for (let j = i; j < a.length; j++) a[k]![j]! -= c * a[i]![j]!;
    }
  }
  return d;
}
/** The answer rounds the true value, and the value it's marked against is the true one. */
const rounds = (q: Question, v: number) => Math.abs(Number(q.answer) - v) <= 0.5 * 10 ** -q.places! + 1e-9 && q.answer.split(".")[1]?.length === q.places && Math.abs(Number(q.values![0]) - v) < 1e-7;
const samples = Array.from({ length: 200 }, (_, i) => 0.0137 + i * 0.317);

const KINDS: Partial<Record<Topic, Record<string, [RegExp, (q: Question, n: number[]) => boolean]>>> = {
  trig: {
    exact: [/^Give the exact value/, (q) => near(value(q.answer), value(q.math!))],
    solve: [/^Solve for x, where/, (q) => {
      const deg = q.unit === "deg";
      const turn = /≤ (2π|360°)/.test(q.prompt) ? 2 * Math.PI : Math.PI;
      return same(q.values!.map((v) => value(v) * (deg ? Math.PI / 180 : 1)), solutions(q.math!, 0, turn));
    }],
    period: [/period/, (q) => {
      const [y, p] = [f(q.math!.slice(2)), value(q.answer)];
      const repeats = (t: number) => samples.every((x) => Math.abs(y(x + t) - y(x)) < 1e-6);
      return repeats(p) && [2, 3, 4, 5, 6].every((k) => !repeats(p / k));
    }],
    amplitude: [/amplitude/, (q) => {
      const y = f(q.math!.slice(2));
      const ys = Array.from({ length: 26000 }, (_, i) => y(i * 0.001));
      return Math.abs(value(q.answer) - (ys.reduce((a, b) => Math.max(a, b)) - ys.reduce((a, b) => Math.min(a, b))) / 2) < 1e-4;
    }],
    most: [/(greatest|least) value/, (q) => {
      const y = f(q.math!.slice(2));
      let m = y(0);
      for (let i = 1; i < 26000; i++) m = /greatest/.test(q.prompt) ? Math.max(m, y(i * 0.001)) : Math.min(m, y(i * 0.001));
      return Math.abs(value(q.answer) - m) < 1e-4;
    }],
    quadrant: [/quadrant/, (q) => {
      const k = ["first", "second", "third", "fourth"].findIndex((w) => q.prompt.includes(w));
      const at = solutions(q.math!, (k * Math.PI) / 2 + 1e-6, ((k + 1) * Math.PI) / 2 - 1e-6);
      return at.length === 1 && near(value(q.answer), f(/Find (.*)\./.exec(q.prompt)![1]!)(at[0]!));
    }],
    identity: [/single trigonometric/, (q) => [0.37, 1.29, 2.11, 4.03].every((x) => near(f(q.answer)(x), f(q.math!)(x)))],
    toDegrees: [/Give it in degrees/, (q) => near((value(q.answer) / 180) * Math.PI, value(q.math!))],
    toRadians: [/in radians, exactly/, (q) => near((value(q.answer) / Math.PI) * 180, Number(q.math!.slice(0, -1)))],
  },
  log: {
    evaluate: [/^Evaluate/, (q) => near(value(q.answer), value(q.math!))],
    single: [/single logarithm/, (q) => near(value(q.answer), value(q.math!))],
    expand: [/^Expand/, (q) => [0.37, 1.29, 2.11].every((x) => near(f(q.answer)(x), f(q.math!)(x)))],
    // Off the whole numbers at both ends, so no root sits on a step.
    solve: [/^Solve for x/, (q) => same(q.values!.map(value), solutions(q.math!, -10.0123, 30.0456, 40009))],
  },
  probability: {
    // Outcomes laid out as a strip of 60: A from the left, B so far along that they overlap as they should.
    union: [/Find P\(A [∪∩] B\)/, (q, [a, b, c, ans = value(q.answer)]) => {
      const strip = (both: number) => {
        const [na, nb, nc] = [a! * 60, b! * 60, both * 60].map(Math.round) as [number, number, number];
        const inA = (i: number) => i < na;
        const inB = (i: number) => i >= na - nc && i < na - nc + nb;
        const all = Array.from({ length: 60 }, (_, i) => i);
        return na - nc + nb <= 60 && nc <= Math.min(na, nb) ? { either: all.filter((i) => inA(i) || inB(i)).length / 60, both: all.filter((i) => inA(i) && inB(i)).length / 60 } : null;
      };
      const s = strip(/Find P\(A ∪/.test(q.prompt) ? c! : ans);
      return !!s && near(s.either, /Find P\(A ∪/.test(q.prompt) ? ans : c!) && near(s.both, /Find P\(A ∪/.test(q.prompt) ? c! : ans);
    }],
    given: [/Find P\(A \| B\)/, (q, [both, b]) => near(value(q.answer) * b!, both!) && value(q.answer) < 1],
    table: [/^A student/, (q) => {
      const people = q.table!.slice(1).flatMap((row, i) => row.slice(1).flatMap((n, j) => Array.from({ length: Number(n) }, () => ({ music: i === 0, sport: j === 0 }))));
      const [, given, ask] = /Given that they (.*), find the probability that they (.*?)\./.exec(q.prompt)!;
      const is = (what: string) => (p: { music: boolean; sport: boolean }) => (/music/.test(what) ? p.music : p.sport) !== /don't/.test(what);
      const left = people.filter(is(given!));
      return near(value(q.answer), left.filter(is(ask!)).length / left.length);
    }],
    bag: [/^A bag/, (q, [red, blue]) => {
      const bag = [...Array<string>(red!).fill("r"), ...Array<string>(blue!).fill("b")];
      const draws = bag.flatMap((a, i) => bag.flatMap((b, j) => (i === j ? [] : [a + b])));
      const hit = /both are red/.test(q.prompt) ? (d: string) => d === "rr" : /same colour/.test(q.prompt) ? (d: string) => d[0] === d[1] : (d: string) => d[0] !== d[1];
      return near(value(q.answer), draws.filter(hit).length / draws.length);
    }],
    once: [/at least once/, (q, [p, n]) => near(value(q.answer), sum(trials(n!, p!).slice(1)))],
    binomial: [/^X is binomial/, (q, [n, p, k]) => {
      const d = trials(n!, p!);
      const v = q.prompt.includes("≤") ? sum(d.slice(0, k! + 1)) : q.prompt.includes("≥") ? sum(d.slice(k)) : d[k!]!;
      return q.places ? rounds(q, v) : near(value(q.answer), v);
    }],
    expected: [/expected value/, (q) => {
      const [xs, ps] = q.table!.map((r) => r.slice(1).map((s) => Number(s.replace("−", "-")))) as [number[], number[]];
      // A thousand goes, each value turning up as often as it should.
      const goes = xs.flatMap((x, i) => Array<number>(Math.round(ps[i]! * 1000)).fill(x));
      return goes.length === 1000 && near(value(q.answer), sum(goes) / 1000);
    }],
    missing: [/Find k/, (q) => near(sum(q.table![1]!.slice(1).map((s) => Number(s === "k" ? q.answer : s))), 1) && Number(q.answer) > 0],
    inverseNormal: [/Find c so/, (q, [mu, sd, p]) => {
      const c = Number(q.values![0]);
      return rounds(q, c) && Math.abs((q.prompt.includes(">") ? area(mu!, sd!, c, Infinity) : area(mu!, sd!, -Infinity, c)) - p!) < 1e-8;
    }],
    normal: [/^X is normal.* Find P/, (q, [mu, sd, a, b]) => {
      const v = q.prompt.includes("< X <") ? area(mu!, sd!, a!, b!) : q.prompt.includes(">") ? area(mu!, sd!, a!, Infinity) : area(mu!, sd!, -Infinity, a!);
      return rounds(q, v);
    }],
  },
  statistics: {
    // The mean is where the distances balance; the median has as many below as above.
    mean: [/^Find the mean\./, (q) => Math.abs(sum(data(q.math!).map((x) => x - value(q.answer)))) < 1e-9],
    median: [/^Find the median/, (q) => {
      const [xs, m] = [data(q.math!), value(q.answer)];
      const [below, above] = [xs.filter((x) => x < m), xs.filter((x) => x > m)];
      return below.length === above.length && (xs.length % 2 ? xs.includes(m) : near(m - Math.max(...below), Math.min(...above) - m) && below.length === xs.length / 2);
    }],
    // By the distances between every pair, with no mean in it.
    deviation: [/standard deviation, to/, (q) => {
      const xs = data(q.math!);
      const pairs = sum(xs.flatMap((x, i) => xs.slice(i + 1).map((y) => (x - y) ** 2)));
      return rounds(q, Math.sqrt(pairs / (xs.length * (/whole population/.test(q.prompt) ? xs.length : xs.length - 1))));
    }],
    z: [/Find the z-score/, (q, [mean, sd, x]) => near(mean! + value(q.answer) * sd!, x!)],
    unz: [/has a z-score of/, (q, [mean, sd, z]) => near((value(q.answer) - mean!) / sd!, z!)],
    absent: [/Find the missing one/, (q, [n, mean]) => {
      const xs = [...data(q.math!), value(q.answer)];
      return xs.length === n && near(sum(xs) / n!, mean!);
    }],
    // Two values, one deviation either side of the mean, put through the change.
    changed: [/Find the new/, (q, [mean, sd, a, b]) => {
      const xs = [mean! - sd!, mean! + sd!].map((x) => x * a! + (/taken away/.test(q.prompt) ? -b! : b!));
      const m = sum(xs) / 2;
      const v = sum(xs.map((x) => (x - m) ** 2)) / 2;
      return near(value(q.answer), q.prompt.includes("new mean") ? m : q.prompt.includes("new variance") ? v : Math.sqrt(v));
    }],
    table: [/of this data/, (q) => {
      const [xs, n] = q.table!.map((r) => r.slice(1).map(Number)) as [number[], number[]];
      const all = xs.flatMap((x, i) => Array<number>(n[i]!).fill(x));
      if (/mean/.test(q.prompt)) return near(value(q.answer), sum(all) / all.length);
      const count = (x: number) => all.filter((y) => y === x).length;
      return xs.every((x) => x === value(q.answer) || count(x) < count(value(q.answer)));
    }],
  },
  matrix: {
    sums: [/^Work out/, (q) => {
      const [, k = "1", a, op, b] = /^(?:(\d)\*)?(\[\[.*?\]\])([+-])(\[\[.*\]\])$/.exec(q.math!)!;
      const [x, y, z] = [matNum(a!), matNum(b!), matNum(q.answer)];
      return z.length === x.length && z.every((r, i) => r.length === x[i]!.length && r.every((v, j) => near(op === "+" ? v - y[i]![j]! : v + y[i]![j]!, Number(k) * x[i]![j]!)));
    }],
    // (AB)v is A(Bv).
    product: [/^Multiply/, (q) => {
      const [a, b] = q.math!.split("*").map(matNum) as [number[][], number[][]];
      const c = matNum(q.answer);
      return c.length === a.length && c[0]!.length === b[0]!.length && b[0]!.every((_, j) => {
        const v = b[0]!.map((_, i) => [i === j ? 1 : 0.3 * i]);
        return sameMat(times(c, v), times(a, times(b, v)));
      });
    }],
    determinant: [/determinant/, (q) => near(value(q.answer), det(matNum(q.math!)))],
    inverse: [/^Find the inverse/, (q) => sameMat(times(matNum(q.math!), matNum(q.answer)), [[1, 0], [0, 1]]) && q.math !== q.answer],
    system: [/^Solve for x and y/, (q) => {
      const [m, , c] = q.math!.split(/\*(?=\[\[x)|=/);
      return sameMat(times(matNum(m!), q.values!.map((v) => [Number(v)])), matNum(c!)) && Math.abs(det(matNum(m!))) > 0.5 && q.answer === `x=${q.values![0]} and y=${q.values![1]}`;
    }],
    singular: [/no inverse/, (q) => {
      const at = (k: number) => det(matNum(q.math!.replace("k", String(k))));
      return near(at(value(q.answer)), 0) && Math.abs(at(value(q.answer) + 1)) > 0.5;
    }],
  },
};

describe("practice questions", () => {
  it("expect the right answer, in maths the calculator reads, for many seeds", () => {
    for (const { id } of TOPICS)
      for (let seed = 1; seed <= 300; seed++) {
        const q = question(id, seed);
        if (q.math) expect(() => parse(q.math!), q.math).not.toThrow();
        expect(() => parse(q.answer), q.answer).not.toThrow();
        if (!(id in KINDS)) expect(right(q), `${id} ${seed}: ${q.math} → ${q.answer}`).toBe(true);
      }
  });
  it.each(Object.keys(KINDS) as Topic[])("%s: every kind of question comes up, and its answer is right", (id) => {
    const kinds = Object.entries(KINDS[id]!);
    const seen: Record<string, number> = Object.fromEntries(kinds.map(([k]) => [k, 0]));
    for (let seed = 1; seed <= 700; seed++) {
      const q = question(id, seed);
      const kind = kinds.find(([, [words]]) => words.test(q.prompt));
      expect(kind, q.prompt).toBeDefined();
      seen[kind![0]]!++;
      expect(kind![1][1](q, numbers(q.prompt)), `${id} ${seed}: ${q.prompt} ${q.math ?? JSON.stringify(q.table ?? "")} → ${q.answer}`).toBe(true);
      // What's shown is one of what's marked right.
      if (q.check === "values") expect(q.answer).toBe(q.values!.length > 1 ? `{${q.values!.join(",")}}` : q.values![0]);
      expect(q.hint.length).toBeGreaterThan(10);
    }
    for (const [k, n] of Object.entries(seen)) expect(n, `${id}: ${k}`).toBeGreaterThan(10);
  }, 60_000);
  it("makes the same question from the same seed", () => {
    expect(question("derivative", 42)).toEqual(question("derivative", 42));
  });
  it("writes signs and coefficients as a student would", () => {
    expect(poly([[3, "x^2"], [-5, "x"], [2, ""]])).toBe("3*x^2-5*x+2");
    expect(poly([[-1, "x"], [1, ""]])).toBe("-x+1");
    expect(poly([[0, "x"]])).toBe("0");
    expect(fraction(6, -8)).toBe("-3/4");
    expect(fraction(4, 2)).toBe("2");
    expect([piTimes(5, 6), piTimes(-1, 3), piTimes(2, 1), piTimes(0, 1)]).toEqual(["5*π/6", "-π/3", "2*π", "0"]);
  });
  it("asks for the form a question needs", () => {
    const ex = question("expand", 1);
    expect(formProblem(ex, "(x+1)^2")).toMatch(/no brackets/);
    const fr = question("fraction", 1);
    expect(formProblem(fr, "1/2+1/3")).toMatch(/one fraction/);
    expect(formProblem(fr, "2/4")).toMatch(/lowest terms/);
    expect(formProblem(fr, "5/6")).toBeNull();
    expect(formProblem(fr, " ")).toMatch(/Type an answer/);
  });
});
