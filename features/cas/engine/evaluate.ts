// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 VCE Hub. Part of the /cas calculator: https://github.com/vcehub/cas
import { heldCalls, writtenOut } from "./eval-held";
import { blockedIn } from "./restrict";
import { bin, isCommand, mapAst, num, parse, ParseError, sym, type Ast } from "../math/ast";
import { print } from "../math/print";
import { decimalArithmetic, parseDecimal } from "./decimal";
import { constantSum, EngineError, format, formatFloat, numericValue, redisplayed, shownDecimal, unrounded } from "./format";
import { STAT_COMMANDS } from "./stats";
import { TEST_COMMANDS } from "./stats-tests";
import { BUILTINS } from "../math/builtins";
import { rootIn, rootsIn } from "../graphs/analyze";
import { angleBaseConversion } from "./eval-convert";
import { DistributionError, distributions, hasDistribution } from "./eval-distribution";
import { inEveryAngle, inRadians, limitOffReal, limitSides } from "./eval-limit";
import { alternatives, isCondition, isRelation, isTruth, number, plainJoins, simplified } from "./conditions";
import { addsAngles, arctansWritten } from "./arctan";
import { constantsWritten } from "./constants";
import { logsTogether } from "./logs";
import { derivativeEntry, exactly } from "./eval-derivative";
import { decimalLogs, integralWritten } from "./eval-integral";
import { rootsOfProduct, wavesTogether } from "./integral-forms";
import { spreadOut } from "./mixed";
import { isolated, names, solutionsWithin, rootOrder } from "./eval-isolate";
import { phased } from "./phase";
import { decimalFactors } from "./eval-factors";
import { factorsWritten, minusAbove, partWritten, splitFurther } from "./factor-form";
import { decided, NO_PIECE, piecesJoined, slopesOnly } from "./eval-piecewise";
import { partOf, quotientKept, sharedAmong } from "./eval-quotient";
import { isPolynomial, seriesWritten } from "./eval-series";
import { WHOLE } from "./catalog-functions";
import { relationMaths } from "./eval-relmath";
import { lineWritten } from "./tangent-form";
import { isTaken, typedRefusal } from "./eval-typed";
import { argumentRefusal, wholeCounts } from "./eval-arguments";
import { refuseTruth } from "./truth";
import { conversionArg, kindOf, rungeKutta, toBase, varInfo } from "./eval-catalog";
import { bitwise, complexSolves, conditionEntry, conditionStored, withConditions } from "./eval-conditions";
import { chainedValues, openPieces, unvalued } from "./eval-given";
import { callsComplex, definedPair, parsedSource, sourceNote, steadily } from "./eval-source";
import { decodeSource, readDefinition, sourceVar } from "./program";
import { eigenvalues, eigenvectors } from "./eigen";
import { givenWhole, matrixCalls } from "./eval-square";
import { defineParts, HALF_TURN, handheldForms, heavy, lineAt, powerOfE, RENAME_IN, RENAME_OUT, SEQ_MISUSED, toGiac, translate, UnsupportedError, userName } from "./translate";
import { inputWarning, warning, type Warning } from "./warnings";
import { lockedNames, programEntry, shownCalls, type ProgramIO } from "./eval-program";
import { factorCommand, vectorConversion } from "./eval-matrix";
import { copyVar, correlationMatrix, delGroups, statistics, statResults, statVariables } from "./eval-stats";
import { regressionCall } from "./stat-members";
import { financeCalls, numericFinance, OMITTED } from "./eval-finance";
import { domainCommand } from "./eval-domain";
import { joinRelations, oriented, relationEntry } from "./eval-relation";
import { familyText, frac, intoPeriod, type PiFrac } from "./domain";
import { inBase, setNumberStyle } from "./number-style";
import { beaten, divisors, exact, familyPlaces, goesTo, NoExtremum, peeledExtremum, periodicExtremum, places, uses, waves, type Family } from "./eval-extremum";
import { familiesWithin, familiesWritten, waveSolutions } from "./eval-families";
import { steadyRoots } from "./eval-noise";
import { answerCells, cellsChecked, cellsWorked, defines, elementWise, has, hasParts, namedConditions, PartError, signsOfZero, textCalls, worksCells } from "./eval-parts";
import { asSignOfZero, eitherSign, badSign, hasPlusMinus, settled, signsSettled } from "./plus-minus";
import { canonical } from "./canonical";
import { sumsWorked, TAKES_SUMS } from "./eval-sum";
import { content, decimal, factorsOf, isSum, letters, over, powersTogether, sum, terms, times } from "./roots";
import { byDegree } from "./trig";
import { hasUnitSymbols, isUnitName, showUnits, UnitsError } from "./units";

/**
 * One entry-line evaluation: entry-line text in, the answer out. The
 * Giac call is injected (a worker in the browser, the wasm module directly in
 * the parity script) so both run exactly this code.
 */
export type Settings = {
  angle: "rad" | "deg" | "grad";
  /** Auto approximates only when the input has a decimal; Approximate always. */
  mode: "auto" | "exact" | "approx";
  /** Float n display digits (12 is Float). */
  digits: number;
  /** Fix n display digits: n places after the point, in place of Float's digits (number-style.ts). */
  fix?: number;
  /** Exponential Format: Normal (unset), Scientific or Engineering. */
  exp?: "normal" | "sci" | "eng";
  /** Polar shows every complex answer as ℯ^(iθ)·r (or r∠θ in degrees). */
  complex: "real" | "rect" | "polar";
  /** CAS Mode: On (unset), Exact Arithmetic (exact numbers, no algebra) or Off (decimals for anything irrational, no algebra). */
  cas?: "on" | "exact" | "off";
  /** Vector Format: a 2- or 3-element vector answer shown as ▶Polar, ▶Cylind or ▶Sphere would show it. */
  vector?: "rect" | "cyl" | "sph";
  /** Base: whole numbers in answers written as 0h… or 0b… (number-style.ts). */
  base?: "dec" | "hex" | "bin";
  /** Unit System: the units an answer with units is shown in, SI or Eng/US (units.ts). */
  units?: "si" | "us";
};

export const DEFAULT_SETTINGS: Settings = { angle: "rad", mode: "auto", digits: 6, complex: "real" };

export type Giac = (cmd: string) => Promise<string>;

/**
 * Giac's "zero" threshold. Its exact algebra lowers it (to 1E−180) and
 * leaves it there when it fails part-way (iquo error on a cubic inequality),
 * after which numeric solves return the wrong number of roots; so it is set
 * again with every entry.
 */
const EPSILON = "epsilon:=1e-12";

/** Giac's angle unit: 1 radians, 0 degrees, 2 gradians. */
export const angleCommand = (angle: Settings["angle"]) => `angle_radian:=${angle === "rad" ? 1 : angle === "deg" ? 0 : 2}`;

/** Giac commands that put it in the state the handheld's defaults imply. */
export function setupCommands(s: Settings): string[] {
  return [
    "xcas_mode(0)",
    "all_trig_solutions:=1",
    angleCommand(s.angle),
    `complex_mode:=${s.complex === "real" ? 0 : 1}`,
    EPSILON,
  ];
}

/**
 * Giac's normal() stops the engine on roots of sums that share a letter, √(x+h)−√(x)
 * (so (f(x+h)−f(x))/h for f=√ was an error); its ratnormal(), which takes each root as
 * one thing, does those. V_ is each root, by how it's written.
 */
const ROOTS = (more: string) => `size(select(V_->(string(V_)[0..4]=="sqrt("${more}),lvar(E_)))`;
const NORMAL = `(E_->ifte(${ROOTS("")}>1 and ${ROOTS(" and size(lname(V_))>1")}>0,ratnormal(ratnormal(E_)),normal(E_)))(`;
const rootsSafely =
  (giac: Giac): Giac =>
  (cmd) =>
    giac(cmd.replace(/(?<!\w)normal\(/g, () => NORMAL));

export type EvalResult =
  | {
      ok: true;
      input: Ast;
      output: Ast;
      outputText: string;
      definition?: string;
      /** Every definition a line of several commands (1→a:2→b:…) made. */
      definitions?: string[];
      /** A regression's equation saved as a function (f1 …), for the Graphs pages to plot. */
      regEqn?: { n: number; text: string };
      /** The handheld's ⚠ beside the entry: the answer stands, with this message. */
      warning?: Warning;
      /** Lines a program showed (Disp), each its parts, above its "Done". */
      display?: string[][];
      /** Document settings the entry changed (setMode). */
      settings?: Settings;
    }
  | { ok: false; input?: Ast; error: string };

export async function evaluate(
  text: string,
  giac: Giac,
  opts: {
    settings: Settings;
    ans?: Ast;
    approx?: boolean;
    /**
     * The caller reads the solutions as values (fMax's critical points, the
     * sign method's breaks): no conditions are added to what Giac solves.
     */
    values?: boolean;
    /** How a running program asks the student for input (Request) or shows a message (Text). */
    io?: ProgramIO;
    /**
     * A step inside another entry (a conversion's operand, a program's line):
     * its answer feeds the entry, so CAS Mode, Vector Format and Base, which
     * only change how the entry's answer is shown, are left to the entry.
     */
    nested?: boolean;
    /** Typed on a Calculator page or stored from the Program Editor just now: refused where the handheld refuses it (eval-typed.ts). */
    typed?: boolean;
    /** Exact mode's decimals stay decimals, as string( writes them. */
    decimals?: boolean;
  },
): Promise<EvalResult> {
  // Press-to-Test's switched-off commands (restrict.ts), refused before anything runs.
  const off = blockedIn(text);
  if (off) return { ok: false, error: `Error: ${off} is disabled in Press-to-Test` };
  const refused = opts.typed ? typedRefusal(text, VARIABLE_ARGS) : null;
  if (refused) return { ok: false, error: refused };
  // Fix n and the exponential format write every decimal the entry shows.
  const was = setNumberStyle({ fix: opts.settings.fix, exp: opts.settings.exp });
  // f(x+h) may hold a root that isn't in the entry itself.
  if (/√|\^|[\p{L}\p{N}_]\(/u.test(text)) giac = rootsSafely(giac);
  // Whatever goes wrong inside, the entry answers with an error rather than throwing.
  try {
    const wrong = opts.typed
      ? await argumentRefusal(
          text,
          async (name) => {
            const kind = await kindOf(name, giac, rowFlag);
            return kind.k === "str" ? kind.v : "";
          },
          async (name) => parsedSource(decodeSource(await giac(sourceVar(name)))),
        )
      : null;
    if (wrong) return { ok: false, error: wrong };
    if (opts.nested) return await evaluateText(text, giac, opts);
    const run = () => steadily(text, giac, () => evaluateText(text, giac, opts));
    if (opts.settings.mode !== "exact") return await asSettingsShow(anglesWritten(await run(), opts.settings), text, giac, opts);
    // Every digit the handheld keeps goes in its fractions, not only those Giac shows.
    await giac("Digits:=14");
    const r = await withExactValues(text, giac, async () => asSettingsShow(anglesWritten(await run(), opts.settings), text, giac, opts));
    return opts.approx || opts.decimals ? r : inFractions(r, text);
  } catch (e) {
    if (e instanceof EngineError || e instanceof PartError) return { ok: false, error: e.message };
    if (e instanceof ParseError) return { ok: false, error: "Error: Syntax" };
    if (e instanceof UnsupportedError) return { ok: false, error: "Error: Not available here yet" };
    return { ok: false, error: "Error: Invalid input" };
  } finally {
    setNumberStyle(was);
    if (!opts.nested && opts.settings.mode === "exact") await giac("Digits:=12");
  }
}

/**
 * Exact mode works every decimal as the fraction it is, the stored ones too:
 * Define f(x)=a·(x−25)²+4.5 in Auto, then in Exact solve(f(50)=0,a) is
 * a=−9/1250, not −0.0072, as on the handheld. translate() already turns the
 * decimals typed in the entry into fractions; this does the same for the
 * variables, functions and programs the entry names (0.5→b is 1/2, and a
 * Func with 0.5→t in it answers 1, not 1.). Each one holding a decimal is
 * swapped for its exact() for the entry and put back after, so the stored
 * 4.5 is still 4.5 back in Auto, as the handheld keeps it. One the entry
 * stores or deletes itself keeps what the entry left. All of this was
 * checked on a real CX II CAS.
 */
async function withExactValues(text: string, giac: Giac, run: () => Promise<EvalResult>): Promise<EvalResult> {
  const names = (await giac("VARS()")).replace(/^\[|\]$/g, "").split(",").map((n) => n.trim()).filter((n) => /^[A-Za-z_]\w*$/.test(n));
  const named = names.filter((n) => {
    const shown = (RENAME_OUT[n] ?? n).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?<![\\p{L}\\p{N}_.])${shown}(?![\\p{L}\\p{N}_])`, "u").test(text);
  });
  const swapped: { name: string; keep: string; exact: string }[] = [];
  for (const name of named) {
    const value = await giac(name);
    if (/error/i.test(value) || !/\d\.|\.\d|\de[-+]?\d/.test(value)) continue;
    const keep = `axexact${swapped.length}_`;
    await giac(`${keep}:=${name}`);
    const digits = /^-?\d+\.\d*(e[-+]?\d+)?$/.test(value) ? fractionOf(value.replace(/\.$/, "")) : null;
    const exact = await giac(`${name}:=${digits ? `${digits[0]}/${digits[1]}` : `exact(eval(${name}))`}`);
    swapped.push({ name, keep, exact });
  }
  let r: EvalResult | undefined;
  try {
    return (r = await run());
  } finally {
    for (const { name, keep, exact } of swapped) {
      const own = r?.ok && [r.definition, ...(r.definitions ?? [])].some((d) => d !== undefined && (d.startsWith(`${name}:=`) || d.startsWith(`${name}(`) || d === `purge(${name})`));
      if (!own && (await giac(name)) === exact) await giac(`${name}:=${keep}`);
      await giac(`purge(${keep})`);
    }
  }
}

/** A decimal's 14 digits as a fraction in its lowest terms. */
function fractionOf(text: string): [bigint, bigint] | null {
  const d = parseDecimal(Number(text).toPrecision(14));
  if (!d) return null;
  const [n, m] = [d.c * 10n ** BigInt(Math.max(d.e, 0)), 10n ** BigInt(Math.max(-d.e, 0))];
  let [p, q] = [n < 0n ? -n : n, m];
  while (q) [p, q] = [q, p % q];
  return p ? [n / p, m / p] : [0n, 1n];
}

/** The commands Exact mode leaves an answer of theirs as it was asked rather than approximate it. */
const LEFT_ASKED = /(?:∫|(?<!n)solve|zeros|polyroots)\(/i;

/**
 * Exact mode's answer with no decimal in it: one worked out with decimals
 * (normCdf, eigVl, nSolve, a loan, approx(√(2))) is written as the fraction
 * its 14 digits make, normCdf(0,1) as 17067236995603/50000000000000, as on
 * the handheld. A measurement keeps its decimals there, 5_ft being 1.524·_m, until it's
 * converted: 5_ft▶_m is 381/250·_m.
 */
function inFractions(r: EvalResult, text: string): EvalResult {
  if (!r.ok || r.output.k === "str" || (LEFT_ASKED.test(text) && !/approx\(|▶Decimal/i.test(text)) ) return r;
  const units = has(r.output, (x) => x.k === "sym" && isUnitName(x.name));
  if (units && !/▶_/.test(text)) return r;
  let some = false;
  let alone = true;
  const swap = mapAst(r.output, (x) => {
    if (x.k === "sym" && !isUnitName(x.name)) alone = false;
    const v = x.k === "num" && /[.eEᴇ]/.test(x.v) ? (x.full ?? x.v).replace("ᴇ", "E") : "";
    // 1_kg▶_lb has more to it than 14 digits.
    const f = v && !(units && Number(v) !== Number(Number(v).toPrecision(12))) ? fractionOf(v) : null;
    if (!f) return x;
    some = true;
    return f[1] === 1n ? num(String(f[0])) : { k: "bin", op: "/", a: num(String(f[0])), b: num(String(f[1])) };
  });
  if (!some) return r;
  const output = alone ? swap : canonical(swap);
  return { ...r, output, outputText: print(output) };
}

/** evaluate for a step inside an entry (see `nested`). */
const nested: typeof evaluate = (t, g, o) => evaluate(t, g, { ...o, nested: true });

const CAS_RESTRICTED = "Error: CAS computations are restricted in CAS Off and Exact Arithmetic modes.";
/** Names in an answer that aren't unknowns. */
const NOT_UNKNOWNS = new Set(["π", "ℯ", "i", "∞", "undef", "Done", "true", "false"]);

/** Whether an answer has an unknown left in it (x+x is 2·x): what CAS Off and Exact Arithmetic refuse. */
function hasUnknown(a: Ast): boolean {
  let found = false;
  mapAst(a, (x) => {
    if (x.k === "sym" && !NOT_UNKNOWNS.has(x.name) && !isUnitName(x.name)) found = true;
    return x;
  });
  return found;
}

/** Whether an answer is whole numbers and fractions only (2²·3, 7/12, {1/2,3}), which CAS Off keeps exact. */
function rational(a: Ast): boolean {
  switch (a.k) {
    case "num":
    case "str":
      return true;
    case "neg":
      return rational(a.a);
    case "bin":
      return ["+", "-", "−", "·", "*", "×", "/"].includes(a.op) ? rational(a.a) && rational(a.b) : a.op === "^" ? rational(a.a) && a.b.k === "num" && /^\d+$/.test(a.b.v) : false;
    case "list":
      return a.items.every(rational);
    case "mat":
      return a.rows.every((r) => r.every(rational));
    case "sym":
      return ["Done", "true", "false", "undef"].includes(a.name);
    default:
      return false;
  }
}

/** A vector answer: a 2- or 3-element row or column. */
const isVector = (a: Ast): boolean => a.k === "mat" && ((a.rows.length === 1 && [2, 3].includes(a.rows[0]!.length)) || ([2, 3].includes(a.rows.length) && a.rows.every((r) => r.length === 1)));

/** tExpand's answer multiplied out: 4·sin(x)·cos(x)²−sin(x), not sin(x)·(4·cos(x)²−1). Of three terms or more the highest leads, minus or not. */
function expandedTrig(a: Ast): Ast {
  if (a.k !== "bin" || !["+", "-", "*"].includes(a.op) || !/(sin|cos)\(/.test(print(a))) return a;
  const all = spreadOut(a);
  if (!all?.length) return a;
  const out = canonical(sum(all));
  return all.length > 2 ? sum(byDegree(terms(out))) : out;
}

/** tExpand(tan(x+y)) is tExpand(sin(x+y)) over tExpand(cos(x+y)); null where the angle isn't a sum or a multiple. */
async function tangentExpanded(a: Ast, run: (text: string) => Promise<EvalResult>): Promise<Ast | null> {
  if (!(a.k === "call" && a.f === "tan" && letters(a.args[0]!))) return null;
  const [s, c] = [await run(`tExpand(sin(${print(a.args[0]!)}))`), await run(`tExpand(cos(${print(a.args[0]!)}))`)];
  if (!s.ok || !c.ok || !isSum(c.output)) return null;
  // tan(x+π/4)'s share √(2)/2.
  const [p, q] = [content(s.output), content(c.output)];
  const same = p.v && q.v && p.p === q.p && p.q === q.q && print(times(p.shared)) === print(times(q.shared));
  const [up, down] = [terms(same ? p.v! : s.output), byDegree(terms(same ? q.v! : c.output))];
  // The highest term below is positive: tan(3·x) is over 4·sin(x)²·cos(x)−cos(x).
  if (!down[0]!.neg) return over(sum(up), sum(down));
  const turned = up.map((t) => ({ ...t, neg: !t.neg }));
  return over(sum(turned.length === 2 && turned[0]!.neg && !turned[1]!.neg ? [turned[1]!, turned[0]!] : turned), sum(down.map((t) => ({ ...t, neg: !t.neg }))));
}

/** x^2·|x| is |x^3|, √(x^6) with it. */
const sizesTogether = (a: Ast): Ast =>
  mapAst(a, (x) => {
    if (x.k !== "bin" || x.op !== "*" || x.b.k !== "call" || x.b.f !== "abs") return x;
    const u = x.b.args[0]!;
    const [rest, p] = x.a.k === "bin" && x.a.op === "*" ? [x.a.a, x.a.b] : [null, x.a];
    if (!(u.k === "sym" && p.k === "bin" && p.op === "^" && print(p.a) === print(u) && p.b.k === "num" && /^\d*[02468]$/.test(p.b.v))) return x;
    const size: Ast = { ...x.b, args: [{ ...p, b: num(Number(p.b.v) + 1) }] };
    return rest ? { ...x, a: rest, b: size } : size;
  });

/** sin(2·(x−π/6)) as −cos(2·x+π/6) (phase.ts), and tan⁻¹(2) as π/2−tan⁻¹(1/2) (arctan.ts). */
function anglesWritten(r: EvalResult, settings: Settings): EvalResult {
  if (!r.ok) return r;
  const turn = phased(r.output, settings.angle);
  const constants = constantsWritten(logsTogether(settings.angle === "rad" ? arctansWritten(turn) : turn), r.input);
  const families = /\bn\d/.test(print(constants)) ? familiesWritten(constants, settings.angle) : constants;
  const written = /abs\(/.test(print(families)) ? sizesTogether(families) : families;
  if (written === r.output) return r;
  const output = redisplayed(written, settings.digits);
  return { ...r, output, outputText: print(output) };
}

/**
 * The entry's answer as the Document Settings that only change how it's
 * shown want it, each checked in TI's software: CAS Off and Exact
 * Arithmetic refuse an answer with an unknown in it (x+x, solve) and CAS Off
 * turns an irrational answer into a decimal (√8 is 2.82843, √2·√2 stays 2);
 * Cylindrical and Spherical show a vector as ▶Cylind and ▶Sphere do (a
 * 2-element one as ▶Polar); Hex and Binary write its whole numbers in base.
 */
async function asSettingsShow(r: EvalResult, text: string, giac: Giac, opts: Parameters<typeof evaluate>[2]): Promise<EvalResult> {
  if (!r.ok) return r;
  const s = opts.settings;
  let out = r;
  if (s.complex !== "real" && hasPlusMinus(r.output)) {
    const output = canonical(asSignOfZero(r.output));
    out = { ...out, output, outputText: print(output) };
  }
  if (hasUnitSymbols(out.output)) {
    const output = unitsShown(() => showUnits(r.output, { us: s.units === "us", digits: s.digits }));
    if (typeof output === "string") return { ok: false, input: r.input, error: output };
    out = { ...out, output, outputText: print(output) };
  }
  if ((s.cas === "exact" || s.cas === "off") && !r.definition && !r.definitions?.length && hasUnknown(r.output)) return { ok: false, input: r.input, error: CAS_RESTRICTED };
  if (s.cas === "off" && !rational(r.output)) {
    const approx = await nested(text, giac, { ...opts, approx: true });
    if (approx.ok) out = { ...approx, input: r.input };
  }
  if (s.vector && s.vector !== "rect" && isVector(out.output) && !/▶(Polar|Cylind|Sphere|Rect)\s*$/.test(text)) {
    const n = out.output.k === "mat" ? Math.max(out.output.rows.length, out.output.rows[0]!.length) : 0;
    const shown = await nested(`${print(out.output)}${n === 2 ? "▶Polar" : s.vector === "cyl" ? "▶Cylind" : "▶Sphere"}`, giac, opts);
    if (shown.ok) out = { ...out, output: shown.output, outputText: shown.outputText };
  }
  if (s.base === "hex" || s.base === "bin") {
    const output = inBase(out.output, s.base);
    if (output !== out.output) out = { ...out, output, outputText: print(output) };
  }
  return out;
}

/** Whether an entry is arithmetic alone, with a sum in it or its answer to work out: no command that gives a form of its own. */
function sumsIn(input: Ast, output: Ast): boolean {
  let plain = !hasPlusMinus(output);
  let sum = false;
  mapAst(input, (x) => {
    if (x.k === "str" || x.k === "define" || (x.k === "post" && x.op !== "!") || (x.k === "sym" && (x.name === "i" || isUnitName(x.name)))) plain = false;
    if (x.k === "call" && x.f !== "index" && isCommand(x.f) && !TAKES_SUMS.has(x.f)) plain = false;
    if (x.k === "bin" && ["→", ":=", "∠", "&", ":"].includes(x.op)) plain = false;
    return x;
  });
  if (!plain) return false;
  mapAst(output, (x) => {
    if (x.k === "bin" && (x.op === "+" || x.op === "-")) sum = true;
    if (x.k === "sym" && (x.name === "i" || isUnitName(x.name))) plain = false;
    return x;
  });
  return plain && sum;
}

/** Commands that make every number a decimal once one is: d(0.5·x^2+3·x,x) is x+3., where 0.5·x^2+3·x keeps its 3 (checked on a real CX II CAS). */
const SPREADS = new Set(["d", "derivative", "nDeriv", "∫", "integral", "limit", "lim", "solve", "cSolve", "nSolve", "zeros", "cZeros", "polyRoots", "cPolyRoots", "completeSquare", "taylor", "series", "deSolve", "fMin", "fMax", "approx"]);
function spreads(a: Ast): boolean {
  let found = false;
  mapAst(a, (x) => {
    if ((x.k === "call" && SPREADS.has(x.f)) || (x.k === "post" && x.op === "▶Decimal")) found = true;
    return x;
  });
  return found;
}

/**
 * ln(ℯ^(2.·x)) is 2·x and x^(4.·n) x^(4·n): a whole decimal in a power is that
 * whole number. And floor(2.5)·x is 2.·x, where Giac's floor is a whole number.
 */
function wholePowers(a: Ast): Ast {
  if (!decimal(a) || !letters(a) || spreads(a) || (a.k === "bin" && (a.op === "→" || a.op === ":=")) || (a.k === "call" && a.f === "Define")) return a;
  return mapAst(a, (x) => {
    if (x.k === "bin" && x.op === "^" && letters(x.b) && ((x.a.k === "sym" && x.a.name === "ℯ") || letters(x.a)))
      return { ...x, b: mapAst(x.b, (y) => (y.k === "num" && /^\d+\.0*$/.test(y.v) ? num(y.v.replace(/\.0*$/, "")) : y)) };
    const [n] = x.k === "call" && ["floor", "int", "ceiling", "iPart"].includes(x.f) && x.args.length === 1 ? x.args : [];
    const v = n?.k === "num" ? n : n?.k === "neg" && n.a.k === "num" ? n.a : null;
    if (x.k !== "call" || !n || !v || !/^\d*\.\d*$/.test(v.v)) return x;
    const y = (n.k === "neg" ? -1 : 1) * Number(v.v);
    const w = x.f === "ceiling" ? Math.ceil(y) : x.f === "iPart" ? Math.trunc(y) : Math.floor(y);
    return Math.abs(w) < 1e12 ? (w < 0 ? { k: "neg", a: num(`${-w}.`) } : num(`${Math.abs(w)}.`)) : x;
  });
}

/** x/(x+1)² keeps its bracket (eval-quotient.ts), where normal() multiplied it out. */
async function keptBrackets(output: Ast, part: boolean, approx: boolean, raw: string, tr: ReturnType<typeof translate>, giac: Giac, settings: Settings): Promise<Ast> {
  const read = (t: string) => format(t, { hint: "plain", digits: 14, listify: true, angle: settings.angle });
  try {
    const work = async (command: (e: string) => string, a: Ast): Promise<Ast | null> => {
      const t = await giac(command(toGiac(a, settings)));
      return /error|undef/i.test(t) ? null : read(t);
    };
    const kept = part ? await partOf(output, work) : await quotientKept(read(await giac(tr.unwrapped!)), work);
    // x²−2·x+1.5, which doesn't factor: only its whole numbers have become decimals.
    if (kept && part && print(kept).replace(/(\d)\.(?!\d)/g, "$1") === print(output)) return output;
    if (!kept || !(await same(giac, raw, toGiac(kept, settings)))) return output;
    if (!approx) return redisplayed(kept, settings.digits);
    // Every number a decimal, and then its brackets' first ones out: −1.5·(x²−…)/(x²−…)³.
    const decimals = (a: Ast, digits: number) => format(toGiac(a, settings), { hint: "plain", digits, decimal: true, spread: true, angle: settings.angle });
    return decimals(decimals(kept, 14), settings.digits);
  } catch {
    return output;
  }
}

/** The answer's sums as the handheld works them out (eval-sum.ts). A typed sum of fractions starts from its own terms, before normal() joined them. */
async function workedSums(output: Ast, input: Ast, tr: ReturnType<typeof translate>, giac: Giac, settings: Settings): Promise<Ast> {
  // 1/x+0.5 keeps its 1 as it is: only what a decimal is worked out with becomes one.
  const read = (raw: string, decimal = tr.decimal) => format(raw, { hint: "plain", digits: settings.digits, listify: tr.listify, decimal: settings.mode === "exact" ? false : decimal, spread: settings.mode === "approx" || spreads(input), angle: settings.angle });
  const at = core(input);
  const work = async (command: (e: string) => string, a: Ast): Promise<Ast | null> => {
    const raw = await giac(command(toGiac(a, settings)));
    return /error|undef/i.test(raw) ? null : read(raw);
  };
  try {
    const terms = tr.unwrapped && tr.giac.startsWith("normal(") && at.k === "bin" && (at.op === "+" || at.op === "-") ? read(await giac(tr.unwrapped), false) : output;
    return redisplayed(await sumsWorked(terms, work), settings.digits);
  } catch {
    // Over one denominator, or nothing Giac can do more with: as it is.
    return output;
  }
}

/** solve(x=±2,x) is x=−2 or x=2: solved with + and with −. A ± goes no further than the equation in it. */
async function plusMinusEntry(input: Ast, giac: Giac, opts: Parameters<typeof evaluate>[2]): Promise<EvalResult | null> {
  if (input.k !== "call" || !["solve", "cSolve", "nSolve", "zeros", "cZeros"].includes(input.f) || !input.args[0] || !hasPlusMinus(input.args[0])) return null;
  const answers = new Map<string, Ast>();
  const both = eitherSign(input.args[0]);
  if (both.length > 4) return { ok: false, input, error: "Error: Argument error" };
  for (const e of both) {
    const r = await nested(print({ ...input, args: [e, ...input.args.slice(1)] }), giac, opts);
    if (!r.ok) return { ...r, input };
    const each = (x: Ast): Ast[] => (x.k === "bin" && x.op === "or" ? [...each(x.a), ...each(x.b)] : x.k === "list" ? x.items : [x]);
    for (const x of each(r.output)) answers.set(print(x), x);
  }
  const found = [...answers.values()].filter((x) => !(x.k === "sym" && x.name === "false"));
  const value = (x: Ast) => numericValue(x.k === "bin" && x.op === "=" ? x.b : x);
  found.sort((p, q) => value(p) - value(q) || 0);
  const output: Ast = /^c?zeros$/i.test(input.f) ? { k: "list", items: found } : found.length ? found.reduce((p, q) => ({ k: "bin", op: "or", a: p, b: q })) : sym("false");
  return { ok: true, input, output, outputText: print(output) };
}

/** showUnits' answer, or its error message. */
function unitsShown(show: () => Ast): Ast | string {
  try {
    return show();
  } catch (e) {
    if (e instanceof UnitsError) return e.message;
    throw e;
  }
}

/**
 * ▶ to units (1_ft▶_m), tmpCnv and ΔtmpCnv: the value worked out, then shown
 * in the units asked for rather than the Unit System's.
 */
async function unitConversion(input: Ast, giac: Giac, opts: Parameters<typeof evaluate>[2]): Promise<EvalResult | null> {
  let value: Ast | undefined;
  let target: Ast | undefined;
  if (input.k === "post" && input.op.startsWith("▶_")) {
    value = input.a;
    try {
      target = parse(input.op.slice(1));
    } catch {
      return { ok: false, input, error: "Error: Syntax" };
    }
  } else if (input.k === "call" && (input.f === "tmpCnv" || input.f === "ΔtmpCnv")) {
    if (input.args.length !== 2) return { ok: false, input, error: "Error: Too few arguments" };
    [value, target] = input.args as [Ast, Ast];
  } else return null;
  const r = await nested(print(value), giac, opts);
  if (!r.ok) return { ...r, input };
  const output = unitsShown(() => showUnits(r.output, { us: opts.settings.units === "us", digits: opts.settings.digits, target, delta: input.k === "call" && input.f === "ΔtmpCnv" }));
  if (typeof output === "string") return { ok: false, input, error: output };
  return { ok: true, input, output, outputText: print(output) };
}

/**
 * eigVl and eigVc of a real matrix with real eigenvalues, in the handheld's order
 * (eigen.ts), in decimals as it always gives them. Anything else (complex
 * eigenvalues, symbols) is left to Giac, which says so as the handheld does.
 */
async function eigenvalueList(input: Ast, opts: { settings: Settings; ans?: Ast }, run: (t: string) => Promise<EvalResult>): Promise<EvalResult | null> {
  if (input.k !== "call" || !(input.f === "eigVl" || input.f === "eigVc") || input.args.length !== 1) return null;
  const r = await run(`approx(${print(withAnswer(input.args[0]!, opts.ans))})`);
  if (!r.ok || r.output.k !== "mat") return null;
  const m = r.output.rows.map((row) => row.map((x) => numericValue(unrounded(x))));
  const values = eigenvalues(m);
  if (!values || values.some((v) => v.im !== 0)) return null;
  // What rounding leaves of a zero eigenvalue (2.2E−16 for [[1,1][1,1]]) is 0., as on the handheld.
  const size = Math.max(...m.flat().map(Math.abs), 1);
  if (input.f === "eigVc") {
    const vectors = eigenvectors(m);
    if (!vectors) return null;
    const output: Ast = { k: "mat", rows: vectors.map((row) => row.map((v) => shownDecimal(Math.abs(v) < 1e-14 ? 0 : v, opts.settings.digits))) };
    return { ok: true, input, output, outputText: print(output) };
  }
  const items = values.map((v) => shownDecimal(Math.abs(v.re) < 1e-12 * size ? 0 : v.re, opts.settings.digits));
  const output: Ast = { k: "list", items };
  return { ok: true, input, output, outputText: print(output) };
}

const SOLVE_LIKE = new Set(["solve", "cSolve", "zeros", "cZeros", "nSolve"]);
/** Functions of one argument a student might type with none (sin()), or name without brackets (sin x). */
const ONE_ARG = new Set(["sin", "cos", "tan", "sin⁻¹", "cos⁻¹", "tan⁻¹", "csc", "sec", "cot", "sinh", "cosh", "tanh", "ln", "log", "√", "abs", "exp", "floor", "ceiling", "int", "iPart", "fPart", "sign", "conj", "real", "imag", "angle", "root"]);
const TWO_ARGS = new Set(["nCr", "nPr", "mod", "gcd", "lcm", "remain"]);

/**
 * Inputs the handheld refuses before working anything out: solve(x^2=4)
 * and zeros(x^2-4) without a variable and sin() or nCr(5) are "Too few
 * arguments"; solve of an expression, 5→3, Define 3=x and sin x each get
 * an error in our own words.
 */
function inputError(a: Ast): string | null {
  let err: string | null = null;
  // Any comparison in it counts ({x+1=2} is fine on the handheld): only a bare expression is refused.
  const relation = (x: Ast): boolean => {
    let found = false;
    mapAst(x, (y) => {
      if (y.k === "bin" && ["=", "≠", "<", ">", "≤", "≥"].includes(y.op)) found = true;
      return y;
    });
    return found;
  };
  const target = a.k === "bin" && a.op === "→" ? a.b : a.k === "define" ? a.lhs : null;
  // errCode is Try's to set.
  if (a.k === "bin" && a.op === ":=" && a.a.k === "sym" && a.a.name === "errCode") return "Error: That name can't be used";
  if (target && !(target.k === "sym" && !["π", "ℯ", "pi", "∞", "errCode"].includes(target.name)) && !(target.k === "call" && /^\p{L}/u.test(target.f)) && !(target.k === "call" && target.f === "index"))
    return "Error: That name can't be used";
  mapAst(a, (x) => {
    if (err) return x;
    if (x.k === "call") {
      if (SOLVE_LIKE.has(x.f) && x.args.length < 2) err = "Error: Too few arguments";
      else if ((x.f === "solve" || x.f === "cSolve") && x.args[0] && !relation(x.args[0]) && !["sym", "call"].includes(x.args[0].k))
        err = "Error: Solve needs an equation or inequality first";
      else if (SOLVE_LIKE.has(x.f) && x.args[1]!.k === "num") err = "Error: Expected a variable name";
      // d(x^3,x=2) isn't the slope at 2, as nDerivative's is: x=2 is no variable.
      else if ((x.f === "d" || x.f === "derivative") && x.args[1]?.k === "bin" && x.args[1].op === "=") err = "Error: Expected a variable name";
      else if ((ONE_ARG.has(x.f) && x.args.length < 1) || (TWO_ARGS.has(x.f) && x.args.length < 2)) err = "Error: Too few arguments";
    }
    // A value left out, {1,,2}, or a store in a list.
    if ((x.k === "list" || x.k === "mat") && (x.k === "list" ? x.items : x.rows.flat()).some((y) => (y.k === "sym" && !y.name) || (y.k === "bin" && ["→", ":="].includes(y.op)))) err = "Error: Syntax";
    // l[0], where Giac counts from the end.
    if (x.k === "call" && x.f === "index" && x.args.slice(1).some((i) => i.k === "neg" || (i.k === "num" && !(Number(i.v) >= 1 && Number.isInteger(Number(i.v)))))) err = "Error: Dimension error";
    // Digits to round to: 0 to 12.
    if (x.k === "call" && x.f === "round" && x.args[1] && (x.args[1].k === "neg" || (x.args[1].k === "num" && !(Number(x.args[1].v) <= 12 && Number.isInteger(Number(x.args[1].v)))))) err = "Error: Domain error";
    if (x.k === "call" && x.f === "log" && x.args.length > 2) err = "Error: Too many arguments";
    // sin x: a function's name used as a factor.
    if (x.k === "bin" && x.implicit && x.a.k === "sym" && ONE_ARG.has(x.a.name)) err = "Error: Put the argument in brackets";
    // A substitution of a variable by something that has it in it (…|x=x-1/2) can't be made.
    if (x.k === "bin" && x.op === "|" && conjuncts(x.b).some((c) => c.k === "bin" && c.op === "=" && c.a.k === "sym" && mentions(c.b, c.a.name)))
      err = "Error: Invalid constraint";
    return x;
  });
  return err;
}

/** True if name occurs free in a: fMax(h(x),x) and d(f(x),x) bind their x. */
function mentions(a: Ast, name: string): boolean {
  switch (a.k) {
    case "sym":
      return a.name === name;
    case "call":
      if (a.args.slice(1).some((x) => x.k === "sym" && x.name === name)) return false;
      return a.args.some((x) => mentions(x, name));
    case "bin":
      return mentions(a.a, name) || mentions(a.b, name);
    case "neg":
    case "not":
    case "post":
      return mentions(a.a, name);
    case "list":
      return a.items.some((x) => mentions(x, name));
    case "mat":
      return a.rows.some((r) => r.some((x) => mentions(x, name)));
    default:
      return false;
  }
}

/**
 * A | domain on the solve variable whose bounds can't both hold (x>0 and x<0):
 * "Invalid constraint" on the handheld, not false. Only plain numeric bounds
 * count; x≠2 and x≠−2 stays an ordinary constraint (false for x²=4).
 */
async function emptyDomain(a: Ast, giac: Giac, settings: Settings): Promise<boolean> {
  if (!(a.k === "bin" && a.op === "|" && a.a.k === "call" && a.a.f === "solve" && a.a.args[1]?.k === "sym")) return false;
  const d = domainOf(a.b, a.a.args[1].name, settings);
  if (!d?.lo || !d.hi) return false;
  const [lo, hi] = splitTop((await giac(`[evalf(${d.lo.v}),evalf(${d.hi.v})]`)).replace(/^\[|\]$/g, "")).map(Number);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return false;
  return lo! > hi! || (lo === hi && !(d.lo.closed && d.hi.closed));
}

/**
 * An entry that starts with an operator needing a left side (+1, *2, ^2, /4)
 * or with a conversion (▶Decimal) works on the last answer. On the handheld
 * it's the entry line that does this: the key or menu item, used on an empty
 * line, writes ans in front of itself (given "+1" as text, its evaluator says
 * Syntax). The page's entry line does the same as it's typed (calc-keys.ts);
 * this is for text that arrives whole, standing for those keys. A leading
 * minus stays a negative sign.
 */
const onAns = (text: string) => (/^[+*/^×÷·▶►]/.test(text) ? `ans${text}` : text);

const isAns = (a: Ast) => a.k === "sym" && (a.name === "ans" || a.name === "Ans");

function namesAns(a: Ast): boolean {
  let found = false;
  mapAst(a, (x) => {
    if (isAns(x)) found = true;
    return x;
  });
  return found;
}

/** The last answer put in where ans is named; the history shows the entry this way too (x+1, then −x reads x+1−x). */
export const withAnswer = (a: Ast, ans: Ast | undefined): Ast => (ans ? mapAst(a, (x) => (isAns(x) ? ans : x)) : a);

/** Commands that rewrite an expression's form without changing its value. */
const FORM_COMMANDS = new Set(["factor", "cFactor", "expand", "comDenom", "propFrac", "tExpand", "tCollect"]);

/**
 * factor(ans) after a solve: a form command on an equation or inequality
 * rewrites each side, on answers joined by or/and each answer, and on a list
 * each entry, as the handheld does. Giac reads x=a or x=b as true or false
 * (factor gave 0), keeps an equation's sides as typed, and answers factor of
 * a list with its table of factors and multiplicities.
 */
async function formOnParts(
  input: Ast,
  giac: Giac,
  opts: { settings: Settings; ans?: Ast; approx?: boolean; seen?: Set<string>; values?: boolean },
): Promise<EvalResult | null> {
  if (input.k !== "call" || !FORM_COMMANDS.has(input.f) || !input.args[0]) return null;
  const rest = input.args
    .slice(1)
    .map((a) => `,${print(a)}`)
    .join("");
  let arg = withAnswer(input.args[0], opts.ans);
  // A stored value or a solve in it (factor(2·solve(…))): worked out first to see what it is.
  let solves = false;
  mapAst(arg, (x) => {
    if (x.k === "call" && SOLVE_LIKE.has(x.f)) solves = true;
    return x;
  });
  if (arg.k === "sym" || solves) {
    const r = await evaluate(print(arg), giac, { ...opts, values: false });
    if (!r.ok || r.definition) return null;
    arg = r.output;
  }
  const joins = (x: Ast) => x.k === "bin" && (x.op in RELATIONS || x.op === "or" || x.op === "and");
  const truth = (x: Ast) => x.k === "sym" && (x.name === "true" || x.name === "false");
  // A solve with no answers (false) or every x (true): Giac reads it as 0 or 1.
  if (truth(arg)) return { ok: true, input, output: arg, outputText: print(arg) };
  if (!joins(arg) && arg.k !== "list") return null;
  let error: string | null = null;
  const apply = async (x: Ast): Promise<Ast> => {
    if (error) return x;
    if (x.k === "bin" && joins(x)) return { ...x, a: await apply(x.a), b: await apply(x.b) };
    if (x.k === "list") {
      const items: Ast[] = [];
      for (const item of x.items) items.push(await apply(item));
      return { ...x, items };
    }
    if (truth(x)) return x;
    const r = await evaluate(`${input.f}(${print(x)}${rest})`, giac, { ...opts, ans: undefined });
    if (!r.ok) error = r.error;
    return r.ok ? r.output : x;
  };
  const output = await apply(arg);
  if (error) return { ok: false, input, error };
  return { ok: true, input, output, outputText: print(output) };
}

type TextOpts = { settings: Settings; ans?: Ast; approx?: boolean; seen?: Set<string>; values?: boolean; io?: ProgramIO };

/**
 * An entry, with a library object it names as lib\obj written that way in
 * the answer too: the engine knows it as lib.obj, and an object the open
 * document doesn't have yet comes back unworked as vslib\area(3), as the
 * handheld shows it (checked on a real CX II CAS).
 */
async function evaluateText(typedText: string, giac: Giac, opts: TextOpts): Promise<EvalResult> {
  const typed = new Map<string, string>();
  for (const m of typedText.matchAll(/(?:^|[^\w.\\])([A-Za-z][A-Za-z0-9]*)\\([A-Za-z]\w*)/g)) typed.set(`${m[1]}.${m[2]}`.toLowerCase(), `${m[1]}\\${m[2]}`);
  const before = signsSettled();
  let r = await evaluateTyped(typedText, giac, opts);
  // ±sin(π/2) and 4+1, as f(±2) leaves them once its ± is out of the brackets or gone, are ±1 and 5.
  if (r.ok && !r.definition && !r.definitions?.length && signsSettled() !== before) {
    const again = await evaluateTyped(print(r.output), giac, { ...opts, nested: true } as TextOpts);
    if (again.ok) r = { ...r, output: again.output, outputText: again.outputText };
  }
  if (!typed.size || !r.ok) return r;
  let renamed = false;
  const back = (x: Ast): Ast => {
    const to = x.k === "call" ? typed.get(x.f.toLowerCase()) : x.k === "sym" ? typed.get(x.name.toLowerCase()) : undefined;
    if (!to) return x;
    renamed = true;
    return x.k === "call" ? { ...x, f: to } : { k: "sym", name: to };
  };
  // The entry too, which history shows: as typed, lib\obj, not the engine's lib.obj.
  const input = mapAst(r.input, back);
  const output = mapAst(r.output, back);
  return renamed ? { ...r, input, output, outputText: print(output) } : r;
}

/** A quarter turn in the document's angle. */
const quarterTurn = (angle: Settings["angle"]): Ast => (angle === "deg" ? num("90") : angle === "grad" ? num("100") : { k: "bin", op: "/", a: sym("π"), b: num("2") });

async function evaluateTyped(typedText: string, giac: Giac, opts: TextOpts): Promise<EvalResult> {
  // A library object, lib\obj, is kept as the group name lib.obj (files/library.ts).
  typedText = typedText.replace(/(^|[^\w.\\])([A-Za-z][A-Za-z0-9]*)\\([A-Za-z]\w*)/g, "$1$2.$3");
  const program = await programEntry(typedText, giac, opts, nested);
  if (program) return program;
  const factors = await factorCommand(typedText, giac, opts, nested);
  if (factors) return factors;
  const text = onAns(typedText);
  let input: Ast;
  try {
    input = parse(text);
  } catch (e) {
    if (e instanceof ParseError) return { ok: false, error: "Error: Syntax" };
    throw e;
  }
  const refused = inputError(input);
  if (refused) return { ok: false, input, error: refused };
  // expr("") has nothing to do, as on the handheld.
  if (input.k === "call" && input.f === "expr" && input.args.length === 1 && input.args[0]!.k === "str" && !input.args[0]!.v.trim()) return { ok: true, input, output: sym("Done"), outputText: "Done" };
  if (badSign(input)) return { ok: false, input, error: "Error: Argument error" };
  const taken = await takenName(input, giac);
  if (taken) return { ok: false, input, error: taken };
  if (!(input.k === "bin" && input.op === ":")) {
    const run = (t: string) => nested(t, giac, opts);
    const bits = await bitwise(withAnswer(input, opts.ans), run);
    if (bits) return { ok: true, input, output: bits, outputText: print(bits) };
    // A condition kept in a variable (x=1 and y=2→w) in its name's place, and one stored.
    const joins = await complexSolves(plainJoins(input), giac, run);
    const held = await withConditions(joins, giac, new Set(variablesIn(input)), rowFlag);
    // g(2) of Define g(x)=solve(x^2=4,x): 2 is no variable to solve for.
    if (held !== joins && lacksVariable(held)) return { ok: false, input, error: "Error: Expected a variable name" };
    refuseTruth(withAnswer(held, opts.ans));
    const worked = await relationMaths(withAnswer(held, opts.ans), run);
    if (worked) return { ok: true, input, output: worked, outputText: print(worked) };
    const condition = await conditionStored(withAnswer(held, opts.ans), async (t) => {
      // Every digit the handheld keeps, not only those Giac shows.
      await giac("Digits:=14");
      try {
        return await run(t);
      } finally {
        await giac("Digits:=12");
      }
    });
    if (condition) return keepCondition(input, condition, giac, opts);
    const own = async (name: string) => parsedSource(decodeSource(await giac(sourceVar(name))));
    const text = await textCalls(held, run, (t) => evaluate(t, giac, { ...opts, decimals: true }), own, (name) => kindOf(name, giac, rowFlag));
    const read = "typed" in text ? text : await answerCells(await namedConditions(text, run), run);
    if ("whole" in read) return { ok: true, input, output: read.whole, outputText: print(read.whole) };
    const now = "typed" in read ? read.typed : print(read);
    // Read again with the strings in it as maths, so what Press-to-Test switches off is still refused.
    if (now !== print(input)) return { ...(await nested(now, giac, opts)), input };
    const signed = print(settled(await signsOfZero(held, run, own)));
    if (signed !== print(input) && signed === print(settled(parse(signed)))) return { ...(await nested(signed, giac, opts)), input };
  }
  const signs = await plusMinusEntry(input, giac, opts);
  if (signs) return signs;
  if (!(input.k === "bin" && input.op === ":")) {
    const shown = await shownCalls(withAnswer(input, opts.ans), giac, opts, nested);
    if (shown) return { ...shown, input };
  }
  const base = conversionArg(input, "▶logbase");
  if (base && input.k === "post") {
    const r = await nested(print(input.a), giac, opts);
    if (!r.ok) return r;
    const output = toBase(r.output, base);
    return { ok: true, input, output, outputText: print(output) };
  }
  const vector = await vectorConversion(input, giac, opts, nested);
  if (vector) return vector;
  const units = await unitConversion(input, giac, opts);
  if (units) return units;
  const converted = await angleBaseConversion(
    input,
    (t, s) => nested(t, giac, { ...opts, settings: { ...opts.settings, ...s } }),
    opts.settings,
    async (t) => {
      try {
        // Each decimal as the fraction it is (335.11 is 33511/100): Giac keeps a decimal as a double, whatever the digits asked for.
        const exact = mapAst(parse(t), (x) => {
          const d = x.k === "num" && /[.E]/.test(x.v) ? parseDecimal(x.v.replace(/\.$/, "")) : null;
          return d ? { k: "num", v: d.e < 0 ? `(${d.c}/1${"0".repeat(-d.e)})` : `${d.c}${"0".repeat(d.e)}` } : x;
        });
        return (await giac(`evalf(${translate(exact, { angle: opts.settings.angle, mode: opts.settings.mode }).giac},20)`)).trim();
      } catch {
        return null;
      }
    },
  );
  if (converted) return converted;
  const inner = (t: string, s?: Partial<Settings>) => nested(t, giac, { ...opts, settings: { ...opts.settings, ...s } });
  const radians = await inRadians(input, giac, opts.settings, inner);
  if (radians) return radians;
  const sides = await limitSides(input, giac, opts.settings, inner);
  if (sides) return sides;
  const offReal = await limitOffReal(input, giac, opts.settings, inner);
  if (offReal) return offReal;
  if (hasDistribution(input) && !(input.k === "call" && input.f === "Define") && !(input.k === "bin" && input.op === ":=" && input.a.k === "call")) {
    // A stored number counts as one: binomPdf(n,0.5,k).
    const held = new Map<string, number>();
    for (const n of freeNames(input)) held.set(n, Number((await giac(`evalf(${toGiac(sym(n), opts.settings)})`)).trim()));
    try {
      const put = distributions(input, (a) => numericValue(mapAst(a, (x) => (x.k === "sym" && Number.isFinite(held.get(x.name)) ? { k: "num", v: String(held.get(x.name)) } : x))));
      if (print(put) !== print(input)) return { ...(await inner(print(put))), input };
    } catch (e) {
      if (e instanceof DistributionError) return { ok: false, input, error: e.message };
      throw e;
    }
  }
  const slope = await slopeAt(input, inner);
  if (slope) return slope;
  const eigen = await eigenvalueList(input, opts, inner);
  if (eigen) return eigen;
  if (input.k === "bin" && input.op === ":") return statements(input, giac, opts);
  // With no answer before it (a new document), ans is an error,
  // never whatever Giac last worked out.
  if (!opts.ans && namesAns(input)) return { ok: false, input, error: "Error: No earlier answer to use" };
  if (input.k === "call" && input.f === "CopyVar") return withRegression(await copyVar(input, giac, inner), giac, opts);
  const parts = await formOnParts(input, giac, opts);
  if (parts) return parts;
  if (input.k === "call" && (STAT_COMMANDS.has(input.f) || TEST_COMMANDS.has(input.f))) return withRegression(await statistics(withAnswer(input, opts.ans) as typeof input, giac, opts.settings), giac, opts);
  if (input.k === "call" && input.f === "corrMat") return correlationMatrix(withAnswer(input, opts.ans) as typeof input, giac, opts.settings);
  const results = await statResults(input, giac, opts.settings);
  if (results) return results;
  if (input.k === "call" && input.f === "getVarInfo") {
    if (input.args.length) return { ok: false, input, error: "Error: Library not found" };
    const output = await varInfo(giac, await lockedNames(giac));
    return { ok: true, input, output, outputText: print(output) };
  }
  if (opts.settings.complex === "polar") {
    // Work in rectangular form; a complex answer is then shown as ▶Polar would.
    const rect = { ...opts, settings: { ...opts.settings, complex: "rect" as const } };
    const r = await evaluate(text, giac, rect);
    if (!r.ok) return r;
    // An entry that ends in a conversion keeps the form it asked for: ▶Rect shows a+b·i
    // even in Polar mode, as ▶Polar already does.
    if (!/\bi\b/.test(r.outputText) || r.definition || /▶(Polar|Rect)\s*$/.test(text)) return r;
    // Each complex number in the answer, solutions and list entries too, as ▶Polar shows it.
    const polar = async (x: Ast): Promise<Ast> => {
      if (x.k === "bin" && (x.op === "or" || x.op === "and")) return { ...x, a: await polar(x.a), b: await polar(x.b) };
      if (x.k === "bin" && x.op === "=") return { ...x, b: await polar(x.b) };
      if (x.k === "list") return { ...x, items: await Promise.all(x.items.map(polar)) };
      let free = false;
      let complexValue = false;
      mapAst(x, (y) => {
        if (y.k === "sym" && y.name === "i") complexValue = true;
        else if (y.k === "sym" && !["π", "ℯ"].includes(y.name)) free = true;
        return y;
      });
      if (free || !complexValue) return x;
      const p = await evaluate(`(${print(x)})▶Polar`, giac, rect);
      return p.ok ? p.output : x;
    };
    if (r.output.k === "mat") return r;
    const output = await polar(r.output);
    return { ...r, output, outputText: print(output) };
  }
  const stats = await statVariables(await delGroups(input, giac), giac);
  let typed = wholeCounts(handheldForms(withAnswer(stats, opts.ans)));
  if (hasParts(typed)) {
    const held = await containerVars(typed, giac);
    typed = await givenWhole(typed, held, async (name) => parsedSource(decodeSource(await giac(sourceVar(name)))));
    typed = await elementWise(await matrixCalls(await cellsChecked(typed, held, inner), held, inner, opts.settings), held, inner);
    // log(8,{2,4}) is {3,3/2}, each as log(8,4) is on its own.
    if (typed.k === "list" && opts.settings.mode !== "approx") typed = { ...typed, items: typed.items.map((x) => numericLog(x) ?? x) };
  }
  if (!defines(typed)) {
    const held = await heldCalls(mapAst(typed, (x) => writtenOut(x, quarterTurn(opts.settings.angle))), inner, opts.settings.mode !== "approx" && !opts.approx);
    // Nothing more to work out: isPrime(x) is the answer.
    if (held.k === "call" && held.held) {
      const output = format(toGiac(held, opts.settings), { hint: "plain", digits: opts.settings.digits, angle: opts.settings.angle, listify: true });
      return { ok: true, input, output, outputText: print(held) };
    }
    typed = held;
  }
  const fin = await financeCalls(input, typed, giac, opts.settings);
  if (fin && "ok" in fin) return fin;
  if (fin) typed = fin;
  const looked = await storedVariables(typed, giac);
  if (typeof looked === "string") return { ok: false, input, error: looked };
  const withAns = await complexRootsFirst(looked, inner);
  const dom = await domainCommand(input, withAns, giac, opts.settings, (t) => nested(t, giac, { settings: opts.settings }));
  if (dom) return dom;
  const angles = !opts.approx && opts.settings.mode !== "approx" && addsAngles(withAns) ? await inner(`tExpand(${print(withAns)})`) : null;
  if (angles?.ok && !/(sin|cos|tan)\(/.test(angles.outputText)) return { ...(await inner(angles.outputText)), input };
  const shared = !opts.approx && opts.settings.mode !== "approx" ? await sharedAmong(withAns, inner) : null;
  if (shared) return { ok: true, input, output: shared, outputText: print(shared) };
  const exactTrig = await exactTrigValue(input, withAns, giac, opts.settings);
  if (exactTrig) return exactTrig;
  // Arithmetic on decimals is the handheld's 14-digit decimal arithmetic, not Giac's doubles.
  // A store (normCdf(8,∞,0,1)→p, or p:=normCdf(8,∞,0,1)) keeps that value, in range of Giac's doubles.
  const store = withAns.k === "bin" && ((withAns.op === "→" && withAns.b.k === "sym") || (withAns.op === ":=" && withAns.a.k === "sym")) ? withAns : null;
  const stored = store && (store.op === "→" ? store.a : store.b);
  const decimal = opts.settings.mode === "exact" ? null : await decimalArithmetic(stored ?? withAns, giac, opts.settings, opts.settings.mode === "approx" || opts.approx === true);
  if (decimal && !store) return { ok: true, input, output: decimal, outputText: print(decimal) };
  const held = decimal && unrounded(decimal);
  if (store && held && Number.isFinite(numericValue(held)) && (numericValue(held) !== 0 || /^0\.$/.test(print(held)))) {
    const r = await evaluateParsed(input, store.op === "→" ? { ...store, a: held } : { ...store, b: held }, giac, opts);
    return r.ok ? { ...r, output: decimal, outputText: print(decimal!) } : r;
  }
  const solveWith = conditionsAsDomain(withAns);
  const wave = opts.values ? null : await waveSolutions(solveWith, giac, opts.settings, (t) => evaluate(t, giac, { settings: opts.settings }), containsUserCall);
  if (wave) return { ok: true, input, output: wave, outputText: print(wave) };
  let r = (await eachDomain(input, solveWith, giac, opts)) ?? (await evaluateParsed(input, solveWith, giac, opts));
  if (r.ok) {
    // A user's function that calls one (Define p(k)=tvmPmt(k,…), then p(240)) comes back
    // from Giac with the call in it, its arguments now numbers: worked out once more.
    let omitted = false;
    const output = mapAst(r.output, (x) => (x.k === "sym" && x.name === OMITTED ? ((omitted = true), sym("")) : x));
    if (numericFinance(output)) return { ...(await evaluate(print(output), giac, opts)), input };
    if (omitted) r = { ...r, output, outputText: print(output) };
  }
  if (r.ok && core(withAns).k === "call" && (core(withAns) as { f: string }).f === "solve") {
    const collected = await collectLogs(r.output, giac, opts.settings);
    if (collected !== r.output) r = { ...r, output: collected, outputText: print(collected) };
    const families = periodicFamilies(core(solveWith), r.output);
    if (families !== r.output) r = { ...r, output: families, outputText: print(families) };
    const of = (core(solveWith) as { args: Ast[] }).args[1];
    if (!opts.values && of?.k === "sym" && /\bn\d/.test(r.outputText)) {
      const within = await familiesWithin(r.output, solveWith.k === "bin" && solveWith.op === "|" ? solveWith.b : null, of.name, giac, opts.settings);
      if (within !== r.output) r = { ...r, output: within, outputText: print(within) };
    }
  }
  // u4(x) of a Graphs page's recursive sequence has no answer; one with no such sequence stays as typed.
  if (r.ok) {
    let term = "";
    mapAst(r.output, (x) => (x.k === "call" && /^u\d+$/.test(x.f) && (term = x.f), x));
    if (term && (await giac(`type(${term})`)).trim() === "func") return { ok: false, input, error: `Error: ${SEQ_MISUSED}` };
  }
  if (r.ok && !r.warning) {
    const w = await inputWarning(withAns, r.output, giac, { ...opts.settings, approx: opts.approx });
    if (w) r = { ...r, warning: w };
  }
  if (r.ok && !r.definition && !r.definitions?.length && worksCells(withAns, r.output)) {
    const output = await cellsWorked(r.output, inner);
    if (output !== r.output) r = { ...r, output, outputText: print(output) };
  }
  if (withAns === typed || !r.ok) return r;
  // A variable renamed out of the way keeps its own name in the answer.
  const output = mapAst(r.output, (a) => (a.k === "sym" && a.name.endsWith(FORMAL) ? sym(a.name.slice(0, -FORMAL.length)) : a));
  return { ...r, output, outputText: print(output) };
}

/**
 * solve(x=(y−1)^2 and y≥1,y): one equation and conditions on the variable
 * alone are the equation solved under those conditions, as with |y≥1
 * (Giac answers the system with false).
 */
function conditionsAsDomain(a: Ast): Ast {
  if (!(a.k === "call" && a.f === "solve" && a.args.length === 2 && a.args[1]!.k === "sym")) return a;
  const v = a.args[1].name;
  const parts = conjuncts(a.args[0]!);
  if (parts.length < 2) return a;
  const eqs = parts.filter((p) => p.k === "bin" && p.op === "=");
  const rest = parts.filter((p) => !(p.k === "bin" && p.op === "="));
  const onV = (p: Ast) => p.k === "bin" && ["<", ">", "≤", "≥", "≠"].includes(p.op) && freeNames(p).every((n) => n === v);
  if (eqs.length !== 1 || !rest.length || !rest.every(onV)) return a;
  const cond = rest.reduce((acc, p): Ast => ({ k: "bin", op: "and", a: acc, b: p }));
  return { k: "bin", op: "|", a: { ...a, args: [eqs[0]!, a.args[1]] }, b: cond };
}

const DOMAIN_SPLIT = new Set(["solve", "cSolve", "zeros", "cZeros"]);

/**
 * solve(…)|x<0 or x>3: Giac takes no "or" assumption, so each side of the
 * "or" is solved on its own and the answers joined (repeats dropped, in
 * ascending order where they're numbers).
 */
async function eachDomain(
  input: Ast,
  withAns: Ast,
  giac: Giac,
  opts: { settings: Settings; ans?: Ast; approx?: boolean },
): Promise<EvalResult | null> {
  if (!(withAns.k === "bin" && withAns.op === "|" && withAns.a.k === "call" && DOMAIN_SPLIT.has(withAns.a.f))) return null;
  const branches: Ast[] = [];
  const split = (c: Ast): void => {
    if (c.k === "bin" && c.op === "or") {
      split(c.a);
      split(c.b);
    } else branches.push(c);
  };
  split(withAns.b);
  if (branches.length < 2) return null;
  const list = withAns.a.f === "zeros" || withAns.a.f === "cZeros";
  // A decimal in either side makes the whole answer decimal, as the entry would be.
  const decimal = /\d\.|\.\d/.test(print(withAns.b));
  const each = decimal ? { ...opts, approx: true } : opts;
  const found: Ast[] = [];
  for (const b of branches) {
    const r = await evaluateParsed(input, { ...withAns, b }, giac, each);
    if (!r.ok) return r;
    const leaves: Ast[] = [];
    const walk = (x: Ast): void => {
      if (x.k === "bin" && x.op === "or") {
        walk(x.a);
        walk(x.b);
      } else if (x.k === "list") leaves.push(...x.items);
      else if (!(x.k === "sym" && x.name === "false")) leaves.push(x);
    };
    walk(r.output);
    for (const l of leaves) if (!found.some((f) => print(f) === print(l))) found.push(l);
  }
  const key = (x: Ast) => numericValue(x.k === "bin" && x.op === "=" ? x.b : x);
  // Some branches come back exact even so (x=−1 beside x=1.).
  if (decimal)
    for (const [i, x] of found.entries()) {
      const v = key(x);
      if (!Number.isFinite(v)) continue;
      const n = shownDecimal(v, opts.settings.digits);
      found[i] = x.k === "bin" && x.op === "=" ? { ...x, b: n } : n;
    }
  if (found.every((x) => Number.isFinite(key(x)))) found.sort((p, q) => key(p) - key(q));
  const output: Ast = list
    ? { k: "list", items: found }
    : found.length
      ? found.reduce((acc, x) => ({ k: "bin", op: "or", a: acc, b: x }))
      : sym("false");
  return { ok: true, input, output, outputText: print(output) };
}

/**
 * solve(x²=9 or x²=36,x): Giac multiplies the two equations together side by
 * side (x⁴=324), so each is solved on its own and the answers joined as the
 * handheld joins them (checked on a real CX II CAS).
 */
async function eachEquation(
  input: Ast,
  withAns: Ast,
  giac: Giac,
  opts: { settings: Settings; ans?: Ast; approx?: boolean },
): Promise<EvalResult | null> {
  const given = withAns.k === "bin" && withAns.op === "|" ? withAns : null;
  const call = given ? given.a : withAns;
  if (call.k !== "call" || (call.f !== "solve" && call.f !== "cSolve") || call.args.length < 2) return null;
  // solve(x=1 nor x=2,x) is x≠1 and x≠2 as it stands, where Giac has the ranges between.
  const [joined, of] = call.args as [Ast, Ast];
  if (!given && of.k === "sym" && isCondition(joined) && !isRelation(joined)) {
    const run = (t: string) => nested(t, giac, { settings: opts.settings, approx: opts.approx });
    const r = await conditionEntry(joined, run, () => run(print(joined)));
    const solved = (x: Ast): boolean => (isRelation(x) ? x.a.k === "sym" && x.a.name === of.name && number(x.b) !== null : x.k === "bin" && solved(x.a) && solved(x.b));
    if (r?.ok && has(r.output, (x) => x.k === "bin" && x.op === "≠") && solved(r.output)) return { ...r, input };
  }
  const each = alternatives(call.args[0]!);
  if (!each) return null;
  // A decimal in one of them makes the whole answer decimal.
  const approx = opts.approx || each.some((x) => /\d\.|\.\d/.test(print(x)));
  const found: Ast[] = [];
  for (const x of each) {
    const one: Ast = { ...call, args: [x, ...call.args.slice(1)] };
    const r = isTruth(x) ? null : await nested(print(given ? { ...given, a: one } : one), giac, { settings: opts.settings, approx });
    if (r && !r.ok) return r;
    found.push(r ? r.output : x);
  }
  const all = found.length ? found.reduce((p, q): Ast => ({ k: "bin", op: "or", a: p, b: q })) : sym("false");
  const output = simplified(all) ?? all;
  return { ok: true, input, output, outputText: print(output) };
}

/** evaluate() from the parsed input on (withAns: Ans already put in). */
async function evaluateParsed(
  input: Ast,
  withAns: Ast,
  giac: Giac,
  opts: { settings: Settings; ans?: Ast; approx?: boolean; values?: boolean },
): Promise<EvalResult> {
  const run = (t: string) => evaluate(t, giac, { settings: opts.settings, approx: opts.approx });
  withAns = await unvalued(withAns, run);
  const given = (await conditionEntry(withAns, run, () => evaluateCore(input, withAns, giac, opts))) ?? (await openPieces(withAns, run)) ?? (SOLVERS.has(top0Name(withAns) ?? "") ? null : await chainedValues(withAns, new Set(variablesIn(withAns)), run));
  if (given) return given.ok ? { ...given, input } : given;
  const either = await eachEquation(input, withAns, giac, opts);
  if (either) return either;
  if (opts.settings.mode !== "approx" && !opts.approx && opts.settings.complex === "real") {
    const d = await derivativeEntry(
      withAns,
      opts.settings.angle === "rad",
      (t, approx) => nested(t, giac, { settings: opts.settings, approx }),
      async (command, a) => {
        const raw = await giac(command(toGiac(a, opts.settings)));
        return /error|undef/i.test(raw) ? null : format(raw, { hint: "plain", digits: opts.settings.digits, listify: true });
      },
    );
    if (d) return { ...d, input };
  }
  if (await emptyDomain(withAns, giac, opts.settings)) return { ok: false, input, error: "Error: Invalid constraint" };
  // solve, zeros, polyRoots, nSolve and fMin/fMax are real commands: they
  // run in Giac's real mode whatever the Complex Format, as on the handheld
  // (and Giac's complex mode aborted on solve(|x−2|+3=−3,x)).
  const top = withAns.k === "bin" && withAns.op === "|" ? withAns.a : withAns;
  const real = opts.settings.complex !== "real" && top.k === "call" && REAL_COMMANDS.has(top.f);
  if (real) {
    await giac("complex_mode:=0");
    try {
      return await evaluateParsed(input, withAns, giac, { ...opts, settings: { ...opts.settings, complex: "real" } });
    } finally {
      await giac("complex_mode:=1");
    }
  }
  // factor works over the reals in every Complex Format: factor(x²+1) stays x²+1 in
  // Rectangular and Polar, and only cFactor brings in i. Giac's factor splits over ℂ
  // under complex_mode 1, so it runs under 0. The settings stay complex, so an answer
  // with i in it (a polynomial with complex coefficients) is still printed.
  if (opts.settings.complex !== "real" && top.k === "call" && top.f === "factor") {
    await giac("complex_mode:=0");
    try {
      return await evaluateCore(input, withAns, giac, opts);
    } finally {
      await giac("complex_mode:=1");
    }
  }
  // An inequality over a polynomial Giac's exact solver aborts on goes straight to the sign method.
  const risky = await riskyInequality(withAns, giac, opts.settings);
  let r = risky ? null : await evaluateCore(input, withAns, giac, opts);
  // x<2 stays x<2 (Giac turns it round to 2>x).
  if (r?.ok && r.output.k === "bin") {
    const output = oriented(withAns, r.output);
    if (output !== r.output) r = { ...r, output, outputText: print(output) };
  }
  // A system Giac gives up on (y=ℯ^x and y=2x+5): eliminate one variable and solve the other.
  if (r && ((r.ok && r.outputText === "false") || !r.ok)) {
    const alt = await systemBySubstitution(withAns, giac, opts);
    if (alt) r = { ...alt, input };
  }
  // A system no exact method can do (n^x=x^n and …): solved numerically, as the handheld falls back to.
  if (r && !r.ok && withAns.k === "call" && withAns.f === "solve" && withAns.args[0]?.k === "bin" && withAns.args[0].op === "and" && withAns.args[1]?.k === "list") {
    const n = await nSolveForms({ ...withAns, f: "nSolve" }, giac, opts.settings);
    if (n?.ok && n.output.k !== "str") r = { ...n, input };
  }
  // An inequality Giac can't solve (a cubic without nice roots, a removable hole) is solved by
  // signs, and so is one where Giac's answer disagrees with the inequality when sampled.
  const isInequality = (() => {
    const call = withAns.k === "bin" && withAns.op === "|" ? withAns.a : withAns;
    if (!(call.k === "call" && call.f === "solve" && call.args[0])) return false;
    // The conditions of a piecewise under an ∫ don't make its equation one (and Giac is lost checking it).
    const eq = call.args[0].k === "bin" && call.args[0].op === "=";
    let [found, under] = [false, false];
    mapAst(call.args[0], (y) => {
      if (y.k === "bin" && y.op in INEQ) found = true;
      if (eq && y.k === "call" && (y.f === "∫" || y.f === "integral")) under = true;
      return y;
    });
    return found && !under;
  })();
  if (isInequality && r?.ok) {
    const call = withAns.k === "bin" && withAns.op === "|" ? withAns.a : withAns;
    const compound = call.k === "call" && call.args[0]?.k === "bin" && call.args[0].op === "and";
    // Compound inequalities, and a flat true or false, are worked by signs from the roots:
    // sampling can step over a narrow interval (x³+4x≥2 and x³+4x<4 is 0.47…≤x<0.79…).
    // So is one with a | domain: Giac's own answer can run past it (x>−0.567 for −6≤x≤3).
    const domain = withAns.k === "bin" && withAns.op === "|";
    if (compound || domain || r.outputText === "true" || r.outputText === "false") {
      const alt = await inequalityBySigns(withAns, giac, opts.settings);
      if (alt) return { ok: true, input, output: alt, outputText: print(alt) };
    } else if (!(await inequalityAgrees(withAns, r.output, giac, opts.settings))) r = null;
    else {
      const output = await boundaryEnds(withAns, r.output, giac, opts.settings);
      if (output !== r.output) r = { ...r, output, outputText: print(output) };
    }
  }
  if (!r || !r.ok || /rootof/.test(r.outputText)) {
    const alt = await inequalityBySigns(withAns, giac, opts.settings);
    if (alt) return { ok: true, input, output: alt, outputText: print(alt) };
  }
  return r ?? { ok: false, input, error: "Error: Invalid input" };
}

/**
 * f(x)=… with its right side worked out (defineGiac), as Giac's command, the
 * same function in every angle unit (inEveryAngle); null for one that can't
 * be worked out before it's called.
 */
export async function workedDefinition(a: Ast, giac: Giac, settings: Settings): Promise<string | null> {
  // Not a body that takes a whole list: mean(l) worked out for a symbol l is l itself.
  // Nor one with an = or ≠ test (when(n=0,…)): Giac decides x_p_=0 as false for a
  // placeholder, so the test has to wait for the argument. The same goes for a body
  // that calls a function with such a test, or a recursive one.
  const parts = WHOLE_LIST_IN.test(print(a)) || WHOLE.test(print(a)) || hasEqualityTest(a) || (await callsUnheldTest(a, giac)) ? null : defineParts(a, { ...settings });
  if (!parts) return null;
  const [lhs, rhs] = definedPair(a)!;
  const work = async (body: string) => {
    // Giac takes x_p_=2 on its own as storing 2, in every later definition's parameter too.
    if (/^\(*\w+\)*=(?!=)/.test(body)) return null;
    // Only a trailing decimal echo (=2.0) goes: the = of a ≥ in piecewise(x≥0,0.5*x,0) stays.
    const worked = (await giac(body)).trim().replace(/(?<![<>!=])=\s*[-+]?\d*\.\d*(?:e[-+]?\d+)?\s*$/i, "");
    return /error|undef|^"/i.test(worked) ? null : worked;
  };
  const text = (body: Ast) => defineParts({ k: "define", lhs, rhs: body }, { ...settings })!.body;
  const worked = await inEveryAngle(rhs, giac, settings, (t, s) => evaluate(t, giac, { settings: { ...settings, ...s }, nested: true }), text, work);
  // Parameters stay held (x_p_); other names go back to theirs.
  return worked && `${parts.head}:=${worked.replace(/\b([A-Za-z]\w*_q_)\b/g, (m) => parts.names[m] ?? m)}`;
}

async function evaluateCore(
  input: Ast,
  withAns: Ast,
  giac: Giac,
  opts: { settings: Settings; ans?: Ast; approx?: boolean; seen?: Set<string>; values?: boolean },
): Promise<EvalResult> {
  await giac(EPSILON);
  if (!opts.approx && opts.settings.mode !== "approx") {
    const lg = numericLog(withAns);
    if (lg) return { ok: true, input, output: lg, outputText: print(lg) };
  }
  withAns = await listCalls(withAns, giac);
  // x≠2, not x=2, when(x≠2,…): relations Giac would decide too early (eval-relation.ts).
  const rel = await relationEntry(withAns, (t) => evaluate(t, giac, { settings: opts.settings, approx: opts.approx }));
  if (rel) return rel.ok ? { ...rel, input } : rel;
  const median = await piecewiseBoundSolve(withAns, giac, opts.settings);
  if (median) return { ...median, input };
  // solve(h(x)=x,x)|k=2: the equation is worked out with k=2 first (h's body included), then solved.
  const pushed = await substituteFirst(withAns, giac, opts);
  if (pushed) return evaluateParsed(input, pushed, giac, opts);
  const loose = await parameterBounds(withAns, giac, opts);
  if (loose) return loose.ok ? { ...loose, input } : loose;
  const direct = await polyRootsNumeric(withAns, giac, opts.settings);
  if (direct) return { ...direct, input };
  const divergent = await divergentIntegral(withAns, giac, opts.settings);
  if (divergent) return { ...divergent, input };
  const risky = await riskyIntegral(withAns, giac, opts.settings);
  if (risky) return { ...risky, input };
  const integrand = withAns.k === "bin" && withAns.op === "|" && withAns.a.k === "call" && (withAns.a.f === "∫" || withAns.a.f === "integral") ? withAns.a.args[0] : undefined;
  const first = integrand && boundsFirst(withAns, (await giac(toGiac(integrand, opts.settings))).includes("piecewise"));
  if (first) return evaluateParsed(input, first, giac, opts);
  const pieces = await piecewiseIntegral(withAns, giac, opts.settings);
  if (pieces) return { ...pieces, input };
  const inert = await nonElementaryIntegral(withAns, giac, opts.settings);
  if (inert) return { ...inert, input };
  const within = await inertInside(withAns, giac, opts);
  if (within) return { ...within, input };
  const kink = await breakDerivative(withAns, giac, opts.settings);
  if (kink) return { ...kink, input };
  const ftc = await leibniz(withAns, giac, opts.settings);
  if (ftc) return evaluateParsed(input, ftc, giac, opts);
  const safe = await numericRoots(withAns, giac, opts.settings);
  if (safe !== withAns) return evaluateParsed(input, safe, giac, opts);
  const split = await perAnswer(withAns, giac, opts);
  if (split) return split.ok ? { ...split, input } : split;
  if (withAns.k === "call" && (withAns.f === "euler" || withAns.f === "rk23")) return eulerMethod(input, withAns, giac, opts.settings);
  if (withAns.k === "call" && withAns.f === "nSolve") {
    const n = await nSolveForms(withAns, giac, opts.settings);
    if (n) return { ...n, input };
  }
  // nSolve(…)→r stores the answer shown (one number), not Giac's list of roots.
  if (withAns.k === "bin" && withAns.op === "→" && withAns.b.k === "sym" && withAns.a.k === "call" && SHOWN_STORE.has(withAns.a.f)) {
    const r = await evaluate(print(withAns.a), giac, opts);
    if (!r.ok) return { ...r, input };
    const name = RENAME_IN[withAns.b.name] ?? withAns.b.name;
    const value = r.output.k === "str" ? `"${r.output.v}"` : translate(r.output, opts.settings).giac;
    const definition = `${name}:=${value}`;
    await giac(definition);
    return { ok: true, input, output: r.output, outputText: r.outputText, definition };
  }
  // cSolve of |z−a|=|z−b|, z·conj(z)=4 …: Giac returns one point of a line or circle, which reads
  // as the whole answer. With abs, conj, real, imag or angle of the unknown it says so instead.
  if (nonAnalytic(withAns)) return { ok: false, input, error: "Error: Not available here yet" };
  if (overDetermined(withAns)) return { ok: false, input, error: "Error: Argument error" };
  let extremum: Ast | null;
  const asked = core(withAns);
  try {
    extremum = await globalExtremum(withAns, giac, opts.settings);
    // What's below only looks for places where f′=0, peaks and troughs of a wave alike.
    const [f, x] = asked.k === "call" && ["fMin", "fMax"].includes(asked.f) ? asked.args : [];
    if (!extremum && f && x?.k === "sym" && waves(f, x.name)) throw new NoExtremum((asked as { f: string }).f, x.name);
  } catch (e) {
    if (e instanceof NoExtremum) return { ok: false, input, error: e.message };
    throw e;
  }
  if (extremum) return { ok: true, input, output: extremum, outputText: print(extremum) };
  if (input.k === "call" && input.f === "completeSquare") {
    // With a decimal in it the handheld completes an equation's square, and gives an expression back.
    const [e, ...of] = input.args;
    if (e && of.length && of.every((v) => v.k === "sym") && !(e.k === "bin" && e.op === "=") && decimal(e)) {
      const r = await evaluate(`approx(expand(${print(e)}))`, giac, { settings: opts.settings });
      if (r.ok) return { ...r, input };
    }
    const sq = await completeSquares(input, giac, opts.settings);
    if (sq) return { ok: true, input, output: sq, outputText: print(sq) };
  }
  if (input.k === "call" && (input.f === "tangentLine" || input.f === "normalLine")) {
    const steep = await steepLine(input, giac, opts.settings);
    if (steep) return { ok: true, input, output: steep, outputText: print(steep) };
  }
  // Purges for assumptions a "|" makes, run however the entry ends.
  let cleanup: string[] = [];
  try {
    const containers = await containerVars(withAns, giac);
    const misuse = functionNameMisuse(withAns, containers.functions);
    if (misuse) return { ok: false, input, error: misuse };
    if (opts.settings.mode !== "approx" && !opts.approx) withAns = wholePowers(withAns);
    const tr = translate(withAns, { ...opts.settings, ...containers });
    cleanup = tr.cleanup ?? [];
    const approx = opts.approx || opts.settings.mode === "approx";
    let cmd = approx && tr.hint !== "define" && tr.hint !== "store" ? `evalf(${tr.giac})` : tr.giac;
    // A recursive function's helper, stored (and replayed) before the function itself.
    let helper: string | undefined;
    const recursive = tr.hint === "define" ? recursiveDefinition(withAns, opts.settings) : null;
    if (recursive) {
      helper = recursive.helper;
      await giac(helper);
      cmd = recursive.main;
    }
    const integral = tr.hint === "define" && !recursive ? await definedIntegral(withAns, giac, opts.settings) : null;
    if (integral) cmd = integral;
    // A definition's right side is worked out first, its names held as placeholders, then stored.
    if (tr.hint === "define" && !recursive && !integral) {
      const worked = await workedDefinition(withAns, giac, opts.settings);
      if (worked) cmd = worked;
    }
    let raw = await giac(cmd);
    if (tr.readBack && !/error/i.test(raw)) raw = await giac(tr.readBack);
    await giac(EPSILON);
    if (tr.fallback && /undef/.test(raw)) raw = await giac(tr.fallback);
    if (/\bexpand\(/.test(cmd)) raw = await negatedPowers(raw, giac);
    // A simplifying wrapper (regroup, normal) has to keep the value: Giac's normal
    // has flipped the sign of complex constants with nested radicals.
    if (tr.unwrapped && !/error/i.test(raw)) {
      const plain = await giac(approx ? `evalf(${tr.unwrapped})` : tr.unwrapped);
      if (!/error/i.test(plain) && !(await same(giac, raw, plain))) raw = plain;
    }
    // Roots Giac can only write as rootof(…) (a cubic without nice roots): decimals, as the handheld gives.
    if (/rootof/.test(raw)) raw = await giac(`evalf(${cmd})`);
    let hint = tr.hint;
    // deSolve where Giac's answer fails a separable equation: none, a constant
    // that can't take every value, or an integer constant left by the condition.
    // And y′=p(x)·yⁿ with n>2, which the handheld separates although Giac can solve it.
    const power = hint === "desolve" ? await separable(withAns, giac, opts.settings, approx, true) : null;
    if (power) raw = power;
    else if (hint === "desolve" && (raw.trim() === "[]" || /\bexp\(c_\d+\)|\bn_\d/.test(raw))) {
      raw = (await separable(withAns, giac, opts.settings, approx)) ?? raw;
      // Not separable: every branch meets the condition, and the principal one (n=0) is taken.
      const ns = [...new Set(raw.match(/\bn_\d+\b/g) ?? [])];
      if (ns.length) raw = await giac(`subst(${raw},[${ns.join(",")}],[${ns.map(() => 0).join(",")}])`);
    }
    // nSolve(eq,x,lo,hi): when Giac's bisection finds nothing (a root by the
    // edge of the function's domain), the range is sampled and refined.
    if (hint === "nsolve" && !/\d/.test(raw)) raw = (await nSolveRange(withAns, giac, opts.settings)) ?? raw;
    // Giac's numeric solver can stop at the edge of the domain (x=−3 for −4√(x+3)−1=2):
    // a root that doesn't satisfy the equation is dropped.
    if (hint === "nsolve") raw = await realRootsOnly(withAns, raw, giac, opts.settings);
    // Decimal roots from Giac's numeric polynomial solver can be inaccurate or
    // not roots at all: each is polished by Newton's method from where it is
    // and kept only if it satisfies the equation.
    if (hint === "solve" && tr.vars?.length === 1 && /\d\.\d/.test(raw)) raw = await polishRoots(withAns, raw, giac, opts.settings);
    // A root over a sum of fractions is put over one denominator, as the handheld does:
    // solve(x/m+n=x/n+m,x) is x=−m·n, where Giac leaves (m−n)/(1/m−1/n).
    if (hint === "solve" && tr.vars?.length === 1 && !/\d\.\d/.test(raw)) raw = await flatRoots(raw, giac);
    // ln(0), log(0) and tanh⁻¹(±1) are undef on the handheld, not ±∞.
    if (withAns.k === "call" && ["ln", "log", "tanh⁻¹"].includes(withAns.f) && /^[-+]?infinity$/.test(raw.trim()) && !/∞/.test(print(withAns))) raw = "undef";
    // A relation with nothing left to vary is true or false: x=2|x=2 is true.
    if (hint === "bool") raw = await decide(raw, giac, cmd);
    // Substituted values simplified when that's shorter: √3³−2√3+7 is √3+7, (a+1)² stays.
    if (tr.substituted && !/error/i.test(raw) && !heavy(cmd + raw)) {
      const n = await giac(`normal(${cmd})`);
      const bare = (t: string) => t.replace(/=[^=]*\d\.\d*[^=]*$/, "").length;
      if (!/error/i.test(n) && bare(n) < bare(raw) && (await same(giac, raw, n))) raw = n;
    }
    // An exact constant is simplified and rationalised, as the handheld always does: 1/√2 is √2/2.
    // Logs of numbers are collected: ln(2)+ln(3) is ln(6).
    if (hint === "plain" && !tr.decimal && !tr.keepForm && isExactConstant(raw) && !heavy(raw)) {
      const bareRaw = raw.replace(/=[^=]*\d\.\d*[^=]*$/, "");
      const logs = (bareRaw.match(/\bln\(/g) ?? []).length > 1 ? `lncollect(${bareRaw})` : bareRaw;
      // A complex constant: each part on its own (normal of the whole has flipped signs).
      const n = /\bi\b/.test(bareRaw)
        ? await giac(`normal(re(${bareRaw}))+normal(im(${bareRaw}))*i`)
        : await giac(`normal(regroup(${logs}))`);
      const bare = (t: string) => t.replace(/=[^=]*\d\.\d*[^=]*$/, "").length;
      // A power of a sum with a root in it is always multiplied out: (√(5)−1)^2 is 6−2·√(5).
      const opened = rootPower(withAns) && !/\)\^\d/.test(n);
      if (!/error|undef/i.test(n) && (opened || bare(n) <= bare(raw)) && (await same(giac, raw, n))) raw = n;
    }
    // A principal root of a negative number in Rectangular: Giac leaves x^(1/3)|x=−8 as
    // (1/2+√3/2·i)·8^(1/3); simplify gives 1+√3·i, as the handheld shows it (then a+b·i, part by part).
    if (hint === "plain" && !tr.decimal && opts.settings.complex !== "real" && /\bi\b/.test(raw) && isExactConstant(raw) && heavy(raw) && raw.length < 200) {
      const bare = (t: string) => t.replace(/=[^=]*\d\.\d*[^=]*$/, "");
      const bareRaw = bare(raw);
      const z = bare(await giac(`simplify(${bareRaw})`));
      const n = /error|undef/i.test(z) || heavy(z) ? z : bare(await giac(`normal(re(${z}))+normal(im(${z}))*i`));
      if (!/error|undef/i.test(n) && n.length < bareRaw.length && (await same(giac, bareRaw, n))) raw = n;
    }
    const top0 = core(withAns);
    // Π((k+1)/k,k,1,∞) is the limit of the product to n, where Giac's own has ∞ in place of n.
    if (hint === "plain" && top0.k === "call" && (top0.f === "Π" || top0.f === "prodSeq") && top0.args.length === 4 && top0.args[3]!.k === "sym" && top0.args[3]!.name === "∞" && /undef|infinity\)?!/.test(raw)) {
      const [f, k, from] = top0.args.map((x) => toGiac(x, opts.settings));
      const lim = (await giac(`limit(product(${f},${k},${from},Nmax_),Nmax_,inf)`)).trim();
      if (!/error|bounded_function/i.test(lim)) raw = /^\(?[-+]?infinity\)?!$/.test(lim) ? "+infinity" : lim;
    }
    // Σ(1/k,k,1,n) and d(k!,k) have an answer only in functions the handheld hasn't got (Giac's Psi and Zeta), and stay as typed.
    if (hint === "plain" && has(withAns, (x) => x.k === "call" && UNSUMMED.has(x.f)) && (/\b(Psi|Zeta|euler_gamma)\b|\b(sum|product)\(/.test(raw) || (top0.k === "call" && top0.f === "Π" && /\bi\b/.test(raw) && !tr.complex)))
      return { ok: true, input, output: withAns, outputText: print(withAns) };
    // abs() of typed arithmetic is collected inside, as the handheld does: |x−2x| is |x|,
    // and each element of a vector's (|10t+10t−100| is |20t−100|).
    if (hint === "plain" && top0.k === "call" && top0.f === "abs" && /\babs\(/.test(raw) && !/error/i.test(raw) && !heavy(raw)) {
      const n = await giac(`regroup(${raw.replace(/=[^=]*\d\.\d*[^=]*$/, "")})`);
      if (!/error|undef/i.test(n) && n.length <= raw.length && (await same(giac, raw, n))) raw = n;
    }
    // A user's function of an expression is multiplied out when that's shorter: f(a+1) is a³−3a²+5.
    // (Not a root of decimals: normal() makes √(4.·x) an exact 2·√(x).)
    if (hint === "plain" && core(withAns).k === "call" && !BUILTINS.has((core(withAns) as { f: string }).f) && !tr.keepForm && !/error/i.test(raw) && !heavy(raw) && !(top0.k === "call" && top0.f === "√" && tr.decimal)) {
      const n = await giac(`normal(${raw.replace(/=[^=]*\d\.\d*[^=]*$/, "")})`);
      // Never an exact answer for decimals: Giac's normal of a complex nested radical (√(1+3i)) is decimal.
      const decimals = (t: string) => /\d\.\d/.test(t.replace(/=[^=]*\d\.\d*[^=]*$/, ""));
      if (!/error/i.test(n) && n.length < raw.length && !(decimals(n) && !decimals(raw)) && (await same(giac, raw, n))) raw = n;
    }
    // A derivative with a variable power is simplified and factored: (ln(x)+1)·x^x.
    if (hint === "plain" && top0.k === "call" && top0.f === "d" && /\^\([^()]*[a-z]/.test(raw)) {
      const n = await giac(`factor(simplify(${raw}))`);
      if (!/error/i.test(n) && n.length < raw.length && (await same(giac, raw, n))) raw = n;
    }
    // A derivative that is one fraction is collected over the original factors, as the handheld
    // writes the quotient rule's answer: d((5x+1)/(5x−1),x) is −10/(5x−1)², not
    // (5(5x−1)−5(5x+1))/(5x−1)². Giac's factor() keeps the denominator's factors
    // (normal() would multiply them out); a sum of terms is left alone, and so is a root of a
    // fraction, d(√(x/(x+1)),x), which factor() takes apart with an abs() the handheld doesn't write.
    if (hint === "plain" && top0.k === "call" && top0.f === "d" && !has(top0.args[0]!, (x) => x.k === "call" && x.f === "√" && x.args[0]?.k === "bin" && x.args[0].op === "/") && !topLevelSum(raw) && /\/\(/.test(raw) && !heavy(raw)) {
      const n = await giac(`factor(${raw})`);
      if (!/error/i.test(n) && n.length < raw.length && (await same(giac, raw, n))) raw = n;
    }
    // A derivative with a common exponential factor beside trig is factored: (2·cos(x)−sin(x))·ℯ^(2x).
    if (hint === "plain" && core(withAns).k === "call" && (core(withAns) as { f: string }).f === "d" && /exp\(/.test(raw)) {
      const n = await giac(`factor(${raw})`);
      // Only with a function beside the exponential: x²·ℯ^x+2x·ℯ^x stays as it is.
      const cofactor = n.replace(/\*?exp\([^()]*(\([^()]*\))*[^()]*\)\*?/, "");
      if (!/error/i.test(n) && /\b(sin|cos|tan|ln)\(/.test(cofactor) && /exp\(/.test(n) && n.length <= raw.length && (await same(giac, raw, n))) raw = n;
    }
    // Trig with arguments a period apart collapses: f(t+12)−f(t) is 360, not a page of cosines.
    // (Not on an unevaluated integral, sum or limit: simplify(integrate(|…|)) doesn't come back.)
    const unevaluated = /\b(integrate|sum|limit|product|diff)\(/.test(raw);
    if (hint === "plain" && !tr.keepForm && !unevaluated && /\b(sin|cos|tan)\(/.test(raw) && raw.length > 60 && !heavy(raw)) {
      const n = await giac(`simplify(${raw.replace(/=[^=]*\d\.\d*[^=]*$/, "")})`);
      if (!/error/i.test(n) && n.length < raw.length * 0.7 && (await same(giac, raw, n))) raw = n;
    }
    // sin(t)²+cos(t)² is 1, as the handheld simplifies it.
    if (hint === "plain" && !tr.keepForm && !unevaluated && /\bsin\(([^()]*)\)\^2/.test(raw) && /\bcos\(([^()]*)\)\^2/.test(raw) && !heavy(raw)) {
      const n = await giac(`simplify(${raw.replace(/=[^=]*\d\.\d*[^=]*$/, "")})`);
      if (!/error/i.test(n) && n.length < raw.length && (await same(giac, raw, n))) raw = n;
    }
    // angle() is in (−π, π]: a negative real computed as −64+0·i is π, not −π.
    if (top0Name(withAns) === "angle") {
      const v = Number((await giac(`evalf(${raw.replace(/=[^=]*\d\.\d*[^=]*$/, "")})`)).trim());
      if (Math.abs(v + Math.PI) < 1e-10) raw = /\d\./.test(raw.replace(/=.*$/, "")) ? "3.14159265359" : "pi";
    }
    // A definite integral Giac answers with erf, Si, Ci or Ei: the handheld gives a decimal.
    if (/\b(erf|Si|Ci|Ei)\(/.test(raw)) {
      const approxRaw = await giac(`evalf(${raw})`);
      if (!/[a-z]/i.test(approxRaw.replace(/\be\b|E/g, ""))) raw = approxRaw;
    }
    if (tr.alt && tr.alt.when.test(raw)) [raw, hint] = [await giac(tr.alt.giac), tr.alt.hint];
    // piecewise(x²,x<0,2·x)|x=−2: the piece that holds there.
    if (/\bpiecewise\(/.test(raw) && /\b(true|false)\b/.test(raw)) {
      const value = await giac(decided(raw.replace(/=[-+]?\d+\.\d*(e[-+]?\d+)?$/i, "")));
      if (!/error/i.test(value)) raw = value;
    }
    // A cubic solved in a function's definition leaves Giac's factor() without square roots: x²−11 would stay.
    if (top0Name(withAns) === "factor" && withAns.k === "call" && withAns.args.length === 2 && !/sqrt/.test(raw)) {
      await giac("with_sqrt(1)");
      raw = await giac(cmd);
    }
    // Decimals: Giac loses roots and splits repeated ones, x⁴−1. and (x−1.)³ (eval-factors.ts).
    if (withAns.k === "call" && withAns.f === "factor" && (hint === "factors" ? withAns.args.length === 1 : withAns.args.length === 2 && withAns.args[1]!.k === "sym") && /\d\./.test(raw) && !/\bi\b/.test(raw)) {
      const [of, by] = withAns.args.map((x) => toGiac(mapAst(x, powerOfE), opts.settings));
      const split = await decimalFactors(of!, raw, giac, by, approx || opts.settings.mode === "approx");
      if (split) [raw, hint] = [split, "factors"];
    }
    // The handheld has no LambertW: it answers those numerically.
    if (/LambertW/.test(raw)) raw = await giac(`evalf(${raw})`);
    // General solutions come back as −1/4·(−4·n1·π−π); the handheld writes n1·π+π/4.
    if (tr.hint === "solve" && /\bn_\d/.test(raw)) raw = await giac(`expand(${cmd})`);
    if (tr.rect && /\bi\b/.test(raw)) {
      const call = core(withAns);
      const eq = call.k === "call" ? call.args[0] : undefined;
      const v = tr.vars?.length === 1 ? tr.vars[0] : undefined;
      const p = eq && (eq.k === "bin" && eq.op === "=" ? `(${toGiac(eq.a, opts.settings)})-(${toGiac(eq.b, opts.settings)})` : toGiac(eq, opts.settings));
      raw = await rectangular(cmd, giac, raw, p && v ? { p, v } : undefined);
    }
    // An integral Giac can't do in closed form: the handheld gives a decimal.
    if (/\bintegrate\(/.test(raw)) {
      const approxRaw = await giac(`evalf(${raw})`);
      if (!/\bintegrate\(/.test(approxRaw)) raw = approxRaw;
    }
    // The problem's running constant counts live in Giac, so Clear a–z keeps them.
    const counters = /\b[cn]_\d|\bsolve\(/.test(raw + cmd) ? await readCounters(giac) : undefined;
    const before = counters && { ...counters };
    const top = core(withAns);
    // No Taylor polynomial there (a pole, √(x) at 0, a function nobody has defined): the entry stays, with its point, as on the handheld.
    if (hint === "series" && withAns.k === "call" && withAns.args.length >= 3 && !(await isPolynomial(raw, withAns.args[1]!, giac, opts.settings))) {
      const of = await nested(print(withAns.args[0]!), giac, opts);
      const held: Ast = { ...withAns, args: [of.ok ? of.output : withAns.args[0]!, withAns.args[1]!, withAns.args[2]!, withAns.args[3] ?? num("0")] };
      return { ok: true, input, output: held, outputText: print(held) };
    }
    let output = format(raw, {
      realSolutions: top.k === "call" && ["solve", "zeros", "polyRoots"].includes(top.f),
      combine: top.k === "call" && top.f === "tCollect",
      asGiven: top.k === "call" && ["comDenom", "completeSquare"].includes(top.f),
      apart: top.k === "call" && top.f === "expand",
      expanded: top.k === "call" && top.f === "expand" ? top.args[0] : undefined,
      counters,
      hint,
      vars: tr.vars,
      digits: opts.settings.digits,
      listify: tr.listify,
      decimal: opts.settings.mode === "exact" ? false : tr.decimal,
      spread: hint === "plain" || hint === "bool" || hint === "series" || hint === "solve" || hint === "zeros" || hint === "desolve" || hint === "factors" ? approx || opts.settings.mode === "approx" || spreads(withAns) : undefined,
      realOnly: opts.settings.complex === "real" && !tr.complex && !(/\bi\b/.test(raw) && (await callsComplex(withAns, giac))),
      angle: opts.settings.angle,
    });
    // log(10,3)−log(5,3) collects to ln(2)/ln(3), which the handheld writes log(2,3).
    const bases = logBases(withAns);
    if (bases) output = mapAst(output, (x) => logBase(x, bases));
    if (bases && ["d", "derivative", "∫", "integral"].includes(top.k === "call" ? top.f : "")) output = canonical(mapAst(output, (x) => logOver(x, bases)));
    if (counters && before && (counters.c !== before.c || counters.n !== before.n))
      await giac(`cas_cnt_:=[${counters.c},${counters.n}]`);
    const part = top.k === "call" && (top.f === "getNum" || top.f === "getDenom");
    if (hint === "plain" && !tr.complex && letters(output) && ((part && !approx) || (tr.unwrapped && ["bin", "neg"].includes(core(withAns).k)))) output = await keptBrackets(output, part, approx, raw, tr, giac, opts.settings);
    if ((hint === "plain" || hint === "bool") && !approx && sumsIn(withAns, output)) output = await workedSums(output, withAns, tr, giac, opts.settings);
    if (part && !approx && !tr.complex) output = redisplayed(partWritten(output, top.k === "call" && top.f === "getDenom"), opts.settings.digits);
    if (top.k === "call" && top.f === "comDenom") output = minusAbove(output);
    if (hint === "plain" && !approx && isSum(core(withAns))) output = constantSum(output);
    if (top.k === "call" && (top.f === "limit" || top.f === "lim")) {
      const once = powersTogether(output);
      if (print(once) !== print(output)) output = canonical(once);
    }
    // taylor(ℯ^x,x,2,2)|x=3 is a value, no longer a series.
    if (top.k === "call" && ["∫", "integral", "d", "derivative"].includes(top.f) && top.args.length <= 3 && top.args[1]?.k === "sym" && withAns.k === "call" && /piecewise\(/.test(raw + cmd)) {
      const [of, x, order] = top.args as [Ast, Extract<Ast, { k: "sym" }>, Ast?];
      const before = !order || print(order) === "1" ? of : ({ k: "call", f: "d", args: [of, x, { k: "bin", op: "-", a: order, b: num("1") }] } as Ast);
      const run = (t: string) => nested(t, giac, opts);
      output = (top.f === "∫" || top.f === "integral" ? await piecesJoined(output, x.name, run) : await slopesOnly(output, before, x.name, run)) ?? output;
      if (print(output).includes(NO_PIECE) || (print(output) === "undef" && top.f !== "d")) return { ok: true, input, output: withAns, outputText: print(withAns) };
    }
    if (hint === "series" && withAns.k !== "call" && freeNames(output).length === 0) {
      const value = await nested(print(output), giac, opts);
      if (value.ok) output = value.output;
    }
    if (hint === "series" && withAns.k === "call" && !approx && !tr.complex && opts.settings.angle === "rad") output = (await seriesWritten(withAns, output, raw, giac, opts.settings)) ?? output;
    if (top.k === "call" && (top.f === "factor" || top.f === "cFactor") && withAns === top) {
      const v = top.args[1]?.k === "sym" ? top.args[1].name : undefined;
      const read = (t: string) => format(t.replace(/=[^=]*\d\.\d*[^=]*$/, ""), { hint: "plain", digits: opts.settings.digits });
      if (v && top.f === "factor" && !approx && !tr.complex && !/ℯ|\d\./.test(print(output))) output = await splitFurther(output, v, giac, (x) => toGiac(x, opts.settings), read);
      output = factorsWritten(output, v);
    }
    if (top.k === "call" && top.f === "tExpand" && top.args.length === 1 && !approx) output = redisplayed(expandedTrig(output), opts.settings.digits);
    if (top.k === "call" && top.f === "tExpand" && top.args.length === 1 && !approx && withAns === top) output = (await tangentExpanded(top.args[0]!, (t) => nested(t, giac, opts))) ?? output;
    if (top.k === "call" && (top.f === "∫" || top.f === "integral") && top.args.length === 2 && top.args[1]!.k === "sym" && !approx && !tr.complex && opts.settings.angle === "rad" && !/∫/.test(print(output)))
      output = /\d\./.test(print(output)) ? redisplayed(decimalLogs(top.args[0]!, top.args[1]!.name, output), opts.settings.digits) : integralWritten(top.args[0]!, top.args[1]!.name, output);
    if (top.k === "call" && (top.f === "d" || top.f === "derivative") && withAns === top && top.args[1]?.k === "sym" && !approx)
      output = top.args.length === 2 ? rootsOfProduct(output, top.args[1].name) : wavesTogether(output, top.args[1].name);
    if (top.k === "call" && (top.f === "tangentLine" || top.f === "normalLine") && withAns === top && !approx) {
      const at = top.args[1];
      const v = at?.k === "bin" && at.op === "=" ? at.a : at;
      if (v?.k === "sym") output = lineWritten(output, v.name);
    }
    // Real solutions only, each once, none from general solutions that are never real,
    // and a numeric search of a bounded domain when Giac gives up there.
    if ((hint === "solve" || hint === "zeros") && tr.vars?.length !== 0 && top.k === "call" && ["solve", "zeros"].includes(top.f))
      output = await cleanSolutions(output, withAns, giac, opts.settings);
    if (hint === "solve" && tr.vars?.length === 1) output = await rootsPastPoles(output, withAns, giac, opts.settings);
    // A system's solutions outside its | conditions go (b=0, r=3.9E−12 for 0<r<5π/2).
    if (hint === "solve" && (tr.vars?.length ?? 0) > 1 && withAns.k === "bin" && withAns.op === "|") output = await systemInDomain(output, withAns.b, giac, opts.settings);
    // solve(…)|domain: a decimal answer Giac's assumption didn't filter (a
    // LambertW root made decimal afterwards) is checked against the domain.
    if (hint === "solve" && withAns.k === "bin" && withAns.op === "|" && tr.vars?.length === 1) output = await inDomain(output, withAns.b, tr.vars[0]!, giac, opts.settings);
    if (!opts.values && hint === "solve" && tr.vars?.length === 1 && withAns.k === "call" && withAns.f === "solve") output = await isolationConditions(output, withAns, giac, opts.settings);
    // solve(y=x^2+3,x)|x>0: the condition on each solution of the equation alone.
    if (!opts.values && hint === "solve" && tr.vars?.length === 1 && withAns.k === "bin" && withAns.op === "|" && withAns.a.k === "call" && withAns.a.f === "solve" && letters(output)) {
      const all = await evaluate(print(withAns.a), giac, opts);
      const read = async (entry: string, approx: boolean) => {
        const r = await evaluate(entry, giac, { settings: opts.settings, approx });
        return r.ok ? r.output : null;
      };
      if (all.ok) output = (await solutionsWithin(all.output, withAns.b, tr.vars[0]!, read, giac, opts.settings)) ?? output;
    }
    const definition = tr.hint === "define" || tr.hint === "store" || tr.hint === "delvar" ? cmd : undefined;
    // A function's definition as typed, noted before the function itself (eval-source.ts).
    const typed = tr.hint === "define" ? withAnswer(input, opts.ans) : withAns;
    const note = tr.hint === "define" ? sourceNote(typed) : null;
    if (note) await giac(note);
    const extra = [
      ...(note ? [note] : []),
      ...(helper ? [helper] : []),
      ...(await markRow(withAns, output, tr, containers.flagged, giac)),
      ...(await lateBinding(typed, tr.hint, giac, opts)),
    ];
    return { ok: true, input, output, outputText: print(output), definition, ...(extra.length ? { definitions: extra } : {}) };
  } catch (e) {
    if (e instanceof EngineError) return { ok: false, input, error: e.message };
    if (e instanceof UnsupportedError) return { ok: false, input, error: "Error: Not available here yet" };
    return { ok: false, input, error: "Error: Invalid input" };
  } finally {
    for (const c of cleanup) await giac(c).catch(() => "");
  }
}

/**
 * cZeros(x²+2,x)[1]: cZeros in a bigger entry is worked out on its own first, so its roots are in the handheld's order.
 * So are eigVl and eigVc, eigVl(m)→l included.
 */
async function complexRootsFirst(a: Ast, run: (text: string) => Promise<EvalResult>): Promise<Ast> {
  const eigen = (x: Ast) => x.k === "call" && (x.f === "eigVl" || x.f === "eigVc") && x.args.length === 1;
  if (defines(a) || (a.k === "call" && a.f === "cZeros") || eigen(a)) return a;
  const calls: Ast[] = [];
  mapAst(a, (x) => {
    if (eigen(x)) calls.push(x);
    const v = x.k === "call" && x.f === "cZeros" && x.args.length === 2 ? x.args[1]! : null;
    if (v?.k === "sym" && x.k === "call" && [...names(x.args[0]!)].every((n) => n === v.name)) calls.push(x);
    return x;
  });
  const found = new Map<string, Ast>();
  for (const x of calls) {
    const r = await run(print(x));
    if (r.ok && (r.output.k === "list" || (eigen(x) && r.output.k === "mat" && !letters(r.output)))) found.set(print(x), eigen(x) ? unrounded(r.output) : r.output);
  }
  return found.size ? mapAst(a, (x) => (x.k === "call" && found.get(print(x))) || x) : a;
}

/**
 * cSolve and cZeros roots as a+b·i, in the handheld's order. A quadratic keeps
 * the quadratic formula's order with the principal square root, (−b+√D)/(2a)
 * first: z²=5+12i is 3+2i then −3−2i, z²−2z+5 is 1+2i then 1−2i. Otherwise
 * each pair with +i before −i, by its real part from the highest down, the
 * purely imaginary ones in their place among them (1+i, 1−i, 2i, −2i, −3+i,
 * −3−i); then the real roots ascending (i,−i,−1 for x³+x²+x+1). The roots of
 * zⁿ=w have their imaginary ones last, and those of z⁵=w and z⁴=−16 go from
 * the lowest up. A pair that ends in √n·i with
 * no number before it is the other way round: −√2·i and √2·i, −1−√3i and −1+√3i for z³=8.
 * Each part is written in simplest radical form, as the handheld writes it:
 * 16^(1/4) is 2, e^(ln(81)/4) is 3, 2√3/2 is √3.
 */
async function rectangular(cmd: string, giac: Giac, raw: string, poly?: { p: string; v: string }): Promise<string> {
  const parts = await giac(`map(${cmd},S_->[re(S_),im(S_),evalf(re(S_)),evalf(im(S_))])`);
  const rows = splitTop(parts.replace(/^\[|\]$/g, "")).map((r) => splitTop(r.replace(/^\[|\]$/g, "")));
  if (!rows.length || rows.some((r) => r.length !== 4)) return raw;
  const keyed = rows.map(([re, im, reN, imN]) => ({ re: re!, im: im!, reN: Number(reN), imN: Number(imN) }));
  if (keyed.some((k) => Number.isNaN(k.reN) || Number.isNaN(k.imN))) return raw;
  for (const k of keyed) [k.re, k.im] = [await simplestRadical(k.re, giac), await simplestRadical(k.im, giac)];
  const text = (k: (typeof keyed)[number]) =>
    Math.abs(k.imN) <= 1e-12 ? k.re : Number(k.re) === 0 ? `(${k.im})*i` : `${k.re}+(${Number(k.im) === 1 ? 1 : Number(k.im) === -1 ? -1 : k.im})*i`;
  const listed = (ks: typeof keyed): string => {
    const out = [...ks];
    for (const k of ks) {
      const twin = /^sqrt\(\d+\)$/.test(k.im) ? out.find((o) => o.re === k.re && o.im === `-${k.im}`) : undefined;
      if (!twin) continue;
      out.splice(out.indexOf(twin), 1);
      out.splice(out.indexOf(k), 0, twin);
    }
    return `list[${out.map(text).join(",")}]`;
  };
  const lead = poly && keyed.length === 2 ? await quadraticLead(poly, giac) : undefined;
  if (lead) {
    // a·(r1−r2) is ±√D; r1 comes first when it is the principal root (re>0, or re=0 and im>0).
    const [p, q] = keyed as [(typeof keyed)[number], (typeof keyed)[number]];
    const dRe = p.reN - q.reN;
    const dIm = p.imN - q.imN;
    // Conjugates of real coefficients: +i first, whatever the sign in front of x².
    if (lead.im === 0 && Math.abs(dRe) <= 1e-9 * Math.abs(dIm)) return listed(dIm > 0 ? [p, q] : [q, p]);
    const wRe = lead.re * dRe - lead.im * dIm;
    const wIm = lead.re * dIm + lead.im * dRe;
    const tol = 1e-9 * (Math.abs(wRe) + Math.abs(wIm));
    const principal = wRe > tol || (Math.abs(wRe) <= tol && wIm > 0);
    return listed(principal ? [p, q] : [q, p]);
  }
  const isReal = (k: (typeof keyed)[number]) => Math.abs(k.imN) <= 1e-12;
  const isImaginary = (k: (typeof keyed)[number]) => !isReal(k) && Math.abs(k.reN) <= 1e-12 * Math.max(1, Math.abs(k.imN));
  // Whether every root has the same n-th power.
  const binomial = (n: number): boolean => {
    const powers = keyed.map((k) => [Math.hypot(k.reN, k.imN) ** n, n * Math.atan2(k.imN, k.reN)] as const).map(([m, t]) => [m * Math.cos(t), m * Math.sin(t)] as const);
    return powers.every(([a, b]) => Math.hypot(a - powers[0]![0], b - powers[0]![1]) < 1e-8 * (1 + Math.hypot(...powers[0]!)));
  };
  const up = binomial(5) || (binomial(4) && keyed.every((k) => /^-?(\d+\*)?sqrt\(\d+\)$/.test(k.re)));
  const near = (a: number, b: number) => (Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a)) ? 0 : a - b);
  const complex = keyed
    .filter((k) => !isReal(k) && !isImaginary(k))
    .sort((p, q) => (up ? near(p.reN, q.reN) : near(q.reN, p.reN)) || near(Math.abs(q.imN), Math.abs(p.imN)) || q.imN - p.imN);
  const imaginary = keyed.filter(isImaginary).sort((p, q) => q.imN - p.imN);
  if (!up && !binomial(keyed.length)) complex.splice(complex.filter((k) => k.reN > 0).length, 0, ...imaginary.splice(0));
  const real = keyed.filter(isReal).sort((p, q) => p.reN - q.reN);
  return listed([...complex, ...imaginary, ...real]);
}

/** The leading coefficient of a quadratic polynomial in v, numerically; undefined when p is not one. */
async function quadraticLead(poly: { p: string; v: string }, giac: Giac): Promise<{ re: number; im: number } | undefined> {
  const { p, v } = poly;
  const r = await giac(`(P_->when(is_polynomial(P_,${v}) and degree(P_,${v})==2,[evalf(re(lcoeff(P_,${v}))),evalf(im(lcoeff(P_,${v})))],[]))(expand(${p}))`);
  const m = /^\[([^,\]]+),([^,\]]+)\]$/.exec(r.trim());
  if (!m) return undefined;
  const [re, im] = [Number(m[1]), Number(m[2])];
  return Number.isFinite(re) && Number.isFinite(im) && (re !== 0 || im !== 0) ? { re, im } : undefined;
}

/**
 * A numeric part of a complex root in simplest radical form. Giac writes the
 * modulus of a root of zⁿ=w as e^(ln|w|/n) or |w|^(1/n) and leaves 2·√3/2
 * unreduced. Powers become radicals, a perfect power comes out of each
 * integer radical (16^(1/4) → 2, 81^(1/4) → 3, 64^(1/6) → 2) and the
 * coefficients are reduced.
 */
async function simplestRadical(part: string, giac: Giac): Promise<string> {
  // A constant result comes back from Giac with its decimal value after an =.
  const exact = async (c: string) => (await giac(c)).trim().replace(/=[-+]?[\d.]+(?:e[-+]?\d+)?$/i, "");
  const usable = (t: string) => t !== "" && !/error|undef|\b(exp|ln)\(/i.test(t);
  const hadExp = /\b(exp|ln)\(/.test(part);
  let q = hadExp ? await exact(`exp2pow(${part})`) : part;
  q = q.replace(/\b(\d+)\^\((\d+)\/(\d+)\)/g, (m, n: string, a: string, b: string) => takeOutPower(Number(n), Number(a), Number(b)) ?? m);
  if (q === part) {
    // Only an unreduced coefficient (2*sqrt(3)/2, or 2*(sqrt(5)-1)/4 for z⁵=−32): normalised
    // when that is shorter.
    if (!/\d\*.*\/\d/.test(part)) return part;
    const n = await exact(`ratnormal(${part})`);
    return usable(n) && n.length < part.length ? n : part;
  }
  // ratnormal treats each radical as a symbol, so it reduces coefficients without
  // merging √s into one; normal() can fold 3·√(2+√2)/2 into √((9√2+18)/4), and
  // which it does depends on what Giac has seen before. Kept unless it multiplies
  // the terms out into something longer.
  const n = await exact(`ratnormal(${q})`);
  if (usable(n) && (!usable(q) || n.length <= q.length)) return n;
  return usable(q) ? q : part;
}

/** n^(a/b) with the largest perfect b-th power taken out: 16^(1/4) is 2, 24^(1/3) is 2·3^(1/3). */
function takeOutPower(n: number, a: number, b: number): string | undefined {
  if (!Number.isSafeInteger(n) || n < 2 || n > 1e12 || b < 2) return undefined;
  let out = 1;
  let rest = n;
  for (let p = 2; p * p <= rest; p++) {
    let e = 0;
    while (rest % p === 0) {
      rest /= p;
      e++;
    }
    out *= p ** Math.floor(e / b);
  }
  const outer = out ** a;
  if (out === 1 || !Number.isSafeInteger(outer)) return undefined;
  const inside = n / out ** b;
  return inside === 1 ? `${outer}` : `(${outer}*${inside}^(${a}/${b}))`;
}

/** Whether Giac text divides by a bracket that itself holds a division: (m-n)/(1/m-1/n). */
function fractionInDenominator(s: string): boolean {
  for (let i = s.indexOf("/("); i >= 0; i = s.indexOf("/(", i + 1)) {
    let depth = 0;
    for (let k = i + 1; k < s.length; k++) {
      if (s[k] === "(") depth++;
      else if (s[k] === ")" && --depth === 0) {
        if (s.slice(i + 2, k).includes("/")) return true;
        break;
      }
    }
  }
  return false;
}

/**
 * Each root of a solve's list[…] that has a fraction in its denominator,
 * put over one denominator by Giac's normal when that's no longer and keeps
 * its value: −(−m+n)/(1/m−1/n) is −m·n. Other roots are left as Giac gave them.
 */
async function flatRoots(raw: string, giac: Giac): Promise<string> {
  const body = /^list\[(.*)\]$/s.exec(raw.trim());
  if (!body || !fractionInDenominator(body[1]!) || heavy(raw)) return raw;
  const roots = splitTop(body[1]!);
  let changed = false;
  for (let k = 0; k < roots.length; k++) {
    const r = roots[k]!;
    if (!fractionInDenominator(r)) continue;
    const n = (await giac(`normal(${r})`)).trim();
    if (/error|undef/i.test(n) || n.length > r.length || !(await same(giac, r, n))) continue;
    roots[k] = n;
    changed = true;
  }
  return changed ? `list[${roots.join(",")}]` : raw;
}

/** Split Giac text at its top-level commas. */
function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (c === "," && depth === 0) {
      out.push(s.slice(start, i).trim());
      start = i + 1;
    }
  }
  if (s.trim()) out.push(s.slice(start).trim());
  return out;
}

/** 1→a:2→b:g(a,b): each command in turn, answering with the last. */
async function statements(input: Ast, giac: Giac, opts: { settings: Settings; ans?: Ast; approx?: boolean }): Promise<EvalResult> {
  const parts: Ast[] = [];
  const walk = (a: Ast): void => {
    if (a.k === "bin" && a.op === ":") {
      walk(a.a);
      walk(a.b);
    } else parts.push(a);
  };
  walk(input);
  const definitions: string[] = [];
  let ans = opts.ans;
  let last: EvalResult | undefined;
  // A regression equation copied to f1 part-way (the regression wizard's paste).
  let regEqn: { n: number; text: string } | undefined;
  for (const p of parts) {
    last = await evaluate(print(p), giac, { ...opts, ans });
    if (!last.ok) return { ...last, input };
    ans = last.output;
    definitions.push(...(last.definitions ?? []), ...(last.definition ? [last.definition] : []));
    regEqn = last.regEqn ?? regEqn;
  }
  if (!last?.ok) return { ok: false, input, error: "Error: Invalid input" };
  return { ...last, input, definition: undefined, definitions, regEqn };
}

/**
 * x=1 or x=2, and x=2 and y=1|…: Giac reads joined equations as a test, so
 * a solution comes back false. Each equation is evaluated (or substituted
 * into) on its own and the answer joined again, true and false folded in.
 */
async function perAnswer(a: Ast, giac: Giac, opts: { settings: Settings; approx?: boolean }): Promise<EvalResult | null> {
  const logical = (x: Ast): boolean => x.k === "bin" && (x.op === "or" || x.op === "and");
  // approx(x=√2 or x=−√2) and Ans▶Decimal after a solve: decimals for each answer (Giac's evalf of an "or" is false).
  if ((a.k === "call" && a.f === "approx" && a.args.length === 1 && logical(a.args[0]!)) || (a.k === "post" && a.op === "▶Decimal" && logical(a.a))) {
    const inner = a.k === "call" ? a.args[0]! : (a as { a: Ast }).a;
    const r = await perAnswer(inner, giac, { ...opts, approx: true });
    return r && r.ok ? { ...r, input: a } : r;
  }
  const [lhs, cond] = a.k === "bin" && a.op === "|" ? [a.a, a.b] : [a, undefined];
  if (!logical(lhs)) return null;
  const relation = (x: Ast): boolean => x.k === "bin" && ["=", "≠", "<", ">", "≤", "≥"].includes(x.op);
  const leaves: Ast[] = [];
  const walk = (x: Ast): void => {
    if (logical(x) && x.k === "bin") {
      walk(x.a);
      walk(x.b);
    } else leaves.push(x);
  };
  walk(lhs);
  if (!leaves.every(relation)) return null;
  const fold = async (x: Ast): Promise<Ast | string> => {
    if (x.k === "bin" && (x.op === "or" || x.op === "and")) {
      const [l, r] = [await fold(x.a), await fold(x.b)];
      if (typeof l === "string") return l;
      if (typeof r === "string") return r;
      const t = (y: Ast, v: string) => y.k === "sym" && y.name === v;
      if (x.op === "or") {
        if (t(l, "true") || t(r, "true")) return sym("true");
        if (t(l, "false")) return r;
        if (t(r, "false")) return l;
      } else {
        if (t(l, "false") || t(r, "false")) return sym("false");
        if (t(l, "true")) return r;
        if (t(r, "true")) return l;
      }
      // x≠2 and x>5 is x>5, x≠2 or x<5 is true, as the handheld simplifies them.
      return joinRelations(x.op, l, r) ?? { ...x, a: l, b: r };
    }
    const r = await evaluate(print(cond ? { k: "bin", op: "|", a: x, b: cond } : x), giac, opts);
    return r.ok ? r.output : r.error;
  };
  const output = await fold(lhs);
  if (typeof output === "string") return { ok: false, error: output };
  return { ok: true, input: a, output, outputText: print(output) };
}

/**
 * tangentLine and normalLine where the slope is infinite or zero: a vertical
 * tangent is x=a (and its normal the level line), a level tangent's normal
 * is x=a, and a point the function only reaches from one side is undef.
 */
async function steepLine(input: Extract<Ast, { k: "call" }>, giac: Giac, settings: Settings): Promise<Ast | null> {
  if (!input.args[0]) return null;
  const F = translate(input.args[0], settings).giac;
  const [X, A] = lineAt(input.args, settings);
  const slope = (await giac(`subst(diff(${F},${X}),${X},${A})`)).trim();
  const vertical = (): Ast => ({ k: "bin", op: "=", a: parse(X, { giac: true }), b: parse(A, { giac: true }) });
  // A level tangent's normal is vertical (also when the slope comes out 0. from a decimal point).
  if (input.f === "normalLine" && (slope === "0" || Number(slope.replace(/=.*$/, "")) === 0)) return vertical();
  if (!/^([+-]?infinity|undef)$/.test(slope)) return null;
  const lim = (await giac(`limit(diff(${F},${X}),${X},${A})`)).trim();
  const sides = await giac(`[evalf(subst(${F},${X},(${A})-1e-6)),evalf(subst(${F},${X},(${A})+1e-6))]`);
  const real = !/\bi\b|undef/.test(sides);
  if (!/^[+-]?infinity$/.test(lim) || !real) return sym("undef");
  if (input.f === "tangentLine") return vertical();
  const level = await giac(`subst(${F},${X},${A})`);
  return format(level, { hint: "plain", digits: settings.digits });
}

const RELATIONS: Record<string, string> = { "=": "==", "≠": "!=", "<": "<", ">": ">", "≤": "<=", "≥": ">=" };

/**
 * "2=−2" → "false"; anything with a variable left in it is returned as it was.
 * cmd is the command the answer came from, for a decimal's digits beyond the 12 Giac prints.
 */
async function decide(raw: string, giac: Giac, cmd?: string): Promise<string> {
  let a: Ast;
  try {
    a = parse(raw.trim(), { giac: true });
  } catch {
    return raw;
  }
  const s = { angle: "rad" as const };
  // Lists and matrices compare element by element, each decided: {1,2}={1,2} is {true,true}.
  if (a.k === "list" || a.k === "mat") {
    const each = async (xs: Ast[]) => {
      const out: string[] = [];
      for (const x of xs) out.push(await decide(toGiac(x, s), giac));
      return `[${out.join(",")}]`;
    };
    if (a.k === "list") return each(a.items);
    if (a.rows.length === 1 && !raw.trim().startsWith("[[")) return each(a.rows[0]!);
    const rows: string[] = [];
    for (const r of a.rows) rows.push(await each(r));
    return `[${rows.join(",")}]`;
  }
  if (!(a.k === "bin" && RELATIONS[a.op])) return raw;
  if (a.op === "=") {
    // A string or a truth value equals only itself ("a"="a" is true, "a"=1 and true=1 are false),
    // and a list never equals what isn't one ({x,2}=2 is false); a name could hold anything.
    const kind = (x: Ast) =>
      x.k === "str" ? "str" : x.k === "sym" && (x.name === "true" || x.name === "false") ? "bool" : x.k === "list" || x.k === "mat" ? "list" : x.k === "sym" ? "name" : "other";
    const [p, q] = [kind(a.a), kind(a.b)];
    if ((p === "str" || p === "bool") && p === q) return print(a.a) === print(a.b) ? "true" : "false";
    if (p !== q && p !== "name" && q !== "name" && [p, q].some((k) => k === "str" || k === "bool" || k === "list")) return "false";
  }
  let free = false;
  mapAst(a, (x) => {
    if (x.k === "sym" && !["pi", "e", "i", "π", "ℯ", "inf", "infinity"].includes(x.name)) free = true;
    return x;
  });
  // An identity is true however its variables vary: sin(x)²+cos(x)²=1.
  if (free) {
    // "a"=x stays: Giac's arithmetic would join the string to x.
    if (a.op !== "=" || a.a.k === "str" || a.b.k === "str") return raw;
    const same = (await giac(`simplify((${toGiac(a.a, s)})-(${toGiac(a.b, s)}))==0`)).trim();
    if (same === "true" || same === "1") return "true";
    // Sides a constant apart never meet, whatever the variables: x+1=x is false.
    const d = `normal((${toGiac(a.a, s)})-(${toGiac(a.b, s)}))`;
    const apart = (await giac(`ifte(size(lname(${d}))==0 and (${d})!=0,1,0)`)).trim();
    return apart === "1" ? "false" : raw;
  }
  const test = a.op === "=" ? `normal((${toGiac(a.a, s)})-(${toGiac(a.b, s)}))==0` : `(${toGiac(a.a, s)})${RELATIONS[a.op]}(${toGiac(a.b, s)})`;
  const v = (await giac(test)).trim();
  // Decimals are equal to the handheld's 14 significant digits: √(2)=1.4142135623731 is true,
  // π=3.14159265359 false (checked on a real CX II CAS).
  if ((v === "false" || v === "0") && a.op === "=" && cmd && /\d\.|\.\d/.test(raw)) {
    const e = `(${cmd})`;
    const close = (await giac(`evalf(abs(equal2diff(${e}))<=5e-14*max(abs(left(${e})),abs(right(${e}))))`)).trim();
    if (close === "true" || close === "1") return "true";
  }
  return v === "true" || v === "1" ? "true" : v === "false" || v === "0" ? "false" : raw;
}

/**
 * completeSquare in several variables, or in a power: each variable's
 * square is completed in turn on what the last left over, so
 * x²+4x+y²+6y+3=0 is (x+2)²+(y+3)²=10 and x⁶+2x³+3 in x³ is (x³+1)²+2.
 * An equation keeps what's left on the right, as checked on a real CX II
 * CAS: x²+2x=y in x is (x+1)²=y+1. One plain variable with only numbers
 * besides is left to the single-variable path; with other names in it
 * (a·x²+b, which has no square to complete and stays as it is) it's done here.
 */
async function completeSquares(input: Extract<Ast, { k: "call" }>, giac: Giac, settings: Settings): Promise<Ast | null> {
  const [e, ...rest] = input.args;
  if (!e || !rest.length) return null;
  const vars = rest.length === 1 && rest[0]!.k === "list" ? rest[0]!.items : rest;
  if (vars.length === 1 && vars[0]!.k === "sym") {
    const only = vars[0]!.name;
    let others = false;
    mapAst(e, (x) => {
      if (x.k === "sym" && x.name !== only) others = true;
      return x;
    });
    if (!others) return null;
  }
  const t = (a: Ast) => translate(a, settings).giac;
  const equation = e.k === "bin" && e.op === "=";
  let D = equation ? `(${t(e.a)})-(${t(e.b)})` : t(e);
  // A power such as x³ stands in as one variable, put back at the end.
  const names: string[] = [];
  const back: string[] = [];
  for (const [k, v] of vars.entries()) {
    if (v.k === "sym") names.push(t(v));
    else if (v.k === "bin" && v.op === "^" && v.a.k === "sym") {
      const name = `sq${k}_`;
      D = (await giac(`simplify(subst(${D},${t(v.a)}=${name}^(1/(${t(v.b)}))))`)).trim();
      names.push(name);
      back.push(`${name}=${t(v)}`);
    } else return null;
  }
  D = (await giac(`expand(${D})`)).trim();
  const squares: string[] = [];
  for (const v of names) {
    if ((await giac(`degree(${D},${v})`)).trim() !== "2") continue;
    const a = (await giac(`coeff(${D},${v},2)`)).trim();
    const b = (await giac(`coeff(${D},${v},1)`)).trim();
    const h = (await giac(`normal((${b})/(2*(${a})))`)).trim();
    squares.push(`(${a})*(${v}+(${h}))^2`);
    D = (await giac(`expand((${D})-(${a})*${v}^2-(${b})*${v}-(${b})^2/(4*(${a})))`)).trim();
  }
  if (!squares.length) return null;
  // What's left over is one fraction, as the handheld writes it: a·(x+b/(2·a))²+(4·a·c−b²)/(4·a).
  const left = (await giac(`normal(${equation ? `-(${D})` : D})`)).trim();
  let raw = (await giac(equation ? `${squares.join("+")}=${left}` : `${squares.join("+")}+(${left})`)).trim();
  // Giac may append its decimal value ("…=3·(x+0.666667)²…"); the exact part comes first.
  raw = equation ? raw.replace(/(=[^=]*)=[^=]*\d\.\d[^=]*$/, "$1") : raw.replace(/=[^=]*\d\.\d[^=]*$/, "");
  if (back.length) raw = (await giac(`subst(${raw},[${back.join(",")}])`)).trim();
  return format(raw, { hint: "plain", digits: settings.digits });
}

/** Giac's record of the functions whose bodies call other user functions: ["g","<source, base64>",…]. */
const DEPENDS = "cas_deps_";

const toBase64 = (t: string) => {
  let bytes = "";
  for (const b of new TextEncoder().encode(t)) bytes += String.fromCharCode(b);
  return btoa(bytes);
};
const fromBase64 = (t: string) => new TextDecoder().decode(Uint8Array.from(atob(t), (c) => c.charCodeAt(0)));

/** The user functions an expression calls, other than self. */
function userCalls(a: Ast, self?: string): Set<string> {
  const out = new Set<string>();
  mapAst(a, (x) => {
    if (x.k === "call" && x.f !== self && x.f !== "index" && /^[A-Za-z]\w*$/.test(RENAME_IN[x.f] ?? x.f) && !BUILTINS.has(x.f) && !isCommand(x.f)) out.add(x.f);
    return x;
  });
  return out;
}

/**
 * On the handheld a function calls the current definition of another:
 * Define g(x)=f(x)+1, then Define f(x)=x, and g(2) is 3 (it
 * was 9, from the f that g was defined with). Define works a body out when
 * it's defined (Define k(x)=d(f(x),x) stores the derivative), so to keep
 * that and still follow f, each function whose body calls another user
 * function keeps its source in Giac (DEPENDS, replayed after a restart),
 * and when a function is defined again or deleted, the functions that call
 * it are defined again from their sources, in the order they were made,
 * and so on for the ones that call those. That is the same as working the
 * body out from its source whenever it's called, as long as the functions
 * have no side effects, which on the Calculator page they don't.
 */
async function lateBinding(a: Ast, hint: string | undefined, giac: Giac, opts: { settings: Settings; approx?: boolean; seen?: Set<string> }): Promise<string[]> {
  let changed: string[] = [];
  let own: { name: string; src: string } | null = null;
  // The new definition's parameter count: a call with another count is left alone
  // (Giac crashes, uncatchably, on f(x) for an f of two parameters).
  let arity: number | undefined;
  if (hint === "define") {
    const pair = definedPair(a);
    if (!pair || pair[0].k !== "call") return [];
    const name = pair[0].f;
    changed = [name];
    arity = pair[0].args.length;
    if (userCalls(pair[1], name).size) own = { name, src: print({ k: "define", lhs: pair[0], rhs: pair[1] }) };
  } else if (hint === "delvar" && a.k === "call") {
    changed = a.args.flatMap((x) => (x.k === "sym" ? [userName(x.name)] : []));
  } else if (hint === "stats" && a.k === "call") {
    // A new regression's equation (regressionCall): f1(x):=stat.regeqn(x) follows it.
    changed = [a.f];
    arity = a.args.length || undefined;
  } else return [];
  const raw = (await giac(DEPENDS)).trim();
  const flat = [...raw.matchAll(/"([^"]*)"/g)].map((m) => m[1]!);
  const entries: { name: string; src: string }[] = [];
  for (let k = 0; k + 1 < flat.length; k += 2) {
    try {
      entries.push({ name: flat[k]!, src: fromBase64(flat[k + 1]!) });
    } catch {
      // A damaged entry is dropped.
    }
  }
  if (!entries.length && !own) return [];
  const kept = entries.flatMap((e) => (!changed.includes(e.name) ? [e] : own && e.name === own.name ? [own] : []));
  if (own && !kept.includes(own)) kept.push(own);
  const defs: string[] = [];
  const text = (es: typeof entries) => `${DEPENDS}:=[${es.map((e) => `"${e.name}","${toBase64(e.src)}"`).join(",")}]`;
  if (text(kept) !== text(entries)) {
    const cmd = text(kept);
    await giac(cmd);
    defs.push(cmd);
  }
  const seen = opts.seen ?? new Set<string>(changed);
  for (const e of kept) {
    if (seen.has(e.name)) continue;
    let src: Ast;
    try {
      src = parse(e.src);
    } catch {
      continue;
    }
    if (![...userCalls(src)].some((f) => changed.includes(f))) continue;
    let fits = true;
    mapAst(src, (x) => {
      if (x.k === "call" && changed.includes(x.f) && arity !== undefined && x.args.length !== arity) fits = false;
      return x;
    });
    if (!fits) continue;
    seen.add(e.name);
    const r = await evaluateText(e.src, giac, { settings: opts.settings, seen });
    if (r.ok) defs.push(...(r.definitions ?? []), ...(r.definition ? [r.definition] : []));
  }
  return defs;
}

/** A statistics command's answer, or a group's copy, with the functions that call its equation defined again. */
async function withRegression(r: EvalResult, giac: Giac, opts: TextOpts): Promise<EvalResult> {
  const call = r.ok && r.definition ? regressionCall(r.definition) : null;
  const again = r.ok && call ? await lateBinding(call, "stats", giac, opts) : [];
  return r.ok && again.length ? { ...r, definitions: [...(r.definitions ?? []), ...again] } : r;
}

/** A condition stored in a name unevaluated, w:='(x=1) and (y=2)', so it's still one when the name is used (eval-conditions.ts). */
async function keepCondition(input: Ast, { name, shown, value, warning: w }: NonNullable<Awaited<ReturnType<typeof conditionStored>>>, giac: Giac, opts: TextOpts): Promise<EvalResult> {
  const store: Ast = { k: "bin", op: "→", a: value, b: sym(name) };
  const held = await containerVars(store, giac);
  const misuse = functionNameMisuse(store, held.functions);
  if (misuse) return { ok: false, input, error: misuse };
  const tr = translate(store, { ...opts.settings, ...held });
  const definition = tr.giac.replace(/^([^:]+:=)([\s\S]*)$/, "$1'$2'");
  await giac(definition);
  const definitions = await markRow(store, shown, tr, held.flagged, giac);
  const output = input.k === "define" ? sym("Done") : shown;
  return { ok: true, input, output, outputText: print(output), definition, ...(definitions.length ? { definitions } : {}), ...(w ? { warning: w } : {}) };
}

/** A value stored in a name that's something else (each refused on a real CX II CAS). */
const ALREADY = {
  function: "Error: That name is already a function",
  program: "Error: That name is already a program",
  graph: "Error: Variable is protected",
};

/** Why an entry can't store a value in the name it does, which is a graph's (f1, u3, while a page has it) or a program's; null for any other entry. */
async function takenName(a: Ast, giac: Giac): Promise<string | null> {
  const name = definedPair(a)?.[0];
  if (name?.k !== "sym") return null;
  // 5→sin, which Giac answers with a list.
  if (isCommand(name.name) && isTaken(name.name)) return "Error: That name can't be used";
  // A page's own copy of its f1 is g<page>f1_ (graphs/model.ts), and of its u3, g<page>u3_ (graphs/sequence.ts).
  if (/^[fu]\d+$/.test(name.name) && (await giac(`type(${name.name})`)).trim() === "func" && new RegExp(`\\bg\\d+${name.name}_`).test(await giac("VARS()"))) return ALREADY.graph;
  const source = decodeSource(await giac(sourceVar(name.name)));
  return source && readDefinition(source)?.kind === "Prgm" ? ALREADY.program : null;
}

/**
 * A user's function's name where a value goes. Storing a value in it is
 * refused with an error (5→p after Define p(x)=2x; 2+0.25*f(1,2)→y1
 * where y1 is still a function Defined earlier; Define p=5 too), while a
 * function replaces whatever a name holds (3→h then Define h(x)=x+1 works). The name used
 * without its arguments is an "Argument Error" (p+1, y1+0.25*f(1.25,y1)→y2).
 * DelVar takes the name itself.
 */
function functionNameMisuse(a: Ast, functions: Set<string>): string | null {
  if (!functions.size || (a.k === "call" && a.f === "DelVar")) return null;
  // A function's parameters and a command's variable are names of their own there:
  // Define v(h)=4π·h and seq(h²,h,1,3) don't mean the function h (they worked before
  // h was protected, and a parameter is local on the handheld).
  const local = new Set<string>();
  const head = a.k === "define" ? a.lhs : a.k === "bin" && a.op === "→" ? a.b : a.k === "bin" && a.op === ":=" ? a.a : null;
  if (head?.k === "call") for (const p of head.args) if (p.k === "sym") local.add(p.name);
  const names = (x: Ast | undefined): string[] =>
    !x ? [] : x.k === "sym" ? [x.name] : x.k === "list" ? x.items.flatMap(names) : x.k === "bin" && x.op === "=" && x.a.k === "sym" ? [x.a.name] : [];
  mapAst(a, (x) => {
    if (x.k === "call") for (const k of [...(VARIABLE_ARGS[x.f] ?? []), ...(SOLVE_LIKE.has(x.f) ? [1] : [])]) for (const n of names(x.args[k])) local.add(n);
    return x;
  });
  const isFn = (x: Ast) => x.k === "sym" && !local.has(x.name) && functions.has(RENAME_IN[x.name] ?? x.name);
  const store = definedPair(a);
  if (store && isFn(store[0])) return ALREADY.function;
  let bare = false;
  mapAst(store ? store[1] : a, (x) => {
    if (isFn(x)) bare = true;
    return x;
  });
  return bare ? "Error: Argument Error" : null;
}

/**
 * [1,2,3]→p and Define ab=[0,1,1]: on the handheld a vector is a one-row
 * matrix, so p[1,3] is 3, dim(p) is {1,3} and ab shows as [0,1,1], not the
 * list {0,1,1}. Giac holds it as a flat vector, the same as a list, so the
 * name is marked (cas_row_p_:=1) when what's stored shows as a one-row
 * matrix, and unmarked when something else is stored over a marked name.
 * The mark is returned as a definition, so a restart's replay keeps it.
 */
async function markRow(a: Ast, output: Ast, tr: { hint?: string; listify: boolean }, flagged: Set<string>, giac: Giac): Promise<string[]> {
  const hint = tr.hint;
  if (hint !== "store" && hint !== "define" && hint !== "delvar") return [];
  const target = a.k === "define" ? a.lhs : a.k === "bin" && a.op === "→" ? a.b : a.k === "bin" && a.op === ":=" ? a.a : null;
  const names = hint === "delvar" && a.k === "call" ? a.args : target ? [target] : [];
  const out: string[] = [];
  for (const t of names) {
    // r(t):=[100−10t,10t,0]: the function is marked, so r(0) shows as [100,0,0] and not the list {100,0,0}.
    if (t.k === "call" && hint === "define" && /^[A-Za-z]\w*$/.test(RENAME_IN[t.f] ?? t.f)) {
      const f = RENAME_IN[t.f] ?? t.f;
      if (!tr.listify && !flagged.has(f)) out.push(`${rowFlag(f)}:=1`);
      else if (tr.listify && flagged.has(f)) out.push(`${rowFlag(f)}:=0`);
      continue;
    }
    if (t.k !== "sym") continue;
    const name = RENAME_IN[t.name] ?? t.name;
    // Define answers Done: there it's what the name holds now, with a matrix in the input.
    const row =
      hint === "store"
        ? output.k === "mat" && output.rows.length === 1
        : hint === "define" && !tr.listify && (await giac(`type(${name})==DOM_LIST and size(${name})>0 and type(${name}[0])!=DOM_LIST`)).trim() === "true";
    if (row && !flagged.has(name)) out.push(`${rowFlag(name)}:=1`);
    else if (!row && flagged.has(name)) out.push(`${rowFlag(name)}:=0`);
  }
  for (const c of out) await giac(c);
  return out;
}

/**
 * Define fc(m)=∫(f(x),x,0,m) with f a Defined piecewise: working the body
 * out in Giac integrates the piecewise to a symbolic bound, which takes the
 * engine down (wave-1 integrals notes). It's worked out as the integral on
 * its own is (piecewiseIntegral), with the parameters held, and stored.
 */
async function definedIntegral(a: Ast, giac: Giac, settings: Settings): Promise<string | null> {
  const pair = a.k === "define" ? [a.lhs, a.rhs] : a.k === "bin" && a.op === "→" ? [a.b, a.a] : a.k === "bin" && a.op === ":=" ? [a.a, a.b] : null;
  if (!pair) return null;
  const [lhs, rhs] = pair as [Ast, Ast];
  if (!(lhs.k === "call" && lhs.args.length && lhs.args.every((p) => p.k === "sym"))) return null;
  const top = core(rhs);
  if (!(top.k === "call" && (top.f === "∫" || top.f === "integral") && top.args.length === 4)) return null;
  const parts = defineParts(a, { ...settings });
  if (!parts) return null;
  const params = lhs.args.map((p) => (p as { name: string }).name);
  // Held as m_h_, not the usual m_p_: the answer comes back formatted, and format shows m_p_ as m.
  const held = mapAst(rhs, (y) => (y.k === "sym" && params.includes(y.name) ? sym(`${RENAME_IN[y.name] ?? y.name}_h_`) : y));
  const r = await piecewiseIntegral(held, giac, settings);
  return r?.ok ? `${parts.head.replace(/_p_\b/g, "_h_")}:=${toGiac(r.output, settings)}` : null;
}

/** A when(…) or piecewise(…) whose test is an = or ≠ (when(n=0,1,…)). */
function hasEqualityTest(a: Ast): boolean {
  let found = false;
  const equality = (c: Ast | undefined) => {
    mapAst(c ?? sym(""), (y) => {
      if (y.k === "bin" && (y.op === "=" || y.op === "≠")) found = true;
      return y;
    });
  };
  mapAst(a, (x) => {
    if (x.k === "call" && x.f === "when") equality(x.args[0]);
    if (x.k === "call" && x.f === "piecewise") x.args.forEach((c, k) => k % 2 === 1 && equality(c));
    return x;
  });
  return found;
}

/**
 * Whether a definition's body calls a user function that can't be worked out with
 * its argument held: one with an = or ≠ test, or one that calls itself, directly or
 * through other user functions. With s(x)=when(x=0,1,2), working out
 * Define t(x)=s(x)+1 decided s(x_p_) as 2 and stored t(x)=3, so t(0) was 3; and
 * working out a call of a recursive function followed the recursion with the argument
 * unknown (Define q(n)=fib(n)/2 took the engine down). A Func's If is such a test. Or one with a ° or ∠ in it, whose
 * value waits for the angle unit it's called in, unless the body has a variable of its own
 * to work in (d(f(x),x)), which can't wait for x's value.
 */
async function callsUnheldTest(a: Ast, giac: Giac): Promise<boolean> {
  const pair = a.k === "define" ? [a.lhs, a.rhs] : a.k === "bin" && a.op === "→" ? [a.b, a.a] : a.k === "bin" && a.op === ":=" ? [a.a, a.b] : null;
  if (!pair) return false;
  const self = pair[0]!.k === "call" ? pair[0]!.f : undefined;
  const queue = [...userCalls(pair[1]!, self)].map((n) => RENAME_IN[n] ?? n);
  let bound = false;
  mapAst(pair[1]!, (x) => {
    if (x.k === "call" && x.args[1]?.k === "sym") bound = true;
    return x;
  });
  const seen = new Set<string>();
  // A few levels of calls are plenty; each look is one Giac call.
  while (queue.length && seen.size < 20) {
    const name = queue.shift()!;
    if (seen.has(name)) continue;
    seen.add(name);
    // Giac shows a function as (x)->((x=0)? 1 : 2): a when is ?:, a recursive one calls its helper fa_r_.
    const shown = (await giac(name)).trim();
    const arrow = shown.indexOf("->");
    if (arrow < 0) continue;
    const body = shown.slice(arrow + 2);
    // Roots are put in order once they're numbers.
    if (/_r_\(|\b(?:c?zeros|roots)\(/.test(body) || (!bound && body.includes(HALF_TURN))) return true;
    // A Func's tests and loops wait for the argument too, and so does one that calls itself.
    const block = /^\s*\{/.test(body);
    if (block && ((!bound && /\b(if|while|for)\b/.test(body)) || new RegExp(`\\b${name}\\(`).test(body))) return true;
    if (/\?|piecewise\(/.test(body) && /(?<![<>!:=])=(?!=)|==|!=|<>/.test(body)) return true;
    for (const m of body.matchAll(/\b([A-Za-z]\w*)\(/g)) queue.push(m[1]!);
  }
  return false;
}

/**
 * How deep a user's function may call itself before it's an error. The handheld's own limit isn't known; this is past any
 * recurrence an exam asks for (a 30-year monthly loan is 360 calls).
 */
const RECURSION_LIMIT = 1000;

/**
 * Define fa(n)=when(n=0,1,n*fa(n-1)): a function that calls itself. Working
 * the body out first would follow the recursion with n unknown, and Giac's
 * piecewise works out every branch whatever the test says, so neither
 * happens: piecewise becomes a chain of when (which works out only the
 * branch its test picks), and the body goes to a helper that counts its
 * depth, fa_r_(Dd_,n). Past RECURSION_LIMIT it stops with the handheld's
 * an error ("Too many nested calls"), which is what a function with no base case
 * (Define fb(n)=n*fb(n-1)) gives instead of running forever.
 */
function recursiveDefinition(input: Ast, s: Settings): { helper: string; main: string } | null {
  const pair = input.k === "define" ? [input.lhs, input.rhs] : input.k === "bin" && (input.op === "→" || input.op === ":=") ? (input.op === "→" ? [input.b, input.a] : [input.a, input.b]) : null;
  if (!pair) return null;
  const [lhs, rhs] = pair as [Ast, Ast];
  if (lhs.k !== "call") return null;
  let self = false;
  const body = mapAst(rhs, (x) => {
    if (x.k === "call" && x.f === lhs.f) self = true;
    if (x.k !== "call" || x.f !== "piecewise") return x;
    // Entry order: value, test, value, test, …, [otherwise].
    let chain: Ast = x.args.length % 2 === 1 ? x.args[x.args.length - 1]! : sym("undef");
    for (let k = x.args.length - (x.args.length % 2 === 1 ? 3 : 2); k >= 0; k -= 2) chain = { k: "call", f: "when", args: [x.args[k + 1]!, x.args[k]!, chain] };
    return chain;
  });
  if (!self) return null;
  const parts = defineParts({ k: "define", lhs, rhs: body }, { ...s });
  if (!parts) return null;
  const fn = parts.head.slice(0, parts.head.indexOf("("));
  const params = parts.head.slice(fn.length + 1, -1);
  const back = parts.body
    .replace(/\b([A-Za-z]\w*_q_)\b/g, (m) => parts.names[m] ?? m)
    .replace(new RegExp(`\\b${fn}\\(`, "g"), `${fn}_r_(Dd_+1,`);
  return {
    helper: `${fn}_r_(Dd_,${params}):=ifte(Dd_<${RECURSION_LIMIT},${back},error("Too many nested calls"))`,
    main: `${parts.head}:=${fn}_r_(0,${params})`,
  };
}

/** The handheld's commands that take a whole list, as typed. */
const WHOLE_LIST_IN = /\b(sum|mean|median|stDevSamp|stDevPop|varSamp|varPop|dim|max|min|product|cumulativeSum|mid|left|right|augment|seq|sortA|sortD|countIf|sumIf)\(/;

/** Commands that take a whole list: a function whose body uses one is given the list as it is. */
const WHOLE_LIST = /\b(sum|mean|median|size|dim|max|min|sort|sorta|sortd|cumsum|product|stddevp?|variance|seq|count|mid|left|right|augment|head|tail|revlist|concat|mat2list|list2mat|l1norm|l2norm|norm|dot|dotP|cross|crossP)\(/i;

/**
 * A user's function given a list works element by element on the handheld
 * (Define f(x)=x^2 then f({1,2,3}) is {1,4,9}): the list goes into the body,
 * where list arithmetic is element by element. In Giac a list is a vector and
 * x^2 its dot product (14), so f(L) becomes seq(f(L[k]),k,1,dim(L)). A
 * function whose body takes the whole list (sum, mean …) keeps it.
 */
async function listCalls(a: Ast, giac: Giac): Promise<Ast> {
  const calls: Extract<Ast, { k: "call" }>[] = [];
  mapAst(a, (y) => {
    if (y.k === "call" && y.f !== "index" && !isCommand(y.f) && y.args.length) calls.push(y);
    return y;
  });
  if (!calls.length) return a;
  const { lists } = await containerVars(a, giac);
  const isList = (x: Ast) => x.k === "list" || (x.k === "sym" && lists.has(RENAME_IN[x.name] ?? x.name));
  const names = [...new Set(calls.filter((c) => c.args.some(isList)).map((c) => c.f))];
  if (!names.length) return a;
  const maps = new Set<string>();
  for (const f of names) {
    const body = (await giac(RENAME_IN[f] ?? f)).trim();
    // A graph's sequence with earlier terms in it takes one place at a time: u1({1,2}) is {1,4} for u1(n)=n^2 alone.
    if (body.includes(SEQ_MISUSED)) throw new EngineError(`Error: ${SEQ_MISUSED}`);
    if (/->/.test(body) && !WHOLE_LIST.test(body)) maps.add(f);
  }
  if (!maps.size) return a;
  const k = sym("K_m_");
  return mapAst(a, (y) => {
    if (y.k !== "call" || !maps.has(y.f) || !y.args.some(isList)) return y;
    const first = y.args.find(isList)!;
    const each: Ast = { ...y, args: y.args.map((x) => (isList(x) ? { k: "call", f: "index", args: [x, k] } : x)) };
    return { k: "call", f: "seq", args: [each, k, { k: "num", v: "1" }, { k: "call", f: "dim", args: [first] }] };
  });
}

/** The flag that marks a name as holding a one-row matrix (see Ctx.rows): cas_row_p_. */
const rowFlag = (name: string) => `cas_row_${name}_`;

/**
 * The input's variables that hold lists, and those that hold matrices, in Giac right now.
 * rows: those of the lists that hold a one-row matrix; flagged: every name marked as
 * one, whatever it holds now (so a list stored over it clears the mark).
 */
async function containerVars(
  a: Ast,
  giac: Giac,
): Promise<{ lists: Set<string>; matrices: Set<string>; complexVars: Set<string>; rows: Set<string>; flagged: Set<string>; functions: Set<string>; vectorFns: Set<string> }> {
  const names = new Set<string>();
  mapAst(a, (x) => {
    if (x.k === "sym" && /^[A-Za-z]\w*$/.test(RENAME_IN[x.name] ?? x.name) && !["i", "true", "false", "ans", "Ans", "undef"].includes(x.name))
      names.add(RENAME_IN[x.name] ?? x.name);
    // A function called (r(0)): its answer is a vector if it was defined as one.
    if (x.k === "call" && x.f !== "index" && /^[A-Za-z]\w*$/.test(RENAME_IN[x.f] ?? x.f) && !BUILTINS.has(x.f) && !isCommand(x.f)) names.add(RENAME_IN[x.f] ?? x.f);
    return x;
  });
  if (!names.size) return { lists: names, matrices: new Set(), complexVars: new Set(), rows: new Set(), flagged: new Set(), functions: new Set(), vectorFns: new Set() };
  const list = [...names];
  // 1 list, 2 matrix, 3 complex, 4 one-row matrix; 5 marked as one but holding something else now;
  // 6 a user's function (Giac's own functions are DOM_FUNC too, and print as 'sin');
  // 7 a user's function defined with a vector or matrix (r(t):=[100−10t,10t,0]).
  const row = (n: string) => `${rowFlag(n)}==1`;
  const test = (n: string) =>
    `ifte(type(${n})==DOM_FUNC,ifte(left(string(${n}),1)=="'",0,ifte(${row(n)},7,6)),ifte(type(${n})==DOM_LIST,ifte(size(${n})==0,1,ifte(type(${n}[0])==DOM_LIST,2,ifte(${row(n)},4,1))),ifte(evalf(im(${n}))!=0,3,ifte(${row(n)},5,0))))`;
  const raw = (await giac(`[${list.map(test).join(",")}]`)).trim();
  const flags = raw.replace(/^(list)?\[|\]$/g, "").split(",").map((t) => t.trim());
  return {
    lists: new Set(list.filter((_, k) => flags[k] === "1" || flags[k] === "4")),
    matrices: new Set(list.filter((_, k) => flags[k] === "2")),
    complexVars: new Set(list.filter((_, k) => flags[k] === "3")),
    rows: new Set(list.filter((_, k) => flags[k] === "4")),
    flagged: new Set(list.filter((_, k) => flags[k] === "4" || flags[k] === "5" || flags[k] === "7")),
    functions: new Set(list.filter((_, k) => flags[k] === "6" || flags[k] === "7")),
    vectorFns: new Set(list.filter((_, k) => flags[k] === "7")),
  };
}

/** The names an argument gives as variables: x, {x,y}, x=2. */
function varsOf(x: Ast | undefined): string[] {
  if (x?.k === "sym") return [x.name];
  if (x?.k === "list") return x.items.flatMap(varsOf);
  return x?.k === "bin" && x.op === "=" && x.a.k === "sym" ? [x.a.name] : [];
}
/** The variables a command is given: the x of solve(…,x). */
const varArgs = (x: Ast & { k: "call" }) => (VARIABLE_ARGS[x.f] ?? []).flatMap((i) => varsOf(x.args[i]));

/** Commands given the names themselves, whatever they hold. */
const VARIABLE_COMMANDS = new Set(["DelVar", "CopyVar", "delVar", "Lock", "unLock", "getLockInfo", "isVar", "SortA", "SortD"]);

/** Every name an entry gives a command as its variable. */
function variablesIn(a: Ast): string[] {
  const out: string[] = [];
  mapAst(a, (x) => {
    if (x.k === "call") out.push(...(VARIABLE_COMMANDS.has(x.f) ? x.args.flatMap(varsOf) : varArgs(x)));
    return x;
  });
  return out;
}

/** Whether a command is given something else where its variable goes. */
function lacksVariable(a: Ast): boolean {
  let found = false;
  const none = (x: Ast | undefined) => !!x && (x.k === "list" ? x.items : [x]).some((y) => !varsOf(y).length);
  mapAst(a, (x) => {
    if (x.k === "call" && (VARIABLE_ARGS[x.f] ?? []).some((i) => none(x.args[i]))) found = true;
    return x;
  });
  return found;
}

/** Where each command that takes a variable takes it: d(Expr,Var), deSolve(ODE,Var,depVar) … */
const VARIABLE_ARGS: Record<string, number[]> = {
  ...Object.fromEntries(
    ("d derivative nDerivative ∫ integral Σ sumSeq Π seq limit lim nInt arcLen solve cSolve nSolve zeros cZeros fMin fMax " +
      "nfMin nfMax polyRoots cPolyRoots tangentLine normalLine taylor series dominantTerm factor cFactor expand comDenom " +
      "propFrac completeSquare seqGen avgRC centralDiff")
      .split(" ")
      .map((f) => [f, [1]]),
  ),
  constructMat: [1, 2],
  // The variable itself, not what it holds.
  getType: [0],
  impDif: [1, 2],
  deSolve: [1, 2],
};
/** The suffix of a variable renamed so a stored value doesn't reach it (x_v_). */
const FORMAL = "_v_";
/**
 * Commands whose variable is their own, whatever it holds: a definite integral, sum, limit,
 * sequence, and the solvers (with {1,2}→x, the handheld's solve(6−2x=−4,x) is x=5, zeros is {5}
 * and fMin(x²−2x,x) is x=1).
 */
const BOUND_VARIABLE = new Set([
  ..."Σ sumSeq Π seq seqGen limit lim nInt arcLen solve cSolve nSolve zeros cZeros fMin fMax nfMin nfMax polyRoots cPolyRoots".split(" "),
]);
/** Commands with two variables, where a stored one is still refused. */
const TWO_VARIABLES = new Set(["impDif", "deSolve"]);

/**
 * A command's variable with a value stored in it (3→x, then d(x²,x)). Most commands
 * work in x and then put x's value in, as the handheld does: d(x²,x) is 6,
 * factor(x²−4,x) is 5, tangentLine(x²,x,1) is 5 and taylor(sin(x),x,3) is −3/2;
 * nDerivative() does the same. Where the variable is the command's own (∫ with
 * limits, Σ, limit, seq, and the solvers) it's renamed out of the way. impDif and
 * deSolve, with two variables, still refuse one that holds a value.
 * x(6−x) is a call of the function x on the handheld: with x a variable it's
 * "Invalid implied multiply", and so is x(x+1).
 */
async function storedVariables(a: Ast, giac: Giac): Promise<Ast | string> {
  // A function's parameters are its own: Define g(x)=d(x²,x) is left alone.
  const head = a.k === "define" ? a.lhs : a.k === "bin" && a.op === ":=" ? a.a : a.k === "bin" && a.op === "→" ? a.b : null;
  const defined = head?.k === "call";
  // d(x²,x)|x=2: the | gives x its value, and x|x=2 is 2 whatever x holds.
  const given = (x: Ast) => (x.k === "bin" && x.op === "|" ? conjuncts(x.b).flatMap((c) => (c.k === "bin" && c.op === "=" && c.a.k === "sym" ? [c.a.name] : [])) : []);
  const vars = new Set<string>();
  const heads = new Set<string>();
  let selfCall = false;
  const visit = (x: Ast) => {
    if (!defined) for (const v of given(x)) vars.add(v);
    if (x.k !== "call") return x;
    if (!defined) for (const v of varArgs(x)) vars.add(v);
    if (/^[A-Za-z]\w*$/.test(RENAME_IN[x.f] ?? x.f) && !isCommand(x.f) && x.f !== "index") {
      heads.add(x.f);
      mapAst({ k: "list", items: x.args }, (y) => {
        if (y.k === "sym" && y.name === x.f) selfCall = true;
        return y;
      });
    }
    return x;
  };
  // The name being defined (Define f(x)=…, 3→a) isn't a call.
  if (head) mapAst(a.k === "define" ? a.rhs : a.k === "bin" && a.op === ":=" ? a.b : (a as { a: Ast }).a, visit);
  else mapAst(a, visit);
  if (selfCall) return "Error: Invalid implied multiply";
  const names = [...new Set([...vars, ...heads])].filter((n) => /^[A-Za-z]\w*$/.test(RENAME_IN[n] ?? n));
  if (!names.length) return a;
  const test = (n: string) => `ifte(type(${n})==DOM_IDENT or type(${n})==DOM_FUNC,0,1)`;
  const raw = await giac(`[${names.map((n) => test(RENAME_IN[n] ?? n)).join(",")}]`);
  const flags = raw.replace(/^(list)?\[|\]$/g, "").split(",").map((t) => t.trim());
  const stored = new Set(names.filter((_, k) => flags[k] === "1"));
  // a(2) with a stored: an error, as on the handheld (x(x+1) above stays "Invalid implied multiply").
  if ([...heads].some((h) => stored.has(h))) return "Error: That name holds a value, not a function";
  if (![...vars].some((v) => stored.has(v))) return a;
  const formal = (v: string) => sym(`${v}${FORMAL}`);
  const rename = (x: Ast, v: string) => mapAst(x, (y) => (y.k === "sym" && y.name === v ? formal(v) : y));
  // d(x²,x)|x=2: the | gives x its value, so x is renamed throughout, the | included.
  const entry = mapAst(a, (x) => given(x).reduce((y, v) => (stored.has(v) ? rename(y, v) : y), x));
  let refused = false;
  const out = mapAst(entry, (x) => {
    if (x.k !== "call") return x;
    const held = varArgs(x).filter((v) => stored.has(v));
    if (!held.length) return x;
    const [e, w, ...rest] = x.args;
    // Both of constructMat's are its own.
    if (x.f === "constructMat") return { ...x, args: x.args.map((y, i) => (i < 3 ? held.reduce(rename, y) : y)) };
    if (held.length > 1 || !e || !w) {
      refused = true;
      return x;
    }
    const v = held[0]!;
    if (w.k === "sym" && !BOUND_VARIABLE.has(x.f) && x.f !== "nDerivative" && !TWO_VARIABLES.has(x.f) && !((x.f === "∫" || x.f === "integral") && x.args.length >= 4))
      return { k: "bin", op: "|", a: { ...x, args: [rename(e, v), formal(v), ...rest] }, b: { k: "bin", op: "=", a: formal(v), b: sym(v) } };
    const at = x.f === "nDerivative" || x.f === "avgRC" || x.f === "centralDiff";
    if (at && w.k === "sym") return { ...x, args: [rename(e, v), { k: "bin", op: "=", a: formal(v), b: sym(v) }, ...rest] };
    // nDerivative(x²,x=2) and the bound commands: there the variable is only a name.
    const bound = BOUND_VARIABLE.has(x.f) || ((x.f === "∫" || x.f === "integral") && x.args.length >= 4) || at;
    if (bound) return { ...x, args: [rename(e, v), rename(w, v), ...rest] };
    refused = true;
    return x;
  });
  return refused ? "Error: Expected a variable name" : out;
}

/** Giac text with no variables and no decimals: a number made of integers, roots, π, ℯ and i. */
/** (√(5)−1)^2, a typed whole power of a sum of numbers and roots; not of π or ℯ. */
const rootPower = (a: Ast): boolean => a.k === "bin" && a.op === "^" && a.b.k === "num" && /^\d{1,2}$/.test(a.b.v) && a.a.k === "bin" && (a.a.op === "+" || a.a.op === "-") && has(a.a, (x) => x.k === "call" && x.f === "√") && !has(a.a, (x) => x.k === "sym" || (x.k === "call" && x.f !== "√"));

function isExactConstant(raw: string): boolean {
  const t = raw.replace(/=[^=]*\d\.\d*[^=]*$/, "");
  if (/\d\.|[[{"=<>]/.test(t)) return false;
  const words = t.match(/[A-Za-z_]\w*/g) ?? [];
  return words.every((w) => ["sqrt", "pi", "e", "i", "exp", "ln", "sin", "cos", "tan", "atan", "asin", "acos"].includes(w));
}

/**
 * fMin and fMax are global on the handheld: the least (greatest) value over
 * the domain, which may be at an end of an interval or at ±∞, with every
 * place it's reached. fMin(x³−6x²+9x+1,x) is x=−∞; with |0≤x≤4 it is
 * x=0 or x=3. Functions with parameters are left to the general path.
 *
 * The domain is the interval the condition gives, cut to where the function
 * is real (its implied domain): fMax(ln(x)/x,x) is x=ℯ, since ln(x)/x only
 * exists for x>0 and falls to −∞ at 0; fMin(√(x−1),x) is x=1. A pole is a
 * place too: fMin(1/x,x) is x=0, where 1/x falls to −∞ from the left.
 */
async function globalExtremum(a: Ast, giac: Giac, settings: Settings): Promise<Ast | null> {
  const [call, cond] = a.k === "bin" && a.op === "|" ? [a.a, a.b] : [a, undefined];
  if (!(call.k === "call" && (call.f === "fMin" || call.f === "fMax") && call.args.length === 2)) return null;
  const [fx, xv] = call.args;
  if (!fx || xv?.k !== "sym") return null;
  const t = (x: Ast) => translate(x, settings).giac;
  // A wave inside √(…), or with a parameter round it.
  if (waves(fx, xv.name) && (freeNames(fx).length > 1 || /√\(|ln\(|log\(/.test(print(fx)))) {
    const conditions = cond ? conjuncts(cond) : [];
    const own = conditions.filter((c) => uses(c, xv.name));
    const within = own.length ? `|${own.map((c) => print(c)).join(" and ")}` : "";
    const ask = async (line: string): Promise<Ast | null> => {
      const r = await evaluate(line, giac, { settings, values: true });
      if (!r.ok && /^Error: No m/.test(r.error)) throw new NoExtremum(call.f, xv.name);
      return r.ok && r.output.k === "bin" ? r.output : null;
    };
    const peeled = await peeledExtremum(
      fx,
      call.f,
      xv.name,
      conditions,
      (f, want) => ask(`${want}(${print(f)},${xv.name})${within}`),
      async (f) => Number((await giac(`evalf(${t(f)})`)).trim()),
      (f) => ask(`solve(${print(f)}=0,${xv.name})${within}`),
      async (f) => format(exact(await giac(`normal(${t(f)})`)), { hint: "plain", digits: settings.digits, angle: settings.angle }),
    );
    if (peeled) return peeled;
  }
  const F = t(fx);
  const X = t(xv);
  // The domain from the condition: a≤x≤b, x>a and x<b, in any mix.
  let lo: Bound | null = null;
  let hi: Bound | null = null;
  let loAst: Ast | null = null;
  let hiAst: Ast | null = null;
  const bound = (r: Ast): boolean => {
    if (r.k !== "bin") return false;
    if (r.op === "and") return bound(r.a) && bound(r.b);
    if (!["<", ">", "≤", "≥"].includes(r.op)) return false;
    // A chain a≤x≤b parses as (a≤x)≤b.
    if (r.a.k === "bin" && ["<", "≤"].includes(r.a.op) && r.a.b.k === "sym" && r.a.b.name === xv.name && ["<", "≤"].includes(r.op)) {
      lo = { v: t(r.a.a), closed: r.a.op === "≤" };
      hi = { v: t(r.b), closed: r.op === "≤" };
      [loAst, hiAst] = [r.a.a, r.b];
      return true;
    }
    const isX = (y: Ast) => y.k === "sym" && y.name === xv.name;
    const [other, upper] = isX(r.a) ? [r.b, ["<", "≤"].includes(r.op)] : isX(r.b) ? [r.a, [">", "≥"].includes(r.op)] : [null, false];
    if (!other) return false;
    const end = { v: t(other), closed: r.op === "≤" || r.op === "≥" };
    if (upper) [hi, hiAst] = [end, other];
    else [lo, loAst] = [end, other];
    return true;
  };
  if (cond && !bound(cond)) return null;
  const num = async (e: string): Promise<number> => {
    // A piecewise worked out at a point can print exact=decimal (3/8=0.375): the decimal is the value.
    const r = (await giac(`evalf(${e})`)).trim().replace(/^[^=<>]+=(?=[-+]?[\d.]+(e[-+]?\d+)?$)/, "");
    if (r === "+infinity") return Infinity;
    if (r === "-infinity") return -Infinity;
    // Unsigned infinity (ln(x)/x at 0, √(x−1) at −∞) is no real value: nothing to compare.
    const n = Number(r);
    return Number.isFinite(n) ? n : NaN;
  };
  const sign = call.f === "fMin" ? 1 : -1;
  const L = lo as Bound | null;
  const H = hi as Bound | null;
  const [loN, hiN] = [L ? await num(L.v) : -Infinity, H ? await num(H.v) : Infinity];
  if (Number.isNaN(loN) || Number.isNaN(hiN)) return null;
  // A user's function is worked out first so its domain and pieces show.
  let whole = fx;
  if (containsUserCall(fx)) {
    const ex = await evaluate(print(fx), giac, { settings });
    if (ex.ok) whole = ex.output;
  }
  // Nothing to vary: the handheld answers true, as it's least everywhere (|0≤x≤1 answers with the interval, below).
  if (!cond && !uses(whole, xv.name)) return sym("true");
  if (!L || !H) {
    const every = await periodicExtremum(
      whole,
      xv.name,
      { lo: L && { n: loN, closed: L.closed }, hi: H && { n: hiN, closed: H.closed } },
      (T) => globalExtremum({ k: "bin", op: "|", a: call, b: { k: "bin", op: "≤", a: { k: "bin", op: "≤", a: { k: "num", v: "0" }, b: xv }, b: T } }, giac, settings),
      async (raw, n) => format(exact(await giac(raw)), { hint: "plain", digits: settings.digits, decimal: hasDecimalIn(a), angle: settings.angle, counters: { c: 0, n: n - 1 } }),
      giac,
      settings,
      num,
      async () => {
        const { c, n } = await readCounters(giac);
        await giac(`cas_cnt_:=[${c},${n + 1}]`);
        return n + 1;
      },
    );
    if (every) return every;
  }
  // A domain with a parameter in it (√(x−a): x≥a) is left to the general path too.
  // Inside a numeric interval it is false: the interval searched, max(0,a)≤x≤5 for
  // fMin(√(x−a),x)|0≤x≤5, then has a parameter end, and the handheld answers false
  // for one (fMax(x*(k−x),x)|0<x<k). Giac throws on these, uncatchably.
  const box = { L, H, loN, hiN };
  // A wave that doesn't repeat (x·sin(x)) is looked along, to stand behind its answer.
  const wave = waves(whole, xv.name) && freeNames(whole).every((n) => n === xv.name);
  const look = async (from: number, step: number, count: number) =>
    (await giac(`evalf(makelist(unapply(subst(${F},${X},${from}+K_*(${step})),K_),0,${count}))`)).trim().replace(/^(list|seq)?\[|\]$/g, "").split(",").map((y) => Number(y.trim() || NaN));
  let pieces = await realPieces(t(whole), X, box, giac, num);
  // realPieces leaves a trig function whole: cut where it divides by 0, so tan(x)'s poles and sin(x)/x's gap are ends.
  const cuts: { v: string; n: number }[] = [];
  if (pieces?.length === 1 && pieces[0] === box && freeNames(whole).every((n) => n === xv.name)) {
    for (const d of divisors(whole)) {
      if (!uses(d, xv.name)) continue;
      const zero = await evaluate(`solve(${print(d)}=0,${xv.name})${cond ? `|${print(cond)}` : ""}`, giac, { settings, values: true });
      for (const x of (zero.ok && places(zero.output, xv.name)) || []) {
        const at = numericValue(x);
        if (at >= loN && at <= hiN && !cuts.some((c) => Math.abs(c.n - at) < 1e-9)) cuts.push({ v: t(x), n: at });
      }
    }
    if (cuts.length) {
      cuts.sort((p, q) => p.n - q.n);
      const stops = [{ b: L, n: loN }, ...cuts.map((c) => ({ b: { v: c.v, closed: false }, n: c.n })), { b: H, n: hiN }];
      pieces = stops.slice(1).flatMap((e, i) => (stops[i]!.n < e.n ? [{ L: stops[i]!.b, H: e.b, loN: stops[i]!.n, hiN: e.n }] : []));
    }
  }
  if (!pieces && cond && freeNames(whole).some((n) => n !== xv.name)) return sym("false");
  if (!pieces?.length) return null;
  const inside = (x: number) =>
    pieces.some((p) => (x > p.loN && x < p.hiN) || (x === p.loN && !!p.L?.closed) || (x === p.hiN && !!p.H?.closed));
  // A piece of a piecewise that is constant over part of the interval (4 for x>2 in
  // piecewise(-x,x<0,x^2,0≤x≤2,4,x>2) on −3≤x≤3) reaches its value everywhere there,
  // so it is one candidate, an interval. f′=0 all along it, and the points solve
  // finds there are samples of it, not places of their own.
  // (Not with a parameter in f: a branch x/k can't be compared with a flat 0.)
  const flats = cond && freeNames(whole).every((n) => n === xv.name) ? await flatPieces(whole, xv.name, box, settings, num) : [];
  const onFlat = (x: number) => flats.some((f) => x >= f.loN && x <= f.hiN);
  const cands: { at: string; value: number }[] = [];
  // The ends of each piece, open ones too (the handheld reports x=1 for x>1),
  // unless the function isn't real there (x·ln(x) at x=−2). At a pole the value
  // is the one-sided limit from inside: sin(3x)−1/(x−π/6)² on [−π/6,π/6) goes
  // to −∞ at π/6, so its max is x=−π/6, not π/6 (Giac's subst gives unsigned infinity).
  const ends: { at: string; value: number; open?: boolean }[] = [];
  const beside = async (at: string, dir: number): Promise<number> => {
    if (settings.angle === "rad") return num(`limit(${F},${X},${at},${dir})`);
    // Giac's limits are for radians only: the values closing in, growing without end or settling.
    const [far, near] = [await num(`subst(${F},${X},${at}+${dir}*1e-3)`), await num(`subst(${F},${X},${at}+${dir}*1e-6)`)];
    return Math.abs(near) > 100 * Math.abs(far) ? Math.sign(near) * Infinity : near;
  };
  for (const p of pieces) {
    // Unbounded sides: the limit at ±∞.
    if (!p.L) ends.push({ at: "-inf", value: await num(`limit(${F},${X},-inf)`) });
    if (!p.H) ends.push({ at: "inf", value: await num(`limit(${F},${X},inf)`) });
    for (const [end, dir] of [[p.L, 1], [p.H, -1]] as const) {
      if (!end) continue;
      let value = await num(`subst(${F},${X},${end.v})`);
      if (!Number.isFinite(value)) value = await beside(end.v, dir);
      ends.push({ at: end.v, value, open: [L, H].some((e) => e && !e.closed && e.v === end.v) });
    }
  }
  const answer = async (xs: string[]) => {
    const keyed = await Promise.all(xs.map(async (x) => ({ x, n: x === "-inf" ? -Infinity : x === "inf" ? Infinity : await num(x) })));
    keyed.sort((p, q) => p.n - q.n);
    // One place written two ways (a critical point at an end of the domain) is shown once.
    const same = (p: number, q: number) => p === q || (Number.isFinite(p) && Math.abs(p - q) <= 1e-12 * Math.max(1, Math.abs(p)));
    const once = keyed.filter((k, i) => i === 0 || !same(k.n, keyed[i - 1]!.n));
    const raw = await giac(`[${once.map((k) => `${X}=${k.x}`).join(",")}]`);
    return format(raw, { hint: "solve", vars: [xv.name], digits: settings.digits, listify: true, decimal: hasDecimalIn(a) });
  };
  // A limit of −∞ (fMin) wins outright, parameters or not.
  if (wave)
    for (const e of ends)
      if ((e.at === "inf" || e.at === "-inf") && sign * e.value === -Infinity && !(await goesTo(sign, e.at === "inf" ? 1 : -1, look))) e.value = NaN;
  const unbounded = ends.filter((c) => sign * c.value === -Infinity);
  const out = unbounded.some((c) => c.at === "inf" || c.at === "-inf") ? unbounded.filter((c) => !c.open) : unbounded;
  if (unbounded.length) return answer([...new Set(out.map((c) => c.at))]);
  // Critical points: with a domain, through the calculator's own solve (trig's
  // general solutions are then cut to the interval); without, Giac's.
  let roots: string[];
  // Places that repeat, of a function that doesn't (ℯ^(−x)·sin(x), (1−cos(x))/x^2): a run of each is compared.
  const sampled = new Map<string, boolean>();
  const families: { v: Ast; n: string; run: { k: number; x: string }[] }[] = [];
  const some = (v: Ast): string[] => {
    const n = freeNames(v).find((x) => /^n\d+$/.test(x));
    if (!n) return [t(v)];
    const run = Array.from({ length: 17 }, (_, i) => i - 8).map((k) => ({ k, x: t(mapAst(v, (y) => (y.k === "sym" && y.name === n ? { k: "num", v: String(k) } : y))) }));
    run.forEach(({ k, x }) => sampled.set(x, Math.abs(k) === 8));
    families.push({ v, n, run });
    return run.map(({ x }) => x);
  };
  if (cond) {
    const sub = await evaluate(`solve(d(${print(fx)},${xv.name})=0,${xv.name})|${print(cond)}`, giac, { settings, values: true });
    if (!sub.ok) return null;
    const vals: Ast[] = [];
    const walk = (x: Ast): void => {
      if (x.k === "bin" && x.op === "or") {
        walk(x.a);
        walk(x.b);
      }
      else if (x.k === "bin" && x.op === "=" && !relational(x.b)) vals.push(x.b);
      else if (x.k === "bin" && x.op === "and" && x.a.k === "bin" && x.a.op === "=") walk(x.a);
    };
    if (!(sub.output.k === "sym" && sub.output.name === "false")) walk(sub.output);
    // f′ is 0 throughout (fMax(2,x)|0≤x≤1, abs(x−1)+abs(x+1) on [−1,1]): every place is the
    // greatest and the least, and the handheld answers with the interval itself, 0≤x≤1.
    if (sub.output.k === "sym" && sub.output.name === "true") return flat(xv, L, H, loAst, hiAst);
    if (!(sub.output.k === "sym" && sub.output.name === "false") && !vals.length && !flats.length) return null;
    roots = vals.flatMap(some);
  } else {
    // Through evaluate() as well, so a cubic derivative can't reach Giac's exact solver (numericRoots).
    const sub = await evaluate(`solve(d(${print(fx)},${xv.name})=0,${xv.name})`, giac, { settings, values: true });
    if (!sub.ok) return null;
    const vals: Ast[] = [];
    const walk = (x: Ast): void => {
      if (x.k === "bin" && x.op === "or") {
        walk(x.a);
        walk(x.b);
      }
      else if (x.k === "bin" && x.op === "=" && !relational(x.b)) vals.push(x.b);
    };
    if (!(sub.output.k === "sym" && sub.output.name === "false")) walk(sub.output);
    roots = vals.flatMap(some);
  }
  for (const r of roots) {
    // solve can give the flat itself as a "root" in x ((1>x) for 2 on x<1): the flat stands for it.
    if (flats.length && new RegExp(`(^|[^\\w])${X.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\w]|$)`).test(r)) continue;
    const x = await num(r);
    // √((2·n+1)·π/2) isn't real for n<0.
    if (Number.isNaN(x) && sampled.has(r)) continue;
    // A critical point with a parameter in it ((a+b)/2) is left to the symbolic path.
    if (Number.isNaN(x)) return null;
    if (!inside(x) || onFlat(x)) continue;
    // A numeric root closing in on a gap (sin(x)/x's 3.6E−8) is the gap, an end already.
    if (cuts.some((c) => Math.abs(c.n - x) < 1e-6)) continue;
    cands.push({ at: r, value: await num(`subst(${F},${X},${r})`) });
  }
  // Corners of abs(…) and the edges of √(…) and ln(…)'s domains, where f′ doesn't exist,
  // and the cusp of a fractional power (x^(2/3) at 0).
  const edges: Ast[] = [];
  const fraction = (e: Ast): boolean => {
    const v = e.k === "num" ? Number(e.v) : e.k === "bin" && e.op === "/" && e.a.k === "num" && e.b.k === "num" ? Number(e.a.v) / Number(e.b.v) : NaN;
    return Number.isFinite(v) && v > 0 && !Number.isInteger(v);
  };
  mapAst(fx, (y) => {
    if (y.k === "call" && ["abs", "√", "ln", "log"].includes(y.f) && y.args[0]) edges.push(y.args[0]);
    if (y.k === "call" && y.f === "root" && y.args[0]) edges.push(y.args[0]);
    if (y.k === "bin" && y.op === "^" && fraction(y.b)) edges.push(y.a);
    return y;
  });
  for (const inner of edges) {
    const sub = await evaluate(`solve(${print(inner)}=0,${xv.name})${cond ? `|${print(cond)}` : ""}`, giac, { settings, values: true });
    if (!sub.ok) continue;
    const vals: Ast[] = [];
    const walk = (x: Ast): void => {
      if (x.k === "bin" && x.op === "or") {
        walk(x.a);
        walk(x.b);
      }
      else if (x.k === "bin" && x.op === "=") vals.push(x.b);
    };
    walk(sub.output);
    for (const at of vals.flatMap(some)) {
      const x = await num(at);
      // An edge at an open end (ln(x) at 0) is that end, worked out from inside.
      if (Number.isNaN(x) || !inside(x)) continue;
      cands.push({ at, value: await num(`subst(${F},${X},${at})`) });
    }
  }
  // Where the pieces of a piecewise meet (the top of piecewise(x,x<1,2−x,x≥1) is x=1).
  const joins: Ast[] = [];
  const meets = (c: Ast): void => {
    if (c.k !== "bin") return;
    if (c.op === "and" || c.op === "or") return (meets(c.a), meets(c.b));
    if (!["<", ">", "≤", "≥"].includes(c.op)) return;
    if (c.a.k === "bin" && ["<", ">", "≤", "≥"].includes(c.a.op)) return (meets(c.a), meets({ k: "bin", op: c.op, a: c.a.b, b: c.b }));
    if (c.a.k === "sym" && c.a.name === xv.name) joins.push(c.b);
    else if (c.b.k === "sym" && c.b.name === xv.name) joins.push(c.a);
  };
  mapAst(whole, (y) => {
    if (y.k === "call" && y.f === "piecewise") for (let i = 1; i < y.args.length; i += 2) meets(y.args[i]!);
    if (y.k === "bin" && y.op === "|") meets(y.b);
    return y;
  });
  for (const j of joins) {
    const at = t(j);
    const x = await num(at);
    if (Number.isNaN(x) || !inside(x)) continue;
    cands.push({ at, value: await num(`subst(${F},${X},${at})`) });
  }
  cands.push(...ends);
  const real = cands.filter((c) => !Number.isNaN(c.value));
  if (!real.length) return null;
  const best = Math.min(...real.map((c) => sign * c.value), ...flats.map((f) => sign * f.value));
  const tol = Number.isFinite(best) ? 1e-9 * Math.max(1, Math.abs(best)) : 0;
  const wins = (v: number) => (Number.isFinite(best) ? Math.abs(sign * v - best) <= tol : sign * v === best);
  let winners = real.filter((c) => wins(c.value));
  // x·ℯ^(−x) for x>0 closes in on 0 at both ends, and x=0 isn't in it: only x=∞ is said.
  if (winners.some((c) => c.at === "inf" || c.at === "-inf")) winners = winners.filter((c) => !ends.some((e) => e === c && e.open));
  if (wave && Number.isFinite(best) && (await beaten(sign * best, sign, loN, hiN, look))) throw new NoExtremum(call.f, xv.name);
  // One of a run is the answer if it's the only one and further on is worse; if not, the rule they keep is.
  if (winners.some((c) => sampled.get(c.at)) || (winners.length > 1 && winners.some((c) => sampled.has(c.at)))) {
    const fams: Family[] = [];
    for (const f of families) {
      const at: Family["at"] = [];
      for (const p of f.run) at.push({ k: p.k, x: await num(p.x), inside: cands.some((c) => c.at === p.x && !Number.isNaN(c.value)), wins: winners.some((c) => c.at === p.x) });
      fams.push({ v: f.v, n: f.n, at });
    }
    const rule = await familyPlaces(fams, xv.name, async (e) => {
      const r = await evaluate(print(e), giac, { settings });
      return r.ok ? r.output : null;
    });
    if (!rule) throw new NoExtremum(call.f, xv.name);
    const alone: string[] = [];
    for (const c of winners) {
      if (sampled.has(c.at)) continue;
      const x = await num(c.at);
      if (!rule.at.some((y) => Math.abs(x - y) < 1e-6 * Math.max(1, Math.abs(y)))) alone.push(c.at);
    }
    return [...rule.out, ...(alone.length ? [await answer(alone)] : [])].reduce((l, r) => bin("or", l, r));
  }
  const level = flats.filter((f) => wins(f.value));
  if (!level.length) return answer([...new Set(winners.map((c) => c.at))]);
  // The greatest value is reached on a flat piece: the answer is that interval, closed at an
  // end that is a winning place too. For piecewise(-x,x<0,x^2,0≤x≤2,4,x>2) on −3≤x≤3 that is
  // 2, where x² reaches 4, so 2≤x≤3; points elsewhere stay x=….
  const points: { n: number; e: Ast }[] = [];
  for (const c of winners) {
    const n = c.at === "-inf" ? -Infinity : c.at === "inf" ? Infinity : await num(c.at);
    const f = level.find((p) => n >= p.loN && n <= p.hiN);
    if (f) {
      if (n === f.loN && f.L) f.L = { ...f.L, closed: true };
      if (n === f.hiN && f.H) f.H = { ...f.H, closed: true };
    } else if (!points.some((p) => p.n === n)) points.push({ n, e: { k: "bin", op: "=", a: xv, b: await shown(c.at) } });
  }
  for (const f of level) {
    const end = async (b: Bound | null, n: number) => ({ at: b ? await shown(b.v) : sym(n < 0 ? "-∞" : "∞"), closed: !!b?.closed });
    points.push({ n: f.loN, e: interval(await end(f.L, f.loN), await end(f.H, f.hiN), xv) });
  }
  points.sort((p, q) => p.n - q.n);
  return points.map((p) => p.e).reduce((p, q) => ({ k: "bin", op: "or", a: p, b: q }));
  async function shown(v: string): Promise<Ast> {
    return format(await giac(v), { hint: "plain", digits: settings.digits, decimal: hasDecimalIn(a) });
  }
}

/**
 * The pieces of a piecewise f that don't depend on x, cut to the interval
 * `box`, each with its value: for piecewise(-x,x<0,x^2,0≤x≤2,4,x>2) on
 * −3≤x≤3, 4 on 2<x≤3. Giac keeps the first branch whose condition holds and
 * writes the last as "otherwise" (piecewise(-x,x<0,x^2,0≤x≤2,4)), so each
 * branch's place is its condition less the earlier ones'. Conditions must be
 * intervals in x.
 */
async function flatPieces(f: Ast, x: string, box: Piece, settings: Settings, num: (e: string) => Promise<number>): Promise<(Piece & { value: number })[]> {
  if (!(f.k === "call" && f.f === "piecewise")) return [];
  type End = { n: number; b: Bound | null };
  type Span = { lo: End; hi: End };
  const closed = (e: End) => !!e.b?.closed;
  // [lo,hi] less `cut`, as zero, one or two spans.
  const less = (s: Span, cut: Span): Span[] => {
    const apart = cut.hi.n < s.lo.n || cut.lo.n > s.hi.n || (cut.hi.n === s.lo.n && !(closed(cut.hi) && closed(s.lo))) || (cut.lo.n === s.hi.n && !(closed(cut.lo) && closed(s.hi)));
    if (apart) return [s];
    const out: Span[] = [];
    const flip = (e: End): End => ({ n: e.n, b: e.b && { ...e.b, closed: !e.b.closed } });
    if (s.lo.n < cut.lo.n || (s.lo.n === cut.lo.n && closed(s.lo) && !closed(cut.lo))) out.push({ lo: s.lo, hi: flip(cut.lo) });
    if (cut.hi.n < s.hi.n || (cut.hi.n === s.hi.n && closed(s.hi) && !closed(cut.hi))) out.push({ lo: flip(cut.hi), hi: s.hi });
    return out;
  };
  const whole: Span = { lo: { n: box.loN, b: box.L }, hi: { n: box.hiN, b: box.H } };
  const earlier: Span[] = [];
  const out: (Piece & { value: number })[] = [];
  for (let k = 0; k < f.args.length; k += 2) {
    const [body, when] = [f.args[k]!, f.args[k + 1]];
    let own: Span = whole;
    if (when) {
      const d = domainOf(when, x, settings);
      if (!d) return [];
      const lo = d.lo ? { n: await num(d.lo.v), b: d.lo } : { n: -Infinity, b: null };
      const hi = d.hi ? { n: await num(d.hi.v), b: d.hi } : { n: Infinity, b: null };
      if (Number.isNaN(lo.n) || Number.isNaN(hi.n)) return [];
      own = { lo, hi };
    }
    // The condition cut to the box (the tighter end on each side), less the earlier conditions.
    let spans: Span[] = [
      {
        lo: own.lo.n > whole.lo.n || (own.lo.n === whole.lo.n && !closed(own.lo)) ? own.lo : whole.lo,
        hi: own.hi.n < whole.hi.n || (own.hi.n === whole.hi.n && !closed(own.hi)) ? own.hi : whole.hi,
      },
    ];
    for (const e of earlier) spans = spans.flatMap((sp) => less(sp, e));
    earlier.push(own);
    if (freeNames(body).length) continue;
    const value = await num(translate(body, settings).giac);
    if (!Number.isFinite(value)) continue;
    // A single point (x=2 between x<2 and x>2) is a place like any other, not a piece.
    for (const sp of spans) if (sp.lo.n < sp.hi.n) out.push({ L: sp.lo.b, H: sp.hi.b, loN: sp.lo.n, hiN: sp.hi.n, value });
  }
  return out;
}

/** The variables in an expression, constants (π, ℯ, i, ∞) left out. */
function freeNames(e: Ast): string[] {
  const names = new Set<string>();
  mapAst(e, (y) => {
    if (y.k === "sym" && !CONSTANT_NAMES.has(y.name)) names.add(y.name);
    return y;
  });
  return [...names];
}

/**
 * d(f(x),x)|x=c where f is a piecewise: the handheld gives the derivative
 * only where there is one. d(piecewise(ℯ^x,x<0,1-x,x≥0),x)|x=0 is undef
 * on the handheld (the slopes either side are 1 and −1),
 * while d(piecewise(x^2,x<1,2x-1,x≥1),x)|x=1 is 2 (on the handheld too,
 * slope 2 on both sides). Giac differentiates the branch that holds at c and
 * gave −1. So at a break point f′(c) is undef unless f is continuous there and
 * f′'s one-sided limits agree; then, and away from the break points, the
 * usual path answers. With a parameter in the limits (a·x+b) it can't tell.
 */
async function breakDerivative(a: Ast, giac: Giac, settings: Settings): Promise<EvalResult | null> {
  if (!(a.k === "bin" && a.op === "|" && a.a.k === "call" && (a.a.f === "d" || a.a.f === "derivative") && a.a.args.length === 2)) return null;
  const [E, xv] = a.a.args as [Ast, Ast];
  const c = a.b;
  if (!(xv.k === "sym" && c.k === "bin" && c.op === "=" && c.a.k === "sym" && c.a.name === xv.name)) return null;
  const t = (x: Ast) => translate(x, settings).giac;
  const [F, X, C] = [t(E), t(xv), t(c.b)];
  if (!(await giac(F)).includes("piecewise")) return null;
  // Limits only: subst of a piecewise where no case applies throws.
  const raw = (await giac(`evalf([limit(diff(${F},${X}),${X},${C},-1),limit(diff(${F},${X}),${X},${C},1),limit(${F},${X},${C},-1),limit(${F},${X},${C},1)])`)).trim();
  const parts = raw.replace(/^(list)?\[|\]$/g, "").split(",").map((p) => p.trim());
  if (parts.length !== 4 || parts.some((p) => /[a-z]/i.test(p.replace(/^[-+]?infinity$|^undef$/, "")))) return null;
  const [l, r, fl, fr] = parts.map(Number) as [number, number, number, number];
  const same = (p: number, q: number) => Number.isFinite(p) && Number.isFinite(q) && Math.abs(p - q) <= 1e-9 * Math.max(1, Math.abs(p), Math.abs(q));
  if (same(l, r) && same(fl, fr)) return null;
  return { ok: true, input: a, output: sym("undef"), outputText: "undef" };
}

/** The interval a condition gives, written as the handheld writes it: 0≤x≤1, x≥0. */
function flat(x: Ast, L: Bound | null, H: Bound | null, lo: Ast | null, hi: Ast | null): Ast | null {
  const lower: Ast | null = L && lo ? { k: "bin", op: L.closed ? "≤" : "<", a: lo, b: x } : null;
  if (lower && H && hi) return { k: "bin", op: H.closed ? "≤" : "<", a: lower, b: hi };
  if (lower) return { k: "bin", op: L!.closed ? "≥" : ">", a: x, b: lo! };
  if (H && hi) return { k: "bin", op: H.closed ? "≤" : "<", a: x, b: hi };
  return null;
}

type Bound = { v: string; closed: boolean };
type Piece = { L: Bound | null; H: Bound | null; loN: number; hiN: number };

/**
 * The interval `box` cut to where the function W (Giac text) is real, as
 * pieces: Giac's domain() gives x>0 for ln(x)/x, x≠0 (two pieces) for 1/x,
 * [x≤−2, 2≤x<5] for √(x²−4)+ln(5−x). Null when an end has a parameter in it.
 * The box stays whole for a periodic function, whose domain Giac gives over
 * one period only (domain(√(sin(x)),x) is 0≤x≤π).
 * x^(2/3) is real for x<0 on the handheld, so a power with an odd
 * denominator keeps the box whole as well.
 */
async function realPieces(W: string, X: string, box: Piece, giac: Giac, num: (e: string) => Promise<number>): Promise<Piece[] | null> {
  if (/\b(sin|cos|tan|sec|csc|cot)\(/.test(W) || /\^\(-?\d+\/\d*[13579]\)/.test(W)) return [box];
  const raw = (await giac(`domain(${W},${X})`)).trim();
  if (raw === X) return [box];
  const depth0 = (s: string, sep: string): string[] => {
    const out: string[] = [];
    let d = 0;
    let start = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === "(" || c === "[") d++;
      else if (c === ")" || c === "]") d--;
      else if (d === 0 && s.startsWith(sep, i)) {
        out.push(s.slice(start, i));
        start = i + sep.length;
      }
    }
    out.push(s.slice(start));
    return out.map((p) => p.trim());
  };
  // The first bracket closes at the last character: ((x>=-2) and (x<=2)), [x<0,x>0].
  const wrapped = (s: string): boolean => {
    let d = 0;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === "(" || s[i] === "[") d++;
      else if (s[i] === ")" || s[i] === "]") d--;
      if (d === 0) return i > 0 && i === s.length - 1;
    }
    return false;
  };
  const bare = (s: string): string => {
    let r = s.trim();
    while (wrapped(r)) r = r.slice(1, -1).trim();
    return r;
  };
  const pieces: Piece[] = [];
  const name = X.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const xFirst = new RegExp(`^${name}(>=|<=|<>|>|<)(.+)$`);
  const xLast = new RegExp(`^(.+?)(>=|<=|<>|>|<)${name}$`);
  const flip: Record<string, string> = { ">": "<", "<": ">", ">=": "<=", "<=": ">=", "<>": "<>" };
  for (const part of depth0(bare(raw), ",")) {
    let lo = { b: box.L, n: box.loN };
    let hi = { b: box.H, n: box.hiN };
    const holes: { v: string; n: number }[] = [];
    for (const atom of depth0(bare(part), " and ").map(bare)) {
      const m = xFirst.exec(atom);
      const r = m ? null : xLast.exec(atom);
      if (!m && !r) return [box];
      const [op, v] = m ? [m[1]!, m[2]!.trim()] : [flip[r![2]!]!, r![1]!.trim()];
      const n = await num(v);
      if (!Number.isFinite(n)) return null;
      const closed = op === ">=" || op === "<=";
      if (op === "<>") holes.push({ v, n });
      // The tighter end wins; at the same place, the open one.
      else if (op[0] === ">" && (n > lo.n || (n === lo.n && !closed))) lo = { b: { v, closed }, n };
      else if (op[0] === "<" && (n < hi.n || (n === hi.n && !closed))) hi = { b: { v, closed }, n };
    }
    // Split at the holes inside: each side of x≠0 is a piece of its own, open there.
    const cuts = [...new Map(holes.filter((h) => h.n > lo.n && h.n < hi.n).map((h) => [h.n, h])).values()].sort((p, q) => p.n - q.n);
    const stops = [lo, ...cuts.map((h) => ({ b: { v: h.v, closed: false }, n: h.n })), hi];
    for (let i = 0; i + 1 < stops.length; i++) {
      const [s, e] = [stops[i]!, stops[i + 1]!];
      // Closed ends that sit on a hole (x≥0 and x≠0) open.
      const opened = (b: Bound | null, n: number) => (b && holes.some((h) => h.n === n) ? { ...b, closed: false } : b);
      const piece = { L: opened(s.b, s.n), H: opened(e.b, e.n), loN: s.n, hiN: e.n };
      if (piece.loN < piece.hiN || (piece.loN === piece.hiN && piece.L?.closed && piece.H?.closed)) pieces.push(piece);
    }
  }
  return pieces;
}

/** A call to a function the user defined (f(x)), not one of the handheld's. */
function containsUserCall(a: Ast): boolean {
  let found = false;
  mapAst(a, (y) => {
    if (y.k === "call" && !isCommand(y.f)) found = true;
    return y;
  });
  return found;
}

const UNSUMMED = new Set(["Σ", "sumSeq", "Π", "d", "derivative"]);

/**
 * nDerivative(f,x=a) is d(f,x) at a, exact where a is, as on the handheld:
 * nDerivative(√(x),x=4) is 1/4, and undef at a corner. With no place it's
 * given back as typed, and nDerivative(f,x)|x=a is at a.
 */
async function slopeAt(input: Ast, run: (t: string) => Promise<EvalResult>): Promise<EvalResult | null> {
  const call = core(input);
  if (call.k === "call" && call.f === "nDerivative" && call.args.length > 1 && call.args[1]!.k === "sym") {
    if (call === input) return { ok: true, input, output: input, outputText: print(input) };
    const r = await run(print({ ...(input as Extract<Ast, { k: "bin" }>), a: { ...call, f: "d" } }));
    return r.ok ? { ...r, input } : r;
  }
  if (call !== input || call.k !== "call" || call.f !== "nDerivative") return null;
  const [f, at, order] = call.args;
  if (!f || !(at?.k === "bin" && at.op === "=" && at.a.k === "sym")) return null;
  if (order && !(order.k === "num" && ["1", "2"].includes(order.v))) return { ok: false, input, error: "Error: Domain error" };
  const r = await run(print({ k: "bin", op: "|", a: { k: "call", f: "d", args: [f, at.a, ...(order ? [order] : [])] }, b: at }));
  if (!r.ok) return r;
  // With no slope to write, d(k!,k), it's worked out in decimals.
  if (has(r.output, (x) => x.k === "call" && x.f === "d")) return null;
  return r.outputText.includes("±") ? { ok: true, input, output: sym("undef"), outputText: "undef" } : { ...r, input };
}

/** A condition rather than a value: solve of a piecewise's derivative can answer x=(0>x). */
function relational(a: Ast): boolean {
  let found = false;
  mapAst(a, (y) => {
    if ((y.k === "bin" && ["<", ">", "≤", "≥", "≠", "=", "and", "or"].includes(y.op)) || y.k === "not") found = true;
    return y;
  });
  return found;
}

function hasDecimalIn(a: Ast): boolean {
  let found = false;
  mapAst(a, (x) => {
    if (x.k === "num" && /[.E]/.test(x.v)) found = true;
    return x;
  });
  return found;
}

async function readCounters(giac: Giac): Promise<{ c: number; n: number }> {
  const raw = (await giac("cas_cnt_")).trim();
  const m = /^\[(\d+),(\d+)\]$/.exec(raw.replace(/\s/g, ""));
  return m ? { c: Number(m[1]), n: Number(m[2]) } : { c: 0, n: 0 };
}

/**
 * A solution that is a ratio of sums of logs is written with each side one
 * log, as the handheld does: solve(10^x=20,x) is x=ln(20)/ln(10), where
 * Giac gives (2·ln(2)+ln(5))/(ln(2)+ln(5)), and solve(2^x=3^(x−1),x) is
 * x=ln(3)/ln(3/2) (a log of a fraction below 1 is turned over, its sign
 * going to the top).
 */
async function collectLogs(a: Ast, giac: Giac, settings: Settings): Promise<Ast> {
  if (a.k === "bin" && (a.op === "or" || a.op === "and")) {
    const [l, r] = [await collectLogs(a.a, giac, settings), await collectLogs(a.b, giac, settings)];
    return l === a.a && r === a.b ? a : { ...a, a: l, b: r };
  }
  if (!(a.k === "bin" && a.op === "=")) return a;
  let v = a.b;
  let negative = false;
  if (v.k === "neg") [v, negative] = [v.a, true];
  if (!(v.k === "bin" && v.op === "/")) return a;
  const logs = (x: Ast): boolean => {
    let ln = false;
    let other = false;
    mapAst(x, (y) => {
      if (y.k === "call" && y.f === "ln") ln = true;
      else if (y.k === "sym" || (y.k === "call" && y.f !== "ln")) other = true;
      return y;
    });
    return ln && !other;
  };
  const sum = (x: Ast): boolean => {
    const y = x.k === "neg" ? x.a : x;
    return y.k === "bin" && (y.op === "+" || y.op === "-");
  };
  if (!logs(v.a) || !logs(v.b) || !(sum(v.a) || sum(v.b))) return a;
  const one = async (x: Ast): Promise<Ast> => format((await giac(`lncollect(${toGiac(x, settings)})`)).replace(/=[^=]*$/, ""), { hint: "plain", digits: settings.digits });
  let [top, bottom] = [await one(v.a), await one(v.b)];
  if (!(bottom.k === "call" && bottom.f === "ln") && !(bottom.k === "neg" && bottom.a.k === "call")) return a;
  if (bottom.k === "neg") [bottom, negative] = [bottom.a, !negative];
  const arg = (bottom as { args: Ast[] }).args[0]!;
  if (arg.k === "bin" && arg.op === "/" && arg.a.k === "num" && arg.b.k === "num" && Number(arg.a.v) < Number(arg.b.v)) {
    bottom = { ...(bottom as Ast & { k: "call" }), args: [{ ...arg, a: arg.b, b: arg.a }] };
    negative = !negative;
  }
  if (top.k === "neg") [top, negative] = [top.a, !negative];
  const ratio: Ast = { k: "bin", op: "/", a: top, b: bottom };
  return { ...a, b: negative ? { k: "neg", a: ratio } : ratio };
}

/**
 * The handheld's exact values of sin, cos and tan at multiples of π/12 and
 * π/8, in its own forms: sin(π/12) is (√3−1)·√2/4 and tan(π/8) is (√8−2)/2,
 * where Giac writes (√6−√2)/4 and √2−1. As a whole entry only: inside a
 * bigger expression the value is worked like any other.
 */
const TRIG_TABLE: Record<string, Record<string, string>> = {
  "1/12": { sin: "(√(3)-1)*√(2)/4", cos: "(√(3)+1)*√(2)/4", tan: "-(√(3)-2)" },
  "5/12": { sin: "(√(3)+1)*√(2)/4", cos: "(√(3)-1)*√(2)/4", tan: "√(3)+2" },
  "1/8": { sin: "√(2-√(2))/2", cos: "√(√(2)+2)/2", tan: "(√(8)-2)/2" },
  "3/8": { sin: "√(√(2)+2)/2", cos: "√(2-√(2))/2", tan: "(√(8)+2)/2" },
};

async function exactTrigValue(input: Ast, a: Ast, giac: Giac, settings: Settings): Promise<EvalResult | null> {
  if (!(a.k === "call" && ["sin", "cos", "tan"].includes(a.f) && a.args.length === 1) || settings.mode === "approx") return null;
  if (freeNames(a.args[0]!).length) return null;
  const turn = `(${toGiac(a.args[0]!, settings)})/${settings.angle === "deg" ? 180 : settings.angle === "grad" ? 200 : "pi"}`;
  const m = /^(-?\d+)(?:\/(\d+))?$/.exec((await giac(`normal(${turn})`)).trim().replace(/=.*$/, ""));
  if (!m) return null;
  // The angle as p/q of π, brought into [0, 2), then its reference angle in the first
  // quadrant (π−θ, θ−π or 2π−θ) and the sign the quadrant gives the function.
  let [p, q] = [Number(m[1]), Number(m[2] ?? 1)];
  if (![8, 12].includes(q)) return null;
  p = ((p % (2 * q)) + 2 * q) % (2 * q);
  const quadrant = Math.floor((2 * p) / q);
  const ref = [p, q - p, p - q, 2 * q - p][quadrant]!;
  const negative: Record<string, boolean[]> = { sin: [false, false, true, true], cos: [false, true, true, false], tan: [false, true, false, true] };
  const sign = negative[a.f]![quadrant] ? -1 : 1;
  const gcd = (x: number, y: number): number => (y ? gcd(y, x % y) : x);
  const d = gcd(ref, q);
  const text = TRIG_TABLE[`${ref / d}/${q / d}`]?.[a.f];
  if (!text) return null;
  let output = parse(text);
  if (sign < 0) output = output.k === "neg" ? output.a : { k: "neg", a: output };
  return { ok: true, input, output, outputText: print(output) };
}

/**
 * General solutions (x = n·P + c) as the handheld writes them: a family
 * that repeats another (2·n·π−π/2 and 2·n·π+3·π/2) goes, and for a cosine
 * equation, or a trig function of more than the variable itself, each
 * family is one fraction: solve(cos(x)=0,x) is x=(2·n1−1)·π/2 and
 * solve(sin(2x)=1/2,x) is x=(12·n1+1)·π/12 or x=(12·n1+5)·π/12, while
 * solve(sin(x)=1/2,x) stays x=2·n1·π+π/6 or x=2·n1·π+5·π/6. A single
 * family's offset is taken in (−P, 0], as the handheld's is.
 */
function periodicFamilies(call: Ast, out: Ast): Ast {
  if (!(call.k === "call" && call.f === "solve" && call.args[1]?.k === "sym")) return out;
  const v = call.args[1].name;
  const sols: Ast[] = [];
  const walk = (y: Ast): boolean => {
    if (y.k === "bin" && y.op === "or") return walk(y.a) && walk(y.b);
    sols.push(y);
    return true;
  };
  walk(out);
  const piFrac = (x: number): PiFrac | null => {
    const t = x / Math.PI;
    for (let q = 1; q <= 720; q++) if (Math.abs(Math.round(t * q) - t * q) < 1e-9) return frac(Math.round(t * q), q);
    return null;
  };
  type Fam = { n: string; P: PiFrac; c: PiFrac };
  const fams: Fam[] = [];
  for (const y of sols) {
    if (!(y.k === "bin" && y.op === "=" && y.a.k === "sym" && y.a.name === v)) return out;
    const ns = freeNames(y.b).filter((x) => /^n\d+$/.test(x));
    if (ns.length !== 1 || freeNames(y.b).length !== 1) return out;
    const at = (k: number) => numericValue(mapAst(y.b, (z) => (z.k === "sym" && z.name === ns[0] ? { k: "num", v: String(k) } : z)));
    const [c, P] = [piFrac(at(0)), piFrac(at(1) - at(0))];
    if (!c || !P || P.p === 0) return out;
    fams.push({ n: ns[0]!, P: P.p < 0 ? frac(-P.p, P.q) : P, c });
  }
  const same = (f: Fam, g: Fam) => {
    if (f.P.p !== g.P.p || f.P.q !== g.P.q) return false;
    const d = (f.c.p * g.c.q - g.c.p * f.c.q) / (f.c.q * g.c.q);
    const k = d / (f.P.p / f.P.q);
    return Math.abs(k - Math.round(k)) < 1e-9;
  };
  const kept = fams.filter((f, i) => !fams.slice(0, i).some((g) => same(f, g)));
  const names = new Set<string>();
  let plain = true;
  mapAst(call.args[0]!, (z) => {
    if (z.k === "call" && ["sin", "cos", "tan"].includes(z.f)) {
      names.add(z.f);
      if (!(z.args[0]?.k === "sym" && z.args[0].name === v)) plain = false;
    }
    return z;
  });
  const combine = (names.size === 1 && names.has("cos")) || (!plain && names.size > 0);
  if (!combine && kept.length === sols.length) return out;
  const text = (f: Fam): string => familyText(f.n, f.P, kept.length === 1 ? intoPeriod(f.c, f.P) : f.c);
  if (combine) kept.sort((f, g) => f.c.p / f.c.q - g.c.p / g.c.q);
  const parts: Ast[] = combine ? kept.map((f) => parse(`${v}=${text(f)}`)) : sols.filter((_, i) => kept.includes(fams[i]!));
  return parts.reduce((l, r): Ast => ({ k: "bin", op: "or", a: l, b: r }));
}

/** The command under a "|". */
function core(a: Ast): Ast {
  return a.k === "bin" && a.op === "|" ? a.a : a;
}

/** The numeric bases of the input's logs ("10" for log(x)), or null when it has no log. */
function logBases(a: Ast): Set<string> | null {
  let found: Set<string> | null = null;
  mapAst(a, (x) => {
    if (x.k === "call" && x.f === "log") {
      found ??= new Set();
      const b = x.args[1];
      if (!b) found.add("10");
      else if ((b.k === "num" && /^\d+$/.test(b.v)) || b.k === "sym") found.add(print(b));
    }
    return x;
  });
  return found;
}

/**
 * What's over ln(10) in the derivative or integral of a log, in logs again
 * (checked on a real CX II CAS): d(log(x),x) is log(ℯ)/x, not 1/(ln(10)·x),
 * and d(x·log(x),x) is log(x)+log(ℯ).
 */
function logOver(x: Ast, bases: Set<string>): Ast {
  if (!(x.k === "bin" && x.op === "/")) return x;
  const { top, below, sign } = factorsOf(x);
  const base = (y: Ast) => (y.k === "call" && y.f === "ln" && bases.has(print(y.args[0]!)) ? y.args[0]! : null);
  for (let i = below.length - 1; i >= 0; i--) {
    const y = below[i]!;
    const n = y.k === "bin" && y.op === "^" && y.b.k === "num" ? Number(y.b.v) : 1;
    const b = base(n > 1 && y.k === "bin" ? y.a : y);
    if (!b) continue;
    below.splice(i, 1);
    const log = (u: Ast): Ast => (print(u) === print(b) ? num("1") : { k: "call", f: "log", args: print(b) === "10" ? [u] : [u, b] });
    const isLn = (z: Ast): z is Extract<Ast, { k: "call" }> => z.k === "call" && z.f === "ln";
    const once = (fs: Ast[]) => {
      const at = fs.findIndex(isLn);
      return at < 0 ? [...fs, log(sym("ℯ"))] : fs.map((z, j) => (j === at ? log((z as { args: Ast[] }).args[0]!) : z));
    };
    for (let k = 0; k < n; k++) {
      // (ln(x)−1)/ln(10) is log(x)−log(ℯ).
      const at = top.some(isLn) ? -1 : top.findIndex((z) => isSum(z) && terms(z).some(({ t }) => factorsOf(t).top.some(isLn)));
      if (at < 0) top.splice(0, top.length, ...once(top));
      else
        top[at] = sum(
          terms(top[at]!).map(({ neg, t }) => {
            const f = factorsOf(t);
            return { neg: neg !== f.sign.neg, t: over(times(once(f.top)), times(f.below)) };
          }),
        );
    }
  }
  const made = over(times(top), times(below));
  return sign.neg ? { k: "neg", a: made } : made;
}

/**
 * ln(a)/ln(b) of numbers → log(a,b), and log(a) for base 10, which the
 * handheld writes without its base. Multiples stay outside the log, as the
 * handheld writes log(16,10) as 4·log(2) and 27·ln(2)/(8·ln(3)) as
 * 27·log(2,3)/8. The one exception is a base the input itself used, which
 * canonical() wrote as a multiple: log(7,4) comes back as ln(7)/(2·ln(2))
 * and is put back together as log(7,4), not log(7,2)/2.
 */
function logBase(x: Ast, bases: Set<string>): Ast {
  if (!(x.k === "bin" && x.op === "/")) return x;
  if (x.a.k === "neg") {
    const pos = logBase({ ...x, a: x.a.a }, bases);
    return pos === x ? x : { k: "neg", a: pos };
  }
  const part = (y: Ast): { k: bigint; arg: Ast } | null => {
    if (y.k === "call" && y.f === "ln" && y.args[0] && isRationalNum(y.args[0])) return { k: 1n, arg: y.args[0] };
    if (y.k === "bin" && y.op === "*" && y.a.k === "num" && /^\d+$/.test(y.a.v)) {
      const inner = part(y.b);
      return inner && inner.k === 1n ? { k: BigInt(y.a.v), arg: inner.arg } : null;
    }
    return null;
  };
  const [top, bottom] = [part(x.a), part(x.b)];
  if (!top || !bottom || bottom.arg.k !== "num" || !/^\d+$/.test(bottom.arg.v)) return x;
  let [base, mult, div] = [BigInt(bottom.arg.v), top.k, bottom.k];
  if (base < 2n) return x;
  // ln(4)/ln(2), written 2·ln(2)/ln(2) by here, is 2.
  if (top.arg.k === "num" && BigInt(top.arg.v) === base) return div === 1n ? num(String(mult)) : over(num(String(mult)), num(String(div)));
  // The largest power base^j of the input's bases that the multiple allows.
  let best = 1n;
  for (const b of [...bases].filter((y) => /^\d+$/.test(y))) {
    let [p, j] = [base, 1n];
    while (p < BigInt(b)) [p, j] = [p * base, j + 1n];
    if (p === BigInt(b) && div % j === 0n && j > best) best = j;
  }
  [base, div] = [base ** best, div / best];
  const g = gcdOf(mult, div);
  [mult, div] = [mult / g, div / g];
  const log: Ast = { k: "call", f: "log", args: base === 10n ? [top.arg] : [top.arg, { k: "num", v: base.toString() }] };
  const numer: Ast = mult === 1n ? log : { k: "bin", op: "*", a: { k: "num", v: mult.toString() }, b: log };
  return div === 1n ? numer : { k: "bin", op: "/", a: numer, b: { k: "num", v: div.toString() } };
}

const gcdOf = (m: bigint, n: bigint): bigint => (n === 0n ? m : gcdOf(n, m % n));

/** A positive whole number or fraction as [top, bottom], or null. */
function ratParts(a: Ast | undefined): [bigint, bigint] | null {
  if (!a) return null;
  if (a.k === "num" && /^\d+$/.test(a.v)) return [BigInt(a.v), 1n];
  if (a.k === "bin" && a.op === "/" && a.a.k === "num" && a.b.k === "num" && /^\d+$/.test(a.a.v) && /^\d+$/.test(a.b.v) && a.b.v !== "0") {
    const [p, q] = [BigInt(a.a.v), BigInt(a.b.v)];
    const g = gcdOf(p, q);
    return g === 0n ? null : [p / g, q / g];
  }
  return null;
}

/** The whole k-th root of n, or null. */
function wholeRoot(n: bigint, k: number): bigint | null {
  if (n < 2n) return n;
  const r = BigInt(Math.round(Number(n) ** (1 / k)));
  for (const c of [r - 1n, r, r + 1n]) if (c >= 0n && c ** BigInt(k) === n) return c;
  return null;
}

/** p/q as m^k with k as large as it goes (m a fraction too): 1000 is 10³, 1/8 is (1/2)³. */
function asPower([p, q]: [bigint, bigint]): { m: [bigint, bigint]; k: number } {
  const bits = (p > q ? p : q).toString(2).length;
  for (let k = bits; k >= 2; k--) {
    const [a, b] = [wholeRoot(p, k), wholeRoot(q, k)];
    if (a !== null && b !== null) return { m: [a, b], k };
  }
  return { m: [p, q], k: 1 };
}

/**
 * log(n,b) of positive whole numbers or fractions, as the handheld writes it
 * (each checked on a real CX II CAS): only an exact power comes out of the
 * log, log(1000,2) is 3·log(10,2) and log(100,1/2) is 2·log(10,1/2), the rest
 * stays whole, log(50) and log(84,2), where Giac splits log(10) into
 * log(5)+1. When the number and the base are powers of the same thing the
 * answer is a fraction: log(8,1/2) is −3, log(1000) is 3.
 */
function numericLog(a: Ast): Ast | null {
  if (!(a.k === "call" && a.f === "log" && (a.args.length === 1 || a.args.length === 2))) return null;
  const n = ratParts(a.args[0]);
  const b = a.args.length === 2 ? ratParts(a.args[1]) : ([10n, 1n] as [bigint, bigint]);
  if (!n || !b || n[0] === 0n || b[0] === 0n || b[0] === b[1]) return null;
  if (n[0] === n[1]) return num("0");
  const { m, k } = asPower(n);
  const base = asPower(b);
  const rat = (p: bigint, q: bigint): Ast => {
    const g = gcdOf(p < 0n ? -p : p, q);
    const [s, t] = [p / g, q / g];
    const top = num((s < 0n ? -s : s).toString());
    const v = t === 1n ? top : { k: "bin" as const, op: "/" as const, a: top, b: num(t.toString()) };
    return s < 0n ? { k: "neg", a: v } : v;
  };
  // The same root on both: log(m,b) is a ratio of the powers, its sign from whether one is the other's reciprocal.
  if (m[0] === base.m[0] && m[1] === base.m[1]) return rat(BigInt(k), BigInt(base.k));
  if (m[0] === base.m[1] && m[1] === base.m[0]) return rat(-BigInt(k), BigInt(base.k));
  const frac = (r: [bigint, bigint]): Ast => (r[1] === 1n ? num(r[0].toString()) : { k: "bin", op: "/", a: num(r[0].toString()), b: num(r[1].toString()) });
  const log: Ast = { k: "call", f: "log", args: b[0] === 10n && b[1] === 1n ? [frac(m)] : [frac(m), frac(b)] };
  // log(2/3) is −log(3/2).
  if (m[0] < m[1]) {
    const up = numericLog({ ...log, args: [frac([m[1] ** BigInt(k), m[0] ** BigInt(k)]), ...log.args.slice(1)] });
    return up && { k: "neg", a: up };
  }
  return k === 1 ? log : { k: "bin", op: "*", a: num(String(k)), b: log };
}

const isRationalNum = (a: Ast): boolean =>
  (a.k === "num" && /^\d+$/.test(a.v)) || (a.k === "bin" && a.op === "/" && a.a.k === "num" && a.b.k === "num" && /^\d+$/.test(a.a.v + a.b.v));

const ROOT_COMMANDS = new Set(["solve", "cSolve", "zeros", "cZeros", "polyRoots", "cPolyRoots"]);

/**
 * Giac's exact solver aborts on some cubics (2x³+3x²+3=0: "rootof minimal
 * polynomial must be unitary"), and the engine is broken afterwards. The
 * handheld answers those roots in decimals anyway, so a polynomial in one
 * variable with an irreducible factor of degree 3 or more is solved from
 * its decimal form. Kept exact: x³=2 (two terms) and even quartics.
 */
async function numericRoots(a: Ast, giac: Giac, settings: Settings): Promise<Ast> {
  const call = a.k === "bin" && a.op === "|" ? a.a : a;
  if (!(call.k === "call" && ROOT_COMMANDS.has(call.f) && call.args[0])) return a;
  const [e, v] = call.args;
  const name = v?.k === "sym" ? v.name : !v ? "x" : null;
  if (!name || (e.k === "bin" && e.op === "and")) return a;
  if (e.k === "bin" && e.op in INEQ) return a;
  // Already in decimals (this function's own rewrite): leave it, or it would wrap itself forever.
  let decimal = false;
  mapAst(e, (y) => {
    if (y.k === "call" && y.f === "approx") decimal = true;
    return y;
  });
  if (decimal) return a;
  const expr: Ast = e.k === "bin" && e.op === "=" ? { k: "bin", op: "-", a: e.a, b: e.b } : e;
  if (!(await riskyPoly(expr, name, giac, settings))) return a;
  const approx = (x: Ast): Ast => ({ k: "call", f: "approx", args: [x] });
  const numeric: Ast =
    call.f === "polyRoots" || call.f === "cPolyRoots"
      ? { k: "call", f: call.f === "polyRoots" ? "zeros" : "cPolyRoots", args: [approx(expr), sym(name)] }
      : { ...call, args: [e.k === "bin" && e.op === "=" ? { k: "bin", op: "=", a: approx(expr), b: { k: "num", v: "0" } } : approx(e), ...call.args.slice(1)] };
  return a.k === "bin" && a.op === "|" ? { ...a, a: numeric } : numeric;
}

/** solve(p(x) op k, x) where p−k is a polynomial with a factor Giac's exact solver aborts on. */
async function riskyInequality(a: Ast, giac: Giac, settings: Settings): Promise<boolean> {
  const call = a.k === "bin" && a.op === "|" ? a.a : a;
  if (!(call.k === "call" && call.f === "solve" && call.args.length === 2)) return false;
  const [body, v] = call.args;
  if (!body || v?.k !== "sym") return false;
  // Each relation of a compound inequality too: Giac's exact solver aborts on any of them.
  const rels = conjuncts(body);
  if (!rels.some((r) => r.k === "bin" && r.op in INEQ)) return false;
  for (const rel of rels) {
    if (rel.k !== "bin" || !(rel.op in INEQ || rel.op === "=")) return false;
    if (await riskyPoly({ k: "bin", op: "-", a: rel.a, b: rel.b }, v.name, giac, settings)) return true;
  }
  return false;
}

/** A polynomial in one variable with an irreducible factor of degree 3+ that isn't x^n+c or an even quartic. */
async function riskyPoly(expr: Ast, name: string, giac: Giac, settings: Settings): Promise<boolean> {
  const E = translate(expr, settings).giac;
  const X = RENAME_IN[name] ?? name;
  const raw = (
    await giac(
      `ifte(lvar(${E})==[${X}],(L_->[seq([degree(L_[2*K_],${X}),size(select(C_->C_!=0,coeff(L_[2*K_],${X}))),normal(L_[2*K_]-subst(L_[2*K_],${X},-${X}))==0],K_,0,size(L_)/2-1)])(factors(${E})),[])`,
    )
  ).replace(/\s/g, "");
  const facts = [...raw.matchAll(/\[(\d+),(\d+),(true|false|1|0)\]/g)].map((m) => ({ d: Number(m[1]), terms: Number(m[2]), even: m[3] === "true" || m[3] === "1" }));
  // z⁷=1 (two terms in all) stays exact even though z⁶+z⁵+…+1 is irreducible: its roots are ℯ^(2kπi/7).
  const terms = Number((await giac(`size(select(C_->C_!=0,coeff(${E},${X})))`)).trim());
  if (terms === 2) return false;
  // Nor is c·(x−s)ⁿ+k, two terms once shifted: 5000·(1+r/1200)⁶⁰=6500 has the roots
  // 1200·(±1.3^(1/60))−1200, which Giac's exact solver finds and proot, at degree 60, doesn't
  // (it gave r=−77.782 beside 5.25877, and no −2405.26).
  if (facts.some((f) => f.d >= 3)) {
    const shifted = Number(
      (
        await giac(
          // A polynomial only: coeff of a fraction (8t/(240+5t⁴)'s derivative) throws, uncatchably.
          `ifte(lvar(${E})==[${X}],ifte(degree(denom(normal(${E})),${X})==0,(N_->size(select(C_->C_!=0,coeff(normal(subst(${E},${X},${X}-coeff(${E},${X},N_-1)/(N_*coeff(${E},${X},N_)))),${X}))))(degree(${E},${X})),0),0)`,
        )
      ).trim(),
    );
    if (shifted === 2) return false;
  }
  return facts.some((f) => f.d >= 3 && f.terms >= 3 && !(f.d === 4 && f.even));
}

/** Drop solutions whose value breaks the "|" conditions (0≤x≤2π and the like). */
async function inDomain(out: Ast, cond: Ast, v: string, giac: Giac, settings: Settings): Promise<Ast> {
  const ineq = (c: Ast): boolean => c.k === "bin" && (["<", ">", "≤", "≥", "≠"].includes(c.op) || (c.op === "and" && ineq(c.a) && ineq(c.b)));
  if (!ineq(cond)) return out;
  // On a fresh name: x itself still carries the assumption the "|" made, under which 0≤x is just true.
  const C = translate(mapAst(cond, (y) => (y.k === "sym" && y.name === v ? sym("Dom_") : y)), settings).giac;
  const X = "Dom_";
  const keep = async (s: Ast): Promise<boolean> => {
    if (!(s.k === "bin" && s.op === "=" && s.a.k === "sym" && s.a.name === v)) return true;
    // Only decimals: exact answers came through Giac's own assumption.
    let dec = false;
    mapAst(s.b, (y) => {
      if (y.k === "num" && /[.E]/.test(y.v)) dec = true;
      return y;
    });
    if (!dec) return true;
    // The answer is shown to 6 digits: 12.5664 for 4π sits just past ≤4π, so allow for the rounding.
    const val = translate(s.b, settings).giac;
    // An exact 0 (0. from a numeric solve) was not rounded: no allowance, so 0<t excludes it.
    const zero = Math.abs(Number((await giac(`evalf(${val})`)).trim())) < 1e-12;
    for (const at of zero ? [val] : [val, `(${val})*(1-5e-6)`, `(${val})*(1+5e-6)`, `(${val})-5e-6`, `(${val})+5e-6`]) {
      const r = (await giac(`evalb(evalf(subst(${C},${X}=${at})))`)).trim();
      if (r !== "false" && r !== "0") return true;
    }
    return false;
  };
  const items: Ast[] = [];
  const walk = (x: Ast): void => {
    if (x.k === "bin" && x.op === "or") {
        walk(x.a);
        walk(x.b);
      }
    else items.push(x);
  };
  walk(out);
  const kept: Ast[] = [];
  for (const s of items) if (await keep(s)) kept.push(s);
  if (kept.length === items.length) return out;
  return kept.length ? kept.reduce((acc, x) => ({ k: "bin", op: "or", a: acc, b: x })) : sym("false");
}

async function nSolveRange(a: Ast, giac: Giac, settings: Settings): Promise<string | null> {
  const call = a.k === "bin" && a.op === "|" ? a.a : a;
  if (!(call.k === "call" && call.f === "nSolve" && call.args.length >= 4)) return null;
  const [eq, v, lo, hi] = call.args;
  if (!eq || v?.k !== "sym" || !lo || !hi) return null;
  const [L, R] = eq.k === "bin" && eq.op === "=" ? [eq.a, eq.b] : [eq, { k: "num" as const, v: "0" }];
  const X = RENAME_IN[v.name] ?? v.name;
  const t = (x: Ast) => `subst(${translate(x, settings).giac},${X},X_)`;
  const [a0, b0] = [Number(await giac(`evalf(${translate(lo, settings).giac})`)), Number(await giac(`evalf(${translate(hi, settings).giac})`))];
  if (!Number.isFinite(a0) || !Number.isFinite(b0)) return null;
  const x = await rootIn(giac, `${t(L)}=${t(R)}`, a0, b0);
  return Number.isFinite(x) ? `[${x}]` : null;
}

async function realRootsOnly(a: Ast, raw: string, giac: Giac, settings: Settings): Promise<string> {
  const call = a.k === "bin" && a.op === "|" ? a.a : a;
  if (!(call.k === "call" && call.f === "nSolve" && call.args[0] && call.args[1]?.k === "sym")) return raw;
  const eq = call.args[0];
  const [L, R] = eq.k === "bin" && eq.op === "=" ? [eq.a, eq.b] : [eq, { k: "num" as const, v: "0" }];
  const X = RENAME_IN[call.args[1].name] ?? call.args[1].name;
  const values = splitTop(raw.trim().replace(/^(list)?\[|\]$/g, "")).filter((v) => /\d/.test(v));
  if (!values.length) return raw;
  const kept: string[] = [];
  for (const v of values) {
    // Judged against the terms' size: 300000·1.005ⁿ−500000·(1.005ⁿ−1)=0 is 1E−6 off at its 12-digit root.
    const { gap, size } = await residual(L, R, X, v, giac, settings);
    if (gap <= 1e-7 * size) kept.push(v);
  }
  // sin(x)=x|x>0: the noise round 0 is no root above it.
  const numbers = kept.map(Number);
  if (!numbers.every(Number.isFinite)) return `[${kept.join(",")}]`;
  const steady = await steadyRoots(numbers, L, R, call.args[1].name, a.k === "bin" && a.op === "|" ? a.b : undefined, giac, settings);
  return `[${kept.flatMap((v, i) => (steady[i] === null ? [] : steady[i] === numbers[i] ? [v] : [steady[i] === 0 ? "0.0" : String(steady[i])])).join(",")}]`;
}

const NOT_VARIABLES = new Set(["pi", "e", "i", "inf", "infinity", "undef", "true", "false", "and", "or", "not", "xor"]);

/**
 * True if two Giac answers have the same value: compared in decimals
 * (complex values too, lists element by element), with every variable at
 * an arbitrary sample value. Guards each simplification step against a
 * Giac simplifier that gets the value wrong.
 */
/** A + or − outside every bracket, after the first character: Giac text that is a sum. */
function topLevelSum(raw: string): boolean {
  let depth = 0;
  for (let k = 0; k < raw.length; k++) {
    const c = raw[k]!;
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (depth === 0 && k > 0 && (c === "+" || c === "-") && !/[*/^(eE]/.test(raw[k - 1]!)) return true;
  }
  return false;
}

/**
 * Giac's expand stops at the power of a negated term: (1−2x)³ comes back as
 * (−2x)³+3(−2x)²−6x+1, and (100−10t)² as (−10t)²−2000t+10000. Each (−A)ⁿ is
 * written (−1)ⁿ·(A)ⁿ and the answer expanded again.
 */
async function negatedPowers(raw: string, giac: Giac): Promise<string> {
  if (/error/i.test(raw) || !/\(-/.test(raw)) return raw;
  let out = "";
  let changed = false;
  for (let k = 0; k < raw.length; k++) {
    if (raw[k] === "(" && raw[k + 1] === "-" && !/[\w)\]]/.test(raw[k - 1] ?? "")) {
      let depth = 0;
      let end = -1;
      let sum = false;
      for (let j = k; j < raw.length; j++) {
        const c = raw[j]!;
        if (c === "(" || c === "[") depth++;
        else if (c === ")" || c === "]") {
          if (--depth === 0) {
            end = j;
            break;
          }
        } else if (depth === 1 && j > k + 1 && (c === "+" || c === "-") && !/[*/^(eE]/.test(raw[j - 1]!)) sum = true;
      }
      const n = end > 0 ? /^\^(\d+)/.exec(raw.slice(end + 1)) : null;
      if (n && !sum) {
        out += `((-1)^${n[1]}*(${raw.slice(k + 2, end)})^${n[1]})`;
        k = end + n[0].length;
        changed = true;
        continue;
      }
    }
    out += raw[k];
  }
  if (!changed) return raw;
  const again = await giac(`expand(${out})`);
  return !/error|undef/i.test(again) && (await same(giac, raw, again)) ? again : raw;
}

async function same(giac: Giac, a: string, b: string): Promise<boolean> {
  const strip = (t: string) => t.trim().replace(/=[^=]*\d\.\d*[^=]*$/, "");
  const [A, B] = [strip(a), strip(b)];
  if (A === B) return true;
  const names = new Set<string>();
  for (const m of `${A} ${B}`.matchAll(/\b([A-Za-z]\w*)\b(?!\s*\()/g)) if (!NOT_VARIABLES.has(m[1]!)) names.add(m[1]!);
  const subs = [...names].map((n, k) => `${n}=${(0.3719 + 0.6173 * k + 0.0917 * k * k).toFixed(4)}`);
  const at = (e: string) => (subs.length ? `subst(${e},[${subs.join(",")}])` : e);
  // Each side made a decimal first: subtracting exact radicals (9^(1/4)−√3) sends Giac into exact algebra, which ran out of memory.
  const [fa, fb] = [`evalf(${at(A)})`, `evalf(${at(B)})`];
  const r = (await giac(`evalf(max(abs(flatten([(${fa})-(${fb})])))/(1+max(abs(flatten([${fa}])))))`)).trim();
  const v = Number(r.replace(/=.*$/, ""));
  // iPart(x), held as H1_(x), has no value to try: the two are the same if their difference comes to nothing.
  if (!Number.isFinite(v) && /\bH\d+_\(/.test(A)) return (await giac(`regroup((${A})-(${B}))`)).trim() === "0";
  return Number.isFinite(v) && v < 1e-8;
}


const INEQ = { "<": "<", ">": ">", "≤": "<=", "≥": ">=" } as const;

/**
 * solve(relations, x)|domain by signs: the real roots of each relation's
 * two sides, its breaks (zeros of a denominator, edges of √ and ln
 * domains) and the domain's ends split the line; each piece and each point
 * is tested, and the intervals where everything holds are written as the
 * handheld writes them (x<a or b<x<c, x=a for a lone point, true, false).
 */
async function inequalityBySigns(a: Ast, giac: Giac, settings: Settings): Promise<Ast | null> {
  const call = a.k === "bin" && a.op === "|" ? a.a : a;
  const cond = a.k === "bin" && a.op === "|" ? a.b : undefined;
  if (!(call.k === "call" && call.f === "solve" && call.args.length === 2)) return null;
  const [body, v] = call.args;
  if (!body || v?.k !== "sym") return null;
  const rels: Extract<Ast, { k: "bin" }>[] = [];
  const split = (x: Ast): boolean => {
    if (x.k === "bin" && x.op === "and") return split(x.a) && split(x.b);
    if (x.k === "bin" && (x.op in INEQ || x.op === "=" || x.op === "≠")) {
      // A chain 0<x≤1 is two relations.
      if (x.a.k === "bin" && x.a.op in INEQ) {
        rels.push(x.a, { ...x, a: x.a.b });
        return true;
      }
      rels.push(x);
      return true;
    }
    return false;
  };
  if (!split(body) || !rels.some((r) => r.op in INEQ)) return null;
  const name = v.name;
  const dom = cond ? domainOf(cond, name, settings) : null;
  if (cond && !dom) return null;
  const X = RENAME_IN[name] ?? name;
  const sides = rels.map((r) => `[${translate(r.a, settings).giac},${translate(r.b, settings).giac}]`);
  const [lo, hi] = [dom?.lo ? Number((await giac(`evalf(${dom.lo.v})`)).trim()) : -Infinity, dom?.hi ? Number((await giac(`evalf(${dom.hi.v})`)).trim()) : Infinity];
  /**
   * Does every relation (and the domain) hold at x? At a point found as a
   * root of some relations, those count as exactly equal there: the point
   * is a rounded decimal, so x³+4x<1 would otherwise hold at its own root.
   */
  const holds = async (x: number, rootOf: Set<number> = new Set()): Promise<boolean> => {
    if (x < lo - 1e-12 || x > hi + 1e-12 || (Math.abs(x - lo) <= 1e-12 && !dom?.lo?.closed) || (Math.abs(x - hi) <= 1e-12 && !dom?.hi?.closed)) return false;
    for (let k = 0; k < rels.length; k++) {
      const r = (await giac(`evalf(subst(${sides[k]},${X}=${x}))`)).trim();
      if (/\bi\b|undef|inf/.test(r)) return false;
      const [p, q] = r.replace(/^\[|\]$/g, "").split(",").map(Number);
      if (p === undefined || q === undefined || !Number.isFinite(p) || !Number.isFinite(q)) return false;
      const zero = rootOf.has(k) || Math.abs(p - q) <= 1e-9 * Math.max(1, Math.abs(p) + Math.abs(q));
      const op = rels[k]!.op;
      const ok = op === "<" ? p < q && !zero : op === ">" ? p > q && !zero : op === "≤" ? p <= q || zero : op === "≥" ? p >= q || zero : op === "=" ? zero : !zero;
      if (!ok) return false;
    }
    return true;
  };
  // Points where the answer can change.
  const points: { at: Ast; x: number; rootOf: Set<number> }[] = [];
  const add = async (text: string, rel?: number) => {
    const sub = await evaluate(text, giac, { settings, values: true });
    if (!sub.ok) return;
    const walk = (x: Ast): void => {
      if (x.k === "bin" && x.op === "or") {
        walk(x.a);
        walk(x.b);
      } else if (x.k === "bin" && x.op === "=") found.push(x.b);
    };
    const found: Ast[] = [];
    walk(sub.output);
    // Through Giac: numericValue doesn't know sin⁻¹ and the like, and a dropped point drops an interval.
    for (const at of found) {
      const v = Number((await giac(`evalf(${translate(at, settings).giac})`)).trim().replace(/=.*$/, ""));
      points.push({ at, x: v, rootOf: new Set(rel === undefined ? [] : [rel]) });
    }
  };
  const domText = dom?.lo && dom.hi ? `|${print(cond!)}` : "";
  for (const [k, r] of rels.entries()) await add(`solve(${print({ k: "bin", op: "-", a: r.a, b: r.b })}=0,${name})${domText}`, k);
  const breaks: Ast[] = [];
  for (const r of rels)
    mapAst(r, (y) => {
      if (y.k === "bin" && y.op === "/") breaks.push(y.b);
      if (y.k === "call" && ["√", "ln", "log"].includes(y.f) && y.args[0]) breaks.push(y.args[0]);
      // tan's poles, where cos of its argument is 0 (only findable on a bounded domain).
      if (y.k === "call" && y.f === "tan" && y.args[0] && domText) breaks.push({ k: "call", f: "cos", args: [y.args[0]] });
      return y;
    });
  for (const b of breaks) await add(`solve(${print(b)}=0,${name})${domText}`);
  const bound = (e: { v: string } | undefined, at: Ast | undefined, x: number) => (e && at && Number.isFinite(x) ? [{ at, x, rootOf: new Set<number>() }] : []);
  const ends = (c: Ast | undefined): { lo?: Ast; hi?: Ast } => {
    const out: { lo?: Ast; hi?: Ast } = {};
    const isX = (y: Ast) => y.k === "sym" && y.name === name;
    const walk = (r: Ast): void => {
      if (r.k !== "bin") return;
      if (r.op === "and") {
        walk(r.a);
        walk(r.b);
        return;
      }
      if (r.a.k === "bin" && isX(r.a.b)) {
        out.lo = r.a.a;
        out.hi = r.b;
        return;
      }
      if (isX(r.a)) {
        if (["<", "≤"].includes(r.op)) out.hi = r.b;
        else out.lo = r.b;
      } else if (isX(r.b)) {
        if ([">", "≥"].includes(r.op)) out.hi = r.a;
        else out.lo = r.a;
      }
    };
    if (c) walk(c);
    return out;
  };
  const endAst = ends(cond);
  points.push(...bound(dom?.lo, endAst.lo, lo), ...bound(dom?.hi, endAst.hi, hi));
  const pts = points.filter((p) => Number.isFinite(p.x)).sort((p, q) => p.x - q.x);
  // One point per place (merging what each relation knows about it).
  const uniq: typeof pts = [];
  for (const p of pts) {
    const same = uniq.find((u) => Math.abs(u.x - p.x) <= 1e-5 * Math.max(1, Math.abs(p.x)));
    if (same) p.rootOf.forEach((k) => same.rootOf.add(k));
    else uniq.push({ ...p, rootOf: new Set(p.rootOf) });
  }
  const xs = uniq.map((p) => p.x);
  const mids = xs.length ? [xs[0]! - 1, ...xs.slice(1).map((x, k) => (x + xs[k]!) / 2), xs.at(-1)! + 1] : [0.123];
  const seg: boolean[] = [];
  for (const m of mids) seg.push(await holds(m));
  const on: boolean[] = [];
  for (const p of uniq) on.push(await holds(p.x, p.rootOf));
  const X0 = sym(name);
  const parts: Ast[] = [];
  let start: { at: Ast; closed: boolean } | null = seg[0] ? { at: sym("-∞"), closed: false } : null;
  uniq.forEach((p, k) => {
    const [left, right, here] = [seg[k]!, seg[k + 1]!, on[k]!];
    if (left && right && here) return;
    if (left && start) {
      parts.push(interval(start, { at: p.at, closed: here }, X0));
      start = null;
    }
    if (right) start = { at: p.at, closed: here };
    else if (here && !left) parts.push({ k: "bin", op: "=", a: X0, b: p.at });
  });
  if (start) parts.push(interval(start, { at: sym("∞"), closed: false }, X0));
  if (!parts.length) return sym("false");
  return parts.reduce((acc, x) => ({ k: "bin", op: "or", a: acc, b: x }));
}

/**
 * An end of an inequality's answer where its two sides cross takes the
 * inequality's own strictness: 10000·1.04ⁿ>20000 is n>17.6729876852 on the
 * handheld, and Giac answers n≥ when the coefficients are decimals. An end
 * the sides don't cross at (x≥0 for √x>−1, where √x stops) stays as it is.
 */
async function boundaryEnds(a: Ast, answer: Ast, giac: Giac, settings: Settings): Promise<Ast> {
  const call = a.k === "bin" && a.op === "|" ? a.a : a;
  if (!(call.k === "call" && call.f === "solve" && call.args[1]?.k === "sym" && call.args[0]?.k === "bin" && call.args[0].op in INEQ)) return answer;
  const rel = call.args[0];
  const name = call.args[1].name;
  const X = RENAME_IN[name] ?? name;
  const strict = rel.op === "<" || rel.op === ">";
  const G = `(${translate(rel.a, settings).giac})-(${translate(rel.b, settings).giac})`;
  const isX = (e: Ast) => e.k === "sym" && e.name === name;
  const ORDER = ["<", ">", "≤", "≥"];
  const ends: Ast[] = [];
  mapAst(answer, (y) => {
    if (y.k !== "bin" || !ORDER.includes(y.op)) return y;
    if (isX(y.a) || (y.a.k === "bin" && ORDER.includes(y.a.op) && isX(y.a.b))) ends.push(y.b);
    else if (isX(y.b)) ends.push(y.a);
    return y;
  });
  const crossed = new Map<string, boolean>();
  for (const e of ends) {
    const x = numericValue(e);
    if (!Number.isFinite(x)) continue;
    // Either side of the end by the answer's own rounding.
    const d = 10 ** (1 - settings.digits) * Math.max(1, Math.abs(x));
    const [p, q, m] = (await giac(`evalf([subst(${G},${X}=${x - d}),subst(${G},${X}=${x + d}),subst(${G},${X}=${x})])`)).trim().replace(/^\[|\]$/g, "").split(",").map(Number);
    // A pole changes sign too ((x−1)/(x+2) at −2): the sides must meet at the end itself.
    const meet = m !== undefined && Number.isFinite(m) && Math.abs(m) <= Math.max(Math.abs(p ?? NaN), Math.abs(q ?? NaN));
    crossed.set(print(e), meet && p !== undefined && q !== undefined && Number.isFinite(p) && Number.isFinite(q) && p * q < 0);
  }
  if (![...crossed.values()].some(Boolean)) return answer;
  const take = (op: string) => (op === "<" || op === "≤" ? (strict ? "<" : "≤") : strict ? ">" : "≥");
  return mapAst(answer, (y) => {
    if (y.k !== "bin" || !ORDER.includes(y.op)) return y;
    const end = isX(y.a) || (y.a.k === "bin" && ORDER.includes(y.a.op) && isX(y.a.b)) ? y.b : isX(y.b) ? y.a : null;
    return end && crossed.get(print(end)) ? { ...y, op: take(y.op) as "<" } : y;
  });
}

/**
 * Does Giac's answer to an inequality agree with the inequality? Sampled
 * across the domain (or −50…50); an answer that can't be read as
 * intervals counts as disagreeing.
 */
async function inequalityAgrees(a: Ast, answer: Ast, giac: Giac, settings: Settings): Promise<boolean> {
  const call = a.k === "bin" && a.op === "|" ? a.a : a;
  const cond = a.k === "bin" && a.op === "|" ? a.b : undefined;
  if (!(call.k === "call" && call.args[1]?.k === "sym" && call.args[0])) return true;
  const name = call.args[1].name;
  const dom = cond ? domainOf(cond, name, settings) : null;
  const [lo, hi] = [dom?.lo ? Number((await giac(`evalf(${dom.lo.v})`)).trim()) : -50, dom?.hi ? Number((await giac(`evalf(${dom.hi.v})`)).trim()) : 50];
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return true;
  const at = (e: Ast, x: number): number => numericValue(mapAst(e, (y) => (y.k === "sym" && y.name === name ? { k: "num", v: String(x) } : y)));
  const meets = (e: Ast, x: number): boolean | null => {
    if (e.k === "sym") return e.name === "true" ? true : e.name === "false" ? false : null;
    if (e.k !== "bin") return null;
    if (e.op === "or" || e.op === "and") {
      const [p, q] = [meets(e.a, x), meets(e.b, x)];
      if (p === null || q === null) return null;
      return e.op === "or" ? p || q : p && q;
    }
    const REL: Record<string, (p: number, q: number) => boolean> = { "<": (p, q) => p < q, ">": (p, q) => p > q, "≤": (p, q) => p <= q, "≥": (p, q) => p >= q, "=": (p, q) => Math.abs(p - q) < 1e-9, "≠": (p, q) => Math.abs(p - q) >= 1e-9 };
    const f = REL[e.op];
    if (!f) return null;
    if (e.a.k === "bin" && REL[e.a.op]) {
      const left = meets(e.a, x);
      const [p, q] = [at(e.a.b, x), at(e.b, x)];
      return left === null || Number.isNaN(p) || Number.isNaN(q) ? null : left && f(p, q);
    }
    const [p, q] = [at(e.a, x), at(e.b, x)];
    return Number.isNaN(p) || Number.isNaN(q) ? null : f(p, q);
  };
  const body = call.args[0];
  const sides: string[] = [];
  const rels: Extract<Ast, { k: "bin" }>[] = [];
  const collect = (x: Ast): void => {
    if (x.k === "bin" && x.op === "and") {
      collect(x.a);
      collect(x.b);
    } else if (x.k === "bin") rels.push(x);
  };
  collect(body);
  for (const r of rels) sides.push(`[${translate(r.a, settings).giac},${translate(r.b, settings).giac}]`);
  const X = RENAME_IN[name] ?? name;
  // A lone point in the answer (x=40) is tested on its own: sampling never lands on it.
  const lone: number[] = [];
  const points = (e: Ast): void => {
    if (e.k === "bin" && e.op === "or") {
      points(e.a);
      points(e.b);
    } else if (e.k === "bin" && e.op === "=" && e.a.k === "sym" && e.a.name === name) lone.push(numericValue(e.b));
  };
  points(answer);
  for (const x of lone) {
    if (!Number.isFinite(x)) continue;
    for (let k = 0; k < rels.length; k++) {
      const r = (await giac(`evalf(subst(${sides[k]},${X}=${x}))`)).trim();
      const [p, q] = r.replace(/^\[|\]$/g, "").split(",").map(Number);
      if (p === undefined || q === undefined || !Number.isFinite(p) || !Number.isFinite(q)) return false;
      const zero = Math.abs(p - q) <= 1e-6 * Math.max(1, Math.abs(p) + Math.abs(q));
      const op = rels[k]!.op;
      const ok = op === "<" ? p < q && !zero : op === ">" ? p > q && !zero : op === "≤" ? p <= q || zero : op === "≥" ? p >= q || zero : true;
      if (!ok) return false;
    }
  }
  for (let j = 0; j <= 200; j++) {
    const x = lo + ((hi - lo) * (j + 0.37)) / 201;
    const truth: (boolean | null)[] = [];
    for (let k = 0; k < rels.length; k++) {
      const r = (await giac(`evalf(subst(${sides[k]},${X}=${x}))`)).trim();
      const [p, q] = r.replace(/^\[|\]$/g, "").split(",").map(Number);
      if (/\bi\b|undef/.test(r) || p === undefined || q === undefined || !Number.isFinite(p) || !Number.isFinite(q)) {
        truth.push(false);
        continue;
      }
      // Too close to call (an end point): skip this sample.
      if (Math.abs(p - q) <= 1e-6 * Math.max(1, Math.abs(p) + Math.abs(q))) truth.push(null);
      else {
        const op = rels[k]!.op;
        truth.push(op === "<" || op === "≤" ? p < q : op === ">" || op === "≥" ? p > q : op === "≠" ? true : false);
      }
    }
    if (truth.includes(null)) continue;
    const want = truth.every(Boolean);
    const got = meets(answer, x);
    if (got === null || got !== want) return false;
  }
  return true;
}

function interval(lo: { at: Ast; closed: boolean }, hi: { at: Ast; closed: boolean }, x: Ast): Ast {
  const inf = (e: Ast) => e.k === "sym" && (e.name === "∞" || e.name === "-∞");
  if (inf(lo.at) && inf(hi.at)) return sym("true");
  if (inf(lo.at)) return { k: "bin", op: hi.closed ? "≤" : "<", a: x, b: hi.at };
  if (inf(hi.at)) return { k: "bin", op: lo.closed ? "≥" : ">", a: x, b: lo.at };
  return { k: "bin", op: hi.closed ? "≤" : "<", a: { k: "bin", op: lo.closed ? "≤" : "<", a: lo.at, b: x }, b: hi.at };
}

/**
 * solve(E1 and E2,{x,y}) where one equation gives one variable outright
 * (y=ℯ^x): substitute it into the other, solve that in one variable (which
 * copes with what Giac's system solver doesn't), then work out the other.
 */
async function systemBySubstitution(a: Ast, giac: Giac, opts: { settings: Settings }): Promise<EvalResult | null> {
  if (!(a.k === "call" && a.f === "solve" && a.args.length === 2)) return null;
  const [eqs, vs] = a.args;
  const parts: Ast[] = [];
  const walk = (x: Ast): void => {
    if (x.k === "bin" && x.op === "and") {
      walk(x.a);
      walk(x.b);
    } else parts.push(x);
  };
  if (eqs) walk(eqs);
  const names = vs?.k === "list" ? vs.items.map((v) => (v.k === "sym" ? v.name : "")) : [];
  if (parts.length !== 2 || names.length !== 2 || names.some((n) => !n)) return null;
  const has = (x: Ast, n: string) => {
    let found = false;
    mapAst(x, (y) => {
      if (y.k === "sym" && y.name === n) found = true;
      return y;
    });
    return found;
  };
  for (const [k, e] of parts.entries()) {
    if (!(e.k === "bin" && e.op === "=")) continue;
    for (const v of names) {
      const [lhs, rhs] = [e.a, e.b];
      const expr = lhs.k === "sym" && lhs.name === v && !has(rhs, v) ? rhs : rhs.k === "sym" && rhs.name === v && !has(lhs, v) ? lhs : null;
      if (!expr) continue;
      const other = names.find((n) => n !== v)!;
      const rest = parts[1 - k]!;
      const substituted = mapAst(rest, (y) => (y.k === "sym" && y.name === v ? expr : y));
      const sub = await evaluate(`solve(${print(substituted)},${other})`, giac, { settings: opts.settings, values: true });
      if (!sub.ok) return null;
      const vals: Ast[] = [];
      const pick = (x: Ast): void => {
        if (x.k === "bin" && x.op === "or") {
          pick(x.a);
          pick(x.b);
        } else if (x.k === "bin" && x.op === "=") vals.push(x.b);
      };
      if (!(sub.output.k === "sym" && sub.output.name === "false")) pick(sub.output);
      if (!vals.length) return { ok: true, input: a, output: sym("false"), outputText: "false" };
      const sols: Ast[] = [];
      for (const val of vals) {
        const w = await evaluate(`${print(expr)}|${other}=${print(val)}`, giac, { settings: opts.settings });
        if (!w.ok) return null;
        const pair: Record<string, Ast> = { [other]: val, [v]: w.output };
        sols.push({ k: "bin", op: "and", a: { k: "bin", op: "=", a: sym(names[0]!), b: pair[names[0]!]! }, b: { k: "bin", op: "=", a: sym(names[1]!), b: pair[names[1]!]! } });
      }
      const output = sols.reduce((acc, x) => ({ k: "bin", op: "or", a: acc, b: x }));
      return { ok: true, input: a, output, outputText: print(output) };
    }
  }
  return null;
}

const REAL_COMMANDS = new Set(["solve", "zeros", "polyRoots", "nSolve", "fMin", "fMax", "nfMin", "nfMax"]);

/**
 * euler(Expr, Var, depVar, {Var0, VarMax}, depVar0, VarStep[, eulerStep]):
 * Euler's method, as the handheld does it. A system takes lists of
 * expressions, dependent variables and starting values. The answer is a
 * matrix: the Var values on the first row, each dependent variable's on the
 * rows below, at every VarStep (each worked in eulerStep smaller steps).
 * rk23 takes the same, with its tolerance last (rungeKutta).
 */
async function eulerMethod(input: Ast, call: Extract<Ast, { k: "call" }>, giac: Giac, settings: Settings): Promise<EvalResult> {
  const fail = (error: string): EvalResult => ({ ok: false, input, error });
  const [exprA, varA, depA, rangeA, startA, stepA, subA] = call.args;
  if (!exprA || varA?.k !== "sym" || !depA || rangeA?.k !== "list" || rangeA.items.length !== 2 || !startA || !stepA) return fail("Error: Argument error");
  const exprs = exprA.k === "list" ? exprA.items : [exprA];
  const deps = depA.k === "list" ? depA.items : [depA];
  if (deps.some((d) => d.k !== "sym") || deps.length !== exprs.length) return fail("Error: Dimension error");
  const num = async (a: Ast) => Number((await giac(`evalf(${translate(a, settings).giac})`)).trim());
  const [x0, x1] = [await num(rangeA.items[0]!), await num(rangeA.items[1]!)];
  const starts = startA.k === "list" ? startA.items : [startA];
  const ys0 = await Promise.all(starts.map(num));
  const h = await num(stepA);
  const rk = call.f === "rk23";
  const sub = subA && !rk ? await num(subA) : 1;
  const tolerance = subA && rk ? await num(subA) : 0.001;
  if (![x0, x1, h, sub, tolerance, ...ys0].every(Number.isFinite) || ys0.length !== deps.length || !(rk ? h * (x1 - x0) > 0 : h > 0) || !(sub >= 1)) return fail("Error: Argument error");
  const steps = Math.round((x1 - x0) / h);
  if (steps < 0 || steps > 5000) return fail("Error: Argument error");
  const X = RENAME_IN[varA.name] ?? varA.name;
  const Ys = deps.map((d) => (d.k === "sym" ? (RENAME_IN[d.name] ?? d.name) : ""));
  const F = `[${exprs.map((e) => translate(e, settings).giac).join(",")}]`;
  const slopesAt = async (x: number, ys: number[]) => {
    // Called with them, not put in their place: x may have a value of its own.
    const raw = (await giac(`((${[X, ...Ys].join(",")})->evalf(${F}))(${[x, ...ys].join(",")})`)).trim();
    const slopes = raw.replace(/^\[|\]$/g, "").split(",").map(Number);
    return slopes.length === ys.length && slopes.every(Number.isFinite) ? slopes : null;
  };
  const cell = (v: number): Ast => (Number.isFinite(v) ? shownDecimal(v, settings.digits) : sym("undef"));
  const table = (xs: number[], rows: number[][]): EvalResult => {
    const output: Ast = { k: "mat", rows: [xs.map(cell), ...rows.map((r) => r.map(cell))] };
    return { ok: true, input, output, outputText: print(output) };
  };
  if (rk) {
    const r = await rungeKutta(slopesAt, [x0, x1], ys0, h, tolerance);
    return table(r.xs, r.rows);
  }
  const xs = [x0];
  const rows = ys0.map((y) => [y]);
  let [x, ys] = [x0, ys0];
  for (let k = 0; k < steps; k++) {
    for (let j = 0; j < sub; j++) {
      const slopes = await slopesAt(x, ys);
      if (!slopes) return fail("Error: Domain error");
      ys = ys.map((y, i) => y + (h / sub) * slopes[i]!);
      x += h / sub;
    }
    xs.push(x0 + (k + 1) * h);
    ys.forEach((y, i) => rows[i]!.push(y));
  }
  return table(xs, rows);
}

async function polishRoots(a: Ast, raw: string, giac: Giac, settings: Settings): Promise<string> {
  const call = a.k === "bin" && a.op === "|" ? a.a : a;
  if (!(call.k === "call" && call.f === "solve" && call.args[0]?.k === "bin" && call.args[0].op === "=" && call.args[1]?.k === "sym")) return raw;
  const eq = call.args[0];
  const X = RENAME_IN[call.args[1].name] ?? call.args[1].name;
  const L = translate(eq.a, settings).giac;
  const R = translate(eq.b, settings).giac;
  const items = splitTop(raw.trim().replace(/^(list)?\[|\]$/g, ""));
  if (!items.length || items.some((v) => !/^[-+]?[\d.]+(e[-+]?\d+)?$/.test(v.trim()))) return raw;
  // Other unknowns (a in a·1.05ᵗ=2a): a root that is a plain number holds whatever they
  // are, so it's polished and checked with each at a sample value (fsolve can't work with a name).
  const subs = await sampleValues(`(${L})-(${R})`, X, giac);
  const put = (e: string) => (subs.length ? `subst(${e},[${subs.join(",")}])` : e);
  const out: number[] = [];
  for (const v of items) {
    const near = Number((await giac(`fsolve((${put(L)})-(${put(R)})=0,${X}=${v})`)).trim().replace(/^(list)?\[|\]$/g, "").split(",")[0]);
    // Where the curve lies flat on its root (sin(x)=x) Newton's method can lose it: as Giac found it, then.
    const r = Number.isFinite(near) ? near : Number(v);
    const { gap, size } = await residual(eq.a, eq.b, X, String(r), giac, settings, subs);
    if (!(gap <= 1e-9 * size)) continue;
    if (!out.some((o) => Math.abs(o - r) <= 1e-9 * Math.max(1, Math.abs(r)))) out.push(r);
  }
  // 6.0 stays a decimal: 0.5→b, then solve(b·x=3,x) is x=6.
  const decimals = items.some((v) => v.includes("."));
  return `[${out.sort((p, q) => p - q).map((r) => (decimals && Number.isInteger(r) && Math.abs(r) < 1e15 ? `${r}.0` : r)).join(",")}]`;
}

/**
 * The names other than X left in a Giac expression once it's worked out
 * (stored variables and functions resolved), each given a sample value
 * ("a=0.3719"), as same() samples them.
 */
async function sampleValues(expr: string, X: string, giac: Giac): Promise<string[]> {
  const names = (await giac(`lname(${expr})`)).trim().replace(/^(list)?\[|\]$/g, "").split(",").map((n) => n.trim()).filter((n) => /^[A-Za-z]\w*$/.test(n) && n !== X);
  return names.map((n, k) => `${n}=${(0.3719 + 0.6173 * k + 0.0917 * k * k).toFixed(4)}`);
}

/**
 * How far L=R is from holding at x (gap = |L−R|), and the size of the terms it
 * is made of, for judging the gap (size = |t₁|+|t₂|+… over both sides'
 * summands, at least 1). The sides' own values are no measure when the
 * equation is written as …=0: 5000·1.004ⁿ−75000·(1.004ⁿ−1)=0 has terms near
 * 5000 that cancel to 1E−8 at its root (written to 12 digits), which is
 * rounding, not a miss; the same equation divided by 1000 passed. subs puts
 * sample values in for other names (sampleValues).
 */
async function residual(L: Ast, R: Ast, X: string, x: string, giac: Giac, settings: Settings, subs: string[] = []): Promise<{ gap: number; size: number }> {
  const terms: Ast[] = [];
  const split = (e: Ast): void => {
    if (e.k === "bin" && (e.op === "+" || e.op === "-")) {
      split(e.a);
      split(e.b);
    } else if (e.k === "neg") split(e.a);
    else terms.push(e);
  };
  split(L);
  split(R);
  const t = (e: Ast) => translate(e, settings).giac;
  const size = terms.map((e) => `abs(${t(e)})`).join("+");
  const at = [...subs, `${X}=${x}`].join(",");
  const raw = (await giac(`evalf(subst([(${t(L)})-(${t(R)}),${t(L)},${t(R)},${size}],[${at}]))`)).trim();
  const [d, l, r, s] = raw.replace(/^(list)?\[|\]$/g, "").split(",").map(Number);
  if (d === undefined || !Number.isFinite(d)) return { gap: NaN, size: 1 };
  // Terms that can't be sized (an undef piece) fall back on the sides.
  const sides = Math.abs(l ?? NaN) + Math.abs(r ?? NaN);
  const measure = Number.isFinite(s) ? s! : Number.isFinite(sides) ? sides : 0;
  return { gap: Math.abs(d), size: Math.max(1, measure) };
}

/** The interval a "|" condition puts the variable in: a≤x≤b, x>a and x<b … (null if it's something else). */
function domainOf(cond: Ast, name: string, settings: Settings): { lo?: { v: string; closed: boolean }; hi?: { v: string; closed: boolean } } | null {
  const out: { lo?: { v: string; closed: boolean }; hi?: { v: string; closed: boolean } } = {};
  const t = (x: Ast) => translate(x, settings).giac;
  const isX = (y: Ast) => y.k === "sym" && y.name === name;
  const walk = (r: Ast): boolean => {
    if (r.k !== "bin") return false;
    if (r.op === "and") return walk(r.a) && walk(r.b);
    if (!["<", ">", "≤", "≥"].includes(r.op)) return false;
    if (r.a.k === "bin" && ["<", "≤"].includes(r.a.op) && isX(r.a.b) && ["<", "≤"].includes(r.op)) {
      out.lo = { v: t(r.a.a), closed: r.a.op === "≤" };
      out.hi = { v: t(r.b), closed: r.op === "≤" };
      return true;
    }
    const [other, upper] = isX(r.a) ? [r.b, ["<", "≤"].includes(r.op)] : isX(r.b) ? [r.a, [">", "≥"].includes(r.op)] : [null, false];
    if (!other) return false;
    const end = { v: t(other), closed: r.op === "≤" || r.op === "≥" };
    if (upper) out.hi = end;
    else out.lo = end;
    return true;
  };
  return walk(cond) ? out : null;
}

/**
 * solve and zeros answer real solutions once each: non-real values (√ of a
 * negative after a substitution), repeats (x=0 three times, 3π/2 beside
 * 4.71239) and general solutions that are never real (cos(sin(2x))=0) go.
 * On a bounded domain, when Giac finds nothing or leaves general solutions,
 * the interval is searched numerically for every root.
 */
async function cleanSolutions(output: Ast, a: Ast, giac: Giac, settings: Settings): Promise<Ast> {
  const call = a.k === "bin" && a.op === "|" ? a.a : a;
  const cond = a.k === "bin" && a.op === "|" ? a.b : undefined;
  if (!(call.k === "call" && call.args[0] && call.args[1]?.k === "sym")) return output;
  const name = call.args[1].name;
  const asList = call.f === "zeros";
  const items: Ast[] = [];
  const walk = (x: Ast): void => {
    if (x.k === "bin" && x.op === "or") {
      walk(x.a);
      walk(x.b);
    } else if (!(x.k === "sym" && x.name === "false")) items.push(x);
  };
  if (asList) {
    if (output.k !== "list") return output;
    items.push(...output.items);
  } else walk(output);
  const valueOf = (x: Ast) => (asList ? x : x.k === "bin" && x.op === "=" && x.a.k === "sym" && x.a.name === name ? x.b : null);
  if (items.some((x) => !valueOf(x))) return output;
  const free = (v: Ast) => {
    let general = false;
    let other = false;
    mapAst(v, (y) => {
      if (y.k === "sym" && /^n\d+$/.test(y.name)) general = true;
      else if (y.k === "sym" && !["π", "ℯ", "i", "∞"].includes(y.name)) other = true;
      return y;
    });
    return { general, other };
  };
  const kept: { item: Ast; value: number | null; exact: boolean }[] = [];
  let general = false;
  for (const item of items) {
    const v = valueOf(item)!;
    // undef is no solution: Giac's numeric search gives [undef] when it finds none (x·ℯ^(−x)=0.5).
    if (v.k === "sym" && v.name === "undef") continue;
    const f = free(v);
    if (f.other) {
      kept.push({ item, value: null, exact: true });
      continue;
    }
    const G = translate(v, settings).giac;
    if (f.general) {
      // Real for some whole n? Otherwise it's no solution at all.
      let real = false;
      for (const n of [0, 1, -1, 2, -2]) {
        const ns = [...new Set(print(v).match(/\bn\d+\b/g) ?? [])];
        const r = (await giac(`evalf(subst(${G},[${ns.map((m) => `${m}=${n}`).join(",")}]))`)).trim();
        if (!/\bi\b|undef|error/i.test(r)) real = true;
      }
      if (real) {
        general = true;
        kept.push({ item, value: null, exact: true });
      }
      continue;
    }
    const r = (await giac(`evalf(${G})`)).trim().replace(/=.*$/, "");
    if (/\bi\b|undef|error/i.test(r)) continue;
    // zeros keeps a removable hole as a root ((x²−1)/(x−1) at 1, sin(x)/x at 0); solve doesn't.
    if (asList) {
      // The expression as typed: translate's normal() would cancel the hole first.
      const typed = translate(call.args[0], settings);
      const at = (await giac(`evalf(subst(${typed.unwrapped ?? typed.giac},${RENAME_IN[name] ?? name},${G}))`)).trim();
      if (/undef|infinity/.test(at)) continue;
    }
    const num = Number(r);
    const exact = !/\d\.\d*|\d\.(?!\d)/.test(print(v));
    if (!Number.isFinite(num)) {
      kept.push({ item, value: null, exact: true });
      continue;
    }
    // Shown decimals carry 6 digits, so a decimal twin of an exact root is that close.
    const twin = kept.findIndex((k) => k.value !== null && Math.abs(k.value - num) <= (exact && k.exact ? 1e-9 : 1e-5) * Math.max(1, Math.abs(num)));
    if (twin >= 0) {
      // Keep the exact one of the two.
      if (exact && !kept[twin]!.exact) kept[twin] = { item, value: num, exact };
      continue;
    }
    kept.push({ item, value: num, exact });
  }
  // A bounded domain Giac couldn't do: search it.
  const dom = cond ? domainOf(cond, name, settings) : null;
  // Several equations in one variable: the roots of the first that satisfy the rest.
  const eqs: Ast[] = [];
  const split = (x: Ast): void => {
    if (x.k === "bin" && x.op === "and") {
      split(x.a);
      split(x.b);
    } else eqs.push(x);
  };
  split(call.args[0]);
  const eq = eqs[0]!;
  // Also when Giac's answers there are decimals (a numeric solve, which can miss a root at an end).
  const numeric = kept.some((k) => k.value !== null && !k.exact);
  if (dom?.lo && dom.hi && (general || !kept.length || numeric) && eqs.every((e) => e.k === "bin" && e.op === "=")) {
    const [lo, hi] = [Number((await giac(`evalf(${dom.lo.v})`)).trim()), Number((await giac(`evalf(${dom.hi.v})`)).trim())];
    const X = RENAME_IN[name] ?? name;
    const at = (x: Ast) => `subst(${translate(x, settings).giac},${X},X_)`;
    if (Number.isFinite(lo) && Number.isFinite(hi) && hi > lo) {
      const [ea, eb] = [(eq as Extract<Ast, { k: "bin" }>).a, (eq as Extract<Ast, { k: "bin" }>).b];
      const all = await rootsIn(giac, `${at(ea)}=${at(eb)}`, lo, hi);
      const roots: number[] = [];
      for (const x of all) {
        let ok = true;
        for (const e of eqs.slice(1)) {
          const b = e as Extract<Ast, { k: "bin" }>;
          const [l, r] = (await giac(`evalf(subst([${translate(b.a, settings).giac},${translate(b.b, settings).giac}],${X}=${x}))`)).replace(/^\[|\]$/g, "").split(",").map(Number);
          if (!(l !== undefined && r !== undefined && Math.abs(l - r) <= 1e-6 * Math.max(1, Math.abs(l) + Math.abs(r)))) ok = false;
        }
        if (ok) roots.push(x);
      }
      const inside = roots.filter((x) => (dom.lo!.closed ? x >= lo - 1e-12 : x > lo + 1e-12) && (dom.hi!.closed ? x <= hi + 1e-12 : x < hi - 1e-12));
      const fresh = kept.filter((k) => k.value !== null);
      for (const x of inside) {
        // Giac's own decimals are shown to 6 digits: a search root that close is the same root.
        if (fresh.some((k) => Math.abs(k.value! - x) <= 1e-5 * Math.max(1, Math.abs(x)))) continue;
        const val = shownDecimal(x, settings.digits);
        fresh.push({ item: asList ? val : { k: "bin", op: "=", a: sym(name), b: val }, value: x, exact: false });
      }
      fresh.sort((p, q) => p.value! - q.value!);
      kept.splice(0, kept.length, ...fresh);
    }
  }
  // Decimal roots that are only the noise round an exact one (sin(x)=x near 0), or that their own condition leaves out.
  if (eqs.length === 1 && kept.some((k) => k.value !== null && (!k.exact || cond)) && !(eq.k === "bin" && eq.op in INEQ)) {
    const [l, r]: [Ast, Ast] = eq.k === "bin" && eq.op === "=" ? [eq.a, eq.b] : [eq, { k: "num", v: "0" }];
    const numbers = kept.filter((k) => k.value !== null);
    const steady = await steadyRoots(numbers.map((k) => k.value!), l, r, name, cond, giac, settings, numbers.map((k) => k.exact));
    const settled = kept.flatMap((k): typeof kept => {
      const at = numbers.indexOf(k);
      const x = at < 0 ? k.value : steady[at]!;
      if (x === k.value) return [k];
      if (x === null) return [];
      const val = shownDecimal(x, settings.digits);
      return [{ item: asList ? val : { k: "bin", op: "=", a: sym(name), b: val }, value: x, exact: false }];
    });
    // Two of them at one place are one root, the exact one if there is one (ℯ^x=x+1: −4.4E−10 and 0).
    const same = (p: number | null, q: number | null) => p !== null && q !== null && Math.abs(p - q) < 1e-9;
    kept.splice(0, kept.length, ...settled.filter((k, i) => k.exact || !settled.some((o, j) => same(o.value, k.value) && (o.exact || j < i))));
  }
  if (kept.length === items.length && kept.every((k, i) => k.item === items[i])) return output;
  if (asList) return { k: "list", items: kept.map((k) => k.item) };
  if (!kept.length) return sym("false");
  return kept.map((k) => k.item).reduce((acc, x) => ({ k: "bin", op: "or", a: acc, b: x }));
}

const SOLVERS = new Set(["solve", "cSolve", "zeros", "cZeros", "nSolve", "fMin", "fMax", "nfMin", "nfMax", "polyRoots", "cPolyRoots"]);

/**
 * solve(…,x)|k=2 and n>0: the equalities for other variables are put into
 * the command's first argument before it runs (so the equation is solved
 * with k=2, not solved for every k and substituted afterwards); conditions
 * on the variable itself stay as its domain.
 */
async function substituteFirst(a: Ast, giac: Giac, opts: { settings: Settings }): Promise<Ast | null> {
  if (!(a.k === "bin" && a.op === "|" && a.a.k === "call" && SOLVERS.has(a.a.f) && a.a.args[0])) return null;
  const call = a.a;
  const target = call.args[1];
  const names = new Set<string>();
  const collect = (t: Ast | undefined): void => {
    if (!t) return;
    if (t.k === "sym") names.add(t.name);
    else if (t.k === "list") t.items.forEach(collect);
    else if (t.k === "bin" && t.op === "=" && t.a.k === "sym") names.add(t.a.name);
  };
  collect(target);
  if (!names.size) names.add("x");
  const conds = conjuncts(a.b);
  const subs = conds.filter((c) => c.k === "bin" && c.op === "=" && c.a.k === "sym" && !names.has(c.a.name));
  if (!subs.length) return null;
  const rest = conds.filter((c) => !subs.includes(c));
  const join = (xs: Ast[]): Ast => xs.reduce((p, q) => ({ k: "bin", op: "and", a: p, b: q }));
  // Each relation of the first argument worked out with the substitution.
  const parts = conjuncts(call.args[0]!);
  const done: Ast[] = [];
  for (const part of parts) {
    const r = await evaluate(print({ k: "bin", op: "|", a: part, b: join(subs) }), giac, { settings: opts.settings });
    if (!r.ok) return null;
    done.push(r.output);
  }
  const first = join(done);
  const next: Ast = { ...call, args: [first, ...call.args.slice(1)] };
  return rest.length ? { k: "bin", op: "|", a: next, b: join(rest) } : next;
}

/**
 * deSolve takes a first-order equation with one condition at most, and a
 * second-order one with two (initial or boundary conditions). More conditions than the order is an
 * Argument Error on the handheld, whether or not they agree:
 * deSolve(y'=y and y(0)=1 and y(0)=2,x,y) gives it. Giac answers
 * false. Fewer is fine: y''=y and y(0)=1 keeps a constant.
 */
function overDetermined(a: Ast): boolean {
  if (!(a.k === "call" && a.f === "deSolve" && a.args[0])) return false;
  const [ode, ...conds] = conjuncts(a.args[0]);
  const depth = (z: Ast): number => (z.k === "post" && z.op === "'" ? 1 + depth(z.a) : 0);
  let order = 0;
  mapAst(ode!, (z) => {
    order = Math.max(order, depth(z));
    return z;
  });
  return order > 0 && conds.length > order;
}

/**
 * deSolve of a first-order equation that separates, y′=p(x)·q(y), as the
 * handheld answers it: implicitly, ∫1/q dy=∫p dx+c, or with a condition y(a)=b,
 * F(y)−F(b)=G(x)−G(a) (y′=ℯ^(x−y) and y(0)=1: ℯ^y−ℯ=ℯ^x−1). A polynomial
 * factor of q is made monic, its leading coefficient going to the x side
 * (v′=−(1+v²) and v(0)=1: tan⁻¹(v)−π/4=−t). Used only where Giac's answer
 * fails: it gives none when it can't isolate y (y′=1/(1+y²)); it writes the
 * constant as ℯ^c1, never 0 or negative, so y(0)=1 couldn't be met; and it
 * solves for the constant on every branch, leaving tan(x−n1·π).
 */
async function separable(input: Ast, giac: Giac, settings: Settings, approx: boolean, powerOnly = false): Promise<string | null> {
  if (!(input.k === "call" && input.f === "deSolve" && input.args[0])) return null;
  const [xv, yv] = [input.args[1] ?? sym("x"), input.args[2] ?? sym("y")];
  if (xv.k !== "sym" || yv.k !== "sym") return null;
  const G = (a: Ast) => {
    const tr = translate(a, settings);
    return tr.unwrapped ?? tr.giac;
  };
  const primes = (a: Ast) => {
    let n = 0;
    mapAst(a, (z) => {
      if (z.k === "post" && z.op === "'") n++;
      return z;
    });
    return n;
  };
  const parts = conjuncts(input.args[0]);
  const odes = parts.filter((p) => primes(p) > 0);
  const conds = parts.filter((p) => primes(p) === 0);
  const ode = odes[0];
  if (odes.length !== 1 || conds.length > 1 || !(ode?.k === "bin" && ode.op === "=")) return null;
  const cond = conds[0];
  if (cond && !(cond.k === "bin" && cond.op === "=" && cond.a.k === "call" && cond.a.f === yv.name && cond.a.args.length === 1)) return null;
  // y′ as a plain unknown; y″ or y′ of anything else isn't first order in y.
  const flat = mapAst(ode, (z) => (z.k === "post" && z.op === "'" && z.a.k === "sym" && z.a.name === yv.name ? sym("Yp_") : z));
  if (primes(flat) || flat.k !== "bin") return null;
  const [x, y] = [G(xv), G(yv)];
  const E = G({ k: "bin", op: "-", a: flat.a, b: flat.b });
  const coef = (await giac(`normal(diff(${E},Yp_))`)).trim();
  if (/Yp_|error|undef/i.test(coef) || coef === "0") return null;
  // The equation as y′=f, f split into factors in x (and numbers) and factors in y.
  const [g, m, n] = ["L_[2*J_]", "L_[2*J_+1]", "size(L_)/2-1"];
  const lead = `when(has(${g},${y}) and diff(${g},${y},degree(${g},${y})+1)==0,lcoeff(${g},${y}),1)`;
  // ℯ^(2x) was split into the factor ℯ^x twice: put back as ℯ^(2x), not (ℯ^x)².
  const pow = (b: string) => `when(sommet(${b})=='exp',exp((${m})*op(${b})),(${b})^(${m}))`;
  const P = `product(seq(${pow(`when(has(${g},${y}),${lead},${g})`)},J_,0,${n}))`;
  const Q = `product(seq(${pow(`when(has(${g},${y}),${g}/${lead},1)`)},J_,0,${n}))`;
  const mixed = `sum(seq(when(has(${g},${y}) and has(${g},${x}),1,0),J_,0,${n}))`;
  const split = `(L_->[${P},${Q},${mixed}])(factors(expexpand(-subst(${E},Yp_=0)/(${coef}))))`;
  const check = (await giac(`(S_->[S_[2],has(S_[1],${y})])(${split})`)).replace(/\s/g, "");
  if (!/^\[0,(1|true)\]$/.test(check)) return null;
  // q(y)=yⁿ with n>2: y′=x²·y³ and y(1)=3 is 1/18−1/(2·y²)=x³/3−1/3 on the handheld
  // (VCE Specialist 2025 Exam 2), where Giac gives y=√(6)·√(…)/(…).
  // With n=2, −1 or 1/2 the handheld solves for y^(1−n) instead (v′=−0.1·v² is
  // v=10./(t+0.5), y′=x/y is y²=x²+4), which Giac's explicit answer is closer to.
  if (powerOnly) {
    const n = Number((await giac(`evalf(normal(${y}*diff((${split})[1],${y})/((${split})[1])))`)).trim());
    if (!(n > 2)) return null;
  }
  const Fy = (await giac(`regroup(integrate(1/((${split})[1]),${y}))`)).trim();
  const Gx = (await giac(`regroup(integrate((${split})[0],${x}))`)).trim();
  const bad = (t: string) => /integrate\(|undef|infinity|error|^"|\[/i.test(t);
  if (bad(Fy) || bad(Gx)) return null;
  let [left, right] = [Fy, `${Gx}+c_0`];
  if (cond?.k === "bin" && cond.a.k === "call") {
    const [a, b] = [G(cond.a.args[0]!), G(cond.b)];
    left = (await giac(`${Fy}-subst(${Fy},${y}=${b})`)).trim();
    right = (await giac(`${Gx}-subst(${Gx},${x}=${a})`)).trim();
    if (bad(left) || bad(right)) return null;
  }
  if (approx) [left, right] = [await giac(`evalf(${left})`), await giac(`evalf(${right})`)];
  return `${left}=${right}`;
}

function conjuncts(a: Ast): Ast[] {
  return a.k === "bin" && a.op === "and" ? [...conjuncts(a.a), ...conjuncts(a.b)] : [a];
}

const COMPARISONS = new Set(["<", ">", "≤", "≥"]);
const CONSTANT_NAMES = new Set(["π", "ℯ", "i", "∞"]);

/**
 * A "|" bound with another variable in it (solve(…,y)|y>1−k, fMax(…)|0<u<k)
 * isn't a constraint the handheld applies: it takes a variable compared with a
 * constant only (a condition-ignored warning). fMin and fMax answer false;
 * solve answers without the bound, each solution carrying it as a condition
 * (and one it rules out dropped). Giac throws on these, uncatchably.
 */
async function parameterBounds(a: Ast, giac: Giac, opts: { settings: Settings }): Promise<EvalResult | null> {
  if (!(a.k === "bin" && a.op === "|" && a.a.k === "call" && a.a.args[0])) return null;
  const call = a.a;
  if (!["solve", "zeros", "fMin", "fMax"].includes(call.f)) return null;
  const names = new Set<string>();
  const collect = (t: Ast | undefined): void => {
    if (!t) return;
    if (t.k === "sym") names.add(t.name);
    else if (t.k === "list") t.items.forEach(collect);
    else if (t.k === "bin" && t.op === "=" && t.a.k === "sym") names.add(t.a.name);
  };
  collect(call.args[1]);
  if (!names.size) names.add("x");
  // A chain a<x<b is two comparisons, each judged on its own.
  const simple = conjuncts(a.b).flatMap((c): Ast[] =>
    c.k === "bin" && COMPARISONS.has(c.op) && c.a.k === "bin" && COMPARISONS.has(c.a.op)
      ? [c.a, { k: "bin", op: c.op, a: c.a.b, b: c.b }]
      : [c],
  );
  const symbols = (x: Ast) => {
    const s = new Set<string>();
    mapAst(x, (y) => {
      if (y.k === "sym") s.add(y.name);
      return y;
    });
    return s;
  };
  const withParam: Ast[] = [];
  const paramOnly: Ast[] = [];
  const stored = new Set<string>();
  const isStored = async (n: string) => Number.isFinite(Number((await giac(`evalf(${translate(sym(n), opts.settings).giac})`)).trim()));
  for (const c of simple) {
    if (!(c.k === "bin" && COMPARISONS.has(c.op))) continue;
    const vs = symbols(c);
    if (![...names].some((n) => vs.has(n))) {
      // A bound on parameters alone (…|y>0, …|k>0) filters nothing: the handheld
      // solves as usual and every solution carries it (x=-2 and y>0 or x=2 and y>0).
      if (call.f === "solve" && names.size === 1) {
        let free = false;
        for (const n of vs) if (!CONSTANT_NAMES.has(n) && !(await isStored(n))) free = true;
        if (free) paramOnly.push(c);
      }
      continue;
    }
    const others = [...vs].filter((n) => !names.has(n) && !CONSTANT_NAMES.has(n));
    let free = false;
    // A stored number is a constant (2→k then …|x<k).
    for (const n of others) {
      if (await isStored(n)) stored.add(n);
      else free = true;
    }
    if (free) withParam.push(c);
  }
  // Stored numbers go into the bound before Giac sees it: its assumption x<k
  // with k:=2 answers list[1] (fMax gave x=0 or x=k, solve an error).
  if (!withParam.length && stored.size) {
    const values = new Map<string, Ast>();
    for (const n of stored) {
      const r = await evaluate(n, giac, { settings: opts.settings });
      if (!r.ok) return null;
      values.set(n, r.output);
    }
    const cond = mapAst(a.b, (y) => (y.k === "sym" && values.has(y.name) ? values.get(y.name)! : y));
    return evaluate(print({ ...a, b: cond }), giac, { settings: opts.settings });
  }
  if (!withParam.length && !paramOnly.length) return null;
  // The handheld's answers, with its ⚠: false and an accuracy warning for fMin
  // and fMax, and for solve and zeros a condition-ignored warning. A bound on
  // parameters alone (…|y>0) is already in the form that warning asks for, and every
  // solution carries it, so it gets none.
  if (withParam.length && (call.f === "fMin" || call.f === "fMax")) return { ok: true, input: a, output: sym("false"), outputText: "false", warning: warning("accuracy") };
  const ignored = withParam.length ? warning("conditionIgnored") : undefined;
  const rest = simple.filter((c) => !withParam.includes(c) && !paramOnly.includes(c));
  const join = (xs: Ast[]): Ast => xs.reduce((p, q) => ({ k: "bin", op: "and", a: p, b: q }));
  const bare: Ast = rest.length ? { k: "bin", op: "|", a: call, b: join(rest) } : call;
  const r = await evaluate(print(bare), giac, { settings: opts.settings });
  if (!r.ok || call.f !== "solve" || names.size !== 1) return r.ok ? { ...r, input: a, warning: ignored } : r;
  const v = [...names][0]!;
  const branches: Ast[] = [];
  const walk = (x: Ast): void => {
    if (x.k === "bin" && x.op === "or") {
      walk(x.a);
      walk(x.b);
    } else branches.push(x);
  };
  walk(r.output);
  const carried = (out: Ast): EvalResult => {
    if (paramOnly.length && !(out.k === "sym" && (out.name === "false" || out.name === "true"))) {
      const each: Ast[] = [];
      const split = (x: Ast): void => (x.k === "bin" && x.op === "or" ? (split(x.a), split(x.b)) : void each.push(x));
      split(out);
      out = each.map((b) => carry(b, paramOnly)).reduce((p, q) => ({ k: "bin", op: "or", a: p, b: q }));
    }
    return { ok: true, input: a, output: out, outputText: print(out), warning: ignored };
  };
  if (!withParam.length) return carried(r.output);
  // A solution can carry the conditions of undoing the unknown (y=√(x) and x≥0): the bound
  // is judged on its value and goes before them, y=√(x) and √(x)-k>0 and x≥0 for solve(y^2=x,y)|y>k.
  const solved = branches.map(conjuncts);
  if (!solved.every(([e]) => e?.k === "bin" && e.op === "=" && e.a.k === "sym" && e.a.name === v)) return { ...r, input: a, warning: ignored };
  const kept: Ast[] = [];
  for (const [e, ...after] of solved) {
    const at = (e as Extract<Ast, { k: "bin" }>).b;
    let out: Ast | null = e!;
    for (const c of withParam as Extract<Ast, { k: "bin" }>[]) {
      const d = await evaluate(`(${print(c.a)})-(${print(c.b)})|${v}=${print(at)}`, giac, { settings: opts.settings });
      if (!d.ok) continue;
      const n = numericValue(d.output);
      if (Number.isFinite(n)) {
        const holds = c.op === "<" ? n < 0 : c.op === ">" ? n > 0 : c.op === "≤" ? n <= 0 : n >= 0;
        if (!holds) out = null;
        if (!out) break;
        continue;
      }
      out = { k: "bin", op: "and", a: out!, b: { k: "bin", op: c.op, a: d.output, b: { k: "num", v: "0" } } };
    }
    if (out) kept.push(after.reduce<Ast>((p, q) => ({ k: "bin", op: "and", a: p, b: q }), out));
  }
  return carried(kept.length ? kept.reduce((p, q) => ({ k: "bin", op: "or", a: p, b: q })) : sym("false"));
}

/**
 * One solution with the parameter bounds appended. A bound the solution
 * already carries in a weaker form goes: x=√(a) and a≥0 with |a>0 is
 * x=√(a) and a>0, and one it carries as it is isn't
 * repeated (solve(y=ℯ^x,x)|y>0 is x=ln(y) and y>0).
 */
function carry(branch: Ast, conds: Ast[]): Ast {
  const parts = conjuncts(branch);
  const weaker: Record<string, string> = { ">": "≥", "<": "≤" };
  for (const c of conds) {
    if (c.k !== "bin" || parts.some((d) => print(d) === print(c))) continue;
    // y≥3 gives way to y>3, and to y>5.
    const up = (op: string) => (/[>≥]/.test(op) ? 1 : -1);
    const k = parts.findIndex(
      (d) => d.k === "bin" && print(d.a) === print(c.a) && ((d.op === weaker[c.op] && print(d.b) === print(c.b)) || (COMPARISONS.has(d.op) && COMPARISONS.has(c.op) && up(d.op) === up(c.op) && (numericValue(c.b) - numericValue(d.b)) * up(c.op) > 0)),
    );
    if (k >= 0) parts.splice(k, 1, c);
    else parts.push(c);
  }
  return parts.reduce((p, q) => ({ k: "bin", op: "and", a: p, b: q }));
}

/** solve's answer with the unknown undone a layer at a time and the conditions that leaves (eval-isolate.ts), or in the handheld's order. */
async function isolationConditions(output: Ast, call: Extract<Ast, { k: "call" }>, giac: Giac, settings: Settings): Promise<Ast> {
  const eq = call.args[0];
  const v = call.args[1]?.k === "sym" ? call.args[1].name : undefined;
  if (!v || !eq || !(eq.k === "bin" && eq.op === "=")) return output;
  const branches: Ast[] = [];
  const split = (x: Ast): void => (x.k === "bin" && x.op === "or" ? (split(x.a), split(x.b)) : void branches.push(x));
  if (!(output.k === "sym" && output.name === "false")) split(output);
  if (!branches.every((b) => b.k === "bin" && b.op === "=" && b.a.k === "sym" && b.a.name === v)) return output;
  const read = async (entry: string, approx: boolean) => {
    const r = await evaluate(entry, giac, { settings, approx });
    return r.ok ? r.output : null;
  };
  // Defined functions written out: x=f(y) with f(x)=2ℯ^(x−1)−3. Otherwise as typed, (x−0.5)^2 not multiplied out.
  const [l, r] = [await read(print(eq.a), false), await read(print(eq.b), false)];
  if (!l || !r) return output;
  const free = names({ k: "bin", op: "=", a: l, b: r });
  const typed = [...names(eq)].every((n) => free.has(n)) && !/[a-z]\w*\(/.test(print(eq).replace(/\b(ln|log|abs)\(/g, ""));
  const alone = (typed && (await isolated(eq.a, eq.b, v, branches, read, giac, settings))) || (await isolated(l, r, v, branches, read, giac, settings));
  if (alone) return alone;
  const [p, q] = branches as [Extract<Ast, { k: "bin" }>, Extract<Ast, { k: "bin" }>];
  if (branches.length !== 2 || !letters(p.b)) return output;
  const [x, y] = rootOrder(p.b, q.b);
  return { k: "bin", op: "or", a: { ...p, b: x }, b: { ...q, b: y } };
}

/** Commands whose stored value should be the answer as shown. */
const SHOWN_STORE = new Set(["fMin", "fMax", "nSolve", "zeros", "cZeros", "polyRoots", "cPolyRoots", "nfMin", "nfMax", "round", "median"]);

/**
 * nSolve in the handheld's forms, numerically:
 *   nSolve(eq, x)              a root near 0 (left to the general path)
 *   nSolve(eq, x=guess)        Newton from the guess
 *   nSolve(eq, x, lo)          the first root from lo upwards
 *   nSolve(eq, x[=guess], lo, hi)  a root in [lo, hi], nearest the guess or the first
 *   nSolve(e1 and e2, {x, y}) and {x=1, y=2}: a system, from guesses
 * Every root is checked against the equation. Null leaves it to the general path.
 */
async function nSolveForms(call: Extract<Ast, { k: "call" }>, giac: Giac, settings: Settings): Promise<{ ok: true; output: Ast; outputText: string } | { ok: false; error: string } | null> {
  const [eq, v, loA, hiA] = call.args;
  if (!eq || !v) return null;
  const t = (x: Ast) => translate(x, settings).giac;
  const num = async (x: Ast) => Number((await giac(`evalf(${t(x)})`)).trim());
  const none = { ok: true as const, output: { k: "str" as const, v: "No solution found" }, outputText: '"No solution found"' };
  const diff = (e: Ast) => (e.k === "bin" && e.op === "=" ? `(${t(e.a)})-(${t(e.b)})` : t(e));
  const show = (x: number): Ast => shownDecimal(x, settings.digits);
  // A system.
  if (eq.k === "bin" && eq.op === "and") {
    const eqs = conjuncts(eq);
    const vars = v.k === "list" ? v.items : [v];
    const names = vars.map((x) => (x.k === "sym" ? x.name : x.k === "bin" && x.op === "=" && x.a.k === "sym" ? x.a.name : ""));
    if (names.some((n) => !n) || names.length !== eqs.length) return { ok: false, error: "Error: Argument error" };
    const given = await Promise.all(vars.map(async (x) => (x.k === "bin" && x.op === "=" ? await num(x.b) : null)));
    const G = `[${eqs.map(diff).join(",")}]`;
    const V = `[${names.map((n) => RENAME_IN[n] ?? n).join(",")}]`;
    const starts = [[...given], ...[0.5, 1, -1, 2, 0.1, 3, -2, 5].map((s) => given.map((g) => g ?? s))];
    for (const start of starts) {
      if (start.some((x) => x === null)) continue;
      const raw = (await giac(`fsolve(${G},${V},[${start.join(",")}])`)).trim();
      const vals = raw.replace(/^(list)?\[|\]$/g, "").split(",").map(Number);
      if (vals.length !== names.length || vals.some((x) => !Number.isFinite(x))) continue;
      const res = (await giac(`evalf(subst(${G},${V}=[${vals.join(",")}]))`)).replace(/^\[|\]$/g, "").split(",").map(Number);
      if (res.some((r) => !(Math.abs(r) <= 1e-8 * Math.max(1, ...vals.map(Math.abs))))) continue;
      const parts: Ast[] = names.map((n, k) => ({ k: "bin", op: "=", a: sym(n), b: show(vals[k]!) }));
      const output = parts.reduce((p, q) => ({ k: "bin", op: "and", a: p, b: q }));
      return { ok: true, output, outputText: print(output) };
    }
    return none;
  }
  const name = v.k === "sym" ? v.name : v.k === "bin" && v.op === "=" && v.a.k === "sym" ? v.a.name : null;
  if (!name) return null;
  const guess = v.k === "bin" ? await num(v.b) : null;
  const X0 = RENAME_IN[name] ?? name;
  // A root to rounding: the gap beside the terms' size (residual), or beside x, whose 12 digits leave more as it grows.
  const [eL, eR]: [Ast, Ast] = eq.k === "bin" && eq.op === "=" ? [eq.a, eq.b] : [eq, { k: "num", v: "0" }];
  const check = async (x: number) => {
    const { gap, size } = await residual(eL, eR, X0, String(x), giac, settings);
    return gap <= 1e-8 * Math.max(Math.abs(x), size);
  };
  /**
   * Whether the function dies away at a place rather than crossing 0 there: ℯ^x at −100 is 0
   * to rounding, and as small all around it. At −800 it's 0 all around, but only for want of a
   * smaller number, as more digits show; |x|−x at 3 really is.
   */
  const fades = async (r: number): Promise<boolean> => {
    const at = (x: string, f = diff(eq)) => `subst(${f},${X0},${x})`;
    const [mid, ...beside] = (await giac(`evalf([${[0, -0.01, 0.01].map((d) => at(`${r + d}`)).join(",")}])`)).replace(/^\[|\]$/g, "").split(",").map((y) => Math.abs(Number(y)));
    const most = Math.max(...beside.filter(Number.isFinite));
    return mid === 0 ? most < 1e-150 && /[1-9]/.test((await giac(`evalf(${at(`exact(${r})`, `exact(${diff(eq)})`)},30)`)).replace(/e.*$/i, "")) : mid! > most / 2;
  };
  /** The first of some places that is a root. */
  const firstRoot = async (places: number[]): Promise<number | null> => {
    for (const r of places) if (!(await fades(r))) return r;
    return null;
  };
  /** The root nearest a place, looking further and further out; a tie goes to the larger one, as format.ts does. */
  const outwards = async (from: number): Promise<number | null> => {
    // Never past where the function has died away: Giac's fsolve doesn't come back from 2^x near −1000.
    let [least, most] = [-Infinity, Infinity];
    for (const span of [10, 100, 1000]) {
      const roots: number[] = [];
      for (const r of await rootsIn(giac, `subst(${diff(eq)},${X0},X_)=0`, Math.max(least, from - span), Math.min(most, from + span))) {
        if (!(await fades(r))) roots.push(r);
        else if (r < from) least = Math.max(least, r);
        else most = Math.min(most, r);
      }
      const away = (r: number) => Math.abs(r - from);
      if (roots.length) return roots.reduce((p, q) => (away(q) < away(p) - 1e-12 || (Math.abs(away(q) - away(p)) <= 1e-12 && q > p) ? q : p));
      if (!(most > least)) return null;
    }
    return null;
  };
  if (!loA && guess === null) {
    // No guess and no bounds: Giac's own solver first, then a search outwards from 0, as the handheld looks.
    const G0 = diff(eq);
    const first = Number((await giac(`fsolve(${G0}=0,${X0})`)).trim().replace(/^(list)?\[|\]$/g, "").split(",")[0]);
    if (Number.isFinite(first) && (await check(first))) return null;
    const best = await outwards(0);
    return best === null ? null : { ok: true, output: show(best), outputText: print(show(best)) };
  }
  const X = X0;
  const G = diff(eq);
  const at = `subst(${G},${X},X_)=0`;
  if (loA) {
    const lo = await num(loA);
    if (!Number.isFinite(lo)) return { ok: false, error: "Error: Argument error" };
    if (hiA) {
      const hi = await num(hiA);
      if (!Number.isFinite(hi) || hi <= lo) return { ok: false, error: "Error: Argument error" };
      const roots = await rootsIn(giac, at, lo, hi);
      const best = await firstRoot(guess === null ? roots : roots.sort((p, q) => Math.abs(p - guess) - Math.abs(q - guess)));
      return best === null ? none : { ok: true, output: show(best), outputText: print(show(best)) };
    }
    // A lower bound only: the first root above it, looking further and further out.
    for (const span of [1, 10, 100, 1000]) {
      const first = await firstRoot(await rootsIn(giac, at, lo, lo + span));
      if (first !== null) return { ok: true, output: show(first), outputText: print(show(first)) };
    }
    return none;
  }
  const raw = Number((await giac(`fsolve(${G}=0,${X}=${guess})`)).trim().replace(/^(list)?\[|\]$/g, "").split(",")[0]);
  if (Number.isFinite(raw) && (await check(raw))) return { ok: true, output: show(raw), outputText: print(show(raw)) };
  // Newton's method can run off from the guess: the nearest root around it then.
  const best = Number.isFinite(guess) ? await outwards(guess!) : null;
  return best === null ? none : { ok: true, output: show(best), outputText: print(show(best)) };
}

/** Keep the system solutions (x=… and y=…) that meet the | conditions; values near 0 count as 0. */
async function systemInDomain(out: Ast, cond: Ast, giac: Giac, settings: Settings): Promise<Ast> {
  const ineq = (c: Ast): boolean => c.k === "bin" && (["<", ">", "≤", "≥", "≠"].includes(c.op) || (c.op === "and" && ineq(c.a) && ineq(c.b)));
  if (!ineq(cond)) return out;
  const rows: Ast[] = [];
  const walk = (x: Ast): void => {
    if (x.k === "bin" && x.op === "or") {
      walk(x.a);
      walk(x.b);
    } else rows.push(x);
  };
  walk(out);
  const kept: Ast[] = [];
  for (const row of rows) {
    const pairs: [string, Ast][] = [];
    const eqs = (x: Ast): void => {
      if (x.k === "bin" && x.op === "and") {
        eqs(x.a);
        eqs(x.b);
      } else if (x.k === "bin" && x.op === "=" && x.a.k === "sym") pairs.push([x.a.name, x.b]);
    };
    eqs(row);
    if (!pairs.length) {
      kept.push(row);
      continue;
    }
    const held = mapAst(cond, (y) => (y.k === "sym" && pairs.some(([n]) => n === y.name) ? sym(`${RENAME_IN[y.name] ?? y.name}_d_`) : y));
    const subs = await Promise.all(
      pairs.map(async ([n, v]) => {
        const val = Number((await giac(`evalf(${translate(v, settings).giac})`)).trim());
        // A decimal that is zero to rounding is zero.
        const snapped = Number.isFinite(val) && Math.abs(val) < 1e-9 ? "0" : translate(v, settings).giac;
        return `${RENAME_IN[n] ?? n}_d_=${snapped}`;
      }),
    );
    const r = (await giac(`evalb(evalf(subst(${translate(held, settings).giac},[${subs.join(",")}])))`)).trim();
    if (r !== "false" && r !== "0") kept.push(row);
  }
  if (kept.length === rows.length) return out;
  return kept.length ? kept.reduce((a, b) => ({ k: "bin", op: "or", a, b })) : sym("false");
}

function top0Name(a: Ast): string | undefined {
  const c = a.k === "bin" && a.op === "|" ? a.a : a;
  return c.k === "call" ? c.f : undefined;
}

function nonAnalytic(a: Ast): boolean {
  const c = a.k === "bin" && a.op === "|" ? a.a : a;
  if (!(c.k === "call" && (c.f === "cSolve" || c.f === "cZeros") && c.args[0] && c.args[1]?.k === "sym")) return false;
  const v = c.args[1].name;
  let found = false;
  mapAst(c.args[0], (y) => {
    if (y.k === "call" && ["abs", "conj", "real", "imag", "angle"].includes(y.f) && y.args.some((x) => {
      let has = false;
      mapAst(x, (z) => {
        if (z.k === "sym" && z.name === v) has = true;
        return z;
      });
      return has;
    }))
      found = true;
    return y;
  });
  return found;
}

type Linear = { name: string; c: number; d: number };

/**
 * solve(∫(f(x),x,0,2*m)=1/2,m): a bound that is c·m+d, not m itself, with m
 * nowhere else. Giac throws on it as it does on m, so the equation is solved
 * for the bound u=c·m+d instead (a condition a≤m≤b becoming one on u), and
 * piecewiseBoundSolve maps each answer back to m.
 */
async function scaledBound(a: Ast, giac: Giac, settings: Settings): Promise<{ a: Ast; back: Linear } | null> {
  const call = (a.k === "bin" && a.op === "|" ? a.a : a) as Extract<Ast, { k: "call" }>;
  const eq = call.args[0]!;
  const name = (call.args[1] as Extract<Ast, { k: "sym" }>).name;
  const t = (x: Ast) => translate(x, settings).giac;
  const bounds: Ast[] = [];
  mapAst(eq, (y) => {
    if (y.k === "call" && (y.f === "∫" || y.f === "integral") && y.args.length === 4)
      for (const b of [y.args[2]!, y.args[3]!]) if (mentionsName(b, name) && !(b.k === "sym" && b.name === name)) bounds.push(b);
    return y;
  });
  if (!bounds.length || new Set(bounds.map((b) => print(b))).size !== 1) return null;
  const B = bounds[0]!;
  const u = "ubnd";
  if (mentionsName(eq, u)) return null;
  const swapped = mapAst(eq, (y) => (print(y) === print(B) ? sym(u) : y));
  if (mentionsName(swapped, name)) return null;
  const M = RENAME_IN[name] ?? name;
  const [c, d, rest] = (await giac(`evalf([diff(${t(B)},${M}),subst(${t(B)},${M},0),normal(diff(${t(B)},${M},2))])`)).trim().replace(/^(list)?\[|\]$/g, "").split(",").map(Number);
  if (!(Number.isFinite(c) && c !== 0 && Number.isFinite(d) && rest === 0)) return null;
  // The other conditions: values for other names stay; a range for m becomes one for u.
  const conds = a.k === "bin" && a.op === "|" ? conjuncts(a.b) : [];
  const other = conds.filter((x) => !mentionsName(x, name));
  const ranged = conds.filter((x) => mentionsName(x, name));
  const out: Ast[] = [...other];
  if (ranged.length) {
    const dom = domainOf(ranged.reduce((p, q) => ({ k: "bin", op: "and", a: p, b: q })), name, settings);
    if (!dom) return null;
    const ends: ({ n: number; closed: boolean } | undefined)[] = [];
    for (const e of [dom.lo, dom.hi]) ends.push(e && { n: Number((await giac(`evalf(${e.v})`)).trim()) * c! + d!, closed: e.closed });
    for (const e of ends) if (e && !Number.isFinite(e.n)) return null;
    let [lo, hi] = ends;
    if (c! < 0) [lo, hi] = [hi, lo];
    const num = (n: number): Ast => (n < 0 ? { k: "neg", a: { k: "num", v: String(-n) } } : { k: "num", v: String(n) });
    if (lo) out.push({ k: "bin", op: lo.closed ? "≥" : ">", a: sym(u), b: num(lo.n) });
    if (hi) out.push({ k: "bin", op: hi.closed ? "≤" : "<", a: sym(u), b: num(hi.n) });
  }
  const solve: Ast = { ...call, args: [swapped, sym(u)] };
  const next: Ast = out.length ? { k: "bin", op: "|", a: solve, b: out.reduce((p, q) => ({ k: "bin", op: "and", a: p, b: q })) } : solve;
  return { a: next, back: { name, c: c!, d: d! } };
}

/**
 * solve with the unknown as a bound of ∫ of a piecewise: the median of a
 * Defined pdf, solve(∫(f(x),x,0,m)=0.5,m). Giac throws, uncatchably, on ∫ of
 * a piecewise to a symbolic bound (and, with a break point at π, even when
 * told which side of it the bound is). So the unknown's range is cut at the
 * break points, and on each part the integral is split where it can be
 * worked: ∫(f,x,0,m) = ∫(f,x,0,c) + ∫(piece,x,c,m), with c the part's end
 * and the piece f's branch inside the part. The handheld finds these roots
 * numerically, so they are decimals even from exact input
 * (m=1.57079632679 for ½·sin(x)'s median, not π/2).
 */
async function piecewiseBoundSolve(a: Ast, giac: Giac, settings: Settings, back?: Linear): Promise<EvalResult | null> {
  const call = a.k === "bin" && a.op === "|" ? a.a : a;
  if (!(call.k === "call" && call.f === "solve" && call.args.length === 2 && call.args[0]!.k === "bin" && call.args[0]!.op === "=" && call.args[1]!.k === "sym")) return null;
  if (!back) {
    const scaled = await scaledBound(a, giac, settings);
    if (scaled) return piecewiseBoundSolve(scaled.a, giac, settings, scaled.back);
  }
  const eq = call.args[0] as Extract<Ast, { k: "bin" }>;
  const name = call.args[1].name;
  const X = RENAME_IN[name] ?? name;
  const t = (x: Ast) => translate(x, settings).giac;
  const mentions = (e: Ast, v: string) => {
    let found = false;
    mapAst(e, (y) => {
      if (y.k === "sym" && y.name === v) found = true;
      return y;
    });
    return found;
  };
  const target = (y: Ast): y is Extract<Ast, { k: "call" }> =>
    y.k === "call" && (y.f === "∫" || y.f === "integral") && y.args.length === 4 && y.args[1]!.k === "sym" && [y.args[2]!, y.args[3]!].filter((b) => b.k === "sym" && b.name === name).length === 1;
  const integrals: Extract<Ast, { k: "call" }>[] = [];
  mapAst(eq, (y) => {
    if (target(y)) integrals.push(y);
    return y;
  });
  if (!integrals.length) return null;
  // The other bound a number (∫ from k to m has two unknown ends).
  const others = integrals.map((I) => (I.args[3]!.k === "sym" && I.args[3]!.name === name ? I.args[2]! : I.args[3]!));
  if (others.some((o) => mentions(o, name))) return null;
  const conds = a.k === "bin" && a.op === "|" ? conjuncts(a.b) : [];
  const subs = conds.filter((c): c is Extract<Ast, { k: "bin" }> => c.k === "bin" && c.op === "=" && c.a.k === "sym" && c.a.name !== name);
  const rest = conds.filter((c) => !subs.includes(c as Extract<Ast, { k: "bin" }>));
  const dom = rest.length ? domainOf(rest.reduce((p, q) => ({ k: "bin", op: "and", a: p, b: q })), name, settings) : {};
  if (!dom) return null;
  const put = (e: string) => (subs.length ? `subst(${e},[${subs.map((c) => `${t(c.a)}=${t(c.b)}`).join(",")}])` : e);
  const fixed = (await giac(put(`evalf([${others.map(t).join(",")}])`))).trim().replace(/^(list)?\[|\]$/g, "").split(",");
  if (fixed.length !== others.length || !fixed.every((f) => Number.isFinite(Number(f)) || /^[-+]?infinity$/.test(f.trim()))) return null;
  // Each integrand worked out (f(x) is f's body), and where its conditions change: 0≤x≤4 breaks at 0 and 4.
  const RELATIONS = ["<", ">", "≤", "≥", "=", "≠"];
  const bodies: (Ast | null)[] = [];
  const breaks: Ast[] = [];
  for (const I of integrals) {
    const v = (I.args[1] as Extract<Ast, { k: "sym" }>).name;
    const raw = (await giac(put(t(I.args[0]!)))).trim();
    if (!raw.includes("piecewise")) {
      bodies.push(null);
      continue;
    }
    let body: Ast;
    try {
      body = format(raw, { hint: "plain", digits: settings.digits });
    } catch {
      return null;
    }
    let plain = true;
    const links = (r: Ast): Ast[] => (r.k === "bin" && RELATIONS.includes(r.op) ? [...links(r.a), r.b] : [r]);
    mapAst(body, (y) => {
      if (y.k !== "bin" || !RELATIONS.includes(y.op)) return y;
      const ts = links(y);
      for (let k = 0; k + 1 < ts.length; k++) {
        const [p, q] = [ts[k]!, ts[k + 1]!];
        if (p.k === "sym" && p.name === v && !mentions(q, v)) breaks.push(q);
        else if (q.k === "sym" && q.name === v && !mentions(p, v)) breaks.push(p);
        else if (mentions(p, v) || mentions(q, v)) plain = false;
      }
      return y;
    });
    if (!plain) return null;
    bodies.push(body);
  }
  if (!breaks.length) return null;
  const at = (await giac(`evalf([${breaks.map(t).join(",")}])`)).trim().replace(/^(list)?\[|\]$/g, "").split(",").map(Number);
  if (at.length !== breaks.length || !at.every(Number.isFinite)) return null;
  const points = breaks
    .map((b, k) => ({ b, n: at[k]! }))
    .sort((p, q) => p.n - q.n)
    .filter((p, k, all) => k === 0 || p.n - all[k - 1]!.n > 1e-12 * Math.max(1, Math.abs(p.n)));
  const [dlo, dhi] = [dom.lo ? Number((await giac(`evalf(${dom.lo.v})`)).trim()) : -Infinity, dom.hi ? Number((await giac(`evalf(${dom.hi.v})`)).trim()) : Infinity];
  if (Number.isNaN(dlo) || Number.isNaN(dhi)) return null;
  const roots: number[] = [];
  // A part where the equation always holds (∫ of a pdf to m≥4 is 1) is all solution.
  const spans: { lo: number; hi: number }[] = [];
  for (let j = 0; j <= points.length; j++) {
    const [lo, hi] = [points[j - 1], points[j]];
    const [L, H] = [Math.max(lo?.n ?? -Infinity, dlo), Math.min(hi?.n ?? Infinity, dhi)];
    if (L > H) continue;
    const mid = lo && hi ? (lo.n + hi.n) / 2 : lo ? lo.n + 1 : hi!.n - 1;
    const end = (lo ?? hi)!.b;
    // Each piecewise's branch inside this part, by its conditions at the part's middle.
    const pieces: Ast[] = [];
    for (let i = 0; i < integrals.length; i++) {
      const body = bodies[i];
      if (!body) continue;
      const V = RENAME_IN[(integrals[i]!.args[1] as Extract<Ast, { k: "sym" }>).name] ?? (integrals[i]!.args[1] as Extract<Ast, { k: "sym" }>).name;
      const calls: Extract<Ast, { k: "call" }>[] = [];
      mapAst(body, (y) => {
        if (y.k === "call" && y.f === "piecewise") calls.push(y);
        return y;
      });
      const chosen: number[] = [];
      for (const pw of calls) {
        let pick = pw.args.length % 2 ? pw.args.length - 1 : -1;
        for (let k = 0; k + 1 < pw.args.length; k += 2) {
          const r = (await giac(`ifte(subst(${t(pw.args[k + 1]!)},${V}=${mid}),1,0)`)).trim();
          if (r !== "0" && r !== "1") return null;
          if (r === "1") {
            pick = k;
            break;
          }
        }
        // No branch holds and no otherwise: f is undef there.
        if (pick < 0) return null;
        chosen.push(pick);
      }
      let n = 0;
      pieces[i] = mapAst(body, (y) => (y.k === "call" && y.f === "piecewise" ? y.args[chosen[n++]!]! : y));
    }
    let i = 0;
    const split = mapAst(eq, (y) => {
      if (!target(y)) return y;
      const k = i++;
      const [body, piece] = [bodies[k], pieces[k]];
      if (!body || !piece) return y;
      const [v, from, to] = [y.args[1]!, y.args[2]!, y.args[3]!];
      const upper = to.k === "sym" && to.name === name;
      const whole: Ast = { k: "call", f: "∫", args: upper ? [body, v, from, end] : [body, v, end, to] };
      const part: Ast = { k: "call", f: "∫", args: upper ? [piece, v, end, to] : [piece, v, from, end] };
      return { k: "bin", op: "+", a: whole, b: part };
    }) as Extract<Ast, { k: "bin" }>;
    const d = (await giac(`normal(${put(`(${t(split.a)})-(${t(split.b)})`)})`)).trim().replace(/(?<![<>!=])=\s*[-+]?\d*\.\d*(?:e[-+]?\d+)?\s*$/i, "");
    if (!d || /integrate|undef|rror|piecewise/.test(d)) return null;
    if (d === "0") {
      spans.push({ lo: L, hi: H });
      continue;
    }
    let found: number[];
    if (Number.isFinite(L) && Number.isFinite(H)) found = await rootsIn(giac, `subst(${d},${X},X_)=0`, L, H);
    else {
      found = splitTop((await giac(`evalf(solve(${d}=0,${X}))`)).trim().replace(/^(list)?\[|\]$/g, ""))
        .filter((s) => s.trim())
        .map(Number);
      if (!found.every(Number.isFinite)) return null;
    }
    for (const r of found) {
      const tol = 1e-9 * Math.max(1, Math.abs(r));
      if (r < L - tol || r > H + tol) continue;
      if ((dom.lo && !dom.lo.closed && r <= dlo) || (dom.hi && !dom.hi.closed && r >= dhi)) continue;
      if (!roots.some((o) => Math.abs(o - r) <= tol)) roots.push(r);
    }
  }
  const show = (x: number): Ast => {
    if (!Number.isFinite(x)) return sym(x < 0 ? "-∞" : "∞");
    const s = formatFloat(x, settings.digits);
    return s.startsWith("-") ? { k: "neg", a: { k: "num", v: s.slice(1) } } : { k: "num", v: s };
  };
  // Parts that meet join up; a root inside one goes.
  spans.sort((p, q) => p.lo - q.lo);
  const joined: { lo: number; hi: number }[] = [];
  for (const sp of spans) {
    const last = joined[joined.length - 1];
    if (last && sp.lo <= last.hi + 1e-12) last.hi = Math.max(last.hi, sp.hi);
    else joined.push({ ...sp });
  }
  // Back from the bound u=c·m+d to the unknown m: m=(u−d)/c, the ends swapping when c<0.
  const un = (u: number) => (back ? (u - back.d) / back.c : u);
  const shown = back ? back.name : name;
  const answers: { at: number; e: Ast }[] = roots
    .filter((r) => !joined.some((sp) => r >= sp.lo - 1e-9 * Math.max(1, Math.abs(r)) && r <= sp.hi + 1e-9 * Math.max(1, Math.abs(r))))
    .map((r) => ({ at: un(r), e: { k: "bin", op: "=", a: sym(shown), b: show(un(r)) } }));
  for (const sp of joined) {
    const closed = (end: number, edge: number, open?: boolean) => !(end === edge && open);
    let [lo, hi] = [{ at: un(sp.lo), closed: closed(sp.lo, dlo, dom.lo && !dom.lo.closed) }, { at: un(sp.hi), closed: closed(sp.hi, dhi, dom.hi && !dom.hi.closed) }];
    if (lo.at > hi.at) [lo, hi] = [hi, lo];
    answers.push({ at: lo.at, e: interval({ at: show(lo.at), closed: lo.closed }, { at: show(hi.at), closed: hi.closed }, sym(shown)) });
  }
  answers.sort((p, q) => p.at - q.at);
  const output: Ast = answers.length ? answers.map((x) => x.e).reduce((p, q) => ({ k: "bin", op: "or", a: p, b: q })) : sym("false");
  return { ok: true, input: a, output, outputText: print(output) };
}

/**
 * solve(p(x)=q(x),x) and zeros(p,x) for a polynomial whose roots Giac's
 * exact solver aborts on: all roots from proot (the companion matrix's
 * eigenvalues, which doesn't miss any the way a numeric solve of the whole
 * polynomial can), the real ones polished by Newton's method, and the
 * domain of a "|" applied.
 */
async function polyRootsNumeric(a: Ast, giac: Giac, settings: Settings): Promise<EvalResult | null> {
  const call = a.k === "bin" && a.op === "|" ? a.a : a;
  const cond = a.k === "bin" && a.op === "|" ? a.b : undefined;
  if (!(call.k === "call" && ["solve", "zeros", "polyRoots"].includes(call.f) && call.args[0])) return null;
  const [e, v] = call.args;
  const name = v?.k === "sym" ? v.name : !v ? "x" : null;
  if (!name || (e!.k === "bin" && (e!.op === "and" || e!.op in INEQ || e!.op === "≠"))) return null;
  const expr: Ast = e!.k === "bin" && e!.op === "=" ? { k: "bin", op: "-", a: e!.a, b: e!.b } : e!;
  let decimal = false;
  mapAst(expr, (y) => {
    if (y.k === "call" && y.f === "approx") decimal = true;
    return y;
  });
  if (decimal || !(await riskyPoly(expr, name, giac, settings))) return null;
  const E = translate(expr, settings).giac;
  const X = RENAME_IN[name] ?? name;
  const raw = (await giac(`proot(symb2poly(evalf(${E}),${X}))`)).trim().replace(/^(list)?\[|\]$/g, "");
  const roots: number[] = [];
  for (const r of splitTop(raw)) {
    const z = (await giac(`[evalf(re(${r})),evalf(im(${r}))]`)).replace(/^\[|\]$/g, "").split(",").map(Number);
    if (z.length !== 2 || !z.every(Number.isFinite) || Math.abs(z[1]!) > 1e-7 * Math.max(1, Math.abs(z[0]!))) continue;
    const polished = Number((await giac(`fsolve(${E}=0,${X}=${z[0]})`)).trim().replace(/^(list)?\[|\]$/g, "").split(",")[0]);
    const x = Number.isFinite(polished) && Math.abs(polished - z[0]!) < 1e-3 * Math.max(1, Math.abs(z[0]!)) ? polished : z[0]!;
    if (!roots.some((o) => Math.abs(o - x) <= 1e-9 * Math.max(1, Math.abs(x)))) roots.push(x);
  }
  roots.sort((p, q) => p - q);
  const show = (x: number): Ast => shownDecimal(x, settings.digits);
  let kept = roots;
  if (cond) {
    const dom = domainOf(cond, name, settings);
    if (!dom) return null;
    const [lo, hi] = [dom.lo ? Number((await giac(`evalf(${dom.lo.v})`)).trim()) : -Infinity, dom.hi ? Number((await giac(`evalf(${dom.hi.v})`)).trim()) : Infinity];
    kept = roots.filter((x) => (dom.lo?.closed ? x >= lo - 1e-12 : x > lo + 1e-12) && (dom.hi?.closed ? x <= hi + 1e-12 : x < hi - 1e-12));
  }
  let output: Ast;
  if (call.f === "solve") output = kept.length ? kept.map((x): Ast => ({ k: "bin", op: "=", a: sym(name), b: show(x) })).reduce((p, q) => ({ k: "bin", op: "or", a: p, b: q })) : sym("false");
  else output = { k: "list", items: kept.map(show) };
  return { ok: true, input: a, output, outputText: print(output) };
}

/**
 * An integral that runs off to infinity: across a pole Giac gives the
 * principal value (∫(1/x,x,−1,1) and ∫(tan(x),x,0,π) were 0), and past one on
 * the way to ∞ the difference of its two ends (∫(1/x²,x,−1,∞) was −1). Each
 * singular point of the integrand, and each infinite end, adds +∞ or −∞ where
 * the antiderivative has no finite limit there: all of one sign is the
 * answer, both is undef, as on the handheld (checked on a real CX II CAS). A
 * removable point (sin(x)/x at 0) has finite limits and passes. The
 * antiderivative is taken with the decimals as fractions, or its limits miss
 * the pole by a rounding.
 */
async function divergentIntegral(a: Ast, giac: Giac, settings: Settings): Promise<EvalResult | null> {
  if (!(a.k === "call" && (a.f === "∫" || a.f === "integral") && a.args.length >= 4 && a.args[1]?.k === "sym")) return null;
  const tr = (x: Ast) => translate(exactly(x), settings).giac;
  const F = tr(a.args[0]!);
  const X = RENAME_IN[a.args[1].name] ?? a.args[1].name;
  // A bare infinity is Giac's unsigned one (k·∞).
  const infinite = (t: string) => (/^[-+]infinity$/.test(t) ? (t.startsWith("-") ? -Infinity : Infinity) : null);
  const value = async (t: string) => {
    const n = (await giac(`evalf(${t})`)).trim();
    return infinite(n) ?? Number(n);
  };
  const ends = [await value(tr(a.args[2]!)), await value(tr(a.args[3]!))] as const;
  if (ends.some(Number.isNaN) || ends[0] === ends[1]) return null;
  const [lo, hi] = [Math.min(...ends), Math.max(...ends)];
  const endless = !Number.isFinite(lo) || !Number.isFinite(hi);
  if (endless && (await riskyDenominator(a.args[0]!, a.args[1].name, giac, settings))) return null;
  // Of 1/abs(x−1) as of 1/(x−1), where Giac throws, uncatchably, and of 1/x^(4/3) as of 1/x, where it finds none.
  const open = tr(
    mapAst(a.args[0]!, (y) => {
      if (y.k === "call" && y.f === "abs" && y.args.length === 1) return y.args[0]!;
      const n = y.k === "bin" && y.op === "^" ? numericValue(y.b) : 1;
      return y.k !== "bin" || Number.isInteger(n) || Number.isNaN(n) ? y : n > 0 ? y.a : over(num("1"), y.a);
    }),
  );
  const exact = (await giac(`singular(${open},${X})`)).trim();
  const inside: { p: string; n: number }[] = [];
  if (/^(list)?\[.+\]$/.test(exact))
    for (const p of splitTop(exact.replace(/^(list)?\[|\]$/g, ""))) {
      const n = await value(p);
      if (Number.isFinite(n) && n >= lo && n <= hi) inside.push({ p, n });
    }
  if (!inside.length && !endless) return null;
  // Giac takes surd(x,−3) to 0 at 0, and 1/surd(x,3) to an infinity without a sign.
  const G = (await giac(`integrate(${F},${X})`)).trim().replace(/surd\(([^(),]+),-(\d+)\)/g, "(1/surd($1,$2))");
  if (/error|integrate\(|undef|piecewise/i.test(G)) return null;
  const signs = new Set<number>();
  const at = async (p: string, side: -1 | 1) => {
    const lim = (await giac(`limit(${G},${X},${p}${/inf/.test(p) ? "" : `,${side}`})`)).trim();
    const far = infinite(lim) ?? (lim === "infinity" && !/inf/.test(p) ? (await value(`subst(${G},${X},(${p})+${side}*1e-9)`)) || null : null);
    // The area up to p from the left is G there; from p on, it's minus G.
    if (far !== null) signs.add(side < 0 ? Math.sign(far) : -Math.sign(far));
    else if (/infinity|undef/.test(lim) && !/inf/.test(p)) signs.add(1).add(-1);
  };
  for (const { p, n } of inside) {
    if (n > lo) await at(p, -1);
    if (n < hi) await at(p, 1);
  }
  if (hi === Infinity) await at("inf", -1);
  if (lo === -Infinity) await at("-inf", 1);
  if (!signs.size) return null;
  const sign = [...signs][0]! * (ends[0] > ends[1] ? -1 : 1);
  const output: Ast = signs.size > 1 ? sym("undef") : sign > 0 ? sym("∞") : { k: "neg", a: sym("∞") };
  return { ok: true, input: a, output, outputText: print(output) };
}

/** A denominator in the integrand that Giac's exact algebra aborts on. */
async function riskyDenominator(f: Ast, v: string, giac: Giac, settings: Settings): Promise<boolean> {
  const dens: Ast[] = [];
  mapAst(f, (y) => {
    if (y.k === "bin" && y.op === "/") dens.push(y.b);
    if (y.k === "bin" && y.op === "^" && (y.b.k === "neg" || (y.b.k === "num" && y.b.v.startsWith("-")))) dens.push(y.a);
    return y;
  });
  let risky = false;
  for (const d of dens) if (await riskyPoly(d, v, giac, settings)) risky = true;
  return risky;
}

/**
 * ∫ of a fraction whose denominator is a polynomial Giac's exact algebra
 * aborts on (1/(x³−3x−4)): a definite integral is worked numerically, and
 * an indefinite one is left as it is rather than taking the engine down.
 */
async function riskyIntegral(a: Ast, giac: Giac, settings: Settings): Promise<EvalResult | null> {
  if (!(a.k === "call" && (a.f === "∫" || a.f === "integral") && a.args[0] && a.args[1]?.k === "sym")) return null;
  const v = a.args[1].name;
  if (!(await riskyDenominator(a.args[0], v, giac, settings))) return null;
  if (a.args.length >= 4) {
    const r = (await giac(`romberg(${translate(a.args[0], settings).giac},${RENAME_IN[v] ?? v},${translate(a.args[2]!, settings).giac},${translate(a.args[3]!, settings).giac})`)).trim();
    const n = Number(r);
    if (!Number.isFinite(n)) return { ok: false, input: a, error: "Error: Invalid input" };
    const output = shownDecimal(n, settings.digits);
    return { ok: true, input: a, output, outputText: print(output) };
  }
  return { ok: true, input: a, output: a, outputText: print(a) };
}

/** An antiderivative the handheld can't write: it has no erf, Si, Ci, Ei or Fresnel functions. */
const SPECIAL = /\b(erfc?|Si|Ci|Ei|Shi|Chi|Fresnel[CS]?)\(/;

function mentionsName(e: Ast, v: string): boolean {
  let found = false;
  mapAst(e, (y) => {
    if (y.k === "sym" && y.name === v) found = true;
    return y;
  });
  return found;
}

const product = (fs: Ast[]): Ast | null => (fs.length ? fs.reduce((p, q) => ({ k: "bin", op: "*", a: p, b: q })) : null);

/** Commands that do calculus on what they're given: an inert ∫ inside one isn't a plain value. */
const CALCULUS = new Set(["d", "derivative", "∫", "integral", "limit", "lim", "solve", "cSolve", "zeros", "cZeros", "nSolve", "fMin", "fMax", "nfMin", "nfMax", "Σ", "sumSeq", "Π", "taylor", "series", "nInt", "arcLen", "deSolve", "tangentLine", "normalLine", "nDerivative", "dominantTerm"]);

/**
 * A non-elementary ∫ inside a larger expression, ∫(ℯ^(-x^2),x)/2. The
 * handheld has no erf, Si or Ei, so such an integral is left as one whatever
 * surrounds it; Giac gave √(π)/4*erf(x). Each is worked out on its own as
 * nonElementaryIntegral does, held as a name while the arithmetic around it
 * is done, and put back. Only through arithmetic and functions: under d,
 * limit, solve and the like it is the integral itself that is worked on.
 */
async function inertInside(a: Ast, giac: Giac, opts: { settings: Settings; ans?: Ast; approx?: boolean }): Promise<EvalResult | null> {
  if (a.k === "call" && (a.f === "∫" || a.f === "integral")) return null;
  const integrals: Ast[] = [];
  // A Define or a store would keep the stand-in name, not the integral.
  let blocked = a.k === "define" || (a.k === "bin" && ["|", "→", ":=", ":"].includes(a.op));
  mapAst(a, (y) => {
    if (y.k === "call" && (y.f === "∫" || y.f === "integral")) {
      if (y.args.some(holdsIntegral)) blocked = true;
      else if (!integrals.some((i) => print(i) === print(y))) integrals.push(y);
    } else if (y.k === "call" && CALCULUS.has(y.f)) blocked = true;
    return y;
  });
  if (blocked || !integrals.length) return null;
  const held: { name: string; e: Ast; out: Ast }[] = [];
  for (const I of integrals) {
    const r = await nonElementaryIntegral(I, giac, opts.settings);
    const name = `inrt${String.fromCharCode(97 + held.length)}`;
    if (r?.ok && !mentionsName(a, name)) held.push({ name, e: I, out: r.output });
  }
  if (!held.length) return null;
  const swapped = mapAst(a, (y) => held.find((h) => print(h.e) === print(y)) ? sym(held.find((h) => print(h.e) === print(y))!.name) : y);
  const r = await evaluate(print(swapped), giac, opts);
  if (!r.ok) return null;
  const output = mapAst(r.output, (y) => (y.k === "sym" && held.some((h) => h.name === y.name) ? held.find((h) => h.name === y.name)!.out : y));
  return { ok: true, input: a, output, outputText: print(output) };
}

/**
 * ∫ of a function with no elementary antiderivative, indefinite or to a
 * symbolic bound. The handheld has no erf or Si, so it leaves each such term
 * as an integral, its constant factors pulled out, and works the rest:
 * ∫(b·ℯ^(−x²)+a/(x²+a²),x) is b·∫(ℯ^(−x²),x)+tan⁻¹(x/a),
 * and ∫(ℯ^(−x²),x) is itself. With number bounds it is a
 * decimal, as before. Giac's erf of a complex argument (∫ of sin(t²) to x)
 * was a non-real error.
 */
async function nonElementaryIntegral(a: Ast, giac: Giac, settings: Settings): Promise<EvalResult | null> {
  if (!(a.k === "call" && (a.f === "∫" || a.f === "integral") && (a.args.length === 2 || a.args.length === 4) && a.args[1]?.k === "sym")) return null;
  const t = (x: Ast) => translate(x, settings).giac;
  const v = a.args[1].name;
  const X = RENAME_IN[v] ?? v;
  const bounds = a.args.slice(2);
  if (bounds.length) {
    const ends = (await giac(`evalf([${bounds.map(t).join(",")}])`)).trim().replace(/^(list)?\[|\]$/g, "").split(",");
    if (ends.every((n) => Number.isFinite(Number(n)) || /^[-+]?infinity$/.test(n.trim()))) return null;
  }
  const F = (await giac(toGiac(a.args[0]!, settings))).trim();
  if (/piecewise|error|undef|integrate/i.test(F)) return null;
  if (!SPECIAL.test((await giac(`integrate(${F},${X})`)).trim())) return null;
  let body: Ast;
  try {
    body = format(F, { hint: "plain", digits: settings.digits });
  } catch {
    return null;
  }
  const terms: { neg: boolean; e: Ast }[] = [];
  const collect = (e: Ast, neg: boolean) => {
    if (e.k === "bin" && (e.op === "+" || e.op === "-")) {
      collect(e.a, neg);
      collect(e.b, e.op === "-" ? !neg : neg);
    } else if (e.k === "neg") collect(e.a, !neg);
    else terms.push({ neg, e });
  };
  collect(body, false);
  const tail = bounds.length ? `,${bounds.map(t).join(",")}` : "";
  const parts: { neg: boolean; e: Ast }[] = [];
  for (const term of terms) {
    let neg = term.neg;
    const [num, den]: [Ast[], Ast[]] = [[], []];
    const split = (e: Ast, up: boolean) => {
      if (e.k === "bin" && e.op === "*") {
        split(e.a, up);
        split(e.b, up);
      } else if (e.k === "bin" && e.op === "/") {
        split(e.a, up);
        split(e.b, !up);
      } else if (e.k === "neg") {
        neg = !neg;
        split(e.a, up);
      } else (up ? num : den).push(e);
    };
    split(term.e, true);
    const has = (e: Ast) => mentionsName(e, v);
    const hn: Ast = product(num.filter(has)) ?? { k: "num", v: "1" };
    const hd = product(den.filter(has));
    const h: Ast = hd ? { k: "bin", op: "/", a: hn, b: hd } : hn;
    const G = (await giac(`integrate(${toGiac(h, settings)},${X}${tail})`)).trim();
    if (/error/i.test(G)) return null;
    if (SPECIAL.test(G) || /integrate\(/.test(G)) {
      const [cn, cd] = [product(num.filter((f) => !has(f))), product(den.filter((f) => !has(f)))];
      const I: Ast = { k: "call", f: "∫", args: [h, a.args[1], ...bounds] };
      // b·∫(…) and ∫(…)/2, as the handheld writes a constant multiple.
      const up: Ast = cn ? { k: "bin", op: "*", a: cn, b: I } : I;
      parts.push({ neg, e: cd ? { k: "bin", op: "/", a: up, b: cd } : up });
      continue;
    }
    let raw = (await giac(`regroup(integrate(${toGiac(term.e, settings)},${X}${tail}))`)).trim();
    if (/error|undef|integrate/i.test(raw)) return null;
    // a/(x²+a²) comes back 2·a·tan⁻¹(x/a)/(2·a).
    const n = (await giac(`normal(${raw})`)).trim();
    if (!/error|undef/i.test(n) && n.length < raw.length) raw = n;
    let e: Ast;
    try {
      e = format(raw, { hint: "plain", digits: settings.digits });
    } catch {
      return null;
    }
    parts.push(e.k === "neg" ? { neg: !term.neg, e: e.a } : { neg: term.neg, e });
  }
  const output = parts.slice(1).reduce<Ast>((p, q) => ({ k: "bin", op: q.neg ? "-" : "+", a: p, b: q.e }), parts[0]!.neg ? { k: "neg", a: parts[0]!.e } : parts[0]!.e);
  return { ok: true, input: a, output, outputText: print(output) };
}

function holdsIntegral(e: Ast): boolean {
  let found = false;
  mapAst(e, (y) => {
    if (y.k === "call" && (y.f === "∫" || y.f === "integral")) found = true;
    return y;
  });
  return found;
}

/**
 * d of an integral to a bound in x whose integrand has no elementary
 * antiderivative. The handheld keeps such an integral as it is
 * (nonElementaryIntegral) and differentiates it by the fundamental theorem:
 * d(∫(sin(t²),t,0,x),x) is sin(x²), d(∫(ℯ^(t²),t,0,x),x) is ℯ^(x²)
 * as on the handheld. Giac worked the integral first, to erf of
 * a complex argument, and the derivative came back as a non-real error. Sums and
 * constant multiples are taken term by term; anything else is left to Giac.
 */
async function leibniz(a: Ast, giac: Giac, settings: Settings): Promise<Ast | null> {
  const call = core(a);
  if (!(call.k === "call" && (call.f === "d" || call.f === "derivative") && call.args.length === 2 && call.args[1]!.k === "sym")) return null;
  const wrt = call.args[1];
  const x = wrt.name;
  let used = false;
  const D = async (e: Ast): Promise<Ast> => {
    const left: Ast = { k: "call", f: call.f, args: [e, wrt] };
    if (!mentionsName(e, x)) return left;
    if (e.k === "bin" && (e.op === "+" || e.op === "-")) return { k: "bin", op: e.op, a: await D(e.a), b: await D(e.b) };
    if (e.k === "neg") return { k: "neg", a: await D(e.a) };
    if (e.k === "bin" && e.op === "*" && !mentionsName(e.a, x)) return { k: "bin", op: "*", a: e.a, b: await D(e.b) };
    if (e.k === "bin" && (e.op === "*" || e.op === "/") && !mentionsName(e.b, x)) return { k: "bin", op: e.op, a: await D(e.a), b: e.b };
    // Through a product, quotient, power or function of an integral (x·∫(…), sin(∫(…))): the
    // product and chain rules, the other parts' derivatives worked out at once, so what's left
    // to evaluate is plain arithmetic around the integral (inertInside keeps it as it is).
    if (holdsIntegral(e) && !(e.k === "call" && (e.f === "∫" || e.f === "integral"))) {
      const Dn = async (u: Ast): Promise<Ast | null> => {
        if (holdsIntegral(u)) return D(u);
        const r = await evaluate(print({ k: "call", f: call.f, args: [u, wrt] }), giac, { settings });
        return r.ok ? r.output : null;
      };
      const op = (o: "*" | "/" | "-" | "^") => (p: Ast, q: Ast): Ast => ({ k: "bin", op: o, a: p, b: q });
      const [mul, div, sub, pow] = [op("*"), op("/"), op("-"), op("^")];
      const two: Ast = { k: "num", v: "2" };
      const one: Ast = { k: "num", v: "1" };
      if (e.k === "bin" && (e.op === "*" || e.op === "/")) {
        const [da, db] = [await Dn(e.a), await Dn(e.b)];
        if (!da || !db) return left;
        return e.op === "*" ? { k: "bin", op: "+", a: mul(da, e.b), b: mul(e.a, db) } : div(sub(mul(da, e.b), mul(e.a, db)), pow(e.b, two));
      }
      if (e.k === "bin" && e.op === "^" && !mentionsName(e.b, x)) {
        const da = await Dn(e.a);
        return da ? mul(mul(e.b, pow(e.a, sub(e.b, one))), da) : left;
      }
      if (e.k === "bin" && e.op === "^" && e.a.k === "sym" && e.a.name === "ℯ") {
        const db = await Dn(e.b);
        return db ? mul(e, db) : left;
      }
      const outer: Record<string, (u: Ast) => Ast> = {
        sin: (u) => ({ k: "call", f: "cos", args: [u] }),
        cos: (u) => ({ k: "neg", a: { k: "call", f: "sin", args: [u] } }),
        tan: (u) => div(one, pow({ k: "call", f: "cos", args: [u] }, two)),
        ln: (u) => div(one, u),
        "√": (u) => div(one, mul(two, { k: "call", f: "√", args: [u] })),
      };
      if (e.k === "call" && e.args.length === 1 && outer[e.f]) {
        const du = await Dn(e.args[0]!);
        return du ? mul(outer[e.f]!(e.args[0]!), du) : left;
      }
      return left;
    }
    if (!(e.k === "call" && (e.f === "∫" || e.f === "integral") && e.args.length === 4 && e.args[1]!.k === "sym")) return left;
    const [g, lo, hi] = [e.args[0]!, e.args[2]!, e.args[3]!];
    const v = e.args[1].name;
    if (v === x || mentionsName(g, x)) return left;
    const F = (await giac(toGiac(g, settings))).trim();
    if (/piecewise|error/i.test(F) || !SPECIAL.test((await giac(`integrate(${F},${RENAME_IN[v] ?? v})`)).trim())) return left;
    // g(b)·b′ at a bound b in x: just g(x) at x itself. b′ is worked out here: a d(…) left in
    // the answer would send the integral beside it (x·∫(sin(t^2),t,0,x^2)) back to Giac as erf.
    const at = async (b: Ast): Promise<Ast> => {
      const gb = mapAst(g, (y) => (y.k === "sym" && y.name === v ? b : y));
      if (b.k === "sym" && b.name === x) return gb;
      const db: Ast = { k: "call", f: call.f, args: [b, wrt] };
      const r = await evaluate(print(db), giac, { settings });
      return { k: "bin", op: "*", a: gb, b: r.ok ? r.output : db };
    };
    const [up, down] = [mentionsName(hi, x), mentionsName(lo, x)];
    used = true;
    return up && down ? { k: "bin", op: "-", a: await at(hi), b: await at(lo) } : up ? await at(hi) : { k: "neg", a: await at(lo) };
  };
  const out = await D(call.args[0]!);
  if (!used) return null;
  return a.k === "bin" && a.op === "|" ? { ...a, a: out } : out;
}

/**
 * solve with the unknown as a bound of ∫: a root past a pole of the
 * integrand goes, since the integral doesn't exist there. ∫(1/t,t,1,k) is
 * ln|k| to Giac, so ln|k|=2 gave k=−ℯ² beside k=ℯ², but ∫ from 1 to −ℯ² runs
 * through t=0 and diverges (∫(1/x,x,−1,1) is undef on the handheld). The
 * handheld itself keeps k=−ℯ².
 */
async function rootsPastPoles(out: Ast, a: Ast, giac: Giac, settings: Settings): Promise<Ast> {
  const call = core(a);
  if (!(call.k === "call" && call.f === "solve" && call.args.length === 2 && call.args[1]!.k === "sym")) return out;
  const name = call.args[1].name;
  const found: Extract<Ast, { k: "call" }>[] = [];
  mapAst(call.args[0]!, (y) => {
    if (y.k === "call" && (y.f === "∫" || y.f === "integral") && y.args.length === 4 && y.args[1]!.k === "sym" && !mentionsName(y.args[0]!, name) && [y.args[2]!, y.args[3]!].filter((b) => mentionsName(b, name)).length === 1) found.push(y);
    return y;
  });
  const integrals: Extract<Ast, { k: "call" }>[] = [];
  // Not a piecewise: Giac's singular points of one can take the engine down.
  for (const I of found) if (!/piecewise|error/i.test(await giac(toGiac(I.args[0]!, settings)))) integrals.push(I);
  if (!integrals.length) return out;
  const items: Ast[] = [];
  const walk = (x: Ast): void => {
    if (x.k === "bin" && x.op === "or") {
      walk(x.a);
      walk(x.b);
    } else items.push(x);
  };
  walk(out);
  const kept: Ast[] = [];
  for (const s of items) {
    let ok = true;
    if (s.k === "bin" && s.op === "=" && s.a.k === "sym" && s.a.name === name && !mentionsName(s.b, name))
      for (const I of integrals) {
        const at = mapAst(I, (y) => (y.k === "sym" && y.name === name ? s.b : y));
        const r = await divergentIntegral(at, giac, settings);
        if (r?.ok && r.outputText === "undef") ok = false;
      }
    if (ok) kept.push(s);
  }
  if (kept.length === items.length) return out;
  return kept.length ? kept.reduce((p, q) => ({ k: "bin", op: "or", a: p, b: q })) : sym("false");
}

/**
 * ∫(f(x),x,0,2*m) of a piecewise: a bound c·m+d rather than m. Worked out
 * to a plain bound u, as piecewiseIntegral does, then u=c·m+d put back: each
 * value with u replaced, and each part's ends (u<0, 0≤u<4, u≥4) moved to m's
 * (m<0, 0≤m<2, m≥2), swapping sides when c<0. Giac throws on it otherwise.
 */
async function scaledIntegral(whole: Ast, a: Extract<Ast, { k: "call" }>, giac: Giac, settings: Settings): Promise<EvalResult | null> {
  const t = (x: Ast) => toGiac(x, settings);
  const v = (a.args[1] as Extract<Ast, { k: "sym" }>).name;
  const [from, to] = [a.args[2]!, a.args[3]!];
  const names = (e: Ast) => freeNames(e).filter((n) => n !== v);
  const which = [from, to].findIndex((b) => b.k !== "sym" && names(b).length === 1);
  if (which < 0 || names([from, to][1 - which]!).length) return null;
  const B = [from, to][which]!;
  const name = names(B)[0]!;
  if (mentionsName(a.args[0]!, name) || mentionsName(a.args[0]!, "ubnd")) return null;
  const M = RENAME_IN[name] ?? name;
  // A fraction prints as exact=decimal (1/2=0.5 for m/2): the exact side is the number.
  const exact = async (e: string) => (await giac(e)).trim().replace(/=[-+]?[\d.]+(e[-+]?\d+)?$/, "");
  const [c, d] = [await exact(`normal(diff(${t(B)},${M}))`), await exact(`normal(subst(${t(B)},${M},0))`)];
  const cn = Number((await giac(`evalf(${c})`)).trim());
  if (!Number.isFinite(cn) || cn === 0 || !Number.isFinite(Number((await giac(`evalf(${d})`)).trim()))) return null;
  // A number, not the text "0": with a decimal coefficient (0.5*m) Giac's zero is 0.0.
  if (Number((await giac(`normal((${t(B)})-(${c})*${M}-(${d}))`)).trim()) !== 0) return null;
  const args = [...a.args];
  args[which + 2] = sym("ubnd");
  const plain: Ast = { ...a, args };
  const inner = await piecewiseIntegral(whole.k === "bin" && whole.op === "|" ? { ...whole, a: plain } : plain, giac, settings);
  if (!inner?.ok || !(inner.output.k === "call" && inner.output.f === "piecewise")) return null;
  const parts = inner.output.args;
  const out: Ast[] = [];
  const back = async (e: string) => format((await giac(`normal(((${e})-(${d}))/(${c}))`)).trim(), { hint: "plain", digits: settings.digits });
  for (let k = 0; k + 1 < parts.length; k += 2) {
    const value = (await giac(`normal(subst(${t(parts[k]!)},ubnd,${t(B)}))`)).trim();
    if (/error|undef/i.test(value)) return null;
    const dom = domainOf(parts[k + 1]!, "ubnd", settings);
    if (!dom) return null;
    let lo = dom.lo ? { at: await back(dom.lo.v), closed: dom.lo.closed } : { at: sym("-∞"), closed: false };
    let hi = dom.hi ? { at: await back(dom.hi.v), closed: dom.hi.closed } : { at: sym("∞"), closed: false };
    if (cn < 0) [lo, hi] = [hi.at.k === "sym" && hi.at.name === "∞" ? { at: sym("-∞"), closed: false } : hi, lo.at.k === "sym" && lo.at.name === "-∞" ? { at: sym("∞"), closed: false } : lo];
    out.push(format(value, { hint: "plain", digits: settings.digits }), interval(lo, hi, sym(name)));
  }
  const output: Ast = { k: "call", f: "piecewise", args: out };
  return { ok: true, input: whole, output, outputText: print(output) };
}

/**
 * ∫ of a piecewise to a symbolic bound, ∫(f(x),x,0,m) for a Defined pdf:
 * Giac throws on it, uncatchably, and the engine went down. So the bound's
 * range is cut at the break points and the integral worked on each part as
 * ∫(f,x,a,c) + ∫(piece,x,c,m), c the part's end and the piece f's branch
 * there (picked by its conditions at the part's middle), as
 * piecewiseBoundSolve does. The answer is a piecewise in the bound: for
 * 3/32·x·(4−x) on 0≤x≤4 it is 0 for m<0, the cubic for 0≤m<4 and 1 for m≥4.
 */
async function piecewiseIntegral(a: Ast, giac: Giac, settings: Settings): Promise<EvalResult | null> {
  const whole = a;
  a = core(a);
  if (!(a.k === "call" && (a.f === "∫" || a.f === "integral") && a.args.length === 4 && a.args[1]?.k === "sym")) return null;
  const scaled = await scaledIntegral(whole, a, giac, settings);
  if (scaled) return scaled;
  const v = a.args[1].name;
  const V = RENAME_IN[v] ?? v;
  const t = (x: Ast) => toGiac(x, settings);
  // A "|" supplies values for other names: ∫(h(x),x,0,m)|a=1/2.
  const conds = whole.k === "bin" && whole.op === "|" ? conjuncts(whole.b) : [];
  if (!conds.every((c) => c.k === "bin" && c.op === "=" && c.a.k === "sym")) return null;
  const put = (e: string) => (conds.length ? `subst(${e},[${conds.map((c) => `${t((c as Extract<Ast, { k: "bin" }>).a)}=${t((c as Extract<Ast, { k: "bin" }>).b)}`).join(",")}])` : e);
  const [from, to] = [a.args[2]!, a.args[3]!];
  const number = async (e: Ast) => {
    const n = (await giac(`evalf(${t(e)})`)).trim();
    return Number.isFinite(Number(n)) || /^[-+]?infinity$/.test(n);
  };
  const named = (e: Ast) => e.k === "sym" && e.name !== v;
  const upper = named(to) && !(await number(to)) && (await number(from));
  if (!upper && !(named(from) && !(await number(from)) && (await number(to)))) return null;
  const bound = (upper ? to : from) as Extract<Ast, { k: "sym" }>;
  const M = RENAME_IN[bound.name] ?? bound.name;
  const raw = (await giac(put(t(a.args[0]!)))).trim();
  if (!raw.includes("piecewise") || mentionsName(a.args[0]!, bound.name)) return null;
  let body: Ast;
  try {
    body = format(raw, { hint: "plain", digits: settings.digits });
  } catch {
    return null;
  }
  // Where the conditions change: 0≤x≤4 breaks at 0 and 4.
  const RELATIONS = ["<", ">", "≤", "≥", "=", "≠"];
  const links = (r: Ast): Ast[] => (r.k === "bin" && RELATIONS.includes(r.op) ? [...links(r.a), r.b] : [r]);
  const breaks: Ast[] = [];
  let plain = true;
  mapAst(body, (y) => {
    if (y.k !== "bin" || !RELATIONS.includes(y.op)) return y;
    const ts = links(y);
    for (let k = 0; k + 1 < ts.length; k++) {
      const [p, q] = [ts[k]!, ts[k + 1]!];
      if (p.k === "sym" && p.name === v && !mentionsName(q, v)) breaks.push(q);
      else if (q.k === "sym" && q.name === v && !mentionsName(p, v)) breaks.push(p);
      else if (mentionsName(p, v) || mentionsName(q, v)) plain = false;
    }
    return y;
  });
  if (!plain || !breaks.length) return null;
  const at = (await giac(`evalf([${breaks.map(t).join(",")}])`)).trim().replace(/^(list)?\[|\]$/g, "").split(",").map(Number);
  if (at.length !== breaks.length || !at.every(Number.isFinite)) return null;
  const points = breaks
    .map((b, k) => ({ b, n: at[k]! }))
    .sort((p, q) => p.n - q.n)
    .filter((p, k, all) => k === 0 || p.n - all[k - 1]!.n > 1e-12 * Math.max(1, Math.abs(p.n)));
  const calls: Extract<Ast, { k: "call" }>[] = [];
  mapAst(body, (y) => {
    if (y.k === "call" && y.f === "piecewise") calls.push(y);
    return y;
  });
  const args: Ast[] = [];
  for (let j = 0; j <= points.length; j++) {
    const [lo, hi] = [points[j - 1], points[j]];
    const mid = lo && hi ? (lo.n + hi.n) / 2 : lo ? lo.n + 1 : hi!.n - 1;
    const chosen: number[] = [];
    for (const pw of calls) {
      let pick = pw.args.length % 2 ? pw.args.length - 1 : -1;
      for (let k = 0; k + 1 < pw.args.length; k += 2) {
        const r = (await giac(`ifte(subst(${t(pw.args[k + 1]!)},${V}=${mid}),1,0)`)).trim();
        if (r !== "0" && r !== "1") return null;
        if (r === "1") {
          pick = k;
          break;
        }
      }
      // No branch holds and no otherwise: f is undef there.
      if (pick < 0) return null;
      chosen.push(pick);
    }
    let n = 0;
    const piece = mapAst(body, (y) => (y.k === "call" && y.f === "piecewise" ? y.args[chosen[n++]!]! : y));
    const end = t((lo ?? hi)!.b);
    const [F, P] = [raw, t(piece)];
    const sum = upper ? `integrate(${F},${V},${t(from)},${end})+integrate(${P},${V},${end},${M})` : `integrate(${P},${V},${M},${end})+integrate(${F},${V},${end},${t(to)})`;
    const value = (await giac(`normal(${sum})`)).trim();
    if (/error|undef|integrate|piecewise/i.test(value)) return null;
    let e: Ast;
    try {
      e = format(value, { hint: "plain", digits: settings.digits });
    } catch {
      return null;
    }
    // m<0, 0≤m<4, m≥4: each value once, the integral being continuous in m.
    args.push(e, interval(lo ? { at: lo.b, closed: true } : { at: sym("-∞"), closed: false }, hi ? { at: hi.b, closed: false } : { at: sym("∞"), closed: false }, bound));
  }
  const output: Ast = { k: "call", f: "piecewise", args };
  return { ok: true, input: whole, output, outputText: print(output) };
}

/**
 * ∫(f(x),x,0,m)|m=1 for a piecewise f: Giac works the integral to m before
 * it puts m=1 in, and that takes it down (piecewiseIntegral), so the value
 * goes into the bound first.
 */
function boundsFirst(a: Ast, piecewise: boolean): Ast | null {
  if (!(a.k === "bin" && a.op === "|" && piecewise)) return null;
  const I = a.a;
  if (!(I.k === "call" && (I.f === "∫" || I.f === "integral") && I.args.length === 4)) return null;
  const conds = conjuncts(a.b);
  const name = (c: Ast) => (c.k === "bin" && c.op === "=" && c.a.k === "sym" ? c.a.name : null);
  const used = conds.filter((c) => {
    const n = name(c);
    return n !== null && [I.args[2]!, I.args[3]!].some((b) => mentionsName(b, n));
  }) as Extract<Ast, { k: "bin" }>[];
  if (!used.length) return null;
  const put = (e: Ast) =>
    mapAst(e, (y) => {
      const c = y.k === "sym" ? used.find((u) => name(u) === y.name) : undefined;
      return c ? c.b : y;
    });
  const J: Ast = { ...I, args: [I.args[0]!, I.args[1]!, put(I.args[2]!), put(I.args[3]!)] };
  const rest = conds.filter((c) => !used.includes(c as Extract<Ast, { k: "bin" }>));
  return rest.length ? { k: "bin", op: "|", a: J, b: rest.reduce((p, q) => ({ k: "bin", op: "and", a: p, b: q })) } : J;
}
