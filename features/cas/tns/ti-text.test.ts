// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { fromTiChars, fromTiText, toTiChars, toTiText } from "./ti-text";
import { exportTns } from "./export";
import { decodeTns } from "./decode";
import { DEFAULT_SETTINGS } from "../engine/evaluate";
import { WARNINGS } from "../engine/warnings";
import { newPage, type CasDocument, type HistoryEntry } from "../state/document";

describe("TI's characters", () => {
  it("writes a negation as − and leaves a subtraction as -", () => {
    expect(toTiText("x=-2 or x=2", { input: "solve(x^2=4,x)" })).toBe("x=−2 or x=2");
    expect(toTiText("-2+3")).toBe("−2+3");
    expect(toTiText("x^2-5*x+6")).toBe("x^2-5*x+6");
    expect(toTiText("[[-2,1][3/2,-1/2]]")).toBe("[[−2,1][3/2,−1/2]]");
    expect(toTiText("x<1 or -x>2")).toBe("x<1 or −x>2");
    expect(toTiText("color-1")).toBe("color-1");
    expect(toTiText('s&-x')).toBe("s&−x");
  });

  it("writes TI's own ℯ, 𝑖, E, ᵀ, d, ∑ and ∏", () => {
    expect(toTiText("ℯ^(1)")).toBe("\uF03F^(1)");
    expect(toTiText("2+3𝑖")).toBe("2+3\uF02F");
    expect(toTiText("2.E20", { input: "2ᴇ20" })).toBe("2.\uF000" + "20");
    expect(toTiText("1.5E-5", { input: "" })).toBe("1.5\uF000−5");
    expect(toTiText("[[1,2][3,4]]ᵀ")).toBe("[[1,2][3,4]]\uF002");
    expect(toTiText("d(x^3,x)")).toBe("\uF008(x^3,x)");
    expect(toTiText("Σ(k,k,1,10)+Π(k,k,1,4)")).toBe("∑(k,k,1,10)+∏(k,k,1,4)");
    // Names that only start like them are left alone.
    expect(toTiText("add(x)+ΣInt(1,2)+x2E5")).toBe("add(x)+ΣInt(1,2)+x2E5");
  });

  it("writes angles as the handheld does: its ʳ and ᵍ, and '' for seconds", () => {
    // Checked on a real CX II CAS: a program with Axiom's ᵍ in it didn't open, and a " for seconds started a string.
    expect(toTiText("100ᵍ+1ʳ+30°")).toBe("100\uF040+1\uF001+30°");
    expect(toTiText("85°56'37.2\"+x")).toBe("85°56'37.2''+x");
    expect(toTiText("85°56′37.2″")).toBe("85°56'37.2''");
    expect(toTiText("\"5°6'7\"&\"a\"")).toBe("\"5°6'7\"&\"a\"");
    for (const s of ["100ᵍ+1ʳ", "85°56'37.2\"+x", "{1°2'3\",4°5'6\"}"]) expect(fromTiText(toTiText(s))).toBe(s);
  });

  it("writes ², ³ and a bare ⁻¹, which the handheld has no characters for, as powers", () => {
    expect(toTiText("x²+y³")).toBe("x^2+y^3");
    expect(toTiText("x⁻¹+sin⁻¹(x)+tanh⁻¹(x)")).toBe("x^(-1)+sin\uF005(x)+tanh\uF005(x)".replace("(-1)", toTiText("(-1)")));
    expect(toTiText('"m²"')).toBe('"m²"');
  });

  it("writes an answer's i and arbitrary integers in TI's characters, unless the entry named them", () => {
    expect(toTiText("2*i", { input: "√(-4)" })).toBe("2*\uF02F");
    expect(toTiText("x=2*n1*π+π/6", { input: "solve(sin(x)=1/2,x)" })).toBe("x=2*\uF042" + "1*π+π/6");
    expect(toTiText("n1+1", { input: "n1+1" })).toBe("n1+1");
    expect(toTiText("y=c1*ℯ^x", { input: "deSolve(y'=y,x,y)" })).toBe("y=\uF041" + "1*\uF03F^x");
    // An entry's i is a variable there, as on the handheld.
    expect(toTiText("i+1")).toBe("i+1");
  });

  it("leaves a string's minus signs and letters alone, but writes its glyphs in TI's characters", () => {
    expect(toTiText('"a-b ℯ d(x) 𝑖"→s')).toBe('"a-b \uF03F d(x) \uF02F"→s');
    expect(fromTiText('"a-b \uF03F d(x) \uF02F"→s')).toBe('"a-b ℯ d(x) 𝑖"→s');
  });

  it("writes a prime and ℓ as the handheld's ' and l, which read back as they are", () => {
    expect(toTiChars("A′ ℓ1")).toBe("A' l1");
    expect(fromTiChars("A' l1")).toBe("A' l1");
  });

  it("reads TI's characters back", () => {
    for (const s of ["x=−2 or x=2", "ℯ^(1)", "2+3𝑖", "d(x^3,x)", "Σ(k,k,1,10)", "[[1,2][3,4]]ᵀ"])
      expect(fromTiText(toTiText(s))).toBe(s.replace(/−/g, "-"));
    expect(fromTiText("x=2*\uF042" + "1*π")).toBe("x=2*n1*π");
    expect(fromTiText("y=\uF041" + "1*\uF03F^x")).toBe("y=c1*ℯ^x");
  });
});

describe("Calculator pages to .tns", () => {
  const entry = (inputText: string, outputText: string, more: Partial<HistoryEntry> = {}): HistoryEntry => ({ id: 1, input: [], inputText, output: [], outputText, ...more });
  const rows = (doc: CasDocument, settings = DEFAULT_SETTINGS) => decodeTns(exportTns(doc, settings).bytes).xml.get("Problem1.xml")!;

  it("writes each row in TI's characters, with its warning's code and the settings it was worked out in", () => {
    const calc = newPage("calculator");
    if (calc.kind === "calculator")
      calc.history.push(
        entry("solve(x^2=4,x)", "x=-2 or x=2"),
        entry("Define f(x)=x^2+1", "Done"),
        entry("solve(cos(x)=x,x)", "x=0.739085", { ansText: "x=0.73908513321517", warning: WARNINGS.moreSolutions }),
        entry("ℯ^(1)", "ℯ"),
      );
    const xml = rows({ title: "t", active: 0, pages: [calc] }, { ...DEFAULT_SETTINGS, angle: "deg", complex: "rect" });
    expect(xml).toContain("<sp:mFlags>1024</sp:mFlags>");
    expect(xml).toContain("<sp:disp>x=−2 or x=2</sp:disp>");
    // Done has no full answer, as TI writes it.
    expect(xml).toContain("<sp:warn2>{}</sp:warn2><sp:disp>Done</sp:disp></sp:rslt>");
    expect(xml).toContain("<sp:warn2>{10007}</sp:warn2><sp:disp>x=0.739085</sp:disp><sp:full>x=0.73908513321517</sp:full>");
    expect(xml).toContain("<sp:entr>\uF03F^(1)</sp:entr>");
    expect(xml).toContain('<sp:ctxt ang="2" cplx="2" comp="1"/>');
  });

  it("marks rows worked out in Approximate mode", () => {
    const calc = newPage("calculator");
    if (calc.kind === "calculator") calc.history.push(entry("1/3", "0.333333"));
    expect(rows({ title: "t", active: 0, pages: [calc] }, { ...DEFAULT_SETTINGS, mode: "approx" })).toContain('<sp:ctxt ang="1" cplx="1" comp="3"/>');
  });
});
