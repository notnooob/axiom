// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Sequences that use each other. The second half works them out on the real
 * engine, against what a real CX II CAS draws:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/graphs/sequence
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, evaluate, type Giac } from "../engine/evaluate";
import { deBody, deDefinition, curveDefinition, sequenceCalls, sequenceDefinition } from "./definitions";
import { seqCalls, seqDefinition, seqFaulty, seqTerms, type SeqTerms } from "./sequence";

const def = (n: number, rhs: string) => seqDefinition(1, n, rhs, DEFAULT_SETTINGS);
const seq = (n: number, rhs: string, initValues: number[] = [], nmin = 1): SeqTerms => ({ n, rhs, initValues, nmin });

describe("A sequence's definition", () => {
  it("counts the initial terms its own earlier terms need, not another's", () => {
    expect(def(1, "u1(n-1)+u1(n-2)").depth).toBe(2);
    expect(def(2, "u1(n-3)+u2(n-1)").depth).toBe(1);
    expect(def(2, "u1(n)+1").depth).toBe(0);
    expect(def(2, "u2(1)-n").depth).toBe(0);
  });

  it("refuses its own term at n or later", () => {
    expect(() => def(1, "u1(n)+1")).toThrow("earlier terms");
    expect(() => def(1, "u1(n+1)")).toThrow("earlier terms");
    expect(() => def(1, "u2(n+1)")).not.toThrow();
  });

  it("names nothing a student can", async () => {
    const sent: string[] = [];
    await seqTerms(async (c) => (sent.push(c), "[]"), 1, [seq(1, "2", [1]), seq(2, "u9(n)")], () => [1, 5]);
    const giacs = new Set("ifte evalf undef local if type return round abs or and while size append member for".split(" "));
    const words = new Set(sent.join(" ").replace(/\d+e-\d+/g, "0").match(/[A-Za-z_]\w*/g) ?? []);
    expect([...words].filter((w) => !/[A-Z]/.test(w) && !/^g1u\d_$/.test(w) && !giacs.has(w))).toEqual(["u9"]);
  });
});

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
describe.skipIf(!on)("…on the real engine", () => {
  let giac: Giac;
  let restart: () => Promise<void>;
  beforeAll(async () => ({ giac, restart } = await (await import("../../../scripts/node-engine")).nodeEngine()), 60_000);
  beforeEach(() => restart());

  /** The first `count` terms of the last sequence, from its first n; _ for an undefined one. */
  const terms = async (seqs: SeqTerms[], count = 6) => {
    for (const s of seqs) await giac(def(s.n, s.rhs).def);
    const out = await seqTerms(giac, 1, seqs, (s) => [s.nmin, s.nmin + count - 1]);
    return out.get(seqs.at(-1)!.n)!.map((v) => (Number.isFinite(v) ? Number(v.toFixed(6)) : "_")).join(" ");
  };

  it("uses another's term at n, before, after and anywhere", async () => {
    const u1 = seq(1, "u1(n-1)+1", [-3]);
    expect(await terms([u1, seq(2, "u1(n)+1")])).toBe("-2 -1 0 1 2 3");
    expect(await terms([u1, seq(3, "u1(n-1)+u3(n-1)", [2])], 9)).toBe("2 -1 -3 -4 -4 -3 -1 2 6");
    expect(await terms([u1, seq(2, "u1(n+1)")])).toBe("-2 -1 0 1 2 3");
    expect(await terms([u1, seq(2, "u1(2*n)")])).toBe("-2 0 2 4 6 8");
    expect(await terms([u1, seq(2, "u1(3)+n")])).toBe("0 1 2 3 4 5");
    expect(await terms([seq(6, "u6(1)-n", [2])])).toBe("2 0 -1 -2 -3 -4");
  });

  it("follows a chain, whatever order they come in, and two that use each other", async () => {
    expect(await terms([seq(4, "u3(n)*2"), seq(3, "u2(n)+1"), seq(1, "n^2"), seq(2, "u1(n)-n")])).toBe("0 2 6 12 20 30");
    expect(await terms([seq(1, "n^2"), seq(2, "u1(n)-n"), seq(3, "u2(n)+1"), seq(4, "u3(n)*2")])).toBe("2 6 14 26 42 62");
    expect(await terms([seq(5, "u6(n-1)+1", [5]), seq(6, "u5(n-1)-2", [4])], 9)).toBe("4 3 3 2 2 1 1 0 0");
    expect(await terms([seq(6, "u5(n-1)-2", [4]), seq(5, "u6(n-1)+1", [5])], 9)).toBe("5 5 4 4 3 3 2 2 1");
  });

  it("leaves a gap at a term that isn't there, and goes on after it", async () => {
    const u1 = seq(1, "u1(n-1)+1", [3]);
    expect(await terms([seq(7, "1/(n-3)-4")])).toBe("-4.5 -5 _ -3 -3.5 -3.666667");
    // u1(0) and u1(1/2): neither is a term of a sequence that starts at n=1.
    expect(await terms([u1, seq(8, "u1(abs(n-5))-8")], 7)).toBe("-2 -3 -4 -5 _ -5 -4");
    expect(await terms([u1, seq(8, "u1(n/2)")])).toBe("_ 3 _ 4 _ 5");
    // One in n alone has a value before its first term too.
    expect(await terms([seq(1, "n/2", [], 5), seq(2, "u1(n)+1")])).toBe("1.5 2 2.5 3 3.5 4");
  });

  it("draws nothing worked out when the first term needs one from before another starts", async () => {
    const u1 = seq(1, "u1(n-1)+1", [3]);
    expect(await terms([u1, seq(2, "u1(n-1)")])).toBe("");
    expect(await terms([seq(1, "u1(n-1)+1", [3], 0), seq(2, "u1(n-1)")])).toBe("3 4 5 6 7 8");
    expect(await terms([u1, seq(2, "u1(n-1)"), seq(3, "u2(n)-3")])).toBe("");
    expect(await terms([seq(1, "n/2", [], 5), seq(3, "u1(n+2)+2")])).toBe("");
    // Two that need each other at the same n.
    expect(await terms([seq(1, "u2(n)"), seq(2, "u1(n)")])).toBe("");
    // With initial terms the handheld won't take it at all.
    const [short, long] = [seq(4, "u4(n-1)+u1(n-3)", [6]), seq(4, "u4(n-1)+u1(n-3)", [6, 5, 4])];
    await giac(def(4, short.rhs).def);
    expect([await seqFaulty(giac, 1, [u1, short], short), await seqFaulty(giac, 1, [u1, long], long)]).toEqual([true, false]);
  });

  it("waits for one that isn't there yet, and takes a function of the student's own", async () => {
    expect(await terms([seq(5, "u6(n-1)+1", [5])], 3)).toBe("5 _ _");
    await giac("u6(x):=x^2");
    expect(await terms([seq(5, "u6(n-1)+1", [5])], 4)).toBe("5 2 5 10");
  });

  it("isn't fooled by a stored variable with a name the working once used", async () => {
    for (const name of ["k", "j", "a", "d", "l", "n0", "a1_", "k_"]) {
      await restart();
      await giac(`${name}:=0.5`);
      expect([name, await terms([seq(1, `${name}*u1(n-1)+1`, [4])], 5)]).toEqual([name, "4 3 2.5 2.25 2.125"]);
    }
  });

  it("reaches u1(198) without nesting that deep", async () => {
    const out = await terms([seq(1, "u1(n-1)+1", [1]), seq(2, "u1(2*n)")], 99);
    expect(out.split(" ").at(-1)).toBe("198");
  });

  it("is a function of n for the rest of the problem, exact where it's in n alone and by its terms where it isn't", async () => {
    const seqs = [seq(1, "n/2"), seq(2, "2*u2(n-1)", [3]), seq(3, "a*u2(n-1)", [1])];
    for (const s of seqs) await giac(def(s.n, s.rhs).def);
    for (const d of seqCalls(1, seqs, DEFAULT_SETTINGS)) await giac(d);
    const answer = async (line: string) => {
      const r = await evaluate(line, giac, { settings: DEFAULT_SETTINGS });
      return r.ok ? r.outputText : r.error;
    };
    const misused = "Error: Invalid use of a sequence";
    // The handheld's answers, on a real CX II CAS.
    for (const [line, want] of [
      ["u1(5)", "5/2"], ["u1(x)", "x/2"], ["u1(2.5)", "1.25"], ["u1({1,2,3})", "{1/2,1,3/2}"], ["solve(u1(n)=4,n)", "n=8"], ["sum(seq(u1(k),k,1,4))", "5"],
      ["u2(5)", "48."], ["u2(1)", "3."], ["u2(200)", "2.41041E60"], ["u2(3)+1/3", "12.3333"], ["u2(k)|k=3", "12."], ["seq(u2(k),k,1,4)", "{3.,6.,12.,24.}"],
      ["u2(0)", misused], ["u2(2.5)", misused], ["u2(x)", misused], ["u2({1,2,3})", misused],
      // Its page has them, so a value can't take their place; a name with no graph is an ordinary one.
      ["5→u2", "Error: Variable is protected"], ["u1:=5", "Error: Variable is protected"], ["Define u1=5", "Error: Variable is protected"], ["5→u8", "5"], ["u8+1", "6"],
    ] as const)
      expect([line, await answer(line)]).toEqual([line, want]);
    // A variable in one is as it is now, not as it was when a term was last worked out.
    await answer("3→a");
    expect(await answer("u3(3)")).toBe("18.");
    await answer("2→a");
    expect(await answer("u3(3)")).toBe("12.");
  });

  it("works out a derivative, an integral or a limit in the angle the document is in", async () => {
    // Checked on a real CX II CAS in degrees, where the integral of sin(x) from 0 to 60 is 90/π and a derivative of sin(x) at 60 is π/360.
    const seqs = [seq(1, "∫(sin(x),x,0,n)"), seq(2, "derivative(sin(x),x)|x=n"), seq(3, "derivative(sin(n),n)"), seq(4, "u4(n-1)+∫(sin(x),x,0,n)", [0]), seq(5, "limit(sin(x)/x,x,0)*n")];
    const rad = Math.PI / 180;
    for (const [angle, worked, calls] of [
      ["deg", [0.113425, rad / 2], ["π/360", "π/360", "0.113425", "π/60"]],
      ["rad", [1.416147 + 1.989992, Math.cos(60)], ["cos(60)", "cos(60)", "3.40614", "3"]],
    ] as const) {
      await restart();
      const settings = { ...DEFAULT_SETTINGS, angle };
      await evaluate("1", giac, { settings });
      for (const s of seqs) await giac((await sequenceDefinition(1, s.n, s.rhs, giac, settings)).def);
      for (const d of await sequenceCalls(1, seqs, giac, settings)) await giac(d);
      const got = await seqTerms(giac, 1, seqs, (s) => (s.n === 4 ? [1, 3] : [60, 60]));
      expect(got.get(4)!.at(-1)).toBeCloseTo(worked[0], 5);
      for (const n of [2, 3]) expect([angle, n, got.get(n)![0]!.toFixed(8)]).toEqual([angle, n, worked[1].toFixed(8)]);
      const answers = [];
      for (const line of ["u1(60)", "∫(sin(x),x,0,60)", "u2(60)", "u3(60)", "u4(3)", "u5(3)"]) {
        const r = await evaluate(line, giac, { settings });
        answers.push(r.ok ? r.outputText : r.error);
      }
      expect([angle, ...answers]).toEqual([angle, answers[1], answers[1], ...calls]);
      // y1′ = 100·d/dx(sin(x)) has the slope 100·π/180 at 0 in degrees.
      const rhs = "100*derivative(sin(x),x)+0*y1";
      await giac(await curveDefinition(deDefinition(1, 1, 1, rhs, settings), deBody(1, rhs), giac, settings));
      expect(Number(await giac("evalf(g1d1_(0,1))"))).toBeCloseTo(angle === "deg" ? 100 * rad : 100, 6);
    }
  });
});
