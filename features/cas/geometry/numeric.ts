// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Numbers for a Geometry page's own expressions: Calculate's text (2·a+1)
 * and Set Conditions' Show When and colour expressions (v1>0). They're
 * worked out here, as the figure moves, from the values on the page
 * (measurements, sliders) and the problem's variables the shell has read.
 * A comparison is 1 when it holds and 0 when it doesn't.
 */
import { formatFloat } from "../engine/format";
import { setNumberStyle } from "../engine/number-style";
import { parse, type Ast } from "../math/ast";

export type AngleUnit = "rad" | "deg" | "grad";
/** What a degree is in each unit. */
export const DEGREE: Record<AngleUnit, number> = { rad: Math.PI / 180, deg: 1, grad: 10 / 9 };

const FNS: Record<string, (x: number) => number> = {
  "√": Math.sqrt,
  sqrt: Math.sqrt,
  abs: Math.abs,
  ln: Math.log,
  log: Math.log10,
  exp: Math.exp,
  floor: Math.floor,
  ceiling: Math.ceil,
  round: Math.round,
  int: Math.floor,
  sign: Math.sign,
};
const TRIG: Record<string, (x: number) => number> = { sin: Math.sin, cos: Math.cos, tan: Math.tan };
const ARC: Record<string, (x: number) => number> = { "sin⁻¹": Math.asin, "cos⁻¹": Math.acos, "tan⁻¹": Math.atan, arcsin: Math.asin, arccos: Math.acos, arctan: Math.atan };

function parsed(src: string): Ast | null {
  try {
    return parse(src.replace(/·/g, "*").replace(/>=/g, "≥").replace(/<=/g, "≤").replace(/<>|\/=/g, "≠"));
  } catch {
    return null;
  }
}

/** The variable names an expression uses, in the order they first appear (Calculate asks for each in turn). */
export function freeNames(src: string): string[] {
  const a = parsed(src);
  const out: string[] = [];
  const walk = (x: Ast) => {
    switch (x.k) {
      case "sym":
        if (x.name !== "π" && x.name !== "ℯ" && x.name !== "i" && !out.includes(x.name)) out.push(x.name);
        return;
      case "call":
        x.args.forEach(walk);
        return;
      case "bin":
        walk(x.a);
        walk(x.b);
        return;
      case "neg":
      case "not":
      case "post":
        walk(x.a);
        return;
      case "list":
        x.items.forEach(walk);
        return;
      default:
        return;
    }
  };
  if (a) walk(a);
  return out;
}

/** The expression's value with these variables, NaN when it can't be worked out (an unknown name, a syntax error). angle: what trig is in. */
export function evalNumber(src: string, vars: Record<string, number>, angle: AngleUnit = "deg"): number {
  const a = parsed(src);
  if (!a) return NaN;
  const toRad = DEGREE.rad / DEGREE[angle];
  const ev = (x: Ast): number => {
    switch (x.k) {
      case "num":
        return Number(x.v.replace(/E/i, "e"));
      case "sym":
        if (x.name === "π") return Math.PI;
        if (x.name === "ℯ") return Math.E;
        if (x.name === "true") return 1;
        if (x.name === "false") return 0;
        return vars[x.name] ?? vars[x.name.toLowerCase()] ?? NaN;
      case "neg":
        return -ev(x.a);
      case "not":
        return ev(x.a) ? 0 : 1;
      case "post":
        if (x.op === "!") {
          const n = ev(x.a);
          let f = 1;
          for (let i = 2; i <= n; i++) f *= i;
          return Number.isInteger(n) && n >= 0 ? f : NaN;
        }
        if (x.op === "°") return ev(x.a) * DEGREE[angle];
        if (x.op === "%") return ev(x.a) / 100;
        return NaN;
      case "bin": {
        // 0<a<3 is both of its comparisons, as in a function's domain.
        if ("<≤>≥".includes(x.op) && x.a.k === "bin" && "<≤>≥".includes(x.a.op)) return ev({ k: "bin", op: "and", a: x.a, b: { ...x, a: x.a.b } });
        const [p, q] = [ev(x.a), ev(x.b)];
        // Comparing what has no value isn't false: a Show When of it leaves its object showing (checked on a real CX II CAS).
        if ("=≠<>≤≥".includes(x.op) && (Number.isNaN(p) || Number.isNaN(q))) return NaN;
        switch (x.op) {
          case "+":
            return p + q;
          case "-":
            return p - q;
          case "*":
            return p * q;
          case "/":
            return p / q;
          case "^":
            return p ** q;
          case "=":
            return Math.abs(p - q) < 1e-9 ? 1 : 0;
          case "≠":
            return Math.abs(p - q) >= 1e-9 ? 1 : 0;
          case "<":
            return p < q ? 1 : 0;
          case ">":
            return p > q ? 1 : 0;
          case "≤":
            return p <= q ? 1 : 0;
          case "≥":
            return p >= q ? 1 : 0;
          case "and":
            return p === 0 || q === 0 ? 0 : p && q ? 1 : NaN;
          case "or":
            return p || q ? 1 : p === 0 && q === 0 ? 0 : NaN;
          case "xor":
            return Boolean(p) !== Boolean(q) ? 1 : 0;
          default:
            return NaN;
        }
      }
      case "call": {
        const args = x.args.map(ev);
        const v = args[0] ?? NaN;
        if (FNS[x.f]) return FNS[x.f]!(v);
        if (TRIG[x.f]) return TRIG[x.f]!(v * toRad);
        if (ARC[x.f]) return ARC[x.f]!(v) / toRad;
        if (x.f === "root") return args.length > 1 ? v ** (1 / args[1]!) : Math.sqrt(v);
        if (x.f === "min") return Math.min(...args);
        if (x.f === "max") return Math.max(...args);
        if (x.f === "mod") return v - args[1]! * Math.floor(v / args[1]!);
        if (x.f === "when") return v ? (args[1] ?? NaN) : (args[2] ?? NaN);
        // A user's function or an unknown name: not worked out here.
        return NaN;
      }
      default:
        return NaN;
    }
  };
  return ev(a);
}

/** formatFloat's own Float n or Fix n, whatever the entry being worked out has it write. */
const inStyle = (v: number, n: number, fix: boolean): string => {
  const was = setNumberStyle(fix ? { fix: n } : {});
  const s = formatFloat(v, n);
  setNumberStyle(was);
  return s;
};

/** Display Digits as Graphs & Geometry Settings names them: Float 4 unless chosen, and Float alone is 6 (checked on a real CX II CAS). */
export const readDigits = (digits = "Float 4"): { n: number; fix: boolean } => {
  const m = /^(Float|Fix)\s*(\d+)?/.exec(digits);
  return { n: Math.min(12, m?.[2] ? Number(m[2]) : m?.[1] === "Fix" ? 3 : m ? 6 : 4), fix: m?.[1] === "Fix" };
};

/**
 * A number as the Graphs & Geometry settings show it: as the Calculator's Float n or Fix n, but the exponent has its
 * plus (1.111E+7), a Fix zero its places (0.0), and Float leaves no trailing point (10000, 1E+5). Float n is n digits,
 * and at most n places: 0.0123 at Float 4, and 1.235E−5 where they'd show nothing. All checked on a real CX II CAS.
 */
export function geoFormat(v: number, digits?: string): string {
  if (!Number.isFinite(v)) return v > 0 ? "∞" : v < 0 ? "−∞" : "undef";
  const { n, fix } = readDigits(digits);
  if (Math.abs(v) < 1e-14) return fix && n ? (0).toFixed(n) : fix ? "0." : "0";
  const s = inStyle(v, n, fix);
  return (fix ? s : s.replace(/\.(?=E|$)/, "")).replace(/E(?=\d)/, "E+").replace(/-/g, "−");
}

/** A typed decimal as a graph's label writes it: the Calculator's way (2.5, 1.2E7, 4.E14), to the page's digits. */
export const labelNumber = (v: number, digits?: string): string => {
  const { n, fix } = readDigits(digits);
  return inStyle(v, n, fix);
};
