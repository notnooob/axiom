// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Limits, series and integrals the way the handheld takes them, where Giac's
 * own differ (each checked on a real CX II CAS):
 *
 * - In Degree and Gradian mode: Giac's limit and series work only in
 *   radians, and refuse otherwise, and its integrals leave out factors of
 *   π/180 (∫(x·sin(x),x) is sin(x)−x·cos(x) to it, and ∫(1/(1+x²),x,0,1) is
 *   8100/π). The entry is worked out in radians with every angle turned into
 *   radians first (sin(x) is sin(x·π/180), sin⁻¹(x) is sin⁻¹(x)·180/π), and
 *   the answer's angles turned back, so it's the same function's: in Degree
 *   mode limit(sin(x)/x,x,0) is π/180, and ∫(sin(x),x) is −180·cos(x)/π.
 * - A two-sided limit takes both sides as complex numbers do: one where a
 *   side's values stay complex is undef (limit(ln(x),x,0), where Giac says
 *   −∞), and one Giac can't take because a side goes through a negative base,
 *   (1+1/x)^x at 0, is the other side's limit if the values close in on it
 *   (1; x^(1/x) at 0 is undef).
 */
import { isCommand, mapAst, parse, sym, type Ast } from "../math/ast";
import { print } from "../math/print";
import { format, unrounded } from "./format";
import type { EvalResult, Giac, Settings } from "./evaluate";
import { toGiac } from "./translate";

type Run = (text: string, settings?: Partial<Settings>) => Promise<EvalResult>;

/** The commands Giac works out only in radians (or, an integral, gets right only there). */
const RADIANS_ONLY = new Set(["limit", "lim", "taylor", "series", "∫", "integral"]);
const TRIG = new Set(["sin", "cos", "tan", "csc", "sec", "cot"]);
const INVERSE = new Set(["sin⁻¹", "cos⁻¹", "tan⁻¹", "csc⁻¹", "sec⁻¹", "cot⁻¹", "arcsin", "arccos", "arctan", "arccsc", "arcsec", "arccot", "angle"]);
/** An answer with a part still to work out keeps it: worked out again, it would only come back here. */
const UNWORKED = new Set(["∫", "integral", "limit", "lim", "taylor", "series", "Σ", "Π", "d", "derivative"]);

type Unit = "deg" | "grad";
const HALF: Record<Unit, string> = { deg: "180", grad: "200" };
const times = (a: Ast, factor: string): Ast => ({ k: "bin", op: "*", a, b: parse(factor) });
const holds = (a: Ast, names: ReadonlySet<string>): boolean => {
  let found = false;
  mapAst(a, (x) => {
    if (x.k === "call" && names.has(x.f)) found = true;
    return x;
  });
  return found;
};

/** Whether an expression has a command in it that has to be worked out in radians. */
export const needsRadians = (a: Ast): boolean => holds(a, RADIANS_ONLY);

/** An expression of Degree or Gradian mode as the same one in radians. */
export function toRadians(a: Ast, unit: Unit): Ast {
  const half = HALF[unit];
  return mapAst(a, (x) => {
    if (x.k === "call" && TRIG.has(x.f) && x.args.length === 1) return { ...x, args: [times(x.args[0]!, `π/${half}`)] };
    if (x.k === "call" && INVERSE.has(x.f) && x.args.length === 1) return times(x, `${half}/π`);
    if (x.k === "bin" && x.op === "∠") return { ...x, b: times(x.b, `π/${half}`) };
    // x° is so many of the mode's own units: its number of radians, turned back.
    if (x.k === "post" && ["°", "ʳ", "ᵍ"].includes(x.op)) return times(x, `${half}/π`);
    return x;
  });
}

/** Giac's answer in radians, its text, as one for Degree or Gradian mode: sin(v) is sin(v·180/π) there, and atan(v) is atan(v)·π/180. */
export function giacFromRadians(raw: string, unit: Unit): string {
  const half = HALF[unit];
  const m = /(?<![A-Za-z0-9_])(a?)(sin|cos|tan|csc|sec|cot)\(/.exec(raw);
  if (!m) return raw;
  const open = m.index + m[0].length;
  let depth = 1;
  let end = open;
  for (; end < raw.length && depth; end++) depth += raw[end] === "(" ? 1 : raw[end] === ")" ? -1 : 0;
  const inside = giacFromRadians(raw.slice(open, end - 1), unit);
  const call = m[1] ? `(${m[1]}${m[2]}(${inside})*pi/${half})` : `${m[2]}(regroup((${inside})*${half}/pi))`;
  return raw.slice(0, m.index) + call + giacFromRadians(raw.slice(end), unit);
}

/**
 * The names an entry uses that hold something with an angle in it, and its
 * calls of the student's functions, as what they come to in the mode itself:
 * f(t) of f(x)=sin(x) is sin(t), which toRadians() can then turn.
 */
export async function namesWorked(a: Ast, run: Run): Promise<Ast> {
  const hidden = (x: Ast) => mapAst(x, (y) => (y.k === "sym" && /^[A-Za-z]\w*$/.test(y.name) && y.name !== "i" ? sym(`${y.name}${HELD}`) : y));
  const shown = (x: Ast) => mapAst(x, (y) => (y.k === "sym" && y.name.endsWith(HELD) ? sym(y.name.slice(0, -HELD.length)) : y));
  const own: Extract<Ast, { k: "call" }>[] = [];
  mapAst(a, (x) => {
    if (x.k === "call" && x.f !== "index" && /^[A-Za-z]\w*$/.test(x.f) && !isCommand(x.f)) own.push(x);
    return x;
  });
  const worked = new Map<string, Ast>();
  for (const x of own) {
    const key = print(x);
    if (worked.has(key)) continue;
    const r = await run(print({ ...x, args: x.args.map(hidden) }));
    // One with nothing defined comes back as it went.
    if (r.ok && !(r.output.k === "call" && r.output.f === x.f)) worked.set(key, shown(unrounded(r.output)));
  }
  if (!worked.size) return a;
  const put = (x: Ast): Ast => mapAst(x, (y) => (y.k === "call" ? (worked.get(print(y)) ?? y) : y));
  return put(a);
}
/** The suffix of a name kept from its value while a call of it is worked out. */
const HELD = "_w_";

/** Commands with a variable of their own to work in: worked out as a function holding one is defined, as they can't be once the variable has a value. */
const WORKS_IN = new Set("d derivative nDerivative ∫ integral nInt limit lim taylor series dominantTerm Σ sumSeq Π arcLen tangentLine normalLine solve cSolve nSolve zeros cZeros fMin fMax nfMin nfMax deSolve impDif seq".split(" "));
/** What Giac's text of a function's body has in it when it may depend on the angle unit. */
const ANGLES = /(?<![A-Za-z0-9_])(a?(sin|cos|tan|csc|sec|cot)|arg)\(/;
const UNITS = ["rad", "deg", "grad"] as const;

/**
 * A function's body worked out as it's defined, right whichever angle unit
 * it's called in: on the handheld g(x):=d(sin(x),x) isn't worked out until
 * it's called, so g(60) is cos(60) in radians and π/360 in degrees (checked
 * on a real CX II CAS). Most bodies come to the same in every unit. One that
 * doesn't is kept unworked (sin(30)·x) if it can be; with a command that needs
 * its variable (a derivative, an integral, a limit), it's worked out in each
 * unit, and picks the one it's called in: Giac's angle_radian is 1 in radians,
 * 0 in degrees and 2 in gradians. text writes a body for Giac and work works
 * it out in the unit the engine is in, null where Giac can't.
 */
export async function inEveryAngle(body: Ast, giac: Giac, settings: Settings, run: Run, text: (body: Ast) => string, work: (text: string) => Promise<string | null>): Promise<string | null> {
  const unworked = text(body);
  const radians = needsRadians(body);
  const to = (unit: Settings["angle"]) => giac(`angle_radian:=${UNIT_CODE[unit]}`);
  const inUnit = async (unit: Settings["angle"]): Promise<string | null> => {
    if (unit === "rad" || !radians) {
      await to(unit);
      return work(unworked);
    }
    await to(unit);
    const turned = toRadians(await namesWorked(body, (t, s) => run(t, { angle: unit, ...s })), unit);
    await to("rad");
    const r = await work(text(turned));
    await to(unit);
    const back = r === null ? null : giacFromRadians(r, unit);
    return back === null || back === r ? back : ((await work(back)) ?? back);
  };
  let calls = false;
  mapAst(body, (x) => {
    if (x.k === "call" && x.f !== "index" && /^[A-Za-z]\w*$/.test(x.f) && !isCommand(x.f)) calls = true;
    return x;
  });
  const works = holds(body, WORKS_IN);
  try {
    const own = radians ? "rad" : settings.angle;
    // As the document has it, nothing to set: most definitions stop here.
    const worked = own === settings.angle ? await work(unworked) : await inUnit(own);
    if (worked === null || (!calls && !ANGLES.test(unworked + worked) && !(works && /\bpi\b/.test(worked)))) return worked;
    const all: string[] = [];
    for (const unit of UNITS) all.push(unit === own ? worked : ((await inUnit(unit)) ?? unworked));
    const [rad, deg, grad] = all as [string, string, string];
    if (rad === deg && deg === grad) return worked;
    return works ? `${PICKS}${rad},ifte(angle_radian==0,${deg},${grad}))` : unworked;
  } finally {
    await to(settings.angle);
  }
}
const UNIT_CODE: Record<Settings["angle"], number> = { rad: 1, deg: 0, grad: 2 };
/** How a body worked out in every angle unit begins; its first branch is the one in radians. */
export const PICKS = "ifte(angle_radian==1,";
/** A body's branch in radians; any other body as it is. */
export function inRadiansOnly(body: string): string {
  if (!body.startsWith(PICKS)) return body;
  let depth = 0;
  for (let i = PICKS.length; i < body.length; i++) {
    if ("([{".includes(body[i]!)) depth++;
    else if (")]}".includes(body[i]!)) depth--;
    else if (body[i] === "," && !depth) return body.slice(PICKS.length, i);
  }
  return body;
}

/** An entry with a limit, a series or an integral, in Degree or Gradian mode, worked out in radians. */
export async function inRadians(input: Ast, giac: Giac, settings: Settings, run: Run): Promise<EvalResult | null> {
  if (settings.angle === "rad" || !needsRadians(input)) return null;
  const unit = settings.angle;
  // A line's entries come here one at a time, and a function's body is worked out in every angle unit as it's defined.
  if (input.k === "define" || (input.k === "bin" && (input.op === ":" || (input.op === ":=" && input.a.k === "call") || (input.op === "→" && input.b.k === "call")))) return null;
  if (input.k === "bin" && (input.op === ":=" || input.op === "→")) {
    const [name, value] = input.op === ":=" ? [input.a, input.b] : [input.b, input.a];
    const r = await inRadians(value, giac, settings, run);
    if (!r?.ok) return r && { ...r, input };
    const stored = await run(print({ k: "bin", op: ":=", a: name, b: unrounded(r.output) }));
    return stored.ok ? { ...stored, input, output: r.output, outputText: r.outputText } : { ...stored, input };
  }
  const entry = toRadians(await namesWorked(input, run), unit);
  await giac("angle_radian:=1");
  let r: EvalResult;
  try {
    r = await run(print(entry), { angle: "rad" });
  } finally {
    await giac(`angle_radian:=${unit === "deg" ? 0 : 2}`);
  }
  if (!r.ok || !(holds(r.output, TRIG) || holds(r.output, INVERSE))) return { ...r, input };
  // The answer's own angles, back in the mode's unit.
  const half = HALF[unit];
  const args = new Map<string, Ast>();
  const turned = mapAst(unrounded(r.output), (x) => {
    if (x.k === "call" && INVERSE.has(x.f) && x.args.length === 1) return times(x, `π/${half}`);
    if (x.k !== "call" || !TRIG.has(x.f) || x.args.length !== 1) return x;
    const arg = times(x.args[0]!, `${half}/π`);
    args.set(print(arg), arg);
    return { ...x, args: [arg] };
  });
  for (const key of args.keys()) {
    const v = await run(key);
    // 2·(x·π+15·π)/π multiplied out is 2·x+30.
    const w = v.ok && v.outputText.includes("π") ? await run(`expand(${key})`) : v;
    const best = w.ok && !w.outputText.includes("π") ? w : v;
    if (best.ok) args.set(key, best.output);
  }
  const output = mapAst(turned, (x) => (x.k === "call" && TRIG.has(x.f) && x.args.length === 1 ? { ...x, args: [args.get(print(x.args[0]!)) ?? x.args[0]!] } : x));
  const again = holds(output, UNWORKED) ? null : await run(print(output));
  return again?.ok ? { ...again, input } : { ...r, input, output, outputText: print(output) };
}

/** f's value at x = a+h as [real, imaginary], or null where there's none (an overflow, a pole). */
async function valueNear(giac: Giac, f: string, x: string, a: string, h: string): Promise<[number, number] | null> {
  const v = `evalf(subst(${f},${x},(${a})+(${h})))`;
  const out = (await giac(`[re(${v}),im(${v})]`)).trim();
  const m = /^\[([^,\]]+),([^,\]]+)\]$/.exec(out);
  if (!m) return null;
  const [re, im] = [Number(m[1]), Number(m[2])];
  return Number.isFinite(re) && Number.isFinite(im) ? [re, im] : null;
}

/** A side whose values stay complex as it closes in (ln(x) from the left: −23+π·i, then −25+π·i). */
const staysComplex = (far: [number, number] | null, near: [number, number] | null): boolean =>
  !!far && !!near && Math.abs(near[1]) > 1e-6 * (1 + Math.abs(near[0])) && Math.abs(near[1]) > Math.abs(far[1]) / 2;

const HAS_COMPLEX = new Set(["ln", "log", "√"]);

/**
 * A limit from a side, or at ±∞, where the function has no real values, as
 * ln(x) hasn't below 0: the handheld takes it through the complex ones, so
 * limit(ln(x)/x,x,−∞) is 0 (Giac refuses ln there) and one that isn't a real
 * number, limit(ln(x),x,0,−1), is an error. Null leaves it to Giac.
 */
export async function limitOffReal(input: Ast, giac: Giac, settings: Settings, run: Run): Promise<EvalResult | null> {
  if (input.k !== "call" || (input.f !== "limit" && input.f !== "lim") || settings.complex !== "real" || !holds(input.args[0]!, HAS_COMPLEX)) return null;
  const [fa, xa, aa, dir] = input.args as [Ast, Ast, Ast, Ast?];
  const end = print(aa);
  const far = end === "∞" || end === "-∞" ? (end === "∞" ? 1 : -1) : 0;
  const side = far || (dir ? Number(print(dir)) : 0);
  if (xa.k !== "sym" || !side || Number.isNaN(side)) return null;
  const notReal: EvalResult = { ok: false, input, error: "Error: The result isn't a real number" };
  const ctx = { angle: settings.angle, mode: settings.mode };
  const [x, h] = [toGiac(xa, ctx), far ? 1e6 * far : 1e-6 * Math.sign(side)];
  const near = async (f: Ast) => valueNear(giac, toGiac(f, ctx), x, far ? "0" : toGiac(aa, ctx), String(h)).catch(() => null);
  const there = await near(fa);
  if (!there || Math.abs(there[1]) <= 1e-9 * Math.abs(there[0])) return null;
  // The side of a point: Giac's answer stands, unless it runs off.
  if (!far) return /infinity|undef/.test(await giac(`limit(${toGiac(fa, ctx)},${x},${toGiac(aa, ctx)},${Math.sign(side)})`)) ? notReal : null;
  // ln(u) is ln(−u)+π·i where u is below 0.
  const logs: Ast[] = [];
  mapAst(fa, (y) => {
    if (y.k === "call" && (y.f === "ln" || y.f === "log")) logs.push(y.args[0]!);
    return y;
  });
  const below = new Set<string>();
  for (const u of logs) {
    const v = await near(u);
    if (v && v[0] < 0) below.add(print(u));
  }
  const f = mapAst(fa, (y) => {
    if (y.k !== "call" || (y.f !== "ln" && y.f !== "log") || !below.has(print(y.args[0]!))) return y;
    const natural = parse(`ln(-(${print(y.args[0]!)}))+π*i`);
    return y.f === "ln" ? natural : { k: "bin", op: "/", a: natural, b: { k: "call", f: "ln", args: [y.args[1] ?? { k: "num", v: "10" }] } };
  });
  const lim = (await giac(`limit(${toGiac(f, ctx)},${x},${far > 0 ? "inf" : "-inf"})`)).trim();
  if (/error|limit\(/i.test(lim)) return null;
  if (/infinity|undef|\bi\b/.test(lim)) return notReal;
  const r = await run(print(format(lim, { hint: "plain", digits: 14, angle: settings.angle })));
  return r.ok ? { ...r, input } : null;
}

const UNDEF = (input: Ast): EvalResult => ({ ok: true, input, output: sym("undef"), outputText: "undef" });

/** A two-sided limit at a point, checked side by side as the handheld takes it; null leaves it to Giac. */
export async function limitSides(input: Ast, giac: Giac, settings: Settings, run: Run): Promise<EvalResult | null> {
  if (input.k !== "call" || (input.f !== "limit" && input.f !== "lim") || input.args.length !== 3) return null;
  const [fa, xa, aa] = input.args as [Ast, Ast, Ast];
  if (xa.k !== "sym" || print(aa).includes("∞")) return null;
  let f: string, x: string, a: string;
  try {
    const ctx = { angle: settings.angle, mode: settings.mode };
    [f, x, a] = [toGiac(fa, ctx), toGiac(xa, ctx), toGiac(aa, ctx)];
  } catch {
    return null;
  }
  const near = async (h: string) => valueNear(giac, f, x, a, h).catch(() => null);
  const [l1, l2, r1, r2] = [await near("-1e-8"), await near("-1e-11"), await near("1e-8"), await near("1e-11")];
  const [left, right] = [staysComplex(l1, l2), staysComplex(r1, r2)];
  if (left !== right) return UNDEF(input);
  const twoSided = (await giac(`limit(${f},${x},${a})`)).trim();
  if (!/error/i.test(twoSided)) return null;
  // Giac can't take it from the left: the right's limit, if the left's values close in on it.
  const r = await run(print({ ...input, args: [fa, xa, aa, { k: "num", v: "1" }] }));
  if (!r.ok) return null;
  const want = Number((await giac(`evalf(${toGiac(r.output, { angle: settings.angle })})`)).trim());
  if (!Number.isFinite(want) || !l2) return UNDEF(input);
  const close = Math.abs(l2[0] - want) < 1e-3 * (1 + Math.abs(want)) && Math.abs(l2[1]) < 1e-3 * (1 + Math.abs(want));
  return close ? { ...r, input } : UNDEF(input);
}
