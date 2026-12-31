// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Document Settings' dialog as the handheld lists it, field by field and
 * value by value (checked in TI's software), and the engine's Settings to and
 * from the values chosen.
 */
import type { Settings } from "../engine/evaluate";
import type { WizardField } from "../menus/types";

const DIGITS = ["Float", ...Array.from({ length: 12 }, (_, i) => `Float ${i + 1}`), ...Array.from({ length: 13 }, (_, i) => `Fix ${i}`)];

/** Each field: its label, its values, and how a value maps to the setting (the first is the default). */
const FIELDS = [
  { label: "Display Digits:", options: DIGITS },
  { label: "Angle:", options: ["Radian", "Degree", "Gradian"], keys: ["rad", "deg", "grad"] },
  { label: "Exponential Format:", options: ["Normal", "Scientific", "Engineering"], keys: ["normal", "sci", "eng"] },
  { label: "Real or Complex:", options: ["Real", "Rectangular", "Polar"], keys: ["real", "rect", "polar"] },
  { label: "Calculation Mode:", options: ["Auto", "Exact", "Approximate"], keys: ["auto", "exact", "approx"] },
  { label: "CAS Mode:", options: ["On", "Exact Arithmetic", "Off"], keys: ["on", "exact", "off"] },
  { label: "Vector Format:", options: ["Rectangular", "Cylindrical", "Spherical"], keys: ["rect", "cyl", "sph"] },
  { label: "Base:", options: ["Decimal", "Hex", "Binary"], keys: ["dec", "hex", "bin"] },
  { label: "Unit System:", options: ["SI", "Eng/US"], keys: ["si", "us"] },
] as const;

const SETTING = ["angle", "exp", "complex", "mode", "cas", "vector", "base", "units"] as const;

/** Display Digits' value for the settings: Float, Float n or Fix n. */
export const digitsValue = (s: Settings): string => (s.fix !== undefined ? `Fix ${s.fix}` : s.digits >= 12 ? "Float" : `Float ${s.digits}`);

/** A Graphs or Geometry page's Display Digits, Auto being the document's (checked on a real CX II CAS); undefined when it has none of its own. */
export const digitsOf = (p: { gsettings?: { digits?: string } }, s: Settings): string | undefined => (p.gsettings?.digits === "Auto" ? digitsValue(s) : p.gsettings?.digits);

/** The dialog's fields, set to the document's settings. */
export function settingsFields(s: Settings): WizardField[] {
  return FIELDS.map((f, i) => {
    if (i === 0) return { label: f.label, value: digitsValue(s), options: [...f.options] };
    const field = f as { label: string; options: readonly string[]; keys: readonly string[] };
    const at = Math.max(0, field.keys.indexOf((s[SETTING[i - 1]!] as string | undefined) ?? field.keys[0]!));
    return { label: field.label, value: field.options[at]!, options: [...field.options] };
  });
}

/** The settings from the dialog's values, in its order; a value it doesn't know keeps the default. */
export function settingsFrom(values: string[]): Settings {
  const pick = (i: number) => {
    const f = FIELDS[i] as { options: readonly string[]; keys: readonly string[] };
    return f.keys[Math.max(0, f.options.indexOf(values[i] ?? ""))]!;
  };
  const d = values[0] ?? "Float 6";
  const fix = /^Fix (\d+)$/.exec(d);
  const float = /^Float (\d+)$/.exec(d);
  const s: Settings = {
    digits: fix ? 12 : float ? Number(float[1]) : d === "Float" ? 12 : 6,
    angle: pick(1) as Settings["angle"],
    complex: pick(3) as Settings["complex"],
    mode: pick(4) as Settings["mode"],
  };
  // The rest are left unset at their defaults, so documents and tests that never touch them stay as they were.
  if (fix) s.fix = Number(fix[1]);
  if (pick(2) !== "normal") s.exp = pick(2) as Settings["exp"];
  if (pick(5) !== "on") s.cas = pick(5) as Settings["cas"];
  if (pick(6) !== "rect") s.vector = pick(6) as Settings["vector"];
  if (pick(7) !== "dec") s.base = pick(7) as Settings["base"];
  if (pick(8) !== "si") s.units = pick(8) as Settings["units"];
  return s;
}
