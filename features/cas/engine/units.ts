// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The handheld's units of measure: _m, _ft, _N … typed after a number (1_ft),
 * converted with ▶ (1_ft▶_m), and every answer that has units shown in the
 * Unit System's units (Document Settings: SI or Eng/US).
 *
 * Giac never sees a unit: translate.ts writes each one as its value in SI base
 * units, a decimal factor times plain symbols (_ft is 0.3048*axunit_m), so the
 * algebra treats units as positive unknowns. The answer's unit symbols are
 * then gathered here into one product and written back the handheld's way
 * (each rule checked in TI's software, in both systems):
 *   - names are found in any case, as the handheld finds them (_C is the speed
 *     of light, _K Boltzmann's constant: coulomb and kelvin are _coul and _°K);
 *   - a number with units is always a decimal (1_m is 1.·_m);
 *   - the units shown are a named unit when the dimension is one (_N, _J …;
 *     Eng/US _lbf, _Btu, _hp, _psi, _mho), else a named unit with base units
 *     beside it whose powers don't fight its own (_J/_°K, _m/_F, _J·_m, but
 *     _kg·_m²/_s for J·s), or a ratio of two named units (_N/_coul for V/m),
 *     whichever has the fewest factors, base units winning a tie; Eng/US base
 *     units are _ft and _lb.
 * Temperatures other than _°K (_°C, _°F, _°R) are never converted except by ▶,
 * tmpCnv and ΔtmpCnv, which move the zero; nor are _lm and _lx, nor a name
 * the handheld doesn't know, which it keeps in lower case.
 */
import type { Ast } from "../math/ast";
import { formatFloat, numericValue, shownDecimal, unrounded } from "./format";

type Dims = Record<string, number>;

/** SI base dimensions, by the key their Giac symbol carries (axunit_m …), and Eng/US's own. */
const BASE: Record<string, { si: string; us?: [string, number] }> = {
  m: { si: "_m", us: ["_ft", 0.3048] },
  kg: { si: "_kg", us: ["_lb", 0.45359237] },
  s: { si: "_s" },
  A: { si: "_A" },
  K: { si: "_°K" },
  mol: { si: "_mol" },
  cd: { si: "_cd" },
  sr: { si: "_sr" },
  rad: { si: "_rad" },
};
/** Units that are their own dimension, never converted into anything else. */
const OPAQUE: Record<string, string> = { degC: "_°C", degF: "_°F", degR: "_°R", lm: "_lm", lx: "_lx" };

/** "kg m:2 s:-2" → { kg: 1, m: 2, s: -2 }. */
const dims = (s: string): Dims =>
  Object.fromEntries(
    s
      .split(" ")
      .filter(Boolean)
      .map((p) => {
        const [k, e] = p.split(":");
        return [k!, Number(e ?? 1)];
      }),
  );

/** Named units an answer may be shown in, in the order the handheld prefers them; Eng/US swaps a few. */
const NAMED: { si: string; us?: [string, number]; dims: Dims }[] = [
  { si: "_N", us: ["_lbf", 4.4482216152605], dims: dims("kg m s:-2") },
  { si: "_J", us: ["_Btu", 1055.05585262], dims: dims("kg m:2 s:-2") },
  { si: "_W", us: ["_hp", 745.69987158227], dims: dims("kg m:2 s:-3") },
  { si: "_Pa", us: ["_psi", 6894.7572931684], dims: dims("kg m:-1 s:-2") },
  { si: "_Hz", dims: dims("s:-1") },
  { si: "_coul", dims: dims("A s") },
  { si: "_V", dims: dims("kg m:2 s:-3 A:-1") },
  { si: "_Ω", dims: dims("kg m:2 s:-3 A:-2") },
  { si: "_siemens", us: ["_mho", 1], dims: dims("kg:-1 m:-2 s:3 A:2") },
  { si: "_F", dims: dims("kg:-1 m:-2 s:4 A:2") },
  { si: "_Wb", dims: dims("kg m:2 s:-2 A:-1") },
  { si: "_T", dims: dims("kg s:-2 A:-1") },
  { si: "_henry", dims: dims("kg m:2 s:-2 A:-2") },
];

/**
 * Every unit and constant the handheld knows (its catalog's Units tab), as its
 * SI value and dimension, named as the catalog writes it; a second name is an
 * alias the handheld also takes.
 */
export const UNITS: Record<string, { si: number; dims: Dims }> = {};
const add = (names: string, si: number, d: string) => names.split(" ").forEach((n) => (UNITS[n] = { si, dims: dims(d) }));
// Constants: CODATA 2018, which the handheld's match to every digit it shows.
add("_c", 299792458, "m s:-1");
add("_Cc", 8.9875517923e9, "kg m:3 s:-4 A:-2");
add("_Fc", 96485.33212, "A s mol:-1");
add("_g", 9.80665, "m s:-2");
add("_Gc", 6.6743e-11, "kg:-1 m:3 s:-2");
add("_h", 6.62607015e-34, "kg m:2 s:-1");
add("_k", 1.380649e-23, "kg m:2 s:-2 K:-1");
add("_μ0", 1.25663706212e-6, "kg m s:-2 A:-2");
add("_μb", 9.2740100783e-24, "A m:2");
add("_Me", 9.1093837015e-31, "kg");
add("_Mμ", 1.883531627e-28, "kg");
add("_Mn", 1.67492749804e-27, "kg");
add("_Mp", 1.67262192369e-27, "kg");
add("_Na", 6.02214076e23, "mol:-1");
add("_q", 1.602176634e-19, "A s");
add("_Rb", 5.29177210903e-11, "m");
add("_Rc", 8.314462618, "kg m:2 s:-2 K:-1 mol:-1");
add("_Rdb", 10973731.56816, "m:-1");
add("_Re", 2.8179403262e-15, "m");
add("_u", 1.6605390666e-27, "kg");
add("_Vm", 0.02241396954, "m:3 mol:-1");
add("_ε0", 8.8541878128e-12, "kg:-1 m:-3 s:4 A:2");
add("_σ", 5.670374419e-8, "kg s:-3 K:-4");
add("_φ0", 2.067833848e-15, "kg m:2 s:-2 A:-1");
// Length, area, volume.
add("_Ang _Å", 1e-10, "m");
add("_au", 149597870700, "m");
add("_cm", 0.01, "m");
add("_dm", 0.1, "m");
add("_fath", 1.8288, "m");
add("_fm", 1e-15, "m");
add("_ft", 0.3048, "m");
add("_in", 0.0254, "m");
add("_km", 1000, "m");
add("_ltyr", 9.4607304725808e15, "m");
add("_m", 1, "m");
add("_μm", 1e-6, "m");
add("_mi", 1609.344, "m");
add("_mil", 2.54e-5, "m");
add("_mm", 0.001, "m");
add("_nm", 1e-9, "m");
add("_Nmi", 1852, "m");
add("_pc", 3.0856775814914e16, "m");
add("_rod", 5.0292, "m");
add("_yd", 0.9144, "m");
add("_acre", 4046.8564224, "m:2");
add("_ha", 10000, "m:2");
add("_cup", 2.365882365e-4, "m:3");
add("_floz", 2.95735295625e-5, "m:3");
add("_flozUK", 2.84130625e-5, "m:3");
add("_gal", 3.785411784e-3, "m:3");
add("_galUK", 4.54609e-3, "m:3");
add("_l", 0.001, "m:3");
add("_ml", 1e-6, "m:3");
add("_pt", 4.73176473e-4, "m:3");
add("_qt", 9.46352946e-4, "m:3");
add("_tbsp", 1.478676478125e-5, "m:3");
add("_tsp", 4.92892159375e-6, "m:3");
// Time, velocity.
add("_day", 86400, "s");
add("_hr", 3600, "s");
add("_μs", 1e-6, "s");
add("_min", 60, "s");
add("_ms", 0.001, "s");
add("_ns", 1e-9, "s");
add("_s", 1, "s");
add("_week", 604800, "s");
add("_yr", 31556925.9747, "s");
add("_knot", 1852 / 3600, "m s:-1");
add("_kph", 1 / 3.6, "m s:-1");
add("_mph", 0.44704, "m s:-1");
// Temperature, luminous intensity, amount of substance.
add("_°C", 1, "degC");
add("_°F", 1, "degF");
add("_°K", 1, "K");
add("_°R", 1, "degR");
add("_cd", 1, "cd");
add("_mol", 1, "mol");
add("_lm", 1, "lm");
add("_lx", 1, "lx");
add("_rad", 1, "rad");
add("_sr", 1, "sr");
// Mass, force, energy, power, pressure, viscosity.
add("_amu", 1.6605390666e-27, "kg");
add("_gm", 0.001, "kg");
add("_kg", 1, "kg");
add("_lb", 0.45359237, "kg");
add("_mg", 1e-6, "kg");
add("_mton _tonne", 1000, "kg");
add("_oz", 0.028349523125, "kg");
add("_slug", 14.593902937206, "kg");
add("_ton", 907.18474, "kg");
add("_tonUK", 1016.0469088, "kg");
add("_dyne", 1e-5, "kg m s:-2");
add("_kgf", 9.80665, "kg m s:-2");
add("_lbf", 4.4482216152605, "kg m s:-2");
add("_N", 1, "kg m s:-2");
add("_tonf", 8896.443230521, "kg m s:-2");
add("_Btu", 1055.05585262, "kg m:2 s:-2");
add("_cal", 4.1868, "kg m:2 s:-2");
add("_erg", 1e-7, "kg m:2 s:-2");
add("_eV", 1.602176634e-19, "kg m:2 s:-2");
add("_ftlb", 1.3558179483314, "kg m:2 s:-2");
add("_J", 1, "kg m:2 s:-2");
add("_kJ", 1000, "kg m:2 s:-2");
add("_kcal", 4186.8, "kg m:2 s:-2");
add("_kWh", 3.6e6, "kg m:2 s:-2");
add("_latm", 101.325, "kg m:2 s:-2");
add("_hp", 745.69987158227, "kg m:2 s:-3");
add("_PS", 735.49875, "kg m:2 s:-3");
add("_kW", 1000, "kg m:2 s:-3");
add("_W", 1, "kg m:2 s:-3");
add("_atm", 101325, "kg m:-1 s:-2");
add("_bar", 1e5, "kg m:-1 s:-2");
add("_mbar", 100, "kg m:-1 s:-2");
add("_inH2O", 249.08891, "kg m:-1 s:-2");
add("_inHg", 3386.38815789, "kg m:-1 s:-2");
add("_mmH2O", 9.80665, "kg m:-1 s:-2");
add("_mmHg", 133.322387415, "kg m:-1 s:-2");
add("_Pa", 1, "kg m:-1 s:-2");
add("_kPa", 1000, "kg m:-1 s:-2");
add("_psi", 6894.7572931684, "kg m:-1 s:-2");
add("_torr", 101325 / 760, "kg m:-1 s:-2");
add("_St", 1e-4, "m:2 s:-1");
add("_P", 0.1, "kg m:-1 s:-1");
// Frequency and electricity.
add("_GHz", 1e9, "s:-1");
add("_Hz", 1, "s:-1");
add("_kHz", 1000, "s:-1");
add("_MHz", 1e6, "s:-1");
add("_A", 1, "A");
add("_kA", 1000, "A");
add("_mA", 0.001, "A");
add("_μA", 1e-6, "A");
add("_coul", 1, "A s");
add("_kV", 1000, "kg m:2 s:-3 A:-1");
add("_mV", 0.001, "kg m:2 s:-3 A:-1");
add("_V _volt", 1, "kg m:2 s:-3 A:-1");
add("_kΩ", 1000, "kg m:2 s:-3 A:-2");
add("_MΩ", 1e6, "kg m:2 s:-3 A:-2");
add("_Ω _ohm", 1, "kg m:2 s:-3 A:-2");
add("_siemens _mho", 1, "kg:-1 m:-2 s:3 A:2");
add("_mmho", 0.001, "kg:-1 m:-2 s:3 A:2");
add("_μmho", 1e-6, "kg:-1 m:-2 s:3 A:2");
add("_F", 1, "kg:-1 m:-2 s:4 A:2");
add("_nF", 1e-9, "kg:-1 m:-2 s:4 A:2");
add("_pF", 1e-12, "kg:-1 m:-2 s:4 A:2");
add("_μF", 1e-6, "kg:-1 m:-2 s:4 A:2");
add("_Oe", 1000 / (4 * Math.PI), "A m:-1");
add("_Gs", 1e-4, "kg s:-2 A:-1");
add("_T", 1, "kg s:-2 A:-1");
add("_Wb", 1, "kg m:2 s:-2 A:-1");
add("_henry", 1, "kg m:2 s:-2 A:-2");
add("_mH", 0.001, "kg m:2 s:-2 A:-2");

/** Names by lower case, as the handheld looks them up. */
const BY_LOWER = new Map(Object.entries(UNITS).map(([n, u]) => [n.toLowerCase(), u]));
const PREFIX = "axunit_";

/** A name the handheld doesn't know keeps a symbol of its own: its code points in hex, since Giac names are ASCII. */
const unknownKey = (name: string) => `u${Array.from(name.slice(1).toLowerCase(), (c) => c.codePointAt(0)!.toString(16)).join("_")}`;
const unknownName = (key: string) => `_${key.slice(1).split("_").map((h) => String.fromCodePoint(parseInt(h, 16))).join("")}`;

/** Whether a name is a unit (_m, _°C): an underscore, then a letter or °. */
export const isUnitName = (name: string) => /^_[\p{L}°]/u.test(name);

/** A unit name as Giac source: its SI value as a decimal factor times base symbols. */
export function unitToGiac(name: string): string {
  const u = BY_LOWER.get(name.toLowerCase());
  if (!u) return PREFIX + unknownKey(name);
  const factors = Object.entries(u.dims).map(([k, e]) => `${PREFIX}${k}${e === 1 ? "" : `^(${e})`}`);
  return `(${u.si === 1 ? "" : `${u.si}*`}${factors.join("*")})`;
}

function some(a: Ast, f: (x: Ast) => boolean): boolean {
  if (f(a)) return true;
  switch (a.k) {
    case "bin":
      return some(a.a, f) || some(a.b, f);
    case "neg":
    case "not":
    case "post":
      return some(a.a, f);
    case "call":
      return a.args.some((x) => some(x, f));
    case "list":
      return a.items.some((x) => some(x, f));
    case "mat":
      return a.rows.some((r) => r.some((x) => some(x, f)));
    case "define":
      return some(a.lhs, f) || some(a.rhs, f);
    default:
      return false;
  }
}

/** Whether an answer still has Giac's unit symbols in it (a nested step's, not yet shown). */
export const hasUnitSymbols = (a: Ast): boolean => some(a, (x) => x.k === "sym" && x.name.startsWith(PREFIX));
/** Whether an input has a unit in it. */
export const hasUnits = (a: Ast): boolean => some(a, (x) => x.k === "sym" && isUnitName(x.name));

export class UnitsError extends Error {}

const ONE: Ast = { k: "num", v: "1" };
const isOne = (a: Ast) => a.k === "num" && a.v === "1";
const mul = (a: Ast, b: Ast): Ast => (isOne(a) ? b : isOne(b) ? a : { k: "bin", op: "*", a, b });
const addDims = (a: Dims, b: Dims, s = 1): Dims => {
  const out: Dims = { ...a };
  for (const [k, e] of Object.entries(b)) out[k] = (out[k] ?? 0) + s * e;
  for (const k of Object.keys(out)) if (Math.abs(out[k]!) < 1e-12) delete out[k];
  return out;
};
const sameDims = (a: Dims, b: Dims) => Object.keys(addDims(a, b, -1)).length === 0;

/** An answer as a coefficient times units, or null where its units can't be taken out (sin(_m)). */
function split(a: Ast): { c: Ast; d: Dims } | null {
  if (!hasUnitSymbols(a)) return { c: a, d: {} };
  switch (a.k) {
    case "sym":
      return { c: ONE, d: { [a.name.slice(PREFIX.length)]: 1 } };
    case "neg": {
      const x = split(a.a);
      return x && { c: { k: "neg", a: x.c }, d: x.d };
    }
    case "call": {
      // Units are positive, so |2·_m| is 2·_m; √ halves their powers.
      const x = a.args[0] && split(a.args[0]);
      if (!x || a.args.length !== 1) return null;
      if (a.f === "abs") return { c: isOne(x.c) ? ONE : { ...a, args: [x.c] }, d: x.d };
      if (a.f === "√") return { c: isOne(x.c) ? ONE : { ...a, args: [x.c] }, d: addDims({}, x.d, 0.5) };
      return null;
    }
    case "bin": {
      if (a.op === "^") {
        const e = numericValue(a.b);
        const x = split(a.a);
        if (!x || hasUnitSymbols(a.b) || !Number.isFinite(e)) return null;
        return { c: isOne(x.c) ? ONE : { ...a, a: x.c }, d: addDims({}, x.d, e) };
      }
      if (!["*", "/", "+", "-"].includes(a.op)) return null;
      const x = split(a.a);
      const y = split(a.b);
      if (!x || !y) return null;
      if (a.op === "*") return { c: mul(x.c, y.c), d: addDims(x.d, y.d) };
      if (a.op === "/") return { c: isOne(y.c) ? x.c : { ...a, a: x.c, b: y.c }, d: addDims(x.d, y.d, -1) };
      if (!sameDims(x.d, y.d)) throw new UnitsError("Error: Inconsistent units");
      return { c: { ...a, a: x.c, b: y.c }, d: x.d };
    }
    default:
      return null;
  }
}

type Factor = { name: string; e: number; si: number };

/** The units an answer of this dimension is shown in (see the file's comment), each with its SI value. */
function displayUnits(d: Dims, us: boolean): Factor[] {
  const named = NAMED.map((n) => (us && n.us ? { name: n.us[0], si: n.us[1], dims: n.dims } : { name: n.si, si: 1, dims: n.dims }));
  const base = (r: Dims): Factor[] =>
    Object.entries(r).map(([k, e]) => {
      const b = BASE[k];
      if (b) return us && b.us ? { name: b.us[0], e, si: b.us[1] } : { name: b.si, e, si: 1 };
      return { name: OPAQUE[k] ?? unknownName(k), e, si: 1 };
    });
  const whole = named.find((n) => sameDims(d, n.dims));
  if (whole) return [{ name: whole.name, e: 1, si: whole.si }];
  // Base units alone are the first candidate, so they keep a tie; then fewer factors, then smaller powers beside the named unit.
  let best = base(d);
  let score = [best.length, 0];
  const consider = (f: Factor[], rest: number) => {
    if (f.length < score[0]! || (f.length === score[0] && rest < score[1]!)) [best, score] = [f, [f.length, rest]];
  };
  // 1/_N, but never 1/_Hz for _s.
  for (const n of named) if (sameDims(d, addDims({}, n.dims, -1))) consider([{ name: n.name, e: -1, si: n.si }], 0);
  // Hz is never shown beside anything (J·s isn't J/Hz).
  const beside = named.filter((n) => n.name !== "_Hz");
  for (const n of beside)
    for (const e of [1, -1]) {
      const r = addDims(d, n.dims, -e);
      // A base unit whose power fights the named unit's own isn't written beside it.
      if (Object.entries(r).some(([k, p]) => n.dims[k] && Math.sign(p) !== Math.sign(e * n.dims[k]!))) continue;
      consider([{ name: n.name, e, si: n.si }, ...base(r)], Object.values(r).reduce((t, p) => t + Math.abs(p), 0));
    }
  for (const n of beside)
    for (const m of beside)
      if (n !== m && sameDims(d, addDims(n.dims, m.dims, -1)))
        consider(
          [
            { name: n.name, e: 1, si: n.si },
            { name: m.name, e: -1, si: m.si },
          ],
          0,
        );
  return best;
}

const unitSym = (f: Factor): Ast => {
  const s: Ast = { k: "sym", name: f.name };
  const e = Math.abs(f.e);
  return e === 1 ? s : { k: "bin", op: "^", a: s, b: { k: "num", v: String(e) } };
};

/** Units as the handheld writes them: in name order (° after letters), negative powers under a fraction bar. */
function unitsAst(factors: Factor[]): Ast {
  const sorted = [...factors].sort((p, q) => (p.name.toLowerCase() < q.name.toLowerCase() ? -1 : 1));
  const product = (fs: Factor[]) => fs.map(unitSym).reduce((x, y) => ({ k: "bin", op: "*", a: x, b: y }));
  const top = sorted.filter((f) => f.e > 0);
  const bottom = sorted.filter((f) => f.e < 0);
  if (!bottom.length) return product(top);
  return { k: "bin", op: "/", a: top.length ? product(top) : ONE, b: product(bottom) };
}

/**
 * A decimal as the display shows it, tiny ones too: shownDecimal writes
 * anything under 10^−14 as 0, as rounding noise, but _h is 6.62607E−34·_kg·_m²/_s.
 */
function decimal(v: number, digits: number): Ast {
  if (v === 0 || Math.abs(v) >= 1e-14 || !Number.isFinite(v)) return shownDecimal(v, digits);
  const [m, e] = formatFloat(Math.abs(v) * 1e100, digits).split("E");
  const n: Ast = { k: "num", v: `${m}E${Number(e) - 100}`, full: String(Math.abs(v)).replace("e", "E") };
  return v < 0 ? { k: "neg", a: n } : n;
}

/** A coefficient times f, its numbers as decimals (2·x·_m is 2.·x·_m), as the handheld writes them. */
function scaled(c: Ast, f: number, digits: number): Ast {
  const v = numericValue(unrounded(c));
  if (Number.isFinite(v)) return decimal(v * f, digits);
  if (c.k === "neg") return { k: "neg", a: scaled(c.a, f, digits) };
  if (c.k === "bin" && c.op === "*" && Number.isFinite(numericValue(unrounded(c.a)))) return { ...c, a: scaled(c.a, f, digits) };
  return f === 1 ? c : { k: "bin", op: "*", a: decimal(f, digits), b: c };
}

/** The value of a unit expression (what's typed after ▶: _ft^2, _m/_s), or null if it isn't one. */
export function unitValue(a: Ast): { si: number; dims: Dims } | null {
  switch (a.k) {
    case "sym": {
      if (!isUnitName(a.name)) return null;
      return BY_LOWER.get(a.name.toLowerCase()) ?? { si: 1, dims: { [unknownKey(a.name)]: 1 } };
    }
    case "bin": {
      if (a.op === "^") {
        const x = unitValue(a.a);
        const e = numericValue(a.b);
        return x && Number.isFinite(e) ? { si: x.si ** e, dims: addDims({}, x.dims, e) } : null;
      }
      if (a.op !== "*" && a.op !== "/") return null;
      const x = isOne(a.a) && a.op === "/" ? { si: 1, dims: {} } : unitValue(a.a);
      const y = unitValue(a.b);
      if (!x || !y) return null;
      return a.op === "*" ? { si: x.si * y.si, dims: addDims(x.dims, y.dims) } : { si: x.si / y.si, dims: addDims(x.dims, y.dims, -1) };
    }
    default:
      return null;
  }
}

/** A unit's name as the catalog writes it (_L is _l), or in lower case if the handheld doesn't know it. */
export const canonicalUnit = (name: string): string => Object.keys(UNITS).find((n) => n.toLowerCase() === name.toLowerCase()) ?? name.toLowerCase();

const canonicalUnits = (a: Ast): Ast =>
  a.k === "sym" && isUnitName(a.name) ? { ...a, name: canonicalUnit(a.name) } : a.k === "bin" ? { ...a, a: canonicalUnits(a.a), b: canonicalUnits(a.b) } : a;

/** Temperature scales: kelvins per degree, and the scale's zero in kelvins. */
const SCALES: Record<string, { k: number; zero: number }> = {
  K: { k: 1, zero: 0 },
  degC: { k: 1, zero: 273.15 },
  degF: { k: 5 / 9, zero: 459.67 * (5 / 9) },
  degR: { k: 5 / 9, zero: 0 },
};
const scaleOf = (d: Dims) => {
  const keys = Object.keys(d);
  return keys.length === 1 && d[keys[0]!] === 1 ? SCALES[keys[0]!] : undefined;
};

/**
 * An answer's units as the Unit System shows them, or converted to `target`
 * (the units after ▶). `delta` converts a temperature difference (ΔtmpCnv),
 * without moving the zero. Lists, matrices and a relation's sides are each shown.
 */
export function showUnits(a: Ast, opts: { us: boolean; digits: number; target?: Ast; delta?: boolean }): Ast {
  if (!hasUnitSymbols(a)) return a;
  const each = (x: Ast) => showUnits(x, opts);
  if (a.k === "list") return { ...a, items: a.items.map(each) };
  if (a.k === "mat") return { ...a, rows: a.rows.map((r) => r.map(each)) };
  if (a.k === "bin" && ["=", "≠", "<", ">", "≤", "≥", "and", "or"].includes(a.op)) return { ...a, a: each(a.a), b: each(a.b) };
  const s = split(a);
  if (!s) throw new UnitsError("Error: Invalid use of units");
  if (!Object.keys(s.d).length) return s.c;
  if (opts.target) {
    const t = unitValue(opts.target);
    if (!t) throw new UnitsError("Error: Invalid use of units");
    const target = canonicalUnits(opts.target);
    const from = scaleOf(s.d);
    const to = scaleOf(t.dims);
    if (from && to) {
      // A temperature goes through kelvins, moving the zero unless it's a difference.
      const v = numericValue(unrounded(s.c));
      if (!Number.isFinite(v)) throw new UnitsError("Error: Invalid use of units");
      const kelvin = v * from.k + (opts.delta ? 0 : from.zero);
      return { k: "bin", op: "*", a: decimal((kelvin - (opts.delta ? 0 : to.zero)) / to.k, opts.digits), b: target };
    }
    if (!sameDims(s.d, t.dims)) throw new UnitsError("Error: Inconsistent units");
    return { k: "bin", op: "*", a: scaled(s.c, 1 / t.si, opts.digits), b: target };
  }
  const shown = displayUnits(s.d, opts.us);
  const si = shown.reduce((v, f) => v * f.si ** f.e, 1);
  return { k: "bin", op: "*", a: scaled(s.c, 1 / si, opts.digits), b: unitsAst(shown) };
}

/** The catalog's Units tab: its categories and their entries, in the handheld's order. */
export const UNIT_CATEGORIES: [string, string[]][] = (
  [
    ["Constants", "_c _Cc _Fc _g _Gc _h _k _μ0 _μb _Me _Mμ _Mn _Mp _Na _q _Rb _Rc _Rdb _Re _u _Vm _ε0 _σ _φ0"],
    ["Length", "_Ang _au _cm _dm _fath _fm _ft _in _km _ltyr _m _μm _mi _mil _mm _nm _Nmi _pc _rod _yd _Å"],
    ["Area", "_acre _ha"],
    ["Volume", "_cup _floz _flozUK _gal _galUK _l _ml _pt _qt _tbsp _tsp"],
    ["Time", "_day _hr _μs _min _ms _ns _s _week _yr"],
    ["Velocity", "_knot _kph _mph"],
    ["Temperature", "tmpCnv( ΔtmpCnv( _°C _°F _°K _°R"],
    ["Luminous Intensity", "_cd"],
    ["Amount of Substance", "_mol"],
    ["Mass", "_amu _gm _kg _lb _mg _mton _oz _slug _ton _tonne _tonUK"],
    ["Force", "_dyne _kgf _lbf _N _tonf"],
    ["Energy", "_Btu _cal _erg _eV _ftlb _J _kJ _kcal _kWh _latm"],
    ["Power", "_hp _PS _kW _W"],
    ["Pressure", "_atm _bar _mbar _inH2O _inHg _mmH2O _mmHg _Pa _kPa _psi _torr"],
    ["Viscosity, Kinematic", "_St"],
    ["Viscosity, Dynamic", "_P"],
    ["Frequency", "_GHz _Hz _kHz _MHz"],
    ["Electric Current", "_A _kA _mA _μA"],
    ["Charge", "_coul"],
    ["Potential", "_kV _mV _V _volt"],
    ["Resistance", "_kΩ _MΩ _ohm _Ω"],
    ["Conductance", "_mho _mmho _siemens _μmho"],
    ["Capacitance", "_F _nF _pF _μF"],
    ["Mag Field Strength", "_Oe"],
    ["Mag Flux Density", "_Gs _T"],
    ["Magnetic Flux", "_Wb"],
    ["Inductance", "_henry _mH"],
  ] as const
).map(([c, names]) => [c, names.split(" ")]);

/** A catalog entry's help line, in our words: what one of the unit is in SI units (1_ft = 0.3048·_m). */
export function unitHelp(name: string): string {
  if (name === "tmpCnv(") return "tmpCnv(100_°C, _°F): a temperature on another scale";
  if (name === "ΔtmpCnv(") return "ΔtmpCnv(10_°C, _°F): a temperature difference on another scale";
  const u = BY_LOWER.get(name.toLowerCase());
  if (!u) return name;
  const shown = displayUnits(u.dims, false);
  const si = shown.reduce((v, f) => v * f.si ** f.e, 1);
  const text = (f: Factor) => `${f.name}${Math.abs(f.e) === 1 ? "" : `^${Math.abs(f.e)}`}`;
  const top = shown.filter((f) => f.e > 0).map(text).join("·") || "1";
  const bottom = shown.filter((f) => f.e < 0).map(text);
  const units = bottom.length ? `${top}/${bottom.length > 1 ? `(${bottom.join("·")})` : bottom[0]}` : top;
  const n = decimal(u.si / si, 6);
  return `1${name} = ${n.k === "num" ? n.v.replace(/\.$/, "") : ""}·${units}`;
}
