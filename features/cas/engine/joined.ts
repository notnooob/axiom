// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A relation between names, joined to another by and or or, as the handheld
 * writes it (checked on a real CX II CAS): x>a and x>b is x−a>0 and x−b>0,
 * with everything but a number on the left and its first name positive, and
 * 2·x>y and z=1 is (2·x−y)/2>0 and z=1. Two that make a range for a name are
 * solved for it instead: x+y>3 and x<9 is 3−y<x<9.
 */
import { mapAst, type Ast } from "../math/ast";
import { print } from "../math/print";
import { canonical } from "./canonical";
import { chain, inOrder, isRelation, MIRROR, nameOf, number, type Relation } from "./conditions";
import { spreadOut } from "./mixed";
import { sum, type Term } from "./roots";

const num = (v: number): Ast => (v < 0 ? { k: "neg", a: { k: "num", v: String(-v) } } : { k: "num", v: String(v) });
const zero = num(0);

/** What a relation comes to with everything on its left: its terms with a name in them, and the number on the right. */
type Sides = { op: Relation["op"]; left: Term[]; right: Ast; lead: string; times: number | null };

const names = (a: Ast): string[] => {
  const out = new Set<string>();
  mapAst(a, (x) => (x.k === "sym" && number(x) === null && x.name !== "i" && out.add(x.name), x));
  return [...out].sort(inOrder);
};
const flipped = (ts: Term[]): Term[] => ts.map(({ neg, t }) => ({ neg: !neg, t }));

function sides(r: Relation): Sides | null {
  const all = spreadOut({ k: "bin", op: "-", a: r.a, b: r.b });
  if (!all) return null;
  let left: Term[] = all.filter(({ t }) => names(t).length).map(({ neg, t }) => ({ neg, t }));
  let rest: Term[] = all.filter(({ t }) => !names(t).length).map(({ neg, t }) => ({ neg: !neg, t }));
  if (!left.length) return null;
  const lead = names(sum(left))[0]!;
  const own = all.filter(({ t }) => names(t).includes(lead));
  const [one] = own;
  let op = r.op;
  if (one!.neg) {
    left = flipped(left);
    rest = flipped(rest);
    op = MIRROR[op] as Relation["op"];
  }
  // How many times the first name, where that's all there is of it: 2·x, x/2, 3·x/2.
  const plain = own.length === 1 && /^(?:(\d+)\*)?([^*/^()]+)(?:\/(\d+))?$/.exec(print(canonical(one!.t)));
  const times = plain && plain[2] === lead ? Number(plain[1] ?? 1) / Number(plain[3] ?? 1) : null;
  return { op, left, right: rest.length ? canonical(sum(rest)) : zero, lead, times };
}

/** A relation between two names or more: as it's joined, and with its first name alone where it can be. */
export type Written = { shown: Relation; alone: Relation | null; sides: Sides };

export function written(r: Relation): Written | null {
  if (r.op === "=" || /\d\.|\.\d/.test(print(r))) return null;
  const s = sides(r);
  if (!s || names(sum(s.left)).length < 2) return null;
  // 4·x>2·y is 2·x−y>0.
  if (s.times && Number.isInteger(s.times)) {
    const by = [...s.left.map(({ t }) => Number(/^(\d+)\*/.exec(print(canonical(t)))?.[1] ?? 1)), number(s.right) || s.times].reduce(gcd);
    if (by > 1 && Number.isInteger(by)) return written({ ...r, op: s.op, a: spread(s.left, by), b: canonical({ k: "bin", op: "/", a: s.right, b: num(by) }) });
  }
  const left = canonical(sum(s.left));
  const own = s.left.find(({ t }) => names(t).includes(s.lead));
  if (s.times === null) return { shown: { k: "bin", op: s.op, a: left, b: s.right }, alone: null, sides: s };
  const by = num(s.times);
  const over = (a: Ast): Ast => canonical({ k: "bin", op: "/", a, b: by });
  if (s.times === 1 || !Number.isInteger(s.times)) {
    const whole = s.times === 1 ? s : sides({ ...r, op: s.op, a: spread(s.left, s.times), b: spread([{ neg: false, t: s.right }], s.times) });
    if (!whole || whole.times !== 1) return null;
    const others = whole.left.filter(({ t }) => !names(t).includes(s.lead));
    const bound = canonical(sum([...(number(whole.right) === 0 ? [] : [{ neg: false, t: whole.right }]), ...flipped(others)]));
    return { shown: { k: "bin", op: s.op, a: canonical(sum(whole.left)), b: whole.right }, alone: { k: "bin", op: s.op, a: { k: "sym", name: s.lead }, b: bound }, sides: whole };
  }
  return own ? { shown: { k: "bin", op: s.op, a: { k: "bin", op: "/", a: left, b: by }, b: over(s.right) }, alone: null, sides: s } : null;
}
/** A sum with each term over a number. */
const spread = (ts: Term[], by: number): Ast => ({ k: "bin", op: "/", a: sum(ts), b: /[.]/.test(String(by)) ? fraction(by) : num(by) });
function fraction(v: number): Ast {
  let d = 1;
  while (!Number.isInteger(v * d) && d < 1000) d++;
  return { k: "bin", op: "/", a: num(v * d), b: num(d) };
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));

/** The same relation with what a name is equal to in its place: 2·x>y and y=1 has 2·x−1>0. null where it's solved as any other is, x>1. */
export function putInto({ sides: s, shown }: Written, name: string, value: Ast): Relation | null {
  const first = name === s.lead;
  if ((first && number(s.right) !== 0) || (!first && s.times === 1) || /\d\.|\.\d/.test(print(value))) return null;
  const all = spreadOut(mapAst(sum(s.left), (x) => (x.k === "sym" && x.name === name ? value : x)));
  if (!all) return null;
  let ts: Term[] = all.map(({ neg, t }) => ({ neg, t }));
  if (!ts.length) return null;
  const left = names(sum(ts));
  const added = ts.filter(({ t }) => !names(t).length);
  if (!left.length || (left.length === 1 && (!added.length || (!first && s.times === null)))) return null;
  if (!first && left.length === 1 && number(s.right) === 0 && s.times && Number.isInteger(number(sum(added))! / s.times)) return null;
  let op = shown.op;
  // x=1 and y>x+z has y−z>1.
  if (first && s.times === 1) {
    if (left.length === 1) return null;
    const own = ts.filter(({ t }) => names(t).length);
    const turn = own.find(({ t }) => names(t).includes(left[0]!))!.neg;
    return { k: "bin", op: turn ? (MIRROR[op] as Relation["op"]) : op, a: canonical(sum(turn ? flipped(own) : own)), b: added.length ? canonical(sum(turn ? added : flipped(added))) : zero };
  }
  if (ts.find(({ t }) => names(t).includes(left[0]!))!.neg) {
    if (number(s.right) !== 0) return null;
    ts = flipped(ts);
    op = MIRROR[op] as Relation["op"];
  }
  return { k: "bin", op, a: canonical(sum(ts)), b: s.right };
}

/** A name's relations in order: x−a>0, then x>2, and √(x)>2 and 1/x=2 last. */
function place(a: Ast): number {
  if (!isRelation(a) || chain(a) || a.a.k === "sym" || number(a.a) !== null) return 1;
  const { a: left } = a;
  const over = left.k === "bin" && left.op === "/";
  if ((left.k === "call" && left.f === "√" && left.args[0]?.k === "sym") || (over && number(left.a) !== null && left.b.k === "sym")) return 2;
  return (left.k === "bin" && ["+", "-"].includes(left.op)) || (over && number(left.b) !== null) ? 0 : 1;
}

/** A joined answer with each relation between names written that way. kept: by the relation that was joined. */
export function rewritten(a: Ast, kept: Map<string, Written>): Ast {
  const parts = (x: Ast, op: string): Ast[] => (x.k === "bin" && x.op === op ? [...parts(x.a, op), ...parts(x.b, op)] : [x]);
  const ordered = (xs: Ast[]) => (xs.every((x) => isRelation(x)) ? xs.map((x, i) => ({ x, i })).sort((p, q) => (nameOf(p.x) === nameOf(q.x) ? place(p.x) - place(q.x) : 0) || p.i - q.i).map(({ x }) => x) : xs);
  const one = (x: Ast): Ast => {
    const w = isRelation(x) && !chain(x) ? kept.get(keyOf(x)) : undefined;
    return w ? { ...w.shown, op: (x as Relation).op } : x;
  };
  const terms = parts(a, "or").map((t) => ordered(parts(t, "and").map(one)).reduce((p, q): Ast => ({ k: "bin", op: "and", a: p, b: q })));
  return (terms.every((t) => isRelation(t)) ? ordered(terms) : terms).reduce((p, q): Ast => ({ k: "bin", op: "or", a: p, b: q }));
}
export const keyOf = (r: Relation): string => `${print(r.a)} ? ${print(r.b)}`;
