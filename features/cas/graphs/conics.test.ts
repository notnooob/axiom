// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { classify, exactConic, feature, type ConicFeature } from "./conics";
import { add, over, readSurd, root, sub, surdText, times, whole } from "./surd";

const close = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 9));

/** The conic with these coefficients, as the engine writes them. */
const conic = (...terms: string[]) => exactConic(terms.map((t) => readSurd(t, Number(t.split("/")[0]) / Number(t.split("/")[1] ?? 1))))!;
/** What an item gives, exact: points, lines, chords' lengths and values. */
const shown = (k: ReturnType<typeof conic>, f: ConicFeature) => {
  const r = feature(k, f);
  return r && [...r.points, ...r.lines, ...r.chords, ...r.values].map((m) => (Array.isArray(m.text) ? `(${m.text.join()})` : m.text));
};

describe("conics in decimals", () => {
  it("a circle: (x−1)²+(y+2)²=9", () => {
    const k = classify([1, 0, 1, -2, 4, -4])!;
    expect(k).toMatchObject({ kind: "circle", r: 3 });
    if (k.kind === "circle") close(k.centre, [1, -2]);
  });
  it("a tilted hyperbola: xy = 1 opens along y = x", () => {
    const k = classify([0, 1, 0, 0, 0, -1])!;
    expect(k.kind).toBe("hyperbola");
    if (k.kind === "hyperbola") close([k.a, k.b, k.angle], [Math.SQRT2, Math.SQRT2, Math.PI / 4]);
  });
  it("two lines and a point aren't conics", () => {
    expect(classify([1, 0, -1, 0, 0, 0])).toBeNull();
    expect(classify([1, 0, 1, 0, 0, 0])).toBeNull();
  });
});

// Every answer here is the one a real CX II CAS writes on its graph.
describe("Analyze Conics, as the handheld answers", () => {
  it("an ellipse has two vertices, the ends of its long axis: x²/16+y²/9=1", () => {
    const k = conic("1/16", "0", "1/9", "0", "0", "-1");
    expect(shown(k, "center")).toEqual(["(0,0)"]);
    expect(shown(k, "vertices")).toEqual(["(4,0)", "(-4,0)"]);
    expect(shown(k, "foci")).toEqual(["(√(7),0)", "(-√(7),0)"]);
    expect(shown(k, "axes")).toEqual(["y=0", "x=0"]);
    expect(shown(k, "directrix")).toEqual(["x=16*√(7)/7", "x=-16*√(7)/7"]);
    expect(shown(k, "eccentricity")).toEqual(["√(7)/4"]);
    expect(shown(k, "latus")).toEqual(["9/2", "9/2"]);
    expect(shown(k, "asymptotes")).toBeNull();
    expect(shown(k, "radius")).toBeNull();
  });
  it("an ellipse standing up, off the origin: (x−1)²/4+(y−1)²/16=1", () => {
    const k = conic("1/4", "0", "1/16", "-1/2", "-1/8", "-11/16");
    expect(shown(k, "vertices")).toEqual(["(1,5)", "(1,-3)"]);
    expect(shown(k, "foci")).toEqual(["(1,2*√(3)+1)", "(1,1-2*√(3))"]);
    expect(shown(k, "axes")).toEqual(["x=1", "y=1"]);
    expect(shown(k, "directrix")).toEqual(["y=8*√(3)/3+1", "y=1-8*√(3)/3"]);
    expect(shown(k, "latus")).toEqual(["2", "2"]);
  });
  it("a hyperbola: x²/4−y²/9=1", () => {
    const k = conic("1/4", "0", "-1/9", "0", "0", "-1");
    expect(shown(k, "vertices")).toEqual(["(2,0)", "(-2,0)"]);
    expect(shown(k, "foci")).toEqual(["(√(13),0)", "(-√(13),0)"]);
    expect(shown(k, "directrix")).toEqual(["x=4*√(13)/13", "x=-4*√(13)/13"]);
    expect(shown(k, "asymptotes")).toEqual(["y=-3/2*x", "y=3/2*x"]);
    expect(shown(k, "eccentricity")).toEqual(["√(13)/2"]);
    expect(shown(k, "latus")).toEqual(["9", "9"]);
  });
  it("a parabola: y=x²/4−3", () => {
    const k = conic("-1/4", "0", "0", "0", "1", "3");
    expect(shown(k, "center")).toBeNull();
    expect(shown(k, "vertices")).toEqual(["(0,-3)"]);
    expect(shown(k, "foci")).toEqual(["(0,-2)"]);
    expect(shown(k, "axes")).toEqual(["x=0"]);
    expect(shown(k, "directrix")).toEqual(["y=-4"]);
    expect(shown(k, "eccentricity")).toEqual(["1"]);
    expect(shown(k, "latus")).toEqual(["4"]);
    const [chord] = feature(k, "latus")!.chords;
    close([...chord!.from, ...chord!.to].map(Math.abs), [2, 2, 2, 2]);
  });
  it("a circle: only its centre, its radius and an eccentricity of 0", () => {
    const k = conic("1", "0", "1", "-2", "4", "-4");
    expect(shown(k, "center")).toEqual(["(1,-2)"]);
    expect(shown(k, "radius")).toEqual(["3"]);
    expect(shown(k, "eccentricity")).toEqual(["0"]);
    for (const f of ["vertices", "foci", "axes", "directrix", "asymptotes", "latus"] as const) expect(shown(k, f)).toBeNull();
  });
  it("a tilted hyperbola: xy=4", () => {
    const k = conic("0", "1", "0", "0", "0", "-4");
    expect(shown(k, "vertices")).toEqual(["(2,2)", "(-2,-2)"]);
    expect(shown(k, "foci")).toEqual(["(2*√(2),2*√(2))", "(-2*√(2),-2*√(2))"]);
    expect(shown(k, "axes")).toEqual(["y=x", "y=-x"]);
    expect(shown(k, "directrix")).toEqual(["y=-x+2*√(2)", "y=-x-2*√(2)"]);
    expect(shown(k, "asymptotes")!.sort()).toEqual(["x=0", "y=0"]);
    expect(shown(k, "eccentricity")).toEqual(["√(2)"]);
    expect(shown(k, "latus")).toEqual(["4*√(2)", "4*√(2)"]);
  });
  it("a conic turned to no simple angle keeps roots of roots: x²+x·y+3·y²=9", () => {
    const k = conic("1", "1", "3", "0", "0", "-9");
    expect(shown(k, "vertices")).toEqual(["(3*√(55*(13*√(5)+30))/55,-3*√(55*(10-3*√(5)))/55)", "(-3*√(55*(13*√(5)+30))/55,3*√(55*(10-3*√(5)))/55)"]);
    expect(shown(k, "foci")).toEqual(["(3*√(22*(√(5)+2))/11,-3*√(22*(√(5)-2))/11)", "(-3*√(22*(√(5)+2))/11,3*√(22*(√(5)-2))/11)"]);
    // The handheld writes this slope (√(125)+10)/5.
    expect(shown(k, "axes")).toEqual(["y=(2-√(5))*x", "y=(√(5)+2)*x"]);
  });
  it("a conic given in decimals answers in decimals", () => {
    const k = conic("0.4", "0", "2/3", "0", "0", "-1");
    expect(feature(k, "vertices", (v) => v.toFixed(5))!.points.map((q) => q.text)).toEqual([["1.58114", "0.00000"], ["-1.58114", "0.00000"]]);
    expect(feature(k, "foci")!.points[0]!.x).toBeCloseTo(1, 12);
  });
});

describe("exact answers", () => {
  const FEATURES: ConicFeature[] = ["center", "vertices", "foci", "axes", "directrix", "asymptotes", "radius", "eccentricity", "latus"];
  const worth = (text: string, x = 0) => Function(`return ${text.replace(/√/g, "Math.sqrt").replace(/x/g, `(${x})`)}`)() as number;

  it("are the numbers they're for, whatever the conic, and none is left in decimals", () => {
    let seed = 7;
    const upTo = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return ((seed >> 8) % (2 * n + 1)) - n;
    };
    let checked = 0;
    for (let i = 0; i < 400; i++) {
      const terms = [upTo(4), upTo(4), upTo(4), upTo(5), upTo(5), upTo(9)];
      const k = exactConic(terms.map(whole));
      if (!k) continue;
      for (const f of FEATURES) {
        const r = feature(k, f, () => "decimal");
        if (!r) continue;
        const pairs: [string, number][] = [
          ...r.points.flatMap((p): [string, number][] => [[p.text[0], p.x], [p.text[1], p.y]]),
          ...[...r.chords, ...r.values].map((m): [string, number] => [m.text, m.value]),
          ...r.lines.flatMap((l): [string, number][] => {
            const [side, rhs] = l.text.split("=") as [string, string];
            return side === "x" ? [[rhs, l.c / l.a]] : [-1, 2].map((x) => [rhs.replace(/x/g, `(${x})`), (l.c - l.a * x) / l.b]);
          }),
        ];
        for (const [text, v] of pairs) {
          expect(Math.abs(worth(text) - v), `${terms} ${f} ${text}`).toBeLessThan(1e-6 * Math.max(1, Math.abs(v)));
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(3000);
  });

  it("puts roots of roots together where they're the same, and takes them apart where they come apart", () => {
    const n = (v: number, r: number) => times(whole(v), root(whole(r)));
    // √(3+2√2) = 1+√2; √(5−2√6) = √3−√2.
    expect(surdText(root(add(whole(3), n(2, 2))))).toBe("√(2)+1");
    expect(surdText(root(sub(whole(5), n(2, 6))))).toBe("√(3)-√(2)");
    // √(2−√2)·(1+√2) = √(2+√2).
    const [a, b] = [root(add(whole(2), n(1, 2))), root(sub(whole(2), n(1, 2)))];
    expect(surdText(sub(times(b, add(whole(1), n(1, 2))), a))).toBe("0");
    expect(surdText(add(times(b, add(whole(1), n(1, 2))), a))).toBe("2*√(√(2)+2)");
    expect(surdText(over(whole(1), a))).toBe("√(2*(2-√(2)))/2");
    // Not √(p+q√n): only its decimal is left.
    expect(root(add(n(1, 2), n(1, 3))).exact).toBeNull();
    expect(root(a).exact).toBeNull();
  });
});
