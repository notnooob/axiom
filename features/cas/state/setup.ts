// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Handheld Setup: the settings that belong to this browser rather than to a
 * document (Home → 5 Settings). The first two are the handheld's own; the
 * rest are Axiom's, added after them so the fields keep their places. Saved
 * as axiom.setup, which Restore Factory Defaults clears with the rest.
 */
import { DEFAULT_SETTINGS, type Settings } from "../engine/evaluate";
import { MATH_FONT_IDS, type MathFont } from "../math/font";
import { pref } from "./persist";
import { PTT } from "./ptt";

export type Setup = {
  text: "Small" | "Medium" | "Large";
  haptics: boolean;
  keypad: "ABC" | "QWERTY";
  /** Where the keypad goes under the screen (phones and narrow windows): Compact fits it all on screen; Classic is the handheld's, touchpad and all. */
  keypadStyle: "Compact" | "Classic";
  /** On large screens only: a phone has no other way to type. */
  showKeypad: boolean;
  start: "Home" | "Last Document";
  /** System follows the computer's reduce-motion setting. */
  motion: "System" | "On" | "Off";
  /** Interaction sounds (sound.ts). */
  sounds: boolean;
  /** Their loudness, 0 to 1: only in the page's Settings, not Handheld Setup. */
  volume: number;
  /** The screen's maths face (math/font.ts): only in the page's Settings too. */
  mathFont: MathFont;
};

export const DEFAULT_SETUP: Setup = {
  text: "Medium",
  haptics: true,
  keypad: "ABC",
  keypadStyle: "Compact",
  showKeypad: true,
  start: "Home",
  motion: "System",
  sounds: true,
  volume: 1,
  mathFont: "Libertinus",
};

export const TEXT_SCALE: Record<Setup["text"], number> = { Small: 0.88, Medium: 1, Large: 1.18 };

export const SETUP_OPTIONS = {
  text: ["Small", "Medium", "Large"],
  keypad: ["ABC", "QWERTY"],
  keypadStyle: ["Compact", "Classic"],
  start: ["Home", "Last Document"],
  motion: ["System", "On", "Off"],
} as const satisfies Partial<Record<keyof Setup, readonly string[]>>;

const pick = <T extends string>(options: readonly T[], v: string | undefined, fallback: T): T => (options.includes(v as T) ? (v as T) : fallback);

/** A phone: a touch screen whose shorter side is under 600px, either way up (an iPad's is 744 or more). */
const PHONE = "(pointer: coarse) and (max-width: 599.98px), (pointer: coarse) and (max-height: 599.98px)";
export const isPhone = () => typeof window !== "undefined" && Boolean(window.matchMedia?.(PHONE).matches);

/**
 * The saved setup, with Axiom's newer settings filled in for a setup saved
 * before they existed. A phone starts on the QWERTY keypad, as its own
 * keyboard is, until the student picks a layout.
 */
export function loadSetup(phone = isPhone()): Setup {
  return { ...DEFAULT_SETUP, ...(phone ? { keypad: "QWERTY" as const } : {}), ...pref<Partial<Setup>>("setup", {}) };
}

/**
 * The Handheld Setup wizard's answer, `setup:{text}:{haptics}:{keypad}:{showKeypad}:{start}:{motion}:{sounds}:{keypadStyle}`;
 * anything unknown stays at its default. The volume and the maths face (which
 * the wizard doesn't have) stay as they were.
 */
export function parseSetup(built: string, volume = DEFAULT_SETUP.volume, mathFont = DEFAULT_SETUP.mathFont): Setup {
  const [text, haptics, keypad, showKeypad, start, motion, sounds, keypadStyle] = built.replace(/^setup:/, "").split(":");
  return {
    text: pick(SETUP_OPTIONS.text, text, DEFAULT_SETUP.text),
    haptics: haptics === undefined ? DEFAULT_SETUP.haptics : haptics === "Yes",
    keypad: pick(SETUP_OPTIONS.keypad, keypad, DEFAULT_SETUP.keypad),
    keypadStyle: pick(SETUP_OPTIONS.keypadStyle, keypadStyle, DEFAULT_SETUP.keypadStyle),
    showKeypad: showKeypad === undefined ? DEFAULT_SETUP.showKeypad : showKeypad === "Yes",
    start: pick(SETUP_OPTIONS.start, start, DEFAULT_SETUP.start),
    motion: pick(SETUP_OPTIONS.motion, motion, DEFAULT_SETUP.motion),
    sounds: sounds === undefined ? DEFAULT_SETUP.sounds : sounds === "Yes",
    volume,
    mathFont: MATH_FONT_IDS.includes(mathFont) ? mathFont : DEFAULT_SETUP.mathFont,
  };
}

/** Document Settings' Make Default: what a new document starts with. */
export function docDefaults(): Settings {
  // Press-to-Test sets the angle for every document made during the test.
  return { ...DEFAULT_SETTINGS, ...pref<Partial<Settings>>("docDefaults", {}), ...(PTT ? { angle: PTT.angle } : {}) };
}
