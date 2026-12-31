// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The variables a statistics command leaves (stat.r, stat.RegEqn, stat.results
 * …) and what can be done with them. Names, types and answers were read off a
 * real CX II CAS. The last part needs the engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/stat-members
 */
import { beforeAll, describe, expect, it } from "vitest";
import { addDefinition, definedNames, definitionsFor } from "./client";
import { kindsOf } from "./eval-catalog";
import { DEFAULT_SETTINGS, evaluate, setupCommands, type Giac } from "./evaluate";
import { packStats, statCommands, statNames } from "./stat-members";

const line = packStats({ rows: [["Title", "Linear Regression (a+bx)"], ["RegEqn", "a+b*x"], ["a", 0.2], ["b", 1.8], ["r²", 0.97], ["r", 0.98], ["Resid", [0, 0.2]]], regEqn: "0.2+1.8*x", extra: [["XReg", [1, 2]], ["YReg", [2, 4]], ["FreqReg", [1, 1]]] });
const one = packStats({ rows: [["Title", "One-Variable Statistics"], ["x̄", 2], ["σx := σₙx", 0.8], ["n", 3]] });
const LINREG = ["a", "b", "r²", "r", "resid", "xreg", "yreg", "freqreg", "regeqn", "results", "values", "stat"].map((n) => `stat.${n}`);

describe("The names a statistics command stores", () => {
  it("are every result's, the regression's own and its table's", () => expect([...definedNames([line])]).toEqual(LINREG));

  it("replace the last command's, but for a name of the student's own", () => {
    const names = [...definedNames([line, "stat_46_new:=5", "k:=2", one])];
    expect(names).toEqual(["stat.new", "k", "stat.x̄", "stat.σx", "stat.n", "stat.results", "stat.values", "stat.stat"].sort((a, b) => names.indexOf(a) - names.indexOf(b)));
  });

  it("go one at a time, or are kept for another group whole", () => {
    expect(definedNames([line, "purge(stat_46_r)"]).has("stat.r")).toBe(false);
    const copied = definedNames([line, packStats({ rows: [["x̄", 2]] }, "s1"), one]);
    expect(copied.has("s1.x̄") && copied.has("s1.stat") && copied.has("stat.n")).toBe(true);
    expect(copied.has("stat.a")).toBe(false);
  });

  it("are read from a document saved before a regression's data was kept", () => {
    // As 0.5.0 wrote it: rows and regEqn alone.
    const old = `stat_results_:="${Buffer.from(JSON.stringify({ rows: [["RegEqn", "m*x+b"], ["m", 2], ["b", 1]], regEqn: "2*x+1" })).toString("base64")}"`;
    expect(statNames(old)!.own).toEqual(["stat.m", "stat.b", "stat.regeqn", "stat.results", "stat.values", "stat.stat"]);
  });

  it("come back from the line that made them", () => {
    expect(definitionsFor([line, "k:=1"], "stat.r")).toEqual([line]);
    expect(definitionsFor([line, one], "stat.r")).toEqual([]);
    expect(definitionsFor([line, "stat_46_r:=5"], "stat.r")).toEqual(["stat_46_r:=5"]);
  });

  it("are kept once for a command run again and again, unless something read them between", () => {
    const add = (defs: string[]) => defs.reduce(addDefinition, [] as string[]);
    expect(add([line, "k:=x+1", one])).toEqual(["k:=x+1", one]);
    expect(add([line, "k:=stat_46_r", one])).toEqual([line, "k:=stat_46_r", one]);
    const [reg, uni] = [packStats({ rows: [["r", 1]] }, "s1"), packStats({ rows: [["x̄", 2]] }, "s1")];
    // A copy to s1. keeps what it had besides, as the handheld does.
    expect(add([reg, reg, uni])).toEqual([reg, uni]);
  });
});

describe.skipIf(!process.env.AXIOM_BENCH)("statistics variables on the engine", () => {
  let giac: Giac;
  let restart: () => Promise<void>;
  let defs: string[] = [];
  beforeAll(async () => {
    const engine = await (await import("../../../scripts/node-engine")).nodeEngine();
    ({ giac, restart } = engine);
    for (const cmd of setupCommands(DEFAULT_SETTINGS)) await giac(cmd);
  }, 60_000);

  const run = async (text: string) => {
    const r = await evaluate(text, giac, { settings: DEFAULT_SETTINGS });
    if (r.ok) for (const d of [...(r.definitions ?? []), ...(r.definition ? [r.definition] : [])]) defs = addDefinition(defs, d);
    return r.ok ? r.outputText : r.error;
  };
  const fresh = async () => {
    await run("DelVar stat.");
    await restart();
    for (const cmd of setupCommands(DEFAULT_SETTINGS)) await giac(cmd);
    defs = [];
  };
  /** Each line and its answer, then the same questions after a restart's replay. */
  const says = async (lines: [string, string | null][]) => {
    await fresh();
    for (const [text, want] of lines) {
      const got = await run(text);
      if (want !== null) expect(`${text} → ${got}`).toBe(`${text} → ${want}`);
    }
  };
  const again = async (lines: [string, string][]) => {
    await restart();
    for (const cmd of setupCommands(DEFAULT_SETTINGS)) await giac(cmd);
    for (const d of defs) await giac(statCommands(d));
    for (const [text, want] of lines) expect(`${text} → ${await run(text)}`).toBe(`${text} → ${want}`);
  };
  const REG = "LinRegBx {1,2,3,4,5},{2,4,5,8,9}";

  it("are variables like any other", async () => {
    await says([
      [REG, null],
      ["stat.r", "0.987878"],
      ["stat.resid[2]", "0.2"],
      ["stat.freqreg", "{1.,1.,1.,1.,1.}"],
      ["stat.regeqn(10)", "18.2"],
      ["stat.results[2,2]", '"a+b*x"'],
      ["dim(stat.results)", "{7,2}"],
      ['stat.stat("a")', "0.2"],
      ['stat.stat("A")', "undef"],
      ["getType(stat.resid)", '"LIST"'],
      ["getType(stat.regeqn)", '"FUNC"'],
      ["getType(stat.results)", '"MAT"'],
      ["5→stat.r", "5"],
      ["stat.r+1", "6"],
      ['stat.stat("r")', "0.987878"],
      ["DelVar stat.a", "Done"],
      ["stat.b", "1.8"],
    ]);
    await again([["stat.r", "5"], ["stat.b", "1.8"], ["stat.a", "stat.a"], ["stat.regeqn(10)", "18.2"]]);
  });

  it("have their types for the var menu", async () => {
    await says([[REG, null], ["v_s:=3", "3"]]);
    const kinds = await kindsOf(["stat.r", "stat.resid", "stat.regeqn", "stat.results", "v_s"], giac);
    expect([...kinds.values()]).toEqual(["NUM", "LIST", "FUNC", "MAT", "NUM"]);
  });

  it("are looked up afresh by a function that uses them", async () => {
    await says([
      [REG, null],
      ["f1(x):=stat.regeqn(x)", "Done"],
      ["Define h(t)=stat.a+stat.b*t", "Done"],
      ["k:=stat.b", "1.8"],
      ["f1(2)", "3.8"],
      ["LinRegBx {1,2,3},{3,5,7}", null],
      ["f1(2)", "5."],
      ["h(2)", "5."],
      ["k", "1.8"],
    ]);
    await again([["f1(2)", "5."], ["h(2)", "5."], ["k", "1.8"]]);
  });

  it("go when the next command doesn't have them, and stay when it fails", async () => {
    await says([[REG, null], ["stat.new:=7", "7"], ["OneVar {1,2,3}", null], ["stat.r", "stat.r"], ["stat.new", "7"], ["stat.n", "3."], ["OneVar {}", null], ["stat.n", "3."]]);
  });

  it("are copied and deleted as a group", async () => {
    await says([
      ["CopyVar stat.,stat1.", "Error: Undefined variable"],
      [REG, null],
      ["CopyVar stat.,stat1.", "Done"],
      ["CopyVar stat.,k", "Error: Argument mismatch"],
      ["CopyVar stat.regeqn,f1", "Done"],
      ["OneVar {1,2,3}", null],
      ["stat1.r", "0.987878"],
      ['stat1.stat("r")', "0.987878"],
      ["stat1.results[3,2]", "0.2"],
      ["CopyVar stat.,stat1.", "Done"],
      ["stat1.n", "3."],
      ["stat1.b", "1.8"],
      ["DelVar stat.", "Done"],
      ["stat.n", "stat.n"],
      ["f1(10)", "18.2"],
    ]);
    await again([["stat1.n", "3."], ["stat1.b", "1.8"], ["stat1.regeqn(10)", "18.2"], ["stat.n", "stat.n"], ["f1(10)", "18.2"]]);
  });

  it.each(["OneVar {1,2,3,4,5}", REG, "MultRegTests {2,4,5,8,9,13},{1,2,3,4,5,6},{2,1,3,2,5,3}", "χ²2way [10,12,8;9,14,7]", "tInterval {1,2,3,4,5}", "SinReg {1,2,3,4,5,6,7,8},{2,5,7,5,2,1,2,5}"])("are copied whole as one line of the document: %s", async (command) => {
    await says([[command, null], ["CopyVar stat.,stat1.", "Done"]]);
    expect(defs.map((d) => d.split(":=")[0])).toEqual(["stat_results_", "stat1_results_"]);
    await run("DelVar stat1.");
  });

  it("are copied as they stand when one was stored to", async () => {
    await says([[REG, null], ["5→stat.r", "5"], ["CopyVar stat.,mine.", "Done"], ["mine.r", "5"], ["mine.b", "1.8"], ["mine.regeqn(10)", "18.2"]]);
    await again([["mine.r", "5"], ["mine.b", "1.8"], ["mine.regeqn(10)", "18.2"]]);
  });

  it("are rows of getVarInfo(), each with its type", async () => {
    await run("ClearAZ");
    await run("DelVar f1,h,k,stat1.,mine.,stat.,v_s");
    await fresh();
    await says([["OneVar {1,2,3}", null], ["zz:=5", "5"], ["Lock zz", "Done"], ["Define my_pr()=Prgm:Disp 1:EndPrgm", "Done"]]);
    const info = await run("getVarInfo()");
    for (const row of ['[my_pr,"PRGM","",0]', '[stat.n,"NUM","",0]', '[stat.results,"MAT","",0]', '[stat.stat,"FUNC","",0]', '[zz,"NUM","",1]']) expect(info).toContain(row);
    expect(info.match(/\]\[/g)).toHaveLength(16);
    await run("unLock zz");
  });

  it("can't be locked", async () => {
    await says([[REG, null], ["Lock stat.r", "Error: A stat. or tvm. variable can't be locked"]]);
  });

  it("have the last list's values after OneVar with several", async () => {
    await says([["OneVar 2,{1,2,3,4},{5,6,7,9}", null], ["stat.n", "4."], ["stat.x̄", "6.75"], ["stat.results[2,2]", "2.5"], ["stat.results[2,3]", "6.75"]]);
  });

  it.each([
    ["PowerReg {1,2,3},{2,4,7}", ["residtrans", "xreg", "yreg", "freqreg", "r", "r²"], []],
    ["MedMed {1,2,3,4,5},{2,4,5,8,9}", ["m", "b", "resid"], ["r", "r²", "residtrans"]],
    ["SinReg {1,2,3,4,5,6,7,8},{2,5,7,5,2,1,2,5}", ["a", "b", "c", "d", "xreg", "yreg"], ["freqreg"]],
    ["zTest 5,1,{4,5,6,7}", ["z", "pval", "x̄", "sx", "n"], ["σ", "title"]],
    ["ANOVA {1,2,3,4},{3,4,5,6},{5,7,6,9}", ["f", "pval", "df", "dferror", "sp", "x̄list", "clowerlist"], ["title"]],
    ["χ²GOF {10,12,14},{12,12,12},2", ["χ²", "pval", "df", "complist"], []],
  ])("%s stores the handheld's names", async (command, has, hasNot) => {
    await fresh();
    await run(command);
    const names = definedNames(defs);
    expect(has.filter((n) => !names.has(`stat.${n}`))).toEqual([]);
    expect(hasNot.filter((n) => names.has(`stat.${n}`))).toEqual([]);
  });
});

describe.skipIf(!process.env.AXIOM_BENCH)("names Giac would take for typed ones", () => {
  it("hold what's stored to them", async () => {
    const { giac, settings } = await (await import("../../../scripts/node-engine")).nodeEngine();
    const out: string[] = [];
    for (const t of ["v_s:=3", "v_s+1", "v_i:=2.5", "v_i", "2*q_f"]) {
      const r = await evaluate(t, giac, { settings });
      out.push(r.ok ? r.outputText : r.error);
    }
    expect(out).toEqual(["3", "4", "2.5", "2.5", "2*q_f"]);
  }, 60_000);
});
