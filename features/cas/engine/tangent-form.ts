// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * tangentLine's and normalLine's answers in the handheld's form (each checked
 * on a real CX II CAS): the slope is one coefficient of x and the rest is one
 * fraction, or has in front what its terms share. tangentLine(2^x,x,2) is
 * 4·ln(2)·x−4·(2·ln(2)−1), normalLine(ln(x)·x,x,2) is
 * 2·((ln(2))^2+ln(2)+1)/(ln(2)+1)−x/(ln(2)+1), and tangentLine(x·sin(x),x,2)
 * is (2·cos(2)+sin(2))·x−4·cos(2). Pure.
 */
import { mapAst, num, type Ast } from "../math/ast";
import { print } from "../math/print";
import { canonical, orderProduct } from "./canonical";
import { constantsInOrder } from "./constants";
import { spreadOut } from "./mixed";
import { content, factorsOf, isSum, over, powers, raised, sum, times, whole, type Term } from "./roots";

const gcd = (m: bigint, n: bigint): bigint => (n ? gcd(n, m % n) : m);
const has = (a: Ast, v: string): boolean => {
  let found = false;
  mapAst(a, (x) => (x.k === "sym" && x.name === v && (found = true), x));
  return found;
};

/** A term's numbers and the rest of it, what a bracket under the bar shares among them: 2·ln(2)−2 is 2·(ln(2)−1). */
function split({ neg, t }: Term) {
  const { top, below, sign } = factorsOf(t);
  const product = (xs: Ast[]) => xs.reduce((n, x) => n * (whole(x) ?? 1n), 1n);
  let d = product(below);
  const under = below
    .filter((x) => whole(x) === null)
    .flatMap((x) => {
      const c = isSum(x) ? content(x) : null;
      if (!c?.v || c.q !== 1n) return [x];
      d *= c.p;
      return [...c.shared, c.v];
    });
  return { neg: neg !== sign.neg, n: product(top), d, top: top.filter((x) => whole(x) === null), below: under };
}

/** Terms as one: over what's under any of them, and their number and what they share in front. */
function joined(ts: Term[]): { sign: Term; bracket: boolean } | null {
  const each = ts.map(split);
  const d = each.reduce((m, x) => (m * x.d) / gcd(m, x.d), 1n);
  const all = new Map<string, { of: Ast; n: number }>();
  for (const x of each) for (const [key, p] of powers(x.below)) if ((all.get(key)?.n ?? 0) < p.n) all.set(key, p);
  const above = spreadOut(
    sum(
      each.map((x) => {
        const mine = powers(x.below);
        return { neg: x.neg, t: times([num(String((x.n * d) / x.d)), ...x.top, ...[...all].flatMap(([key, { of, n }]) => raised(of, n - (mine.get(key)?.n ?? 0)))]) };
      }),
    ),
  );
  if (!above?.length) return null;
  const c = content(sum(above));
  const g = gcd(c.p, d);
  const parts = c.v ? constantsInOrder(spreadOut(c.v) ?? []) : [];
  const flip = !!parts[0]?.neg;
  const inner = parts.length > 1 ? sum(parts.map((x) => ({ neg: x.neg !== flip, t: canonical(x.t) }))) : parts[0] && print(parts[0].t) !== "1" ? parts[0].t : null;
  const [p, q] = [c.p / g, (d * c.q) / g];
  const top = [...(p === 1n && (c.shared.length || inner) ? [] : [num(String(p))]), ...c.shared, ...(inner ? [inner] : [])];
  const below = [...(q === 1n ? [] : [num(String(q))]), ...[...all.values()].flatMap(({ of, n }) => raised(of, n))];
  return { sign: { neg: flip, t: over(orderProduct(times(top)), times(below)) }, bracket: parts.length > 1 };
}

export function lineWritten(out: Ast, v: string): Ast {
  const ts = spreadOut(out);
  if (!ts || ts.length < 2 || /\d\.|ℯ\^\(?-|∞|undef/.test(print(out))) return out;
  const slope: Term[] = [];
  const rest: Term[] = [];
  for (const { neg, t } of ts) {
    const { top, below, sign } = factorsOf(t);
    const at = top.findIndex((x) => x.k === "sym" && x.name === v);
    if ([...top.filter((_, i) => i !== at), ...below].some((x) => has(x, v))) return out;
    (at < 0 ? rest : slope).push({ neg: neg !== sign.neg, t: over(times(top.filter((_, i) => i !== at)), times(below)) });
  }
  if (!slope.length || !rest.length) return out;
  const m = joined(slope);
  const b = joined(rest);
  if (!m || !b) return out;
  const f = factorsOf(m.sign.t);
  const by = f.top.filter((x) => !(x.k === "num" && x.v === "1"));
  const line: Term = { neg: m.sign.neg, t: over(orderProduct(times([...by, { k: "sym", name: v }])), times(f.below)) };
  // A sum with nothing in front of it is no bracket: x/2+ln(2)−1.
  if (b.bracket && isSum(b.sign.t)) return sum([line, ...constantsInOrder(rest).map((x) => ({ neg: x.neg, t: canonical(x.t) }))]);
  return sum(line.neg && !b.sign.neg ? [b.sign, line] : [line, b.sign]);
}
