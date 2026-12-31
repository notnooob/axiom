// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 VCE Hub. Part of the /cas calculator: https://github.com/vcehub/cas
/**
 * The statistics commands for one entry (moved from evaluate.ts): OneVar,
 * TwoVar, the regressions and the z procedures, their stat.results table,
 * and stat.x̄ and the other stat. variables read back in later entries.
 */
import { mapAst, parse, sym, type Ast } from "../math/ast";
import { print } from "../math/print";
import type { EvalResult, Giac, Settings } from "./evaluate";
import { defines } from "./eval-parts";
import { EngineError, formatFloat } from "./format";
import {
  decimalText,
  frequencies,
  meanInterval,
  meanTest,
  fiveNumSummary, oneVar,
  propInterval,
  propStatistic,
  propTest,
  regression,
  tMeanInterval,
  tMeanTest,
  tStatistic,
  twoVar,
  zStatistic,
  type StatResult,
  type StatRow,
} from "./stats";
import { corrMat, statProcedure, TEST_COMMANDS, type Arg } from "./stats-tests";
import { decodeSource, sourceVar } from "./program";
import { isMatrix, packStats, paramsOf, resultRows, statCommands, statParts, storeOf, unpackStats, valueAst, type StatStore } from "./stat-members";
import { giacName, toGiac, translate, userName } from "./translate";

/**
 * OneVar, TwoVar and the regressions. Lists can be typed ({1,2,3}) or named;
 * Giac evaluates them to numbers and stats.ts does the rest. The answer is
 * the handheld's two-column table of results. A regression's fourth
 * argument (f1 …) saves its equation as that function.
 */
export async function statistics(input: Extract<Ast, { k: "call" }>, giac: Giac, settings: Settings): Promise<EvalResult> {
  const values = async (a: Ast | undefined): Promise<number[] | number | undefined> => {
    if (!a) return undefined;
    const raw = (await giac(`evalf(${translate(a, settings).giac})`)).trim();
    const list = raw.startsWith("[") || raw.startsWith("list[");
    const inner = raw.replace(/^(list)?\[|\]$/g, "").trim();
    // {} is an empty list, not a list holding 0.
    if (list && !inner) return [];
    const nums = inner.split(",").map((t) => Number(t.trim()));
    if (nums.some((v) => !Number.isFinite(v))) throw new EngineError("Error: Wrong kind of input");
    return list ? nums : nums[0];
  };
  /** A number, list or matrix, as the procedures in stats-tests.ts take them. */
  const arg = async (a: Ast | undefined): Promise<Arg> => {
    if (!a) return undefined;
    const raw = (await giac(`evalf(${translate(a, settings).giac})`)).trim();
    let v: unknown;
    try {
      v = JSON.parse(raw.replace(/list\[/g, "[").replace(/\bundef\b/g, "null"));
    } catch {
      throw new EngineError("Error: Wrong kind of input");
    }
    const ok = (x: unknown) => typeof x === "number" && Number.isFinite(x);
    if (ok(v)) return v as number;
    if (Array.isArray(v) && v.every(ok)) return v as number[];
    if (Array.isArray(v) && v.length && v.every((r) => Array.isArray(r) && r.every(ok))) return v as number[][];
    throw new EngineError("Error: Wrong kind of input");
  };
  const asList = (v: number[] | number | undefined) => {
    if (!Array.isArray(v)) throw new EngineError("Error: Wrong kind of input");
    return v;
  };
  try {
    const [a0, a1, a2, a3, a4] = input.args;
    let result: StatResult;
    /**
     * Category and Include, after the frequencies, are lists of category codes:
     * only the data whose code is in Include count, as if the others had
     * frequency 0. Anything but a list there is an error, as on the
     * handheld: LinRegMx xs,ys,1,f1 on the handheld (the
     * regression wizard saves RegEqn with CopyVar, not with a 4th argument).
     * A Category with no Include after it is ignored, as it was before.
     */
    let left: boolean[] | null = null;
    const included = async (xs: number[], freq: number[] | number, category?: Ast, include?: Ast) => {
      const codes = async (a: Ast) => {
        const v = await values(a).catch(() => undefined);
        if (!Array.isArray(v)) throw new EngineError("Error: Expected a list");
        return v;
      };
      const cat = category && (await codes(category));
      const inc = include && (await codes(include));
      if (!cat || !inc) return freq;
      if (cat.length !== xs.length) throw new EngineError("Error: Sizes do not match");
      left = cat.map((c) => !inc.includes(c));
      return frequencies(xs, freq).map((w, i) => (left![i] ? 0 : w));
    };
    // From a list: its mean, size and sample sd, weighted by an optional frequency list.
    const fromData = (xs: number[], f: number[] | number | undefined) => {
      const w = frequencies(xs, f ?? 1);
      const n = w.reduce((s, v) => s + v, 0);
      const mean = xs.reduce((s, x, i) => s + x * w[i]!, 0) / n;
      const sx = Math.sqrt(xs.reduce((s, x, i) => s + w[i]! * (x - mean) ** 2, 0) / (n - 1));
      return { mean, n, sx };
    };
    const zq = async (p: number) => Number((await giac(`evalf(normal_icdf(0,1,${p}))`)).trim());
    if (input.f === "zInterval") {
      // zInterval σ,x̄,n[,CLevel] or zInterval σ,List[,Freq[,CLevel]]
      const sigma = await values(a0);
      const second = await values(a1);
      if (typeof sigma !== "number") throw new EngineError("Error: Wrong kind of input");
      if (Array.isArray(second)) {
        const freq = await values(a2);
        const level = (await values(a3)) ?? 0.95;
        if (typeof level !== "number") throw new EngineError("Error: Wrong kind of input");
        const d = fromData(second, freq);
        result = meanInterval(sigma, d.mean, d.n, level, await zq((1 + level) / 2), d.sx);
      } else {
        const [n, level] = [await values(a2), (await values(a3)) ?? 0.95];
        if (typeof second !== "number" || typeof n !== "number" || typeof level !== "number") throw new EngineError("Error: Wrong kind of input");
        result = meanInterval(sigma, second, n, level, await zq((1 + level) / 2));
      }
    } else if (input.f === "zTest") {
      // zTest μ0,σ,x̄,n[,Hypoth] or zTest μ0,σ,List[,Freq[,Hypoth]]
      const [mu0, sigma, third] = [await values(a0), await values(a1), await values(a2)];
      if (typeof mu0 !== "number" || typeof sigma !== "number") throw new EngineError("Error: Wrong kind of input");
      // The standard normal cdf at each z the test needs, from Giac.
      const cdfAt = async (z: number) => Number((await giac(`evalf(normal_cdf(0,1,-inf,${z}))`)).trim());
      const run = async (mean: number, n: number, hyp: number, sx?: number) => {
        const z = zStatistic(mu0, sigma, mean, n);
        return meanTest(mu0, sigma, mean, n, hyp, { atZ: await cdfAt(z), atAbsZ: await cdfAt(Math.abs(z)) }, sx);
      };
      if (Array.isArray(third)) {
        const freq = await values(a3);
        const hyp = (await values(a4)) ?? 0;
        if (typeof hyp !== "number") throw new EngineError("Error: Wrong kind of input");
        const d = fromData(third, freq);
        result = await run(d.mean, d.n, hyp, d.sx);
      } else {
        const [n, hyp] = [await values(a3), (await values(a4)) ?? 0];
        if (typeof third !== "number" || typeof n !== "number" || typeof hyp !== "number") throw new EngineError("Error: Wrong kind of input");
        result = await run(third, n, hyp);
      }
    } else if (input.f === "tInterval") {
      // tInterval x̄,sx,n[,CLevel] or tInterval List[,Freq[,CLevel]]
      const first = await values(a0);
      const d = Array.isArray(first)
        ? { ...fromData(first, await values(a1)), level: (await values(a2)) ?? 0.95 }
        : { mean: first, sx: await values(a1), n: await values(a2), level: (await values(a3)) ?? 0.95 };
      if (typeof d.mean !== "number" || typeof d.sx !== "number" || typeof d.n !== "number" || typeof d.level !== "number")
        throw new EngineError("Error: Wrong kind of input");
      const tStar = Number((await giac(`evalf(student_icdf(${d.n - 1},${(1 + d.level) / 2}))`)).trim());
      result = tMeanInterval(d.mean, d.sx, d.n, d.level, tStar);
    } else if (input.f === "tTest") {
      // tTest μ0,x̄,sx,n[,Hypoth] or tTest μ0,List[,Freq[,Hypoth]]
      const [mu0, second] = [await values(a0), await values(a1)];
      const d = Array.isArray(second)
        ? { ...fromData(second, await values(a2)), hyp: (await values(a3)) ?? 0 }
        : { mean: second, sx: await values(a2), n: await values(a3), hyp: (await values(a4)) ?? 0 };
      if (typeof mu0 !== "number" || typeof d.mean !== "number" || typeof d.sx !== "number" || typeof d.n !== "number" || typeof d.hyp !== "number")
        throw new EngineError("Error: Wrong kind of input");
      const t = tStatistic(mu0, d.mean, d.sx, d.n);
      const df = d.n - 1;
      const cdfAt = async (v: number) => Number((await giac(`evalf(student_cdf(${df},${v}))`)).trim());
      result = tMeanTest(mu0, d.mean, d.sx, d.n, d.hyp, { atZ: await cdfAt(t), atAbsZ: await cdfAt(Math.abs(t)) });
    } else if (input.f === "zTest_1Prop") {
      // zTest_1Prop p0,x,n[,Hypoth]
      const [p0, x, n, hyp] = [await values(a0), await values(a1), await values(a2), (await values(a3)) ?? 0];
      if (typeof p0 !== "number" || typeof x !== "number" || typeof n !== "number" || typeof hyp !== "number") throw new EngineError("Error: Wrong kind of input");
      const z = propStatistic(p0, x, n);
      const cdfAt = async (v: number) => Number((await giac(`evalf(normal_cdf(0,1,-inf,${v}))`)).trim());
      result = propTest(p0, x, n, hyp, { atZ: await cdfAt(z), atAbsZ: await cdfAt(Math.abs(z)) });
    } else if (input.f === "zInterval_1Prop") {
      const [x, n, c] = [await values(a0), await values(a1), (await values(a2)) ?? 0.95];
      if (typeof x !== "number" || typeof n !== "number" || typeof c !== "number") throw new EngineError("Error: Wrong kind of input");
      const z = Number((await giac(`evalf(normal_icdf(0,1,${(1 + c) / 2}))`)).trim());
      result = propInterval(x, n, c, z);
    } else if (TEST_COMMANDS.has(input.f)) {
      const args: Arg[] = [];
      for (const a of input.args) args.push(await arg(a));
      result = statProcedure(input.f, args);
      const [xs, ys, , f] = args as [number[], number[], Arg, number[] | number | undefined];
      if (input.f === "SinReg") result.extra = [["XReg", xs], ["YReg", ys]];
      if (input.f.startsWith("Logistic")) result = withData(result, xs, ys, f ?? 1);
    } else if (input.f === "OneVar") {
      const first = await values(a0);
      // OneVar n, List1, …, Listn (the wizard's Num of Lists): each list's results, a column of the table each.
      if (typeof first === "number" && Number.isInteger(first) && first >= 1 && first === input.args.length - 1) {
        const each: StatResult[] = [];
        for (const a of input.args.slice(1)) each.push(oneVar(asList(await values(a))));
        result = each[0]!;
        // The title is on the first column alone.
        const also = each.slice(1).map((r) => r.rows.map(([, v], i) => (i ? v : "_____")));
        const definition = await storeStats(result, giac, also);
        const output: Ast = { k: "mat", rows: result.rows.map(([label, v], i) => [{ k: "str", v: label }, ...[v, ...also.map((c) => c[i]!)].map((x) => statCell(x, settings.digits, (l) => listAst(l, settings.digits)))]) };
        return { ok: true, input, output, outputText: print(output), definition };
      }
      // OneVar List[, Freq[, Category, Include]].
      const xs = asList(first);
      result = oneVar(xs, await included(xs, (await values(a1)) ?? 1, a2, a3));
    } else if (input.f === "FiveNumSummary") {
      const xs = asList(await values(a0));
      result = fiveNumSummary(xs, await included(xs, (await values(a1)) ?? 1, a2, a3));
    } else {
      // TwoVar and the regressions: X, Y[, [Freq][, Category, Include]].
      const [xs, ys] = [asList(await values(a0)), asList(await values(a1))];
      const freq = await included(xs, (await values(a2)) ?? 1, a3, a4);
      result = input.f === "TwoVar" ? twoVar(xs, ys, freq) : withData(regression(input.f, xs, ys, freq), xs, ys, freq, left);
    }
    const definition = await storeStats(result, giac);
    const output = statTable(result.rows, settings.digits, (v) => listAst(v, settings.digits));
    return { ok: true, input, output, outputText: print(output), definition };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Error: Invalid input";
    return { ok: false, input, error: message.startsWith("Error") ? message : "Error: Invalid input" };
  }
}

/**
 * A number as the handheld shows it at Float n, undef when it isn't one. Like
 * any decimal answer (shownDecimal), a cell keeps the digits it was worked
 * out to when Display Digits rounds it, so ans[2,2] carries on with stat.x̄
 * itself.
 */
const numCell = (v: number, digits: number): Ast => {
  if (!Number.isFinite(v)) return { k: "num", v: "undef" };
  const shown = formatFloat(v, digits);
  const full = (v < 0 ? "-" : "") + decimalText(v);
  return shown !== "0." && Number(full) !== Number(shown) ? { k: "num", v: shown, full } : { k: "num", v: shown };
};

const listAst = (v: number[], digits: number): Ast => ({ k: "list", items: v.map((x) => numCell(x, digits)) });

/** The results as the two-column matrix stat.results is: [["Title",…]["x̄",22.6364]…]. */
function statTable(rows: StatRow[], digits: number, list: (v: number[]) => Ast): Ast {
  return { k: "mat", rows: rows.map(([label, v]) => [{ k: "str", v: label }, statCell(v, digits, list)]) };
}

/** One result as a cell of the table: text, a number at the display digits, a list or a matrix. */
function statCell(v: StatRow[1], digits: number, list: (v: number[]) => Ast): Ast {
  return typeof v === "string" ? { k: "str", v } : isMatrix(v) ? { k: "mat", rows: v.map((r) => r.map((x) => numCell(x, digits))) } : Array.isArray(v) ? list(v as number[]) : numCell(v, digits);
}

/** A regression with the data it used, stored as stat.XReg, stat.YReg and stat.FreqReg: undef (the handheld's void) where Category and Include left a pair out, in the residuals too. */
function withData(r: StatResult, xs: number[], ys: number[], freq: number[] | number, left: boolean[] | null = null): StatResult {
  const used = (v: number[]) => (left ? v.map((x, i) => (left[i] ? NaN : x)) : v);
  return {
    ...r,
    rows: r.rows.map(([label, v]): StatRow => (/^Resid/.test(label) ? [label, used(v as number[])] : [label, v])),
    extra: [["XReg", used(xs)], ["YReg", used(ys)], ["FreqReg", used(frequencies(xs, freq))]],
  };
}

/** The latest statistics results, kept as variables (stat-members.ts): the definition that makes them, for the document. */
async function storeStats(result: StatResult, giac: Giac, also?: StatStore["also"]): Promise<string> {
  const definition = packStats({ rows: result.rows, regEqn: result.regEqn, ...(also && { also }), ...(result.extra && { extra: result.extra }) });
  await giac(statCommands(definition));
  return definition;
}

/** The results a statistics command left in stat., or in the group CopyVar copied them to. */
export async function loadStats(giac: Giac, group = "stat"): Promise<StatStore | null> {
  return unpackStats(await giac(storeOf(group)));
}

/** The group of a name for the whole results, stat.results or stat1.values. */
const wholeOf = (a: Ast) => (a.k === "sym" ? /^(.+)\.(results|values)$/.exec(a.name) : null);

/** The results behind stat.results or stat.values, while that is still them: not deleted, nor stored over. */
async function resultsOf(name: string, giac: Giac): Promise<StatStore | null> {
  return (await giac(`type(${giacName(name)})`)).trim() === "vector" ? loadStats(giac, name.slice(0, name.lastIndexOf("."))) : null;
}

/**
 * stat.results and stat.values in the middle of an entry (dim(stat.results)),
 * and stat.stat("x̄"), which looks a result up by the name the table gives it
 * and is undef for any other. Every other stat. name is a variable of its own.
 */
export async function statVariables(a: Ast, giac: Giac): Promise<Ast> {
  const found = new Map<string, Ast>();
  const names = new Set<string>();
  mapAst(a, (x) => {
    // A function looks them up when it's called.
    if (wholeOf(x) && !defines(a)) names.add((x as { name: string }).name);
    if (x.k === "call" && x.f.endsWith(".stat")) names.add(x.f);
    return x;
  });
  for (const n of names) {
    const store = n.endsWith(".stat") ? await loadStats(giac, n.slice(0, -5)) : await resultsOf(n, giac);
    if (!store) continue;
    if (n.endsWith(".stat")) {
      if ((await giac(`type(${giacName(n)})`)).trim() !== "func") continue;
      a = mapAst(a, (x) => {
        if (!(x.k === "call" && x.f === n && x.args.length === 1)) return x;
        const at = x.args[0]!;
        const row = at.k === "str" ? [...store.rows, ...(store.extra ?? [])].find(([label]) => label.split(" := ")[0] === at.v) : undefined;
        return row ? valueAst(row[1]) : sym("undef");
      });
    } else {
      const rows = resultRows(store);
      found.set(n, { k: "mat", rows: n.endsWith(".results") ? rows : rows.map((r) => r.slice(1)) });
    }
  }
  return found.size ? mapAst(a, (x) => (x.k === "sym" ? (found.get(x.name) ?? x) : x)) : a;
}

/**
 * stat.results (and an entry of it, stat.results[2,1]) answered as the
 * handheld shows it: each result at the display digits, a list as the
 * string "{...}". stat.values is what's beside the labels, a list written
 * out in full as a string.
 */
export async function statResults(input: Ast, giac: Giac, settings: Settings): Promise<EvalResult | null> {
  const [name, index] = input.k === "sym" ? [input.name, []] : input.k === "call" && input.f === "index" && input.args[0]?.k === "sym" ? [input.args[0].name, input.args.slice(1)] : [null, []];
  if (!name || !wholeOf(sym(name))) return null;
  const store = await resultsOf(name, giac);
  if (!store) return null;
  const { digits } = settings;
  const whole = (v: StatRow[1]) => statCell(v, digits, (l) => listAst(l, digits));
  let output: Ast = name.endsWith(".results")
    ? { k: "mat", rows: resultRows(store, whole) }
    : { k: "mat", rows: store.rows.map(([, v], i) => [v, ...(store.also ?? []).map((c) => c[i]!)].map((x) => (Array.isArray(x) ? { k: "str", v: print(whole(x)) } : whole(x)))) };
  if (index.length) {
    const at = index.map((i) => (i.k === "num" ? Number(i.v) : NaN));
    const rows = (output as { rows: Ast[][] }).rows;
    const row = rows[at[0]! - 1];
    const cell = at.length === 2 ? row?.[at[1]! - 1] : row && { k: "mat" as const, rows: [row] };
    if (!cell || at.some((i) => !Number.isInteger(i))) return { ok: false, input, error: "Error: Dimension error" };
    output = cell;
  }
  return { ok: true, input, output, outputText: print(output) };
}

// ─── CopyVar, and a whole group's DelVar ────────────────────────────────────

/** The names Giac holds in a group (stat., mine.), as Giac spells them. */
async function groupNames(group: string, giac: Giac): Promise<string[]> {
  const prefix = giacName(`${group}.x`).slice(0, -1);
  return (await giac("VARS")).split(/[\[\],\s]+/).filter((n) => n.startsWith(prefix));
}

/** DelVar stat. (and any other group's name with its dot): every member's name in its place, and the results behind it. */
export async function delGroups(input: Ast, giac: Giac): Promise<Ast> {
  if (!(input.k === "call" && input.f === "DelVar" && input.args.some((a) => a.k === "sym" && a.name.endsWith(".")))) return input;
  const args: Ast[] = [];
  for (const a of input.args) {
    if (a.k !== "sym" || !a.name.endsWith(".")) {
      args.push(a);
      continue;
    }
    const group = a.name.slice(0, -1);
    args.push(...(await groupNames(group, giac)).map((n) => sym(n)), sym(storeOf(group)));
  }
  return { ...input, args };
}

/**
 * CopyVar: a variable to another, or a whole group to another (stat.,stat1.),
 * which keeps the members it had that the first has none of. The regression
 * wizard saves its equation this way: it pastes LinRegMx X,Y,1: CopyVar
 * stat.RegEqn,f1: stat.results, so f1 becomes the latest regression's
 * function, at full precision, and every Graphs page plots it.
 */
export async function copyVar(input: Extract<Ast, { k: "call" }>, giac: Giac, evaluate: (text: string) => Promise<EvalResult>): Promise<EvalResult> {
  const [from, to] = input.args;
  const fail = (error: string): EvalResult => ({ ok: false, input, error });
  if (input.args.length !== 2 || from?.k !== "sym" || to?.k !== "sym") return fail("Error: Argument must be a variable name");
  const whole = from.name.endsWith(".");
  if (whole !== to.name.endsWith(".")) return fail("Error: Argument mismatch");
  const done = { ok: true as const, input, output: sym("Done"), outputText: "Done" };
  if (!whole) {
    const name = giacName(from.name);
    // stat.RegEqn from its results, with every digit; any other function as it was typed.
    const regEqn = from.name.endsWith(".regeqn") ? (await loadStats(giac, from.name.slice(0, -7)))?.regEqn : undefined;
    const source = decodeSource(await giac(sourceVar(from.name)));
    const kind = (await giac(`type(${name})`)).trim();
    if (kind === "identifier" && (await giac(name)).trim() === name && !source) return fail("Error: Undefined variable");
    const typed = regEqn && kind === "func" ? `(${paramsOf(regEqn).join(",")})=${regEqn}` : source ? source.slice(source.indexOf("(")) : null;
    if (typed) {
      const def = await evaluate(`Define ${to.name}${typed}`);
      if (!def.ok) return { ...def, input };
      const n = /^f(\d+)$/.exec(to.name);
      return { ...done, definition: def.definition, definitions: def.definitions, regEqn: n && regEqn ? { n: Number(n[1]), text: regEqn } : undefined };
    }
    const definition = `${giacName(to.name)}:=${name}`;
    await giac(definition);
    return { ...done, definition };
  }
  const [a, b] = [from.name.slice(0, -1), to.name.slice(0, -1)];
  const names = await groupNames(a, giac);
  if (!names.length) return fail("Error: Undefined variable");
  const store = await loadStats(giac, a);
  // The results as their command left them go in the one line that makes them (stat-members.ts).
  if (store && (await asLeft(store, a, names, giac))) {
    const definition = packStats(store, b);
    await giac(statCommands(definition));
    return { ...done, definition };
  }
  const start = giacName(`${a}.x`).length - 1;
  const definitions: string[] = store ? [`${storeOf(b)}:=${storeOf(a)}`] : [];
  for (const n of names) {
    const copy = giacName(`${b}.x`).slice(0, -1) + n.slice(start);
    // A function's own text, or Giac would write its numbers out to fewer digits when the document is saved.
    const own = userName(n) === `${a}.regeqn` && store?.regEqn;
    definitions.push(own ? `${copy}(${paramsOf(own).join(",")}):=${toGiac(parse(own), settingsFree)}` : `${copy}:=${n}`);
  }
  for (const d of definitions) await giac(d);
  return { ...done, definitions };
}
/** Whether a group's variables are just what its results made: none stored to, deleted or added since. */
async function asLeft(store: StatStore, group: string, names: string[], giac: Giac): Promise<boolean> {
  const parts = statParts(store, group);
  if (names.length !== parts.length || parts.some(([n]) => !names.includes(n.split("(")[0]!))) return false;
  // Giac keeps a decimal of 17 digits otherwise once it's stored on its own, so they're compared to 14.
  const read = async (of: string[]) => (await giac(`[${of}]`)).replace(/\d+\.\d*(?:e[-+]?\d+)?/gi, (n) => Number(n).toPrecision(14));
  return (await read(parts.map(([n]) => n))) === (await read(parts.map(([, v]) => v)));
}
const settingsFree = { angle: "rad" } as const;

/** corrMat(List1, List2[, …]): the matrix of correlations between each pair of lists. */
export async function correlationMatrix(input: Extract<Ast, { k: "call" }>, giac: Giac, settings: Settings): Promise<EvalResult> {
  try {
    const lists: number[][] = [];
    for (const a of input.args) {
      const raw = (await giac(`evalf(${translate(a, settings).giac})`)).trim();
      const nums = raw.replace(/^(list)?\[|\]$/g, "").split(",").map((t) => Number(t.trim()));
      if (!/^(list)?\[/.test(raw) || nums.some((v) => !Number.isFinite(v))) throw new EngineError("Error: Wrong kind of input");
      lists.push(nums);
    }
    const output: Ast = { k: "mat", rows: corrMat(lists).map((r) => r.map((v) => numCell(v, settings.digits))) };
    return { ok: true, input, output, outputText: print(output) };
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    return { ok: false, input, error: message.startsWith("Error") ? message : "Error: Invalid input" };
  }
}
