// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The variables a statistics command leaves behind, as the handheld leaves
 * them: stat.x̄, stat.r, stat.RegEqn, stat.Resid …, each a variable like any
 * other (stored to, deleted, copied, used in a function), with stat.results
 * and stat.values, the results as matrices, and stat.stat(name).
 *
 * A document keeps them as the one line eval-stats.ts writes,
 * stat_results_:="…", and running that line makes them all (statCommands): on
 * entry, and each time the definitions are replayed. CopyVar stat.,stat1.
 * keeps its copy the same way (stat1_results_:="…"). Which names each command
 * stores was read off a real CX II CAS.
 */
import { num, parse, sym, type Ast } from "../math/ast";
import { decimalText, memberName, type StatRow } from "./stats";
import { giacName, toGiac, userName } from "./translate";

const str = (v: string): Ast => ({ k: "str", v });

/** The Giac variable a group's results are kept in: JSON in a base64 string (Giac rewrites some characters inside its strings, a brace among them). */
export const storeOf = (group: string) => `${giacName(group)}_results_`;
const LINE = /^(\w+)_results_:="/;
/** `also`: OneVar's results for its further lists, a column each. `extra`: what's stored but not in the table (XReg, YReg, FreqReg). */
export type StatStore = { rows: StatRow[]; regEqn?: string; also?: StatRow[1][][]; extra?: StatRow[] };

export function packStats(store: StatStore, group = "stat"): string {
  let bytes = "";
  // Infinity and NaN go in as null.
  for (const b of new TextEncoder().encode(JSON.stringify(store))) bytes += String.fromCharCode(b);
  return `${storeOf(group)}:="${btoa(bytes)}"`;
}

/** The store in its string, as Giac prints it or a definition holds it; null for anything else. */
export function unpackStats(text: string): StatStore | null {
  const m = /^(?:\w+_results_:=)?"([A-Za-z0-9+/=]+)"$/.exec(text.trim());
  if (!m) return null;
  try {
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(m[1]!), (c) => c.charCodeAt(0))), (_, v: unknown) => (v === null ? NaN : v)) as StatStore;
  } catch {
    return null;
  }
}

export const isMatrix = (v: StatRow[1]): v is number[][] => Array.isArray(v) && Array.isArray(v[0]);

/** A value as an expression, at full precision, still a decimal (stat.n is 11., not 11). */
export function valueAst(v: StatRow[1]): Ast {
  if (typeof v === "string") return str(v);
  if (isMatrix(v)) return { k: "mat", rows: v.map((r) => r.map((x) => valueAst(x))) };
  if (Array.isArray(v)) return { k: "list", items: (v as number[]).map((x) => valueAst(x)) };
  if (!Number.isFinite(v)) return sym("undef");
  const n = num(decimalText(v));
  return v < 0 ? { k: "neg", a: n } : n;
}

/** stat.results: each label beside its result, a list or a matrix only as "{...}" or "[...]". */
export const resultRows = (s: StatStore, cell: (v: StatRow[1]) => Ast = valueAst): Ast[][] =>
  s.rows.map(([label, v], i) => [str(label), ...[v, ...(s.also ?? []).map((c) => c[i]!)].map((x) => (Array.isArray(x) ? str(isMatrix(x) ? "[...]" : "{...}") : cell(x)))]);

/** The results that are stored, by name (r, q₁x, resid …), as the parser folds a typed stat.Q₁X. */
export function statMembers(s: StatStore): Map<string, StatRow[1]> {
  const out = new Map<string, StatRow[1]>();
  // Of OneVar's several lists, the last one's, as the handheld keeps.
  const last = s.also?.at(-1);
  for (const [label, v] of [...s.rows.map(([l, x], i): StatRow => [l, last ? last[i]! : x]), ...(s.extra ?? [])]) {
    const name = memberName(label);
    // stat.RegEqn is the fitted function, not the "m*x+b" the table shows.
    if (!name || name === "RegEqn") continue;
    try {
      const typed = parse(`stat.${name}`);
      if (typed.k === "sym") out.set(typed.name.slice(5), v);
    } catch {
      // Not a name a person could type.
    }
  }
  return out;
}

/** The equation's own variables: x, or a multiple regression's x1, x2 …. */
export const paramsOf = (regEqn: string) => [...new Set(regEqn.match(/\bx\d*\b/g) ?? ["x"])];

/** Every name a statistics command stores, so the next one can clear those it doesn't have. A student's own stat.name stays, as on the handheld. */
const EVERY = (
  "x̄ Σx Σx² sx σx n minx q₁x medianx q₃x maxx ssx ȳ Σy Σy² sy σy Σxy r miny q₁y mediany q₃y maxy ssy regeqn a b c d e m r² resid residtrans xreg yreg freqreg " +
  "clower cupper x̄diff p̂diff me df x̄1 x̄2 sx1 sx2 sp n1 n2 p̂ p̂1 p̂2 z t pval χ² complist expmatrix compmatrix f dfnumer dfdenom s seslope ŷ se lowerpred upperpred mepred sepred " +
  "adjr² dw dfreg ssreg msreg dferror sserror mserror blist tlist plist selist ŷlist sresid cookdist leverage ss ms clowerlist cupperlist x̄list " +
  ["", "block", "col", "row", "interact"].flatMap((x) => ["f", "pval", "df", "ss", "ms"].map((n) => n + x)).join(" ") + " " +
  Array.from({ length: 21 }, (_, i) => `b${i}`).join(" ")
).split(" ");

type Names = { group: string; own: string[]; gone: string[] };
/** The names a line of results leaves defined (own) and those it clears, which a copy to another group doesn't; null for any other definition. */
export function statNames(def: string): Names | null {
  const g = LINE.exec(def)?.[1];
  if (!g) return null;
  if (read?.def === def) return read.names;
  const s = unpackStats(def);
  if (!s) return null;
  const group = userName(g);
  const own = new Set([...statMembers(s).keys(), ...(s.regEqn ? ["regeqn"] : []), "results", "values", "stat"]);
  const named = (n: string) => `${group}.${n}`;
  read = { def, names: { group, own: [...own].map(named), gone: group === "stat" ? EVERY.filter((n) => !own.has(n)).map(named) : [] } };
  return read.names;
}
/** The last line read: the same one is asked about again and again as a document is worked on. */
let read: { def: string; names: Names } | null = null;

/** Each variable a group's results make, as Giac's name (a function with its brackets) and value. */
export function statParts(s: StatStore, group: string): [string, string][] {
  const g = (a: Ast) => toGiac(a, { angle: "rad" });
  const name = (n: string) => giacName(`${group}.${n}`);
  const table = resultRows(s);
  return [
    ...[...statMembers(s)].map(([n, v]): [string, string] => [name(n), g(valueAst(v))]),
    [name("results"), g({ k: "mat", rows: table })],
    [name("values"), g({ k: "mat", rows: table.map((r) => r.slice(1)) })],
    [`${name("stat")}(x)`, "undef"],
    ...(s.regEqn ? [[`${name("regeqn")}(${paramsOf(s.regEqn).join(",")})`, g(parse(s.regEqn))] as [string, string]] : []),
  ];
}

/** A line of results' equation as a call, stat.regeqn(x), with no arguments when there is none; null for any other definition. */
export function regressionCall(def: string): Extract<Ast, { k: "call" }> | null {
  const names = statNames(def);
  const eqn = names && unpackStats(def)!.regEqn;
  return names && { k: "call", f: `${names.group}.regeqn`, args: eqn ? paramsOf(eqn).map((p) => sym(p)) : [] };
}

/** The definitions a line of results stands for, one a variable (stat_46_r:=0.98…); none for any other definition. */
export function statDefinitions(def: string): string[] {
  const names = statNames(def);
  return names ? statParts(unpackStats(def)!, names.group).map(([n, v]) => `${n}:=${v}`) : [];
}

/** A definition as Giac runs it: a line of results makes every variable it stands for, anything else is itself. */
export function statCommands(def: string): string {
  const names = statNames(def);
  if (!names) return def;
  const clear = names.gone.length ? [`purge(${names.gone.map(giacName).join(",")})`] : [];
  return [def, ...clear, ...statDefinitions(def)].join(";");
}
