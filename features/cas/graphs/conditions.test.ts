// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { newPage, type GraphsPage } from "../state/document";
import { axesColour, conditioned, conditionNames, conditionsOf, setConditions } from "./conditions";
import { deleteObjs } from "./targets";

const base = newPage("graphs") as GraphsPage;
const page: GraphsPage = {
  ...base,
  functions: [{ n: 1, text: "-2", row: [], line: { text: "a+2", giac: "a+2" } }],
  relations: [
    { n: 1, text: "x^2+y^2=9", op: "=", row: [] },
    { n: 2, text: "y<-5", op: "<", row: [] },
  ],
  parametrics: [
    { n: 1, x: "t", y: "5", xRow: [], yRow: [], tmin: 0, tmax: 1, tstep: 0.1 },
    { n: 1, x: "6", y: "", xRow: [], yRow: [], tmin: 0, tmax: 1, tstep: 0.1, polar: true },
  ],
  sequences: [{ n: 1, rhs: "-4", row: [], init: "", initValues: [], depth: 0, nmin: 1, nmax: 9, nstep: 1 }],
  texts: [{ x: 0, y: 0, text: "hello" }],
};
const given = (pairs: Record<string, { show?: string; line?: string; fill?: string }>) => Object.entries(pairs).reduce((p, [k, c]) => setConditions(p, k, c), page);

// Each checked on a real CX II CAS.
describe("Set Conditions on a Graphs page's own objects", () => {
  it("colours and hides relations, curves, sequences and texts by what the variables are now", () => {
    const p = given({ rel1: { show: "a<3", line: "4" }, rel2: { line: "4", fill: "a+4" }, x1: { line: "a+3" }, r1: { show: "a=2" }, u1: { show: "0<a<3", line: "7" }, "text:0": { show: "a=2", line: "8" } });
    const at = (a: number) => {
      const q = conditioned(p, { a }, "rad");
      return [...q.relations!, ...q.parametrics!, ...q.sequences!, ...q.texts!].map((o) => (o.hidden ? "hidden" : (o.colour ?? "own")));
    };
    expect(at(2)).toEqual(["#008000", "#008000", "#993300", "own", "#ff0000", "#ff9933"]);
    expect(at(3)).toEqual(["hidden", "#008000", "#ff00ff", "hidden", "hidden", "hidden"]);
    expect(conditioned(p, { a: 2 }, "rad").relations![1]!.inside).toBe("#ff00ff");
    expect(conditionNames(p)).toContain("a");
  });

  it("a label's Show When hides the label alone, and its Line Color is its graph's while it shows", () => {
    const p = given({ "label:f1": { show: "a=2", line: "6" }, "label:rel1": { line: "7" } });
    const [two, three] = [conditioned(p, { a: 2 }, "rad"), conditioned(p, { a: 3 }, "rad")];
    expect([two.functions[0]!.attrs?.colour, two.functions[0]!.line, two.hiddenLabels]).toEqual(["#ff00ff", undefined, undefined]);
    // Hidden, it leaves the graph the graph's own condition.
    expect([three.functions[0], three.hiddenLabels]).toEqual([page.functions[0], ["label:f1"]]);
    expect(three.relations![0]!.colour).toBe("#ff0000");
  });

  it("the axes' Line Color is theirs and their names', a shown name's own goes over it, and a number's is its own", () => {
    const p = given({ axes: { show: "a<5", line: "3" }, "axis:y": { show: "a=2", line: "1" }, "axis:xmax": { line: "4" }, "axis:ymin": { show: "a>9" } });
    const at = (a: number) => conditioned(p, { a }, "rad");
    expect([2, 3].map((a) => axesColour(at(a)))).toEqual(["#000080", "#3399ff"]);
    expect(at(6).axisLooks).toMatchObject({ axes: { hide: true }, "axis:xmax": { hide: false, line: "#008000" }, "axis:ymin": { hide: true } });
    expect(conditionNames(p)).toContain("a");
    expect(conditionsOf(p, "axis:xmax")).toEqual({ line: "4" });
    expect(setConditions({ ...page, axes: false }, "axes", { show: "a>0" }).axes).toBe(true);
    expect(["axes", "axis:y", "axis:xmax", "axis:ymin"].reduce((q, k) => setConditions(q, k, undefined), p).axisConds).toBeUndefined();
  });

  it("leaves a page with none as it is, and one whose Show When has no value showing", () => {
    expect(conditioned(page, {}, "rad")).toBe(page);
    expect(conditioned(given({ rel1: { show: "b>1" } }), {}, "rad").relations![0]!.hidden).toBeUndefined();
  });

  it("a Show When brings a hidden graph back, as only it hides it from then on", () => {
    const hidden = { ...page, relations: page.relations!.map((r) => ({ ...r, hidden: true })), hiddenLabels: ["label:f1"] };
    expect(setConditions(hidden, "rel1", { show: "a>0" }).relations!.map((r) => Boolean(r.hidden))).toEqual([false, true]);
    expect(setConditions(hidden, "rel1", { line: "4" }).relations![0]!.hidden).toBe(true);
    expect(setConditions(hidden, "label:f1", { show: "a>0" }).hiddenLabels).toBeUndefined();
  });

  it("goes with what it was set on", () => {
    const p = given({ rel1: { show: "a>0" }, "label:f1": { line: "6" }, "label:rel1": { line: "7" } });
    expect(conditionsOf(p, "rel1")).toEqual({ show: "a>0" });
    expect(deleteObjs(p, [{ kind: "fn", n: 1 }]).labelConds).toEqual({ "label:rel1": { line: "7" } });
    expect(setConditions(setConditions(p, "label:f1", undefined), "label:rel1", undefined).labelConds).toBeUndefined();
  });
});
