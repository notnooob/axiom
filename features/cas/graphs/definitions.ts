// SPDX-License-Identifier: GPL-3.0-or-later
/** A Graphs page's curves as engine definitions, each page with its own names (graphs/model.ts). */
import { definedFunctions } from "../engine/client";
import { PICKS } from "../engine/eval-limit";
import { workedDefinition, type Giac, type Settings } from "../engine/evaluate";
import { HALF_TURN, handheldForms, RENAME_IN, translate, type Ctx } from "../engine/translate";
import { bin, mapAst, parse, sym, type Ast } from "../math/ast";
import { print } from "../math/print";
import type { GraphsPage } from "../state/document";
import { deName, fnName, parNames, relName } from "./model";
import { seqCalls, seqDefinition, seqRef, type SeqTerms } from "./sequence";
import { psurfaceNames, surfaceName } from "./graph3d";

/** The settings a curve is defined in: its ° and ∠ follow the angle unit it's worked out in, the graph's or its table's (engine/translate.ts). */
export const curveSettings = (settings: Settings) => ({ ...settings, halfTurn: HALF_TURN });

/**
 * A function's text as the body of its engine definition. A condition after |
 * restricts the domain, as Define does (x²|0≤x≤3 is drawn only from 0 to 3);
 * k=… after it puts k's value in.
 */
export function fnBody(text: string, settings: Settings & Pick<Ctx, "lists">): string {
  const d = handheldForms({ k: "define", lhs: { k: "call", f: "f", args: [sym("x")] }, rhs: parse(text) });
  return translate(d.k === "define" ? d.rhs : d, curveSettings(settings)).giac;
}

/**
 * A curve's definition as it's sent to the engine. One with a derivative, an
 * integral or a limit of something with an angle in it is worked out in every
 * angle unit, as Define does, since Giac works those out as the curve is
 * defined and the graph and its table can each be in a unit of its own:
 * d(sin(x),x) is π·cos(x)/180 in degrees (checked on a real CX II CAS). Any
 * other is def as it is.
 */
export async function curveDefinition(def: string, texts: string | Ast, giac: Giac, settings: Settings): Promise<string> {
  const [, name, params] = /^(\w+)\(([^)]*)\):=/.exec(def) ?? [];
  if (!name || !/\b(diff|integrate|limit|series|taylor)\(/.test(def)) return def;
  try {
    const rhs = typeof texts === "string" ? parse(texts) : texts;
    const lhs = { k: "call" as const, f: name, args: params!.split(",").map((p) => sym(p === "theta" ? "θ" : p)) };
    const worked = await workedDefinition(handheldForms({ k: "define", lhs, rhs }), giac, settings);
    return worked?.includes(`:=${PICKS}`) ? worked : def;
  } catch {
    return def;
  }
}

/**
 * A sequence's definition (seqDefinition), with a derivative, an integral or a
 * limit in it worked out in every angle unit, as a curve's is. The terms it
 * uses keep a name the engine doesn't know meanwhile (with n only a name they
 * have no value), which comes back in lower case from some of the working.
 */
export async function sequenceDefinition(page: number, n: number, rhs: string, giac: Giac, settings: Settings): Promise<{ def: string; depth: number }> {
  const { def, depth, body } = seqDefinition(page, n, rhs, curveSettings(settings));
  const [ref, held] = [seqRef(page), `${seqRef(page)}H_`];
  const named = mapAst(body, (a) => (a.k === "call" && a.f === ref ? { ...a, f: held } : a));
  return { def: (await curveDefinition(def, named, giac, settings)).replace(new RegExp(`${held}\\(`, "gi"), `${ref}(`), depth };
}

/** The page's sequences for the rest of the problem (seqCalls), those in n alone worked out in the same way. */
export async function sequenceCalls(page: number, seqs: SeqTerms[], giac: Giac, settings: Settings): Promise<string[]> {
  const out: string[] = [];
  for (const d of seqCalls(page, seqs, settings)) {
    const s = seqs.find((q) => d.startsWith(`u${q.n}(n):=`));
    out.push(s ? await curveDefinition(d, s.rhs, giac, settings) : d);
  }
  return out;
}

/**
 * A page's function defined again where the lists its text only names aren't what
 * its definition was written for, or null where it's as it should be. Giac takes
 * a list as a vector, so in a·x−2 the − has to be written element by element while
 * a holds a list, and as it was once a is a number again (translate.ts).
 */
export async function listDefinition(giac: Giac, saved: string[], page: number, f: { n: number; text: string }, settings: Settings): Promise<string | null> {
  const name = `${fnName(page, f.n)}(x):=`;
  const now = [...saved].reverse().find((d) => d.startsWith(name));
  if (!now || !f.text.trim()) return null;
  const names = new Map<string, string>();
  const functions = definedFunctions(saved);
  mapAst(parse(f.text), (a) => {
    const id = a.k === "sym" ? (RENAME_IN[a.name] ?? a.name) : a.k === "call" && functions.get(a.f)?.params.length === 1 ? (RENAME_IN[a.f] ?? a.f) : "";
    if (/^[A-Za-z]\w*$/.test(id) && a.k === "sym" && a.name !== "x" && a.name !== "i") names.set(id, id);
    else if (/^[A-Za-z]\w*$/.test(id) && a.k === "call") names.set(id, `${id}(1.234)`);
    return a;
  });
  const byList = / \.[-+*/^] |map\(/.test(now);
  if (!names.size && !byList) return null;
  // A list, but not of rows (a matrix).
  const test = (v: string) => `((L_)->ifte(type(L_)!=DOM_LIST,0,ifte(size(L_)==0,1,ifte(type(L_[0])==DOM_LIST,0,1))))(${v})`;
  const flags = names.size ? (await giac(`[${[...names.values()].map(test).join(",")}]`)).trim().replace(/^\[|\]$/g, "").split(",") : [];
  const lists = new Set([...names.keys()].filter((_, i) => flags[i]?.trim() === "1"));
  if (!lists.size && !byList) return null;
  const def = await curveDefinition(`${name}${fnBody(f.text, { ...settings, lists })}`, f.text, giac, settings);
  return def === now ? null : def;
}

/**
 * The engine definitions that give one Graphs page its own copies of its
 * curves (see fnName in graphs/model.ts). Used when a curve is entered and
 * when a saved document is opened.
 */
export async function pageDefinitions(page: GraphsPage, docSettings: Settings, giac: Giac): Promise<string[]> {
  const settings = curveSettings(docSettings);
  const t = (text: string) => translate(parse(text), settings).giac;
  const out: string[] = [];
  const add = async (def: string, body: string | Ast) => void out.push(await curveDefinition(def, body, giac, docSettings));
  for (const f of page.functions) {
    try {
      await add(`${fnName(page.id, f.n)}(x):=${fnBody(f.text, settings)}`, f.text);
    } catch {
      // A function that no longer parses just isn't drawn.
    }
  }
  for (const r of page.relations ?? []) {
    try {
      const ast = parse(r.text);
      if (ast.k === "bin")
        await add(
          `${relName(page.id, r.n)}(x,y):=(${translate(ast.a, settings).giac})-(${translate(ast.b, settings).giac})`,
          bin("-", ast.a, ast.b),
        );
    } catch {
      // As above.
    }
  }
  for (const c of page.parametrics ?? []) {
    try {
      const [xn, yn] = parNames(page.id, c.n, c.polar);
      const [x, y] = c.polar ? polarXY(c.x) : [c.x, c.y];
      const v = c.polar ? "theta" : "t";
      await add(`${xn}(${v}):=${t(x)}`, x);
      await add(`${yn}(${v}):=${t(y)}`, y);
    } catch {
      // As above.
    }
  }
  for (const s of page.surfaces ?? []) {
    try {
      await add(`${surfaceName(page.id, s.n)}(x,y):=${t(s.text)}`, s.text);
    } catch {
      // As above.
    }
  }
  for (const s of page.psurfaces ?? []) {
    try {
      for (const [i, name] of psurfaceNames(page.id, s.n).entries()) await add(`${name}(t,u):=${t(s.texts[i]!)}`, s.texts[i]!);
    } catch {
      // As above.
    }
  }
  for (const s of page.sequences ?? []) {
    try {
      out.push((await sequenceDefinition(page.id, s.n, s.rhs, giac, docSettings)).def);
    } catch {
      // As above.
    }
  }
  for (const d of page.des ?? []) {
    try {
      await add(deDefinition(page.id, d.n, d.y, d.rhs, settings), deBody(d.y, d.rhs));
    } catch {
      // As above.
    }
  }
  return out;
}

/** A polar curve's r(θ) as the pair it's drawn with: x = r·cos θ, y = r·sin θ, functions of θ (theta to Giac), so a t in r is the student's own. */
export function polarXY(r: string): [string, string] {
  return [`(${r})*cos(θ)`, `(${r})*sin(θ)`];
}

/** d1's right side with y1 as y. */
export const deBody = (y: number, rhs: string): Ast => mapAst(parse(rhs), (a) => (a.k === "sym" && a.name === `y${y}` ? sym("y") : a));

/** d1: y1′ = x·y1 becomes the slope function g…d1_(x,y) = x·y. */
export function deDefinition(page: number, n: number, y: number, rhs: string, settings: Settings): string {
  return `${deName(page, n)}(x,y):=${translate(deBody(y, rhs), settings).giac}`;
}
