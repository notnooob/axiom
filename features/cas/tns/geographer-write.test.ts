// SPDX-License-Identifier: GPL-3.0-or-later
// The Graphs card writer, read back with the card reader: Axiom-made pages only (no TI document's content).
import { describe, expect, it } from "vitest";
import { newPage, type GraphsPage } from "../state/document";
import { readGeoGrapher, readSliders, type RawObj } from "./geographer";
import { familyMembers, geoGrapherCard, ggColour, ggNum, GgObjects, graphsCard, graphsSym, graphsUnwritten, tiExpression, unchain } from "./geographer-write";

type Node = { name: string; kids: Node[]; text: string };

/** The card's XML as a tree (its tags have no attributes inside the widget, so a small reader does). */
function parse(xml: string): Node {
  const root: Node = { name: "", kids: [], text: "" };
  const stack = [root];
  const unesc = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  for (const m of xml.matchAll(/<(\/?)([\w:]+)[^>]*?(\/?)>|([^<]+)/g)) {
    const top = stack[stack.length - 1]!;
    if (m[4] !== undefined) top.text += unesc(m[4]);
    else if (m[1]) stack.pop();
    else {
      const n: Node = { name: m[2]!.replace(/^gg:/, ""), kids: [], text: "" };
      top.kids.push(n);
      if (!m[3]) stack.push(n);
    }
  }
  return root;
}
const textOf = (n: Node): string => n.text + n.kids.map(textOf).join("");
const find = (n: Node, name: string): Node | undefined => (n.name === name ? n : n.kids.map((k) => find(k, name)).find(Boolean));

/** The card's objects as import.ts hands them to the reader. */
function rawObjects(card: string): RawObj[] {
  const objs = find(parse(card), "objs");
  // As import.ts: each child's text, and a nested child's (axisval's ty) as parent.child too.
  return (objs?.kids ?? []).map((o) => ({
    type: o.name,
    fields: Object.fromEntries(o.kids.flatMap((k) => [[k.name, textOf(k).trim()], ...k.kids.map((kk) => [`${k.name}.${kk.name}`, textOf(kk).trim()])])),
  }));
}

const graphs = (over: Partial<GraphsPage>): GraphsPage => {
  const p = newPage("graphs", 1);
  if (p.kind !== "graphs") throw new Error("unreachable");
  return { ...p, editing: null, ...over };
};
const fn = (n: number, text: string, more: Partial<GraphsPage["functions"][number]> = {}) => ({ n, text, row: [], ...more });

describe("graphsCard", () => {
  it("writes functions, shown and hidden, that read back in order", () => {
    const card = graphsCard(graphs({ functions: [fn(1, "x^2"), fn(2, "sin(x)", { hidden: true }), fn(3, "2*x+1", { attrs: { colour: "Green", weight: "Thick", style: "Dashed" } })] }));
    const g = readGeoGrapher(rawObjects(card));
    expect(g.app).toBe("graphs");
    expect(g.lost).toBe(0);
    expect(g.functions.map(({ n, text, hidden }) => ({ n, text, hidden }))).toEqual([
      { n: 1, text: "x^2", hidden: undefined },
      { n: 2, text: "sin(x)", hidden: true },
      { n: 3, text: "2*x+1", hidden: undefined },
    ]);
  });

  it("labels each function beside its curve, f1(x)=…, its domain as piecewise, hidden with it", () => {
    const raw = rawObjects(graphsCard(graphs({ functions: [fn(1, "x^2"), fn(2, "abs(x)-3|x≤2", { hidden: true })] })));
    const graphIds = raw.filter((o) => o.type === "graph").map((o) => o.fields.id);
    const labels = raw.filter((o) => o.type === "label" && "lbl_g" in o.fields);
    expect(labels.map((l) => [l.fields.par, l.fields.chrs, l.fields.asho])).toEqual([
      [`${graphIds[0]}`, "1 1 3 0 0 0 f1(x)=x^2", "1"],
      [`${graphIds[1]}`, "1 1 3 0 0 0 f2(x)=piecewise(abs(x)-3,x≤2)", "0"],
    ]);
    // alas 2: the label shows the whole function, not only its name.
    expect(raw.filter((o) => o.type === "graph").map((o) => o.fields.alas)).toEqual(["2", "2"]);
    // The labels cost nothing on the way back in.
    expect(readGeoGrapher(raw).lost).toBe(0);
  });

  it("keeps the window, the axes and the grid", () => {
    const window = { xmin: -8, xmax: 8, ymin: -3, ymax: 9, xscl: 1, yscl: 1 };
    const shown = readGeoGrapher(rawObjects(graphsCard(graphs({ window, grid: "line", functions: [fn(1, "x")] }))));
    const hidden = readGeoGrapher(rawObjects(graphsCard(graphs({ window, axes: false, grid: "none", functions: [fn(1, "x")] }))));
    const { xscl: _x, yscl: _y, ...ends } = window;
    expect(shown.window).toMatchObject(ends);
    expect([shown.axes, shown.grid]).toEqual([true, true]);
    expect([hidden.axes, hidden.grid]).toEqual([false, false]);
  });

  it("puts free points and texts back where they were on the graph", () => {
    const window = { xmin: -5, xmax: 15, ymin: -2, ymax: 8, xscl: 1, yscl: 1 };
    const g = readGeoGrapher(
      rawObjects(graphsCard(graphs({ window, texts: [{ x: 2, y: 7, text: "hello" }], geo: { objects: [{ id: "A", kind: "point", x: -4, y: 3, label: "A" }] } }))),
    );
    const near = (v: number) => Math.round(v * 1e9) / 1e9;
    expect(g.objects.map((o) => (o.kind === "point" ? { id: o.id, x: near(o.x), y: near(o.y) } : o))).toEqual([{ id: "A", x: -4, y: 3 }]);
    expect(g.texts.map((t) => ({ ...t, x: near(t.x), y: near(t.y) }))).toEqual([{ x: 2, y: 7, text: "hello" }]);
  });

  it("writes every parent before its child, each id followed by a space", () => {
    const card = graphsCard(
      graphs({
        functions: [fn(1, "a*x")],
        relations: [{ n: 1, text: "y>x-3", row: [], op: ">" }],
        parametrics: [
          { n: 1, x: "3*cos(t)", y: "2*sin(t)", tmin: 0, tmax: 6.28, tstep: 0.13 } as NonNullable<GraphsPage["parametrics"]>[number],
          { n: 2, x: "1+cos(θ)", y: "", tmin: 0, tmax: 6.28, tstep: 0.13, polar: true } as NonNullable<GraphsPage["parametrics"]>[number],
        ],
        scatters: [{ n: 1, x: "xs", y: "ys" }],
      }),
    );
    const raw = rawObjects(card);
    const seen = new Set<string>();
    const bad: string[] = [];
    for (const o of raw) {
      const par = o.fields.par;
      if (par !== undefined && !/^(\d+ )+$/.test(par + " ")) bad.push(`${o.type} ${o.fields.id}: "${par}"`);
      for (const p of (par ?? "").split(" ").filter(Boolean)) if (!seen.has(p)) bad.push(`${o.type} ${o.fields.id} before ${p}`);
      seen.add(o.fields.id!);
    }
    expect(card).not.toMatch(/<gg:par>[^<]*\d<\/gg:par>/);
    expect(bad).toEqual([]);
    expect(raw.map((o) => o.type).filter((t) => /^graph|scatter|systexpression/.test(t))).toEqual(["graph", "graph_r", "systexpression", "graphp", "graphpol", "systexpression", "scatter_plot"]);
  });

  it("writes x1 and r1 under their own numbers", () => {
    const parametrics = [
      { n: 1, x: "cos(t)", y: "sin(t)", tmin: 0, tmax: 6.28, tstep: 0.13 },
      { n: 1, x: "2*θ", y: "", tmin: 0, tmax: 6.28, tstep: 0.13, polar: true },
    ] as NonNullable<GraphsPage["parametrics"]>;
    const p = graphs({ parametrics });
    const fields = rawObjects(graphsCard(p)).filter((o) => o.type === "graphp" || o.type === "graphpol").map((o) => o.fields.preu ?? o.fields.pre);
    expect(fields).toEqual(["x1", "r1"]);
    expect(graphsSym(p).map((v) => v.name)).toEqual(["x1", "y1", "r1"]);
  });

  it("writes a typed scale and hidden end values on the axes system", () => {
    const window = { xmin: -10, xmax: 10, ymin: -5, ymax: 5, xscl: 2, yscl: 3, fixed: { x: true, y: true } };
    const typed = rawObjects(graphsCard(graphs({ window, hideEndValues: true }))).find((o) => o.type === "axes_system")!.fields;
    const auto = rawObjects(graphsCard(graphs({}))).find((o) => o.type === "axes_system")!.fields;
    expect([typed.timu, typed.tivu, typed.timv, typed.tivv, typed.aalh]).toEqual(["1", "2", "1", "3", "1"]);
    expect([auto.timu, auto.tivu, auto.aalh]).toEqual(["0", "−1", "0"]);
    expect(readGeoGrapher(rawObjects(graphsCard(graphs({ window })))).window).toMatchObject({ xscl: 2, yscl: 3, fixed: { x: true, y: true } });
  });

  it("writes a function giving a list as one family of graphs, read back as one function", () => {
    const p = graphs({ functions: [fn(1, "x^2/4"), fn(2, "a*x+{1,2,3}", { attrs: { weight: "Thick" } }), fn(3, "-x")] });
    const raw = rawObjects(graphsCard(p));
    const family = raw.find((o) => o.type === "funcfamily")!;
    const members = raw.filter((o) => o.type === "graph" && o.fields.par === family.fields.id);
    const g = readGeoGrapher(raw);
    expect(members.map((m) => [m.fields.expr, m.fields.pref, m.fields["obj_seq.i"], m.fields.apth])).toEqual([
      ["a*x+1", "f2_1", "0", "2"],
      ["a*x+2", "f2_2", "1", "2"],
      ["a*x+3", "f2_3", "2", "2"],
    ]);
    expect(g.functions.map((f) => [f.n, f.text, f.attrs])).toEqual([
      [1, "x^2/4", undefined],
      [2, "a*x+{1,2,3}", { weight: "Thick" }],
      [3, "-x", undefined],
    ]);
  });

  it("writes a typed window end in tge and its label, and reads it back", () => {
    const window = { xmin: -2 * Math.PI, xmax: 2 * Math.PI, ymin: -4, ymax: 4, xscl: Math.PI / 2, yscl: 1, text: { xmin: { s: "-2*π", v: -2 * Math.PI }, xmax: { s: "2*π", v: 2 * Math.PI } } };
    const raw = rawObjects(graphsCard(graphs({ window })));
    const ends = raw.filter((o) => o.type === "number" && o.fields.axisval !== undefined).map((o) => o.fields.tge);
    const labels = raw.filter((o) => o.type === "text" && o.fields.par).slice(0, 4).map((o) => o.fields.chrs);
    expect(ends).toEqual(["2*π", "−2*π", undefined, undefined]);
    expect(labels).toEqual(["1 1 1 0 0 1 2*π", "1 1 1 0 0 1 −2*π", "1 1 1 0 0 1", "1 1 1 0 0 1"]);
    expect(readGeoGrapher(raw).window.text).toEqual(window.text);
  });

  it("reads an end with no label of its own as a number, not as the label's formatting", () => {
    const window = { xmin: -3, xmax: 9, ymin: -2, ymax: 6, xscl: 1, yscl: 1 };
    expect(readGeoGrapher(rawObjects(graphsCard(graphs({ window })))).window.text).toBeUndefined();
  });

  it("writes a big or a tiny window in the handheld's E, and reads it back", () => {
    const tiny = { xmin: -1e-13, xmax: 1e-13, ymin: -1, ymax: 1, xscl: 1e-14, yscl: 0.1 };
    const big = { xmin: -1e15, xmax: 1e15, ymin: -2e15, ymax: 2e15, xscl: 1e14, yscl: 1e14 };
    const sys = (w: typeof tiny) => rawObjects(graphsCard(graphs({ window: w }))).find((o) => o.type === "axes_system")!.fields;
    expect([sys(tiny).umin, sys(big).umax]).toEqual(["−1\uF000−13", "1\uF00015"]);
    expect(readGeoGrapher(rawObjects(graphsCard(graphs({ window: tiny })))).window).toMatchObject({ xmin: -1e-13, xmax: 1e-13 });
    expect(readGeoGrapher(rawObjects(graphsCard(graphs({ window: big })))).window).toMatchObject({ xmin: -1e15, ymax: 2e15 });
  });

  it("keeps Thin, Hide Axes End Values and each relation's and curve's own colour", () => {
    const p = graphs({
      functions: [fn(1, "x", { attrs: { weight: "Thin" } }), fn(2, "x/2")],
      relations: [{ n: 1, text: "y>x-3", row: [], op: ">", colour: "Black" }, { n: 2, text: "x=2", row: [], op: "=" }],
      parametrics: [{ n: 1, x: "cos(t)", y: "sin(t)", tmin: 0, tmax: 6, tstep: 0.1, colour: "#993300" } as NonNullable<GraphsPage["parametrics"]>[number]],
      hideEndValues: true,
    });
    const g = readGeoGrapher(rawObjects(graphsCard(p)));
    expect(g.functions.map((f) => f.attrs)).toEqual([{ weight: "Thin" }, undefined]);
    expect(g.relations.map((r) => r.colour)).toEqual(["Black", undefined]);
    expect(g.parametrics.map((c) => c.colour)).toEqual(["#993300"]);
    expect(g.hideEndValues).toBe(true);
  });

  it("adds a slider widget after the figure", () => {
    const card = graphsCard(graphs({ sliders: [{ name: "a", value: 2, min: -5, max: 5, step: "auto" } as NonNullable<GraphsPage["sliders"]>[number]] }));
    const w = find(parse(card), "wdgt")!.kids.find((k) => k.name === "wdgt");
    const field = (n: string) => textOf(find(w!, n)!);
    expect([field("SliderName"), field("SliderValue"), field("SliderMin"), field("SliderMax"), field("SliderStep")]).toEqual(["a", "2", "-5", "5", "0"]);
  });
});

describe("tiExpression", () => {
  it("writes ℯ and 𝑖 as the handheld's own characters", () => {
    expect(tiExpression("ℯ^(x)-5")).toBe("^(x)-5");
    expect(tiExpression("x+𝑖")).toBe("x+");
  });

  it("turns a domain after | into piecewise, and leaves a substitution alone", () => {
    expect(tiExpression("abs(x)-3|x≤2")).toBe("piecewise(abs(x)-3,x≤2)");
    expect(tiExpression("x^2|-1≤x≤2")).toBe("piecewise(x^2,-1≤x and x≤2)");
    expect(tiExpression("a*x|a=2")).toBe("a*x|a=2");
    expect(tiExpression("abs(x|1)")).toBe("abs(x|1)");
    expect(tiExpression("x^2", "x>0")).toBe("piecewise(x^2,x>0)");
  });

  it("keeps a condition with or as it is, and splits only a real chain", () => {
    expect(tiExpression("x+3|x<-4 or x>4")).toBe("piecewise(x+3,x<-4 or x>4)");
    expect(tiExpression("x|x<-1 or 1<x<3")).toBe("piecewise(x,x<-1 or 1<x and x<3)");
    expect(tiExpression("x|x>-2 xor x>1")).toBe("piecewise(x,x>-2 xor x>1)");
    expect(tiExpression("1", "x<-3 or x>3")).toBe("piecewise(1,x<-3 or x>3)");
    expect(tiExpression("x|x>0", "x<-3 or x>3")).toBe("piecewise(x,x>0 and (x<-3 or x>3))");
    expect(unchain("4>x>-1")).toBe("4>x and x>-1");
    expect(unchain("1<x>0")).toBe("1<x>0");
  });
});

describe("familyMembers", () => {
  it("writes out one expression per element of the lists", () => {
    expect(familyMembers("a*x+{1,2,3}")).toEqual(["a*x+1", "a*x+2", "a*x+3"]);
    expect(familyMembers("{1,-2}*x+{0,x^2}")).toEqual(["1*x+0", "(-2)*x+(x^2)"]);
    expect(familyMembers("x^2")).toBeNull();
    expect(familyMembers('x+"{1,2}"')).toBeNull();
  });
});

describe("readSliders", () => {
  it("keeps a slider whose variable isn't plain ASCII", () => {
    const w = { SliderName: "θ", SliderValue: "0.3", SliderMin: "−1", SliderMax: "1", SliderStep: "0.1" };
    expect(readSliders([w]).map((s) => [s.name, s.value, s.min])).toEqual([["θ", 0.3, -1]]);
  });
});

describe("graphsSym", () => {
  it("lists the page's curves and sliders as the problem's variables", () => {
    const p = graphs({
      functions: [fn(1, "x^2|x≤2")],
      relations: [{ n: 1, text: "y>x-3", row: [], op: ">" }],
      parametrics: [{ n: 1, x: "cos(t)", y: "sin(t)", tmin: 0, tmax: 6, tstep: 0.1 } as NonNullable<GraphsPage["parametrics"]>[number]],
      sliders: [{ name: "a", value: -1.5, min: -5, max: 5, step: "auto" } as NonNullable<GraphsPage["sliders"]>[number]],
    });
    expect(graphsSym(p)).toEqual([
      // Each curve's colour as plain 0xRRGGBB, in turn after the functions: blue, red, green.
      { t: 6, name: "f1", params: "x", value: "piecewise(x^2,x≤2)", c: 0x0000ff },
      { t: 6, name: "rel1", params: "x,y", value: "y>x-3", c: 0xff0000 },
      { t: 6, name: "x1", params: "t", value: "cos(t)", c: 0x008000 },
      { t: 6, name: "y1", params: "t", value: "sin(t)", c: 0x008000 },
      { t: 3, name: "a", value: "−1.5" },
    ]);
  });
});

describe("the card's pieces", () => {
  it("writes numbers with U+2212 and colours with red's low bit flipped", () => {
    expect([ggNum(-2.5), ggNum(1 / 3), ggNum(12345.678), ggNum(1e-13)]).toEqual(["−2.5", "0.3333333333333", "12345.678", "1\uF000−13"]);
    expect([ggColour("#0000ff"), ggColour("#ff0000"), ggColour("#000000")]).toEqual([65791, 16646144, 65536]);
  });

  it("wraps objects in one GeoGrapher widget", () => {
    const objs = new GgObjects();
    const a = objs.add("point", "point_", [], [["x", 1]]);
    objs.add("point", "point_", [a], [["x", 2]]);
    const card = geoGrapherCard(objs);
    expect(card).toContain('type="TI.GeoGrapher"');
    expect(rawObjects(card).map((o) => [o.fields.id, o.fields.par])).toEqual([["1", undefined], ["2", "1"]]);
  });

  it("counts what it can't write yet", () => {
    expect(graphsUnwritten(graphs({ sequences: [{} as never], geo: { objects: [{ id: "A", kind: "point", x: 0, y: 0 }, { id: "c1", kind: "circle", centre: "A", r: 1 }] } }))).toEqual(["sequence", "drawing"]);
  });
});
