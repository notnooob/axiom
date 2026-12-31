// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Practice's questions: made fresh from a seed, each with the answer it
 * expects (in the calculator's linear syntax), how that answer is checked and
 * the form it must take (mark.ts), and a hint. Pure.
 */
import { normCdf, normInv } from "../../engine/distributions";

export type Topic = "derivative" | "integral" | "equation" | "expand" | "fraction" | "trig" | "log" | "probability" | "statistics" | "matrix";

export const TOPICS: { id: Topic; name: string }[] = [
  { id: "derivative", name: "Derivatives" },
  { id: "integral", name: "Antiderivatives" },
  { id: "equation", name: "Equations" },
  { id: "expand", name: "Expanding" },
  { id: "fraction", name: "Fractions" },
  { id: "trig", name: "Trigonometry" },
  { id: "log", name: "Logarithms" },
  { id: "probability", name: "Probability" },
  { id: "statistics", name: "Statistics" },
  { id: "matrix", name: "Matrices" },
];

export type Check = "expr" | "antiderivative" | "values" | "named" | "decimal" | "matrix";
export type Form = "expanded" | "fraction" | "number" | "exact" | "logs" | "single log" | "log of x" | "single trig";

/**
 * One question, whole: a kept one (review.ts) is stored as it was asked, so
 * everything asking and marking it needs is here, and nothing is a seed.
 */
export type Question = {
  topic: Topic;
  /** What to do, in words. */
  prompt: string;
  /** The maths it's about, drawn as the calculator draws it; none when the words say it all. */
  math?: string;
  /** Data set out in rows, each starting with what it is. */
  table?: string[][];
  /** The answer it expects (one of them, for values), as it's shown. */
  answer: string;
  /**
   * expr: equal as expressions; antiderivative: equal up to a constant; values: the same set of
   * values; named: a value for each of names, in order; decimal: values[0], to `places` decimal
   * places; matrix: the same matrix.
   */
  check: Check;
  values?: string[];
  names?: string[];
  places?: number;
  /** The unit of the angles in the question and its answer, whatever the document's Angle Mode: radians unless it says so. */
  unit?: "deg";
  /**
   * The form an answer must have, beyond being equal, so the question typed back isn't one:
   * expanded: no brackets; fraction: one, in lowest terms; number: worked out to one number;
   * exact: no decimals and no functions but roots; logs: exact, and ln( and log( are fine;
   * single log, single trig: one such function; log of x: no log of anything but a letter.
   */
  form?: Form;
  hint: string;
};

/** A small seeded generator (mulberry32), so a seed always makes the same question. */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  /** A whole number in lo…hi, never 0. */
  const nz = (lo: number, hi: number) => {
    for (;;) {
      const n = int(lo, hi);
      if (n !== 0) return n;
    }
  };
  const pick = <T,>(xs: readonly T[]) => xs[int(0, xs.length - 1)]!;
  return { next, int, nz, pick };
}

/** Terms joined with their signs: [[3,"x^2"],[-5,"x"],[2,""]] → 3*x^2-5*x+2. */
export function poly(terms: [number, string][]): string {
  let s = "";
  for (const [c, body] of terms) {
    if (c === 0) continue;
    const mag = Math.abs(c);
    const coef = body && mag === 1 ? "" : String(mag);
    const t = coef && body ? `${coef}*${body}` : coef || body;
    s += c < 0 ? `-${t}` : s ? `+${t}` : t;
  }
  return s || "0";
}

export const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));
/** p/q in lowest terms, sign in front: "-3/4", or "2" when it's whole. */
export function fraction(p: number, q: number): string {
  const g = gcd(p, q) || 1;
  let [n, d] = [p / g, q / g];
  if (d < 0) [n, d] = [-n, -d];
  return d === 1 ? String(n) : `${n}/${d}`;
}

/** (x+a) with the sign written properly. */
const lin = (k: number, a: number) => `(${poly([[k, "x"], [a, ""]])})`;

function derivative(r: ReturnType<typeof rng>): Question {
  const base = { topic: "derivative" as const, prompt: "Differentiate with respect to x.", check: "expr" as const };
  switch (r.int(0, 5)) {
    case 0: {
      const [a, n, b, c] = [r.nz(-9, 9), r.int(2, 5), r.nz(-9, 9), r.int(-9, 9)];
      return { ...base, math: poly([[a, `x^${n}`], [b, "x"], [c, ""]]), answer: poly([[a * n, n === 2 ? "x" : `x^${n - 1}`], [b, ""]]), hint: "Each term: bring the power down and take one off it. A constant goes." };
    }
    case 1: {
      const [a, k] = [r.nz(-6, 6), r.int(2, 6)];
      return { ...base, math: poly([[a, `sin(${k}*x)`]]), answer: poly([[a * k, `cos(${k}*x)`]]), hint: "sin becomes cos, and the chain rule multiplies by the number in front of x." };
    }
    case 2: {
      const [a, k] = [r.nz(-6, 6), r.nz(-5, 5)];
      return { ...base, math: poly([[a, `ℯ^(${k}*x)`]]), answer: poly([[a * k, `ℯ^(${k}*x)`]]), hint: "ℯ^(kx) stays as it is, multiplied by k." };
    }
    case 3: {
      const k = r.int(2, 9);
      return { ...base, math: `ln(${k}*x)`, answer: "1/x", hint: "ln(kx) = ln(k) + ln(x), and ln(k) is a constant." };
    }
    case 4: {
      const [n, k] = [r.int(2, 4), r.nz(-3, 3)];
      return {
        ...base,
        math: `x^${n}*ℯ^(${k}*x)`,
        answer: poly([[n, `${n === 2 ? "x" : `x^${n - 1}`}*ℯ^(${k}*x)`], [k, `x^${n}*ℯ^(${k}*x)`]]),
        hint: "Product rule: the first times the derivative of the second, plus the second times the derivative of the first.",
      };
    }
    default: {
      const [a, b, n] = [r.int(2, 5), r.nz(-7, 7), r.int(3, 6)];
      return { ...base, math: `${lin(a, b)}^${n}`, answer: `${n * a}*${lin(a, b)}^${n - 1}`, hint: "Chain rule: the power comes down and drops by one, then multiply by the derivative of the bracket." };
    }
  }
}

function integral(r: ReturnType<typeof rng>): Question {
  const base = { topic: "integral" as const, prompt: "Find an antiderivative (any +c is fine).", check: "antiderivative" as const };
  switch (r.int(0, 4)) {
    case 0: {
      const n = r.int(1, 4);
      const a = (n + 1) * r.nz(-4, 4);
      return { ...base, math: poly([[a, n === 1 ? "x" : `x^${n}`]]), answer: poly([[a / (n + 1), `x^${n + 1}`]]), hint: "Add one to the power, then divide by the new power." };
    }
    case 1: {
      const k = r.int(2, 5);
      return { ...base, math: `cos(${k}*x)`, answer: `${fraction(1, k)}*sin(${k}*x)`, hint: "cos comes from sin; divide by the number in front of x." };
    }
    case 2: {
      const k = r.nz(-4, 4);
      return { ...base, math: `ℯ^(${k}*x)`, answer: `${fraction(1, k)}*ℯ^(${k}*x)`, hint: "ℯ^(kx) stays, divided by k." };
    }
    case 3: {
      const a = r.int(2, 9);
      return { ...base, math: `${a}/x`, answer: `${a}*ln(x)`, hint: "1/x comes from ln(x)." };
    }
    default: {
      const [a, b, c] = [3 * r.nz(-3, 3), 2 * r.nz(-4, 4), r.nz(-9, 9)];
      return { ...base, math: poly([[a, "x^2"], [b, "x"], [c, ""]]), answer: poly([[a / 3, "x^3"], [b / 2, "x^2"], [c, "x"]]), hint: "Term by term: add one to each power and divide by it. A constant c becomes c·x." };
    }
  }
}

function equation(r: ReturnType<typeof rng>): Question {
  const base = { topic: "equation" as const, check: "values" as const };
  switch (r.int(0, 2)) {
    case 0: {
      const [x, a, b] = [r.int(-9, 9), r.nz(-7, 7), r.int(-12, 12)];
      return { ...base, prompt: "Solve for x.", math: `${poly([[a, "x"], [b, ""]])}=${a * x + b}`, answer: String(x), values: [String(x)], hint: "Move the constant across, then divide by the number in front of x." };
    }
    case 1: {
      const p = r.int(-8, 8);
      let q = r.int(-8, 8);
      if (q === p) q = p + 1;
      return {
        ...base,
        prompt: "Solve for x. Give every solution, separated by commas.",
        math: `${poly([[1, "x^2"], [-(p + q), "x"], [p * q, ""]])}=0`,
        answer: `{${p},${q}}`,
        values: [String(p), String(q)],
        hint: "Find two numbers that multiply to the constant and add to the middle coefficient, then factorise.",
      };
    }
    default: {
      const [b, n] = [r.pick([2, 3, 5, 10]), r.int(2, 4)];
      return { ...base, prompt: "Solve for x.", math: `${b}^x=${b ** n}`, answer: String(n), values: [String(n)], hint: `Write the right side as a power of ${b}.` };
    }
  }
}

function expand(r: ReturnType<typeof rng>): Question {
  const base = { topic: "expand" as const, prompt: "Expand and simplify.", check: "expr" as const, form: "expanded" as const };
  if (r.next() < 0.6) {
    const [a, b] = [r.nz(-9, 9), r.nz(-9, 9)];
    return { ...base, math: `${lin(1, a)}*${lin(1, b)}`, answer: poly([[1, "x^2"], [a + b, "x"], [a * b, ""]]), hint: "Multiply each term in the first bracket by each in the second, then collect the x terms." };
  }
  const [k, b] = [r.int(2, 5), r.nz(-6, 6)];
  return { ...base, math: `${lin(k, b)}^2`, answer: poly([[k * k, "x^2"], [2 * k * b, "x"], [b * b, ""]]), hint: "(a+b)² = a² + 2ab + b²." };
}

function fractions(r: ReturnType<typeof rng>): Question {
  const base = { topic: "fraction" as const, prompt: "Work out, as one fraction in lowest terms.", check: "expr" as const, form: "fraction" as const };
  // Proper fractions, as a worksheet would give.
  const [b, d] = [r.int(2, 12), r.int(2, 12)];
  const [a, c] = [r.int(1, b - 1), r.int(1, d - 1)];
  const op = r.pick(["+", "-", "*", "/"] as const);
  const [p, q] = op === "+" ? [a * d + c * b, b * d] : op === "-" ? [a * d - c * b, b * d] : op === "*" ? [a * c, b * d] : [a * d, b * c];
  return {
    ...base,
    // Brackets only where they're needed: a/b/c/d isn't a fraction divided by a fraction.
    math: op === "/" ? `(${a}/${b})/(${c}/${d})` : `${a}/${b}${op}${c}/${d}`,
    answer: fraction(p, q),
    hint: op === "+" || op === "-" ? "Use a common denominator, then simplify." : op === "*" ? "Multiply the tops and the bottoms, then simplify." : "Dividing is multiplying by the second fraction flipped.",
  };
}

type Rng = ReturnType<typeof rng>;
/** k times π: "π/6", "-5*π/3", "2*π". */
export function piTimes(p: number, q: number): string {
  const [n = "0", d] = fraction(p, q).split("/");
  if (n === "0") return "0";
  const top = n === "1" ? "π" : n === "-1" ? "-π" : `${n}*π`;
  return d ? `${top}/${d}` : top;
}
/** "x", or "3*x". */
const times = (k: number, v = "x") => (k === 1 ? v : `${k}*${v}`);
/** Two different picks. */
const two = <T,>(r: Rng, xs: readonly T[]): [T, T] => {
  const i = r.int(0, xs.length - 1);
  const j = (i + r.int(1, xs.length - 1)) % xs.length;
  return [xs[i]!, xs[j]!];
};

// ————— trigonometry —————

const TRIG = ["sin", "cos", "tan"] as const;
type Trig = (typeof TRIG)[number];
/** sin, cos and tan of the first quadrant's exact angles. */
const EXACT: Record<number, Record<Trig, string>> = {
  30: { sin: "1/2", cos: "√(3)/2", tan: "√(3)/3" },
  45: { sin: "√(2)/2", cos: "√(2)/2", tan: "1" },
  60: { sin: "√(3)/2", cos: "1/2", tan: "√(3)" },
};
const REFS = [30, 45, 60];
/** Every angle in 0°…360° with one of those for its reference angle. */
const ANGLES = [30, 45, 60, 120, 135, 150, 210, 225, 240, 300, 315, 330];
/** Which functions are positive in each quadrant: all, sin, tan, cos. */
const POSITIVE: Trig[][] = [["sin", "cos", "tan"], ["sin"], ["tan"], ["cos"]];
const sign = (f: Trig, quadrant: number) => (POSITIVE[quadrant - 1]!.includes(f) ? "" : "-");
const quadrantOf = (deg: number) => Math.floor(deg / 90) + 1;
function exactTrig(f: Trig, deg: number): string {
  const m = deg % 180;
  return sign(f, quadrantOf(deg)) + EXACT[m > 90 ? 180 - m : m]![f];
}
const QUADRANTS = ["first", "second", "third", "fourth"];
const TRIPLES = [[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25]] as const;

function trig(r: Rng): Question {
  const base = { topic: "trig" as const, check: "expr" as const, form: "exact" as const };
  const deg = r.next() < 0.5;
  const unit = deg ? { unit: "deg" as const } : {};
  switch (r.int(0, 6)) {
    case 0: {
      const [f, a] = [r.pick(TRIG), r.pick(ANGLES)];
      return {
        ...base,
        ...unit,
        prompt: deg ? "Give the exact value." : "Give the exact value. The angle is in radians.",
        math: `${f}(${deg ? `${a}°` : piTimes(a, 180)})`,
        answer: exactTrig(f, a),
        hint: "Find the reference angle, the one it makes with the x-axis. Take its exact value, then the sign from the quadrant: sin is positive in the first two, cos in the first and fourth, tan in the first and third.",
      };
    }
    case 1:
    case 2: {
      // sin(x) or sin(2x) equal to an exact value, on an interval that holds every x of one turn of the angle.
      const k = r.int(1, 2);
      const f = k === 2 ? r.pick(["sin", "cos"] as const) : r.pick(TRIG);
      const a = r.pick(ANGLES);
      const v = exactTrig(f, a);
      const all = ANGLES.filter((b) => exactTrig(f, b) === v);
      const values = all.map((b) => (deg ? String(b / k) : piTimes(b, 180 * k)));
      const call = `${f}(${times(k)})`;
      const [top, half] = v.split("/2");
      return {
        ...base,
        ...unit,
        check: "values",
        form: deg ? "number" : "exact",
        prompt: `Solve for x, where ${deg ? `0° ≤ x ≤ ${360 / k}°. Give every solution in degrees` : `0 ≤ x ≤ ${k === 1 ? "2π" : "π"}. Give every solution in radians`}, separated by commas.`,
        math: half === undefined ? `${call}=${v}` : `2*${call}=${top}`,
        answer: `{${values.join(",")}}`,
        values,
        hint: `Get ${f} on its own and find the first angle, then use the quadrants for the other one.${k === 2 ? ` As x goes to ${deg ? "180°" : "π"}, 2x goes to ${deg ? "360°" : "2π"}, so halve every angle you find for 2x.` : ""}`,
      };
    }
    case 3: {
      const [a, c] = [r.nz(-6, 6), r.nz(-5, 5)];
      const [p, q] = r.pick([[2, 1], [3, 1], [4, 1], [6, 1], [1, 2], [1, 3], [1, 4]] as const);
      const f = r.pick(["sin", "cos"] as const);
      const math = `y=${poly([[a, `${f}(${q === 1 ? times(p) : `x/${q}`})`], [c, ""]])}`;
      const ask = r.pick(["period", "amplitude", "maximum", "minimum"] as const);
      const m = Math.abs(a);
      const of = {
        period: { prompt: "What is the period, in radians?", answer: piTimes(2 * q, p), hint: `${f}(x) repeats every 2π, so ${f}(kx) repeats every 2π/k.` },
        amplitude: { prompt: "What is the amplitude?", answer: String(m), hint: "How far the graph goes from its middle line: a distance, so never negative." },
        maximum: { prompt: "What is the greatest value of y?", answer: String(c + m), hint: `${f} goes from −1 to 1. Multiply by the number in front, then add the constant.` },
        minimum: { prompt: "What is the least value of y?", answer: String(c - m), hint: `${f} goes from −1 to 1. Multiply by the number in front, then add the constant.` },
      }[ask];
      return { ...base, ...of, math };
    }
    case 4: {
      const [a, b, c] = r.pick(TRIPLES);
      const [s, t] = r.next() < 0.5 ? [a, b] : [b, a];
      const quad = r.int(2, 4);
      const [given, ask] = two(r, TRIG);
      const size: Record<Trig, string> = { sin: `${s}/${c}`, cos: `${t}/${c}`, tan: `${s}/${t}` };
      return {
        ...base,
        prompt: `The angle θ is in the ${QUADRANTS[quad - 1]} quadrant. Find ${ask}(θ).`,
        math: `${given}(θ)=${sign(given, quad)}${size[given]}`,
        answer: sign(ask, quad) + size[ask],
        hint: "Draw a right-angled triangle with those two sides and find the third by Pythagoras. The quadrant gives the sign.",
      };
    }
    case 5: {
      const [a, b] = two(r, [1, 2, 3, 4, 5]);
      const [u, v] = [times(a), times(b)];
      const add = r.next() < 0.5;
      const sum = add ? a + b : a - b;
      // sin(−x) = −sin(x) and cos(−x) = cos(x), so the answer is written with a positive angle.
      const s = `${sum < 0 ? "-" : ""}sin(${times(Math.abs(sum))})`;
      const c = `cos(${times(Math.abs(sum))})`;
      const [math, answer, hint] = r.pick([
        [`2*sin(${u})*cos(${u})`, `sin(${times(2 * a)})`, "sin(2A) = 2·sin(A)·cos(A)."],
        [`cos(${u})^2-sin(${u})^2`, `cos(${times(2 * a)})`, "cos(2A) = cos²(A) − sin²(A)."],
        [`1-2*sin(${u})^2`, `cos(${times(2 * a)})`, "cos(2A) = 1 − 2·sin²(A)."],
        [`2*cos(${u})^2-1`, `cos(${times(2 * a)})`, "cos(2A) = 2·cos²(A) − 1."],
        [`sin(${u})*cos(${v})${add ? "+" : "-"}cos(${u})*sin(${v})`, s, "sin(A ± B) = sin(A)·cos(B) ± cos(A)·sin(B)."],
        [`cos(${u})*cos(${v})${add ? "-" : "+"}sin(${u})*sin(${v})`, c, "cos(A ± B) = cos(A)·cos(B) ∓ sin(A)·sin(B)."],
        [`tan(${u})*cos(${u})`, `sin(${u})`, "Write tan as sin over cos."],
        [`(1-cos(${u})^2)/sin(${u})`, `sin(${u})`, "sin²(A) + cos²(A) = 1, so 1 − cos²(A) = sin²(A)."],
      ] as const);
      return { ...base, prompt: "Write as a single trigonometric function.", math, answer, form: "single trig", hint };
    }
    default: {
      const a = r.pick([15, 20, 36, 40, 54, 70, 72, 75, 80, 100, 105, 108, 140, 144, 160, 165, 195, 200, 252, 280, 345, ...ANGLES]);
      return deg
        ? { ...base, unit: "deg", form: "number", prompt: "This angle is in radians. Give it in degrees.", math: piTimes(a, 180), answer: String(a), hint: "π radians is 180°, so multiply by 180/π." }
        : { ...base, prompt: "Give this angle in radians, exactly.", math: `${a}°`, answer: piTimes(a, 180), hint: "180° is π radians, so multiply by π/180 and simplify." };
    }
  }
}

// ————— logarithms —————

const SUB: Record<number, string> = { 2: "₂", 3: "₃", 5: "₅" };

function logs(r: Rng): Question {
  const base = { topic: "log" as const, check: "expr" as const };
  switch (r.int(0, 7)) {
    case 0: {
      const b = r.pick([2, 3, 5, 10]);
      const n = b === 2 ? r.nz(-5, 6) : r.nz(-3, 3);
      return { ...base, prompt: "Evaluate.", math: `log(${fraction(n > 0 ? b ** n : 1, n > 0 ? 1 : b ** -n)},${b})`, answer: String(n), form: "exact", hint: `Ask what power of ${b} gives that number.${n < 0 ? " One over a power is a negative power." : ""}` };
    }
    case 1: {
      const [b, [m, n]] = [r.pick([2, 3]), two(r, [2, 3, 4])];
      return { ...base, prompt: "Evaluate.", math: `log(${b ** n},${b ** m})`, answer: fraction(n, m), form: "exact", hint: `Both numbers are powers of ${b}. Let the logarithm be y, write it as a power, and compare the powers of ${b}.` };
    }
    case 2: {
      const b = r.pick([0, 2, 3, 5]);
      const log = (v: number) => (b ? `log(${v},${b})` : `ln(${v})`);
      const form = "single log" as const;
      const prompt = "Write as a single logarithm.";
      if (r.next() < 0.5) {
        const [n, p] = [r.int(2, 3), r.int(2, 5)];
        const q = r.int(2, 9);
        return { ...base, prompt, math: `${n}*${log(p)}+${log(q)}`, answer: log(p ** n * q), form, hint: "A number in front goes up as a power: n·log(a) = log(aⁿ). Then adding logs multiplies." };
      }
      // p·q/c, whole: c divides p·q but isn't either of them.
      for (;;) {
        const [p, q, c] = [r.int(2, 12), r.int(2, 12), r.int(2, 12)];
        if (c === p || c === q || (p * q) % c || p * q === c) continue;
        return { ...base, prompt, math: `${log(p)}+${log(q)}-${log(c)}`, answer: log((p * q) / c), form, hint: "Adding logs of the same base multiplies, and subtracting divides." };
      }
    }
    case 3: {
      const [b, n, m] = [r.pick([2, 3, 5]), r.int(2, 5), r.int(1, 3)];
      const over = r.next() < 0.5;
      return {
        ...base,
        prompt: `Expand, so that log${SUB[b]}(x) is the only logarithm left.`,
        math: over ? `log(x^${n}/${b ** m},${b})` : `log(${b ** m}*x^${n},${b})`,
        answer: `${n}*log(x,${b})${over ? "-" : "+"}${m}`,
        form: "log of x",
        hint: `Split it into a log for each part, bring the power down in front, and work out log${SUB[b]}(${b ** m}).`,
      };
    }
    case 4: {
      const [b, most] = r.pick([[2, 5], [3, 3], [5, 2]] as const);
      const [n, a, x] = [r.int(1, most), r.int(1, 4), r.int(-9, 9)];
      return { ...base, check: "values", prompt: "Solve for x.", math: `log(${poly([[a, "x"], [b ** n - a * x, ""]])},${b})=${n}`, answer: String(x), values: [String(x)], form: "exact", hint: `Undo the logarithm: what's inside it equals ${b} to the power ${n}.` };
    }
    case 5: {
      // x·(x−k) = b^(i+j) with roots b^i and −b^j: only the positive one is in both logs' domains.
      const b = r.pick([2, 3]);
      const i = r.int(1, b === 2 ? 4 : 3);
      const j = r.int(0, i - 1);
      const x = String(b ** i);
      return {
        ...base,
        check: "values",
        prompt: "Solve for x.",
        math: `log(x,${b})+log(x-${b ** i - b ** j},${b})=${i + j}`,
        answer: x,
        values: [x],
        form: "exact",
        hint: "Combine the logs into one, undo it, and solve the quadratic. Then check each root in the question: a logarithm only takes positive numbers.",
      };
    }
    case 6: {
      if (r.next() < 0.5) {
        const [b, k, m] = [r.pick([2, 3, 5]), r.int(2, 4), r.nz(-4, 4)];
        const n = r.int(b === 2 ? 2 : 1, b === 2 ? 6 : 3);
        const x = fraction(n - m, k);
        return { ...base, check: "values", prompt: "Solve for x.", math: `${b}^(${poly([[k, "x"], [m, ""]])})=${b ** n}`, answer: x, values: [x], form: "exact", hint: `Write ${b ** n} as a power of ${b}. The powers must then be equal.` };
      }
      const [b, a, c] = [r.pick([2, 3, 5]), r.int(2, 6), r.pick([6, 7, 10, 11, 12, 13, 14, 15])];
      const e = r.next() < 0.5;
      const k = r.int(2, 5);
      const x = e ? `ln(${c})/${k}` : `log(${c},${b})`;
      return {
        ...base,
        check: "values",
        prompt: "Solve for x, exactly.",
        math: e ? `${a}*ℯ^(${k}*x)=${a * c}` : `${a}*${b}^x=${a * c}`,
        answer: x,
        values: [x],
        form: "logs",
        hint: `Divide by ${a} first. Then take ${e ? "ln of both sides" : `log to the base ${b} (or ln) of both sides`}.`,
      };
    }
    default: {
      // u² − (p+q)u + pq with u = ℯ^x: a root that isn't positive gives no x.
      const p = r.int(1, 7);
      const q = r.pick([-5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6].filter((n) => n !== p));
      const ln = (n: number) => (n === 1 ? "0" : `ln(${n})`);
      const values = [p, q].filter((n) => n > 0).map(ln);
      return {
        ...base,
        check: "values",
        prompt: "Solve for x, exactly. Give every solution.",
        math: `${poly([[1, "ℯ^(2*x)"], [-(p + q), "ℯ^x"], [p * q, ""]])}=0`,
        answer: values.length > 1 ? `{${values.join(",")}}` : values[0]!,
        values,
        form: "logs",
        hint: "ℯ^(2x) is (ℯ^x)², so let u = ℯ^x and factorise the quadratic. ℯ^x is always positive, so a root of u that isn't gives nothing.",
      };
    }
  }
}

// ————— probability —————

const choose = (n: number, k: number): number => (k ? (choose(n - 1, k - 1) * n) / k : 1);
const binomial = (n: number, p: number, k: number) => choose(n, k) * p ** k * (1 - p) ** (n - k);
/** A decimal without a float's tail: 0.30000000000000004 is 0.3. */
const tidy = (n: number) => String(Number(n.toFixed(6)));
/** An answer to so many decimal places, marked against the value it rounds. */
const rounded = (v: number, places: number) => ({ check: "decimal" as const, answer: v.toFixed(places), values: [String(v)], places });

function probability(r: Rng): Question {
  const base = { topic: "probability" as const, check: "expr" as const };
  const AS_FRACTION = "Give a fraction in lowest terms.";
  switch (r.int(0, 8)) {
    case 0: {
      const n = r.pick([10, 12, 15, 20]);
      const [a, b] = [r.int(3, n - 4), r.int(3, n - 4)];
      const both = r.int(Math.max(1, a + b - n + 1), Math.min(a, b) - 1);
      const p = { a: fraction(a, n), b: fraction(b, n), both: fraction(both, n), either: fraction(a + b - both, n) };
      const given = r.next() < 0.6;
      return {
        ...base,
        prompt: `For events A and B, P(A) = ${p.a}, P(B) = ${p.b} and ${given ? `P(A ∩ B) = ${p.both}. Find P(A ∪ B).` : `P(A ∪ B) = ${p.either}. Find P(A ∩ B).`} ${AS_FRACTION}`,
        answer: given ? p.either : p.both,
        form: "fraction",
        hint: "P(A ∪ B) = P(A) + P(B) − P(A ∩ B): what's in both would be counted twice.",
      };
    }
    case 1: {
      const n = r.pick([10, 12, 15, 20]);
      const b = r.int(3, n - 2);
      const both = r.int(1, b - 1);
      return {
        ...base,
        prompt: `For events A and B, P(A ∩ B) = ${fraction(both, n)} and P(B) = ${fraction(b, n)}. Find P(A | B). ${AS_FRACTION}`,
        answer: fraction(both, b),
        form: "fraction",
        hint: "Given B, only B's share counts: P(A | B) = P(A ∩ B) / P(B).",
      };
    }
    case 2: {
      const [a, b, c, d] = [r.int(3, 18), r.int(3, 18), r.int(3, 18), r.int(3, 18)];
      const ask = r.pick([
        { q: "Given that they play sport, find the probability that they study music.", p: [a, a + c] },
        { q: "Given that they study music, find the probability that they play sport.", p: [a, a + b] },
        { q: "Given that they don't play sport, find the probability that they study music.", p: [b, b + d] },
      ] as const);
      return {
        ...base,
        prompt: `A student is picked at random from this group. ${ask.q} ${AS_FRACTION}`,
        table: [
          ["", "Sport", "No sport"],
          ["Music", String(a), String(b)],
          ["No music", String(c), String(d)],
        ],
        answer: fraction(ask.p[0], ask.p[1]),
        form: "fraction",
        hint: "“Given that” leaves one row or one column. Divide the count you want by that row's or column's total.",
      };
    }
    case 3: {
      const [red, blue] = [r.int(2, 8), r.int(2, 8)];
      const n = red + blue;
      const ask = r.pick([
        { q: "both are red", p: red * (red - 1), hint: "The second draw has one red fewer and one marble fewer. Multiply the two probabilities." },
        { q: "one is red and the other is blue", p: 2 * red * blue, hint: "It can be red then blue, or blue then red: work out both and add them. The second draw has one marble fewer." },
        { q: "both are the same colour", p: red * (red - 1) + blue * (blue - 1), hint: "Both red or both blue: work out each and add them. The second draw has one marble fewer." },
      ]);
      return {
        ...base,
        prompt: `A bag holds ${red} red and ${blue} blue marbles. Two are taken out without replacement. Find the probability that ${ask.q}. ${AS_FRACTION}`,
        answer: fraction(ask.p, n * (n - 1)),
        form: "fraction",
        hint: ask.hint,
      };
    }
    case 4: {
      const [[a, b], n] = [r.pick([[1, 2], [1, 3], [2, 3], [1, 4], [3, 4], [1, 5], [2, 5], [1, 6]] as const), r.int(2, 3)];
      return {
        ...base,
        prompt: `A player scores with probability ${a}/${b} on each shot, independently. Find the probability of scoring at least once in ${n} shots. ${AS_FRACTION}`,
        answer: fraction(b ** n - (b - a) ** n, b ** n),
        form: "fraction",
        hint: "“At least once” is everything but never: 1 minus the probability of missing every time.",
      };
    }
    case 5: {
      const [n, [a, b]] = [r.int(3, 5), r.pick([[1, 2], [1, 3], [2, 3], [1, 4], [3, 4]] as const)];
      const k = r.int(1, n - 1);
      return {
        ...base,
        prompt: `X is binomial with n = ${n} and p = ${a}/${b}. Find P(X = ${k}). ${AS_FRACTION}`,
        answer: fraction(choose(n, k) * a ** k * (b - a) ** (n - k), b ** n),
        form: "fraction",
        hint: `P(X = k) = nCr(n, k)·p^k·(1 − p)^(n − k): the ways to choose which ${k} succeed, times the probability of each.`,
      };
    }
    case 6: {
      const [n, p] = [r.int(6, 15), r.pick([0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.55, 0.6, 0.7, 0.75, 0.8])];
      const mid = Math.round(n * p);
      const k = Math.min(n - 1, Math.max(1, mid + r.int(-2, 2)));
      const [op, lo, hi] = r.pick([["=", k, k], ["≤", 0, k], ["≥", k, n]] as const);
      let v = 0;
      for (let i = lo; i <= hi; i++) v += binomial(n, p, i);
      return {
        ...base,
        ...rounded(v, 4),
        prompt: `X is binomial with n = ${n} and p = ${p}. Find P(X ${op} ${k}), to 4 decimal places.`,
        hint: op === "=" ? "On the calculator: binomPdf(n, p, x)." : "On the calculator: binomCdf(n, p, lowest, highest), both ends counted.",
      };
    }
    case 7: {
      // Tenths that add to 1, for four values in order.
      const cuts = [r.int(1, 3), r.int(1, 3), r.int(1, 3)];
      const tenths = [...cuts, 10 - cuts.reduce((s, c) => s + c, 0)];
      const [from, step] = [r.int(-1, 2), r.int(1, 3)];
      const xs = tenths.map((_, i) => from + i * step);
      const mean = xs.reduce((s, x, i) => s + x * tenths[i]!, 0) / 10;
      const find = r.next() < 0.3 ? r.int(0, 3) : -1;
      return {
        ...base,
        prompt: find < 0 ? "X has this distribution. Find its expected value, E(X)." : "X has this distribution. Find k.",
        table: [
          ["x", ...xs.map((x) => String(x).replace("-", "−"))],
          ["P(X = x)", ...tenths.map((t, i) => (i === find ? "k" : tidy(t / 10)))],
        ],
        answer: tidy(find < 0 ? mean : tenths[find]! / 10),
        form: "number",
        hint: find < 0 ? "Multiply each value by its probability, and add them all up." : "The probabilities of every value add up to 1.",
      };
    }
    default: {
      const [mu, sd] = [r.pick([20, 50, 60, 64, 70, 100, 150, 170]), r.pick([2, 4, 5, 8])];
      const X = `X is normal with mean ${mu} and standard deviation ${sd}.`;
      if (r.next() < 0.35) {
        const p = r.pick([0.05, 0.1, 0.15, 0.2, 0.25, 0.75, 0.8, 0.9, 0.95]);
        const above = r.next() < 0.4;
        return {
          ...base,
          ...rounded(mu + sd * normInv(above ? 1 - p : p), 2),
          prompt: `${X} Find c so that P(X ${above ? ">" : "<"} c) = ${p}, to 2 decimal places.`,
          hint: `On the calculator: invNorm(area to the left, mean, standard deviation).${above ? " P(X > c) is the area to the right, so take it from 1." : ""}`,
        };
      }
      const [i, j] = [r.nz(-2 * sd, 2 * sd), r.int(1, 2 * sd)];
      const [lo, hi, text] = r.pick([
        [-Infinity, mu + i, `X < ${mu + i}`],
        [mu + i, Infinity, `X > ${mu + i}`],
        [mu - j, mu + Math.abs(i), `${mu - j} < X < ${mu + Math.abs(i)}`],
      ] as const);
      return {
        ...base,
        ...rounded(normCdf((hi - mu) / sd) - normCdf((lo - mu) / sd), 4),
        prompt: `${X} Find P(${text}), to 4 decimal places.`,
        hint: "On the calculator: normCdf(lower, upper, mean, standard deviation), with −∞ or ∞ for an end that isn't there.",
      };
    }
  }
}

// ————— statistics —————

const total = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0);

function statistics(r: Rng): Question {
  const base = { topic: "statistics" as const, check: "expr" as const, form: "number" as const };
  /** Different whole numbers, in no order. */
  const list = (n: number, lo: number, hi: number) => {
    const out: number[] = [];
    while (out.length < n) {
      const x = r.int(lo, hi);
      if (!out.includes(x)) out.push(x);
    }
    return out;
  };
  switch (r.int(0, 7)) {
    case 0: {
      const xs = list(r.pick([4, 5, 6]), 1, 20);
      // Made to end at a half at worst.
      while ((total(xs) * 2) % xs.length) xs[0]!++;
      return { ...base, prompt: "Find the mean.", math: `{${xs.join(",")}}`, answer: tidy(total(xs) / xs.length), hint: "Add them all up, then divide by how many there are." };
    }
    case 1: {
      const xs = list(r.int(5, 8), 1, 30);
      const s = [...xs].sort((a, b) => a - b);
      const m = s.length >> 1;
      return { ...base, prompt: "Find the median.", math: `{${xs.join(",")}}`, answer: tidy(s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2), hint: "Put them in order first. The median is the middle one, or halfway between the middle two." };
    }
    case 2: {
      const xs = list(r.int(4, 6), 1, 20);
      const mean = total(xs) / xs.length;
      const sq = total(xs.map((x) => (x - mean) ** 2));
      const pop = r.next() < 0.5;
      const { form: _, ...rest } = base;
      return {
        ...rest,
        ...rounded(Math.sqrt(sq / (pop ? xs.length : xs.length - 1)), 2),
        prompt: pop ? "These are the whole population. Find the population standard deviation, to 2 decimal places." : "These are a sample. Find the sample standard deviation, to 2 decimal places.",
        math: `{${xs.join(",")}}`,
        hint: `Average the squared distances from the mean, dividing by ${pop ? "n for a whole population" : "n − 1 for a sample"}, and take the square root. On the calculator: ${pop ? "stDevPop" : "stDevSamp"}({ … }).`,
      };
    }
    case 3: {
      const [mu, sd, q] = [r.int(40, 70), r.pick([4, 8, 12]), r.nz(-11, 11)];
      const x = mu + (q * sd) / 4;
      return r.next() < 0.5
        ? { ...base, prompt: `A test has mean ${mu} and standard deviation ${sd}. Find the z-score of a mark of ${x}.`, answer: tidy(q / 4), hint: "z = (x − mean) / standard deviation: how many standard deviations above the mean it is, negative when it's below." }
        : { ...base, prompt: `A test has mean ${mu} and standard deviation ${sd}. Which mark has a z-score of ${String(q / 4).replace("-", "−")}?`, answer: tidy(x), hint: "x = mean + z × standard deviation." };
    }
    case 4: {
      const xs = list(r.int(4, 6), 2, 25);
      while (total(xs) % xs.length) xs[0]!++;
      const [x, ...rest] = xs;
      return {
        ...base,
        prompt: `The mean of ${xs.length} numbers is ${total(xs) / xs.length}. Here are all of them but one. Find the missing one.`,
        math: `{${rest.join(",")}}`,
        answer: String(x),
        hint: "The mean times how many there are is their total. Take away the ones you have.",
      };
    }
    case 5: {
      const [mean, sd, a, b] = [r.int(5, 40), r.int(2, 9), r.pick([-3, -2, 2, 3, 4, 5]), r.nz(-20, 20)];
      const ask = r.pick(["mean", "standard deviation", "variance"] as const);
      return {
        ...base,
        prompt: `A set of data has mean ${mean} and standard deviation ${sd}. Every value is multiplied by ${String(a).replace("-", "−")}, then ${Math.abs(b)} is ${b < 0 ? "taken away" : "added"}. Find the new ${ask}.`,
        answer: String({ mean: a * mean + b, "standard deviation": Math.abs(a) * sd, variance: (a * sd) ** 2 }[ask]),
        hint: ask === "mean" ? "The mean changes just as each value does." : `Adding a constant doesn't change the spread. Multiplying by a multiplies the standard deviation by |a|${ask === "variance" ? ", and the variance is its square" : ""}.`,
      };
    }
    default: {
      // Frequencies that add to 10 or 20, so the mean ends.
      const n = r.pick([10, 20]);
      const f = n === 10 ? [r.int(1, 3), r.int(1, 3), r.int(1, 3)] : [r.int(2, 6), r.int(2, 6), r.int(2, 6)];
      f.push(n - total(f));
      const from = r.int(0, 4);
      const xs = f.map((_, i) => from + i);
      const mode = Math.max(...f);
      const ask = r.next() < 0.25 && f.filter((c) => c === mode).length === 1 ? "mode" : "mean";
      return {
        ...base,
        prompt: `Find the ${ask} of this data.`,
        table: [
          ["Value", ...xs.map(String)],
          ["Frequency", ...f.map(String)],
        ],
        answer: tidy(ask === "mode" ? xs[f.indexOf(mode)]! : total(xs.map((x, i) => x * f[i]!)) / n),
        hint: ask === "mode" ? "The value that comes up most often: the one with the greatest frequency." : "Multiply each value by its frequency and add those up, then divide by the total of the frequencies.",
      };
    }
  }
}

// ————— matrices —————

/** A matrix as the calculator writes one: [[1,2][3,4]]. */
export const matrixText = (m: (number | string)[][]) => `[${m.map((row) => `[${row.join(",")}]`).join("")}]`;

function matrices(r: Rng): Question {
  const base = { topic: "matrix" as const, check: "matrix" as const };
  const make = (rows: number, cols: number, size = 6) => Array.from({ length: rows }, () => Array.from({ length: cols }, () => r.int(-size, size)));
  switch (r.int(0, 6)) {
    case 0: {
      const [rows, cols] = r.pick([[2, 2], [2, 2], [2, 3], [3, 2]] as const);
      const [a, b, k, s] = [make(rows, cols), make(rows, cols), r.pick([1, 2, 3]), r.pick([1, -1])];
      return {
        ...base,
        prompt: "Work out the matrix.",
        math: `${k === 1 ? "" : `${k}*`}${matrixText(a)}${s > 0 ? "+" : "-"}${matrixText(b)}`,
        answer: matrixText(a.map((row, i) => row.map((x, j) => k * x + s * b[i]![j]!))),
        hint: `${k === 1 ? "" : `Multiply every entry of the first matrix by ${k}. Then `}${k === 1 ? (s > 0 ? "Add" : "Subtract") : s > 0 ? "add" : "subtract"} the entries in the same places.`,
      };
    }
    case 1:
    case 2: {
      const [n, m, p] = r.pick([[2, 2, 2], [2, 2, 2], [2, 2, 1], [2, 3, 2], [2, 3, 1], [3, 2, 1]] as const);
      const [a, b] = [make(n, m, 5), make(m, p, 5)];
      return {
        ...base,
        prompt: "Multiply the matrices.",
        math: `${matrixText(a)}*${matrixText(b)}`,
        answer: matrixText(a.map((row) => b[0]!.map((_, j) => total(row.map((x, i) => x * b[i]![j]!))))),
        hint: "Each entry is a row of the first times a column of the second: multiply along them in pairs, and add.",
      };
    }
    case 3: {
      const det3 = r.next() < 0.35;
      const m = det3 ? make(3, 3, 3) : make(2, 2, 9);
      const d2 = (a: number, b: number, c: number, d: number) => a * d - b * c;
      const [a, b, c] = m;
      const det = det3
        ? a![0]! * d2(b![1]!, b![2]!, c![1]!, c![2]!) - a![1]! * d2(b![0]!, b![2]!, c![0]!, c![2]!) + a![2]! * d2(b![0]!, b![1]!, c![0]!, c![1]!)
        : d2(a![0]!, a![1]!, b![0]!, b![1]!);
      return {
        ...base,
        check: "expr",
        form: "number",
        prompt: "Find the determinant.",
        math: matrixText(m),
        answer: String(det + 0),
        hint: det3 ? "Go along the top row: each entry times the determinant of what's left without its row and column, with signs +, −, +." : "For [a, b; c, d] it's ad − bc.",
      };
    }
    case 4: {
      // A determinant of 1, 2, 3 or 5, or its negative, so the inverse is easy to write.
      for (;;) {
        const [a, b, c, d] = [r.nz(-6, 6), r.nz(-6, 6), r.nz(-6, 6), r.nz(-6, 6)];
        const det = a * d - b * c;
        // One that's its own inverse would be answered by typing it back.
        if (![1, 2, 3, 5].includes(Math.abs(det)) || (det === -1 && a === -d)) continue;
        return {
          ...base,
          prompt: "Find the inverse of this matrix.",
          math: matrixText([[a, b], [c, d]]),
          answer: matrixText([[fraction(d, det), fraction(-b, det)], [fraction(-c, det), fraction(a, det)]]),
          hint: "For [a, b; c, d]: swap a and d, change the signs of b and c, and divide every entry by the determinant, ad − bc.",
        };
      }
    }
    case 5: {
      for (;;) {
        const [[a, b], [c, d]] = [[r.nz(-5, 5), r.nz(-5, 5)], [r.nz(-5, 5), r.nz(-5, 5)]] as [[number, number], [number, number]];
        if (a * d === b * c) continue;
        const [x, y] = [r.int(-6, 6), r.int(-6, 6)];
        return {
          ...base,
          check: "named",
          prompt: "Solve for x and y. Give x first, then y.",
          math: `${matrixText([[a, b], [c, d]])}*${matrixText([["x"], ["y"]])}=${matrixText([[a * x + b * y], [c * x + d * y]])}`,
          answer: `x=${x} and y=${y}`,
          names: ["x", "y"],
          values: [String(x), String(y)],
          hint: "Multiply both sides on the left by the inverse of the 2×2 matrix. Or write it as two equations and eliminate one of the letters.",
        };
      }
    }
    default: {
      const [b, d, m] = [r.nz(-6, 6), r.nz(-6, 6), r.nz(-4, 4)];
      // k·d = b·c, with c = d·m, so k = b·m; the letter can be in either corner.
      const [k, c] = [b * m, d * m];
      return {
        ...base,
        check: "values",
        prompt: "This matrix has no inverse. Find k.",
        math: r.next() < 0.5 ? matrixText([["k", b], [c, d]]) : matrixText([[d, c], [b, "k"]]),
        answer: String(k),
        values: [String(k)],
        form: "number",
        hint: "A matrix has no inverse when its determinant is 0. Write the determinant, ad − bc, and solve for k.",
      };
    }
  }
}

const MAKERS: Record<Topic, (r: Rng) => Question> = {
  derivative,
  integral,
  equation,
  expand,
  fraction: fractions,
  trig,
  log: logs,
  probability,
  statistics,
  matrix: matrices,
};

export function question(topic: Topic, seed: number): Question {
  return MAKERS[topic](rng(seed));
}
