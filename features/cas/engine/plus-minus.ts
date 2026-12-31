// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * ±, which the handheld answers sign(0) with (±1) and takes in an entry
 * (x=±2, 3±√(5)). Checked on a real CX II CAS: a sign goes through sums and
 * products (2·±1 is ±2, −±1 is ±1, x−±1 is x±1), an even power or function
 * loses it (±2² with the ±2 in brackets is 4, cos(±x) is cos(x)), an odd one
 * lets it out (sin(±x) is ±sin(x)), and two like terms with one each
 * (±1+±1) are undef.
 *
 * To Giac each ± is a variable of its own times what follows it (`signName`);
 * evenOdd() applies the rules above to what comes back and plusMinus() writes
 * the ± in again.
 */
import { mapAst, num, sym, type Ast } from "../math/ast";
import { print } from "../math/print";
import { orderSum } from "./canonical";
import { content } from "./roots";

const LETTER = "ʂ";
let last = 0;
/** The next sign's variable: two in one entry are never the same one. */
export const signName = (): string => `${LETTER}${(last = (last % 9) + 1)}`;
export const isSign = (a: Ast): a is Extract<Ast, { k: "sym" }> => a.k === "sym" && a.name.startsWith(LETTER) && /^\d$/.test(a.name.slice(1));

const finds = (a: Ast, test: (x: Ast) => boolean): boolean => {
  let found = false;
  mapAst(a, (x) => {
    if (test(x)) found = true;
    return x;
  });
  return found;
};
export const hasSigns = (a: Ast): boolean => finds(a, isSign);
export const isPlusMinus = (a: Ast): a is Extract<Ast, { k: "call" }> => a.k === "call" && a.f === "±" && a.args.length === 1;
export const hasPlusMinus = (a: Ast): boolean => finds(a, isPlusMinus);
export const pm = (a: Ast): Ast => ({ k: "call", f: "±", args: [a] });

const ODD = new Set(["sin", "tan", "sin⁻¹", "tan⁻¹", "sinh", "tanh", "sinh⁻¹", "tanh⁻¹", "real", "conj"]);
const EVEN = new Set(["cos", "cosh", "abs"]);
const UNDEF = sym("undef");
const isUndef = (a: Ast) => a.k === "sym" && (a.name === "undef" || a.name === "∞");
const product = (a: Ast, b: Ast): Ast => (a.k === "num" && a.v === "1" ? b : b.k === "num" && b.v === "1" ? a : { k: "bin", op: "*", a, b });
/** −a where it's written with its sign first, else null. */
const negated = (a: Ast): Ast | null => {
  if (a.k === "neg") return a.a;
  if (a.k === "num" && a.v.startsWith("-")) return num(a.v.slice(1));
  if (a.k !== "bin") return null;
  if (a.op === "*" || a.op === "/") {
    const l = negated(a.a);
    return l && { ...a, a: l };
  }
  const l = a.op === "+" || a.op === "-" ? negated(a.a) : null;
  return l && { ...a, op: a.op === "+" ? "-" : "+", a: l };
};

/** An expression as its signs (each once) times the rest, which has none. */
type Signed = { signs: string[]; rest: Ast };
const join = (a: string[], b: string[]): string[] => [...a.filter((s) => !b.includes(s)), ...b.filter((s) => !a.includes(s))].sort();

function signed(a: Ast): Signed {
  if (isSign(a)) return { signs: [a.name], rest: num("1") };
  if (a.k === "neg") {
    const x = signed(a.a);
    return x.signs.length ? x : { signs: [], rest: a };
  }
  if (a.k !== "bin" || (a.op !== "*" && a.op !== "/")) return { signs: [], rest: a };
  const [x, y] = [signed(a.a), signed(a.b)];
  if (!x.signs.length && !y.signs.length) return { signs: [], rest: a };
  // 1/±x is ±(1/x).
  const rest = a.op === "*" ? product(x.rest, y.rest) : y.rest.k === "num" && y.rest.v === "1" ? x.rest : ({ ...a, a: x.rest, b: y.rest } as Ast);
  return { signs: join(x.signs, y.signs), rest };
}
function written({ signs, rest }: Signed): Ast {
  if (!signs.length) return rest;
  if (rest.k === "num" && Number(rest.v) === 0) return rest;
  if (isUndef(rest)) return UNDEF;
  return product(signs.map((s) => sym(s)).reduce((a, b): Ast => ({ k: "bin", op: "*", a, b })), negated(rest) ?? rest);
}

/** A term's letters without its number: what makes two of them like terms. */
function letters(a: Ast): string {
  if (a.k === "num") return "";
  if (a.k === "neg") return letters(a.a);
  if (a.k === "bin" && a.op === "*") return [letters(a.a), letters(a.b)].filter(Boolean).join("*");
  if (a.k === "bin" && a.op === "/" && a.b.k === "num") return letters(a.a);
  return print(a);
}

let settledSigns = 0;
/** How many answers a rule has changed: what one leaves (4+1, 2·|1|) has still to be worked out. */
export const signsSettled = (): number => settledSigns;

/** Every sign variable brought to the front of its term, by the rules above. */
export function evenOdd(a: Ast): Ast {
  const out = brought(a);
  if (print(out) !== print(a)) settledSigns++;
  return out;
}
const brought = (a: Ast): Ast =>
  mapAst(a, (x) => {
    if (x.k === "neg" || (x.k === "bin" && (x.op === "*" || x.op === "/"))) {
      if (x.k === "bin" && [x.a, x.b].some((y) => y.k === "sym" && y.name === "undef")) return UNDEF;
      const s = signed(x);
      return s.signs.length || hasSigns(x) ? written(s) : x;
    }
    if (x.k === "bin" && x.op === "^") {
      const s = signed(x.a);
      if (!s.signs.length) return x;
      const [p, q] = power(x.b);
      if (!q || q % 2 === 0) return x;
      const rest: Ast = s.rest.k === "num" && s.rest.v === "1" ? s.rest : { ...x, a: negated(s.rest) ?? s.rest };
      return p % 2 ? written({ signs: s.signs, rest }) : rest;
    }
    if (x.k === "bin" && (x.op === "+" || x.op === "-")) {
      const terms: { neg: boolean; s: Signed }[] = [];
      const walk = (y: Ast, neg: boolean): void => {
        if (y.k === "bin" && (y.op === "+" || y.op === "-")) {
          walk(y.a, neg);
          walk(y.b, y.op === "-" ? !neg : neg);
        } else if (y.k === "neg") walk(y.a, !neg);
        else terms.push({ neg, s: signed(y) });
      };
      walk(x, false);
      const odd = terms.filter((t) => t.s.signs.length);
      if (!odd.length) return x;
      const seen = new Map<string, string>();
      for (const { s } of odd) {
        const [key, signs] = [letters(s.rest), s.signs.join()];
        if (seen.has(key) && seen.get(key) !== signs) return UNDEF;
        seen.set(key, signs);
      }
      const [head, ...rest] = terms.map((t) => ({ neg: t.neg && !t.s.signs.length, t: written(t.s) }));
      return rest.reduce<Ast>((l, r) => ({ k: "bin", op: r.neg ? "-" : "+", a: l, b: r.t }), head!.neg ? { k: "neg", a: head!.t } : head!.t);
    }
    if (x.k === "call" && x.args.length === 1) {
      const s = signed(x.args[0]!);
      if (!s.signs.length) return x;
      const rest = negated(s.rest) ?? s.rest;
      // A number's sign is itself one, and ±1 is whole.
      if (x.f === "sign" && rest.k === "num") return written({ signs: s.signs, rest: num("1") });
      if ((x.f === "floor" || x.f === "ceiling") && rest.k === "num" && /^\d+$/.test(rest.v)) return written({ signs: s.signs, rest });
      if (x.f === "imag" && !finds(rest, (y) => y.k === "sym" && y.name !== "π" && y.name !== "ℯ")) return num("0");
      if (EVEN.has(x.f)) return { ...x, args: [rest] };
      if (ODD.has(x.f)) return written({ signs: s.signs, rest: { ...x, args: [rest] } });
    }
    // ±1=1 is false: it isn't one number.
    if (x.k === "bin" && x.op === "=" && signed(x.a).signs.length + signed(x.b).signs.length === 1 && !finds(x, (y) => y.k === "sym" && !y.name.startsWith(LETTER) && y.name !== "π" && y.name !== "ℯ")) return sym("false");
    return x;
  });

/** A power as p/q; q is 0 when it isn't one of whole numbers. */
function power(b: Ast): [number, number] {
  if (b.k === "neg") return power(b.a);
  if (b.k === "num" && /^-?\d+$/.test(b.v)) return [Math.abs(Number(b.v)), 1];
  if (b.k === "bin" && b.op === "/" && b.a.k === "num" && b.b.k === "num") return [Number(b.a.v), Number(b.b.v)];
  return [0, 0];
}

/** The answer with ± where evenOdd() left the sign variables: ʂ1·x+y is ±x+y. */
export function plusMinus(a: Ast): Ast {
  const s = signed(a);
  if (s.signs.length) {
    if (isUndef(s.rest)) return UNDEF;
    let rest = s.rest;
    if (rest.k === "bin" && (rest.op === "+" || rest.op === "-")) {
      // ±(1−x) is ±(x−1), and ±(2·x+2) ±2·(x+1).
      const { p, q, shared, v } = content(orderSum(rest, false, false));
      const top = [...shared, negated(v!) ?? v!].reduce(product, num(p.toString()));
      rest = q === 1n ? top : { k: "bin", op: "/", a: top, b: num(q.toString()) };
    }
    return pm(plusMinus(negated(rest) ?? rest));
  }
  switch (a.k) {
    case "neg": {
      return { ...a, a: plusMinus(a.a) };
    }
    case "bin": {
      const [l, r] = [plusMinus(a.a), plusMinus(a.b)];
      return { ...a, op: a.op === "-" && isPlusMinus(r) ? "+" : a.op, a: l, b: r };
    }
    case "call":
      return { ...a, args: a.args.map(plusMinus) };
    case "list":
      return { ...a, items: a.items.map(plusMinus) };
    case "mat":
      return { ...a, rows: a.rows.map((r) => r.map(plusMinus)) };
    default:
      return a;
  }
}

/** An entry's own ± by the rules: sin(±π/2) is ±sin(π/2), ±1+±1 undef. */
export function settled(a: Ast): Ast {
  if (!hasPlusMinus(a)) return a;
  return plusMinus(evenOdd(mapAst(a, (x) => (isPlusMinus(x) ? { k: "bin", op: "*", a: sym(signName()), b: x.args[0]! } : x))));
}

/** The handheld's Rectangular and Polar formats write a ± as sign(0): sign(0)·x. */
export const asSignOfZero = (a: Ast): Ast =>
  mapAst(a, (x) => {
    if (!isPlusMinus(x)) return x;
    const one: Ast = { k: "call", f: "sign", args: [num("0")] };
    const put = (y: Ast): Ast => {
      if (y.k === "num") return y.v === "1" ? one : { k: "bin", op: "*", a: y, b: one };
      if (y.k === "bin" && (y.op === "*" || y.op === "/")) return { ...y, a: put(y.a) };
      return { k: "bin", op: "*", a: one, b: y };
    };
    return put(x.args[0]!);
  });

/** The entry with each ± as + and as −, for a solve: x=±2 is x=2 or x=−2. */
export function eitherSign(a: Ast): Ast[] {
  let found = false;
  const put = (neg: boolean) => {
    found = false;
    return mapAst(a, (x) => {
      if (found || !isPlusMinus(x)) return x;
      found = true;
      return neg ? { k: "neg", a: x.args[0]! } : x.args[0]!;
    });
  };
  const plus = put(false);
  return found ? [...eitherSign(plus), ...eitherSign(put(true))] : [a];
}

/** ±true, and ±1 and true: a ± on what isn't a number. */
export const badSign = (a: Ast): boolean =>
  finds(a, (x) => (isPlusMinus(x) && ["true", "false"].includes(print(x.args[0]!))) || (x.k === "bin" && ["and", "or", "xor"].includes(x.op) && (isPlusMinus(x.a) || isPlusMinus(x.b))) || (x.k === "not" && isPlusMinus(x.a)));
