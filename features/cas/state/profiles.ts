// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Profiles: named sets of the document settings (Document Settings) and the
 * page's look (theme and maths face), so a student can move between subjects —
 * General Mathematics, Maths Methods — in one click. A profile is a snapshot:
 * it changes only when the current settings are saved into it. Kept in this
 * browser, like Setup, and picked in the header's Profiles menu.
 */
import { DEFAULT_SETTINGS, type Settings } from "../engine/evaluate";
import { MATH_FONT_IDS, type MathFont } from "../math/font";
import { THEME_IDS, type ThemeId } from "../screen/themes";
import { pref, setPref } from "./persist";
import { digitsValue, settingsFields } from "./doc-settings";

export type Profile = {
  id: string;
  name: string;
  settings: Settings;
  theme: ThemeId;
  mathFont: MathFont;
};

const NAME_MAX = 40;

/** What the student is working with now, saved under a name. */
export function captureProfile(name: string, settings: Settings, theme: ThemeId, mathFont: MathFont, id: string = crypto.randomUUID()): Profile {
  return { id, name: name.trim().slice(0, NAME_MAX) || "Profile", settings: { ...settings }, theme, mathFont };
}

/** One line under a profile's name: the document settings it applies. */
export function profileSummary(p: Profile): string {
  const complex = { real: "Real", rect: "Rectangular", polar: "Polar" }[p.settings.complex];
  const mode = { auto: "Auto", exact: "Exact", approx: "Approximate" }[p.settings.mode];
  const angle = { rad: "Radian", deg: "Degree", grad: "Gradian" }[p.settings.angle];
  return [angle, digitsValue(p.settings).replace(" ", ""), complex, mode].join(" · ");
}

/**
 * Whether this document has the profile's settings. The look (theme and maths
 * face) isn't part of it: picking another theme leaves the profile in force, so
 * its name stays in the header, and a profile that only differs by look is
 * still the one being used.
 */
export const sameAsProfile = (p: Profile, settings: Settings): boolean => {
  // The settings left unset are at their defaults: a profile saved before they existed matches a document that never set them.
  const norm = (s: Settings) => JSON.stringify(settingsFields(s).map((f) => f.value));
  return norm(p.settings) === norm(settings);
};

/** The profiles saved in this browser; one without a name or id is left out. */
export function loadProfiles(): Profile[] {
  const raw = pref<unknown>("profiles", []);
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((v): Profile[] => {
    if (!v || typeof v !== "object") return [];
    const p = v as Partial<Profile>;
    if (typeof p.id !== "string" || !p.id || typeof p.name !== "string" || !p.name.trim()) return [];
    const settings = { ...DEFAULT_SETTINGS, ...p.settings };
    return [
      {
        id: p.id,
        name: p.name.trim().slice(0, NAME_MAX),
        settings,
        theme: THEME_IDS.includes(p.theme as ThemeId) ? (p.theme as ThemeId) : "studio",
        mathFont: MATH_FONT_IDS.includes(p.mathFont as MathFont) ? (p.mathFont as MathFont) : "Libertinus",
      },
    ];
  });
}

export function saveProfiles(profiles: Profile[]): void {
  setPref("profiles", profiles);
}
