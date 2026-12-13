// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, describe, expect, it } from "vitest";
import { parse } from "../math/ast";
import { print } from "../math/print";
import { formatFloat } from "./format";
import { baseText, baseValue, inBase, setNumberStyle } from "./number-style";
import { settingsFields, settingsFrom } from "../state/doc-settings";
import { DEFAULT_SETTINGS } from "./evaluate";

afterEach(() => setNumberStyle({}));

// Each answer as TI's software showed it.
describe("Fix n, Scientific and Engineering", () => {
  it("Fix 2: two places, scientific below 10^−2, never more than 12 digits", () => {
    setNumberStyle({ fix: 2 });
    expect([2, 1234567.891, 0.000123, 0.004, 0.05, 123456789012, 1234567890123, 1 / 3].map((x) => formatFloat(x, 6))).toEqual(["2.00", "1234567.89", "1.23E-4", "4.00E-3", "0.05", "123456789012.", "1.23E12", "0.33"]);
  });
  it("Fix 0 rounds half away from zero, and goes scientific below 1", () => {
    setNumberStyle({ fix: 0 });
    expect([2.5, 3.5, 0.4].map((x) => formatFloat(x, 6))).toEqual(["3.", "4.", "4.E-1"]);
  });
  it("Scientific keeps Float's digits without trailing zeros, or Fix's places with them", () => {
    setNumberStyle({ exp: "sci" });
    expect([12345, 0.5, 2].map((x) => formatFloat(x, 6))).toEqual(["1.2345E4", "5.E-1", "2.E0"]);
    setNumberStyle({ exp: "sci", fix: 2 });
    expect([12345, 0.5].map((x) => formatFloat(x, 6))).toEqual(["1.23E4", "5.00E-1"]);
  });
  it("Engineering puts the exponent on a multiple of 3", () => {
    setNumberStyle({ exp: "eng" });
    expect([12345, 0.00123, 1234567].map((x) => formatFloat(x, 6))).toEqual(["12.345E3", "1.23E-3", "1.23457E6"]);
    setNumberStyle({ exp: "eng", fix: 2 });
    expect([12345, 0.5, 1234567].map((x) => formatFloat(x, 6))).toEqual(["12.3E3", "500.E-3", "1.23E6"]);
  });
  it("leaves the digits held behind a shown decimal alone", () => {
    setNumberStyle({ fix: 2 });
    expect(formatFloat(1 / 3, 15)).toBe("0.333333333333333");
  });
});

describe("Hex and Binary", () => {
  it("writes whole numbers as 64-bit two's complement and reads them back", () => {
    expect(baseText(255n, "hex")).toBe("0hFF");
    expect(baseText(-5n, "hex")).toBe("0hFFFFFFFFFFFFFFFB");
    expect(baseText(2n ** 70n, "hex")).toBe("0h0");
    expect(baseText(10n, "bin")).toBe("0b1010");
    expect(baseValue("0hFFFFFFFFFFFFFFFB")).toBe(-5n);
  });
  it("converts whole numbers in lists, matrices and exponents, but not fractions or decimals", () => {
    expect(print(inBase(parse("{1/2,16}"), "hex"))).toBe("{1/2,0h10}");
    expect(print(inBase(parse("x^10+255."), "hex"))).toBe("x^0hA+255.");
  });
});

describe("Document Settings' dialog", () => {
  it("lists every value the handheld has", () => {
    const f = settingsFields(DEFAULT_SETTINGS);
    expect(f.map((x) => x.options?.length)).toEqual([26, 3, 3, 3, 3, 3, 3, 3, 2]);
    expect(f[0]!.value).toBe("Float 6");
  });
  it("reads the values back into the settings, and writes them out again", () => {
    const values = ["Fix 2", "Gradian", "Engineering", "Polar", "Exact", "Off", "Spherical", "Hex", "Eng/US"];
    const s = settingsFrom(values);
    expect(s).toMatchObject({ fix: 2, angle: "grad", exp: "eng", complex: "polar", mode: "exact", cas: "off", vector: "sph", base: "hex", units: "us" });
    expect(settingsFields(s).map((x) => x.value)).toEqual(values);
  });
});
