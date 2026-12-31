// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { parse } from "../math/ast";
import { print } from "../math/print";
import { catalogKeyPress, openCatalog, unitRows } from "../catalog/catalog";
import { showUnits, unitHelp, unitToGiac, UnitsError } from "./units";
import { DEFAULT_SETTINGS } from "./evaluate";
import { defineParts } from "./translate";

// Answers as Giac gives them back (units as axunit_ symbols), shown the handheld's way;
// every expected answer here is what TI's software gave for the same entry.
const shown = (giac: string, us = false, target?: string) =>
  print(showUnits(parse(giac, { giac: true }), { us, digits: 6, target: target ? parse(target) : undefined }));

describe("units", () => {
  it("reads a unit after a number, keeps x_m a variable, and takes ▶'s units whole", () => {
    expect(parse("1_ft")).toMatchObject({ k: "bin", op: "*", a: { k: "num", v: "1" }, b: { k: "sym", name: "_ft" } });
    expect(parse("x_m")).toEqual({ k: "sym", name: "x_m" });
    expect(parse("2_m*3_m▶_ft^2")).toMatchObject({ k: "post", op: "▶_ft^2" });
  });

  it("writes a unit for Giac as its SI value, in any case, and an unknown one as its own symbol", () => {
    expect(unitToGiac("_ft")).toBe("(0.3048*axunit_m)");
    expect(unitToGiac("_N")).toBe("(axunit_kg*axunit_m*axunit_s^(-2))");
    expect(unitToGiac("_L")).toBe(unitToGiac("_l"));
    expect(unitToGiac("_nt")).toBe("axunit_u6e_74");
  });

  it("shows an answer in SI base units, as a decimal", () => {
    expect(shown("0.3048*axunit_m")).toBe("0.3048*_m");
    expect(shown("0.55741824*axunit_m^2")).toBe("0.557418*_m^2");
    expect(shown("axunit_m")).toBe("1.*_m");
    expect(shown("3600*axunit_s")).toBe("3600.*_s");
    expect(shown("0.44704*axunit_m/axunit_s")).toBe("0.44704*_m/_s");
  });

  it("shows an answer in feet and pounds in Eng/US", () => {
    expect(shown("axunit_m", true)).toBe("3.28084*_ft");
    expect(shown("1000*axunit_m", true)).toBe("3280.84*_ft");
    expect(shown("6*axunit_m^2", true)).toBe("64.5835*_ft^2");
    expect(shown("axunit_kg", true)).toBe("2.20462*_lb");
  });

  it("uses a named unit when the dimension is one, the system's own in Eng/US", () => {
    expect(shown("axunit_kg*axunit_m/axunit_s^2")).toBe("1.*_N");
    expect(shown("axunit_kg*axunit_m/axunit_s^2", true)).toBe("0.224809*_lbf");
    expect(shown("axunit_kg*axunit_m^2/axunit_s^3", true)).toBe("0.001341*_hp");
    expect(shown("axunit_A*axunit_s")).toBe("1.*_coul");
    expect(shown("1/axunit_s")).toBe("1.*_Hz");
    expect(shown("axunit_s^3*axunit_A^2/(axunit_kg*axunit_m^2)")).toBe("1.*_siemens");
    expect(shown("axunit_s^3*axunit_A^2/(axunit_kg*axunit_m^2)", true)).toBe("1.*_mho");
  });

  it("puts base units beside a named unit only where their powers agree with it, else base units alone", () => {
    expect(shown("axunit_kg*axunit_m^2/(axunit_s^2*axunit_K)")).toBe("1.*_J/_°K");
    expect(shown("axunit_kg*axunit_m^2/(axunit_s^2*axunit_K*axunit_mol)")).toBe("1.*_J/(_mol*_°K)");
    expect(shown("axunit_kg*axunit_m^3/(axunit_s^4*axunit_A^2)")).toBe("1.*_m/_F");
    expect(shown("axunit_kg*axunit_m^3/axunit_s^2")).toBe("1.*_J*_m");
    // J·s and W/m² are written in base units, V/m as N/coul.
    expect(shown("axunit_kg*axunit_m^2/axunit_s")).toBe("1.*_kg*_m^2/_s");
    expect(shown("axunit_kg/axunit_s^3")).toBe("1.*_kg/_s^3");
    expect(shown("axunit_kg*axunit_m/(axunit_s^3*axunit_A)")).toBe("1.*_N/_coul");
    expect(shown("axunit_s")).toBe("1.*_s");
  });

  it("keeps tiny values and symbolic coefficients", () => {
    expect(shown("6.62607015E-34*axunit_kg*axunit_m^2/axunit_s")).toBe("6.62607E-34*_kg*_m^2/_s");
    expect(shown("x*axunit_m")).toBe("x*_m");
    expect(shown("2*axunit_m*x")).toBe("2.*x*_m");
    expect(shown("x*axunit_m+axunit_m", true)).toBe("3.28084*(x+1)*_ft");
  });

  it("refuses units that don't add up or sit inside a function", () => {
    expect(() => shown("axunit_m+axunit_s")).toThrow(UnitsError);
    expect(() => shown("sin(axunit_m)")).toThrow("Invalid use of units");
  });

  it("converts to ▶'s units, temperatures through their zero", () => {
    expect(shown("axunit_m", false, "_ft")).toBe("3.28084*_ft");
    expect(shown("26.8224*axunit_m/axunit_s", false, "_kph")).toBe("96.5606*_kph");
    expect(shown("100*axunit_degC", false, "_°F")).toBe("212.*_°F");
    expect(shown("axunit_degC", false, "_°K")).toBe("274.15*_°K");
    expect(() => shown("axunit_m", false, "_s")).toThrow("Inconsistent units");
  });

  it("says what each catalog unit is in SI units", () => {
    expect(unitHelp("_ft")).toBe("1_ft = 0.3048·_m");
    expect(unitHelp("_k")).toBe("1_k = 1.38065E-23·_J/_°K");
  });

  it("opens a category on the catalog's Units tab and inserts its unit", () => {
    const tab = openCatalog(3);
    const length = unitRows().findIndex((r) => r.kind === "category" && r.c === 1);
    const opened = catalogKeyPress({ ...tab, unit: length }, { k: "right" }).state!;
    expect(opened.unitsOpen).toEqual([1]);
    expect(catalogKeyPress(opened, { k: "enter" })).toEqual({ state: null, insert: "_Ang" });
    expect(catalogKeyPress({ ...tab, unit: 1 }, { k: "enter" })).toEqual({ state: null, insert: "▶" });
  });

  it("keeps a unit in a function's body a unit, not a letter held for its parameters", () => {
    const parts = defineParts(parse("Define g(x)=2_m*x*k"), { ...DEFAULT_SETTINGS });
    expect(parts!.body).toContain("axunit_m");
    expect(Object.keys(parts!.names).filter((n) => n !== "Turn_q_").sort()).toEqual(["k_q_", "x_p_"]);
  });
});
