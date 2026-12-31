// SPDX-License-Identifier: GPL-3.0-or-later
// The Graphs card writer, read back with the card reader: Axiom-made pages only (no TI document's content).
import { describe, expect, it } from "vitest";
import { resolve, type GeoObj } from "../geometry/model";
import { evalNumber } from "../geometry/numeric";
import { newPage, type GraphDE, type GraphSequence, type GraphsPage } from "../state/document";
import { readGeoGrapher, readSliders, type RawObj } from "./geographer";
import { exactConic, feature } from "../graphs/conics";
import { whole } from "../graphs/surd";
import { onItsGraph } from "./marks";
import { familyMembers } from "../graphs/family";
import { deSym, geoGrapherCard, ggColour, ggNum, GgObjects, graphsCard, graphsSym, graphsUnwritten, otherSystems, solvedRelation, textWidth, tiExpression, toPage, unchain } from "./geographer-write";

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
  it("keeps a label hidden on its own hidden, its graph shown, and one deleted on the handheld away", () => {
    const seq = (n: number, rhs: string): GraphSequence => ({ n, rhs, row: [], init: "", initValues: [], depth: 0, nmin: 1, nmax: 99, nstep: 1 });
    const page = graphs({
      functions: [fn(1, "x^2"), fn(2, "x"), fn(3, "2*x", { hidden: true })],
      sequences: [seq(1, "n"), seq(2, "n/2")],
      customPlots: [{ n: 1, x: 1, y: 2 }, { n: 2, x: 2, y: 1 }],
      hiddenLabels: ["label:f1", "label:u2", "label:p1"],
    });
    const raw = rawObjects(graphsCard(page));
    const label = (text: string) => raw.find((o) => o.type === "label" && o.fields.chrs?.includes(text))?.fields.asho;
    expect(["f1(x)", "f2(x)", "f3(x)", "u1(n)=", "u2(n)=", "p1:", "p2:"].map(label)).toEqual(["0", "1", "0", "1", "0", "0", "1"]);
    const g = readGeoGrapher(raw);
    expect(g.hiddenLabels).toEqual(page.hiddenLabels);
    expect(g.functions.map((f) => f.hidden)).toEqual([undefined, undefined, true]);
    // Delete on a label takes its object out of the file altogether.
    expect(readGeoGrapher(raw.filter((o) => !(o.type === "label" && o.fields.chrs?.includes("f2(x)")))).hiddenLabels).toEqual(["label:f1", "label:f2", "label:u2", "label:p1"]);
  });
  it("labels relations, parametric and polar curves and a family's members, and keeps one hidden on its own hidden", () => {
    const curve = (n: number, x: string, y = "") => ({ n, x, y, xRow: [], yRow: [], tmin: 0, tmax: 6, tstep: 0.1, ...(y ? {} : { polar: true }) });
    const page = graphs({
      functions: [fn(1, "{1,2}*x"), fn(2, "{1,2}*x^2")],
      relations: [{ n: 1, text: "x^2+y^2=4", row: [], op: "=" }, { n: 2, text: "y>x", row: [], op: ">" }],
      parametrics: [curve(1, "cos(t)", "sin(t)"), curve(2, "t", "t"), curve(1, "θ"), curve(2, "2")],
      hiddenLabels: ["label:f1", "label:rel1", "label:x1", "label:r1"],
    });
    const raw = rawObjects(graphsCard(page));
    const label = (text: string) => raw.find((o) => o.type === "label" && o.fields.chrs?.includes(text))?.fields.asho;
    expect(["f1_1", "f1_2", "f2_2", "x^2+y^2=4", "y>x", "system(x1(t)=cos(t),y1(t)=sin(t))", "x2(t)=t", "r1(θ)=θ", "r2(θ)=2"].map(label)).toEqual(["0", "0", "1", "0", "1", "0", "1", "0", "1"]);
    expect(readGeoGrapher(raw).hiddenLabels).toEqual(page.hiddenLabels);
    // A file from before Axiom wrote these labels hid none of them.
    const old = raw.filter((o) => o.type !== "label" || o.fields.chrs?.includes("f1")).map((o) => ({ ...o, fields: Object.fromEntries(Object.entries(o.fields).filter(([k]) => k !== "alas")) }));
    expect(readGeoGrapher(old).hiddenLabels).toEqual(["label:f1"]);
  });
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
    // The empty places after them are for a list that gets longer on the handheld.
    expect([members.length, members.filter((m) => m.fields.expr).length, g.families]).toEqual([16, 3, { 2: 3 }]);
    expect(members.slice(0, 3).map((m) => [m.fields.expr, m.fields.pref, m.fields["obj_seq.i"], m.fields.apth])).toEqual([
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
    expect(g.parametrics.map((c) => c.colour)).toEqual(["Brown"]);
    expect(g.hideEndValues).toBe(true);
  });

  it("adds a slider widget after the figure", () => {
    const card = graphsCard(graphs({ sliders: [{ name: "a", value: 2, min: -5, max: 5, step: "auto" } as NonNullable<GraphsPage["sliders"]>[number]] }));
    const w = find(parse(card), "wdgt")!.kids.find((k) => k.name === "wdgt");
    const field = (n: string) => textOf(find(w!, n)!);
    expect([field("SliderName"), field("SliderValue"), field("SliderMin"), field("SliderMax"), field("SliderStep")]).toEqual(["a", "2", "-5", "5", "0"]);
  });
});

const seq = (n: number, rhs: string, init: string, initValues: number[], more: Partial<GraphSequence> = {}): GraphSequence => ({ n, rhs, row: [], init, initValues, depth: initValues.length, nmin: 1, nmax: 99, nstep: 1, ...more });

describe("sequences", () => {
  const page = graphs({
    functions: [fn(1, "x")],
    sequences: [
      seq(1, "0.8*u1(n-1)+2", "5", [5]),
      seq(2, "n^2/4-3", "", [], { nmin: 0, nmax: 10, nstep: 2, hidden: true }),
      seq(3, "u3(n-1)+u3(n-2)", "-1/2,√(2)", [-0.5, 1.4142135623731], { nmin: 3, nmax: 12, colour: "Purple", joined: true, dots: 1 }),
      seq(4, "u4(n-1)*2", "8", [8], { hidden: true }),
    ],
  });

  it("writes each with its initial terms, range, look and colour, and reads it back the same", () => {
    const raw = rawObjects(graphsCard(page));
    const g = readGeoGrapher(raw);
    expect(g.lost).toBe(0);
    expect(g.app).toBe("graphs");
    expect(g.objects).toEqual([]);
    expect(g.sequences).toEqual(page.sequences!.map(({ row: _row, depth: _depth, ...s }) => s));
    // Parents the axes, then the expression; the initial values as mantissa and signed exponent.
    const plots = raw.filter((o) => o.type === "graphseq");
    expect(plots.map((o) => raw.find((e) => e.fields.id === o.fields.par?.split(" ")[1])?.fields.lbl)).toEqual(["u1", "u2", "u3", "u4"]);
    expect([plots[2]!.fields["graphseq_e.inis"], plots[2]!.fields["graphseq_e.iniv"]]).toEqual(["-1/2\\√(2)", "−5\uF000−1,1.4142135623731\uF000+0"]);
    // Room for the points, as the handheld counts it.
    expect(plots.map((o) => o.fields["graphseq_e.nmpt"])).toEqual(["100", "6", "11", "100"]);
    // A point to drag at each initial term, but none for a hidden sequence, which the handheld would show.
    const dots = raw.filter((o) => o.fields.pton_gseq_it !== undefined);
    expect(dots.map((o) => [o.fields["pton_gseq_it.n"], o.fields["pton_gseq_it.yit"]])).toEqual([["1", "5"], ["3", "−0.5"], ["4", "1.4142135623731"]]);
  });

  it("are the problem's variables u1(n), with how they're worked out and their initial terms", () => {
    expect(graphsSym(page).slice(1, 5)).toEqual([
      { t: 6, f: 0x80000, name: "u1", params: "n", value: "0.8*u1(n-1)+2", c: 0x0000ff, x: "1,−1,0,0.8*u1(n-1)+2" },
      { t: 1, f: 256, name: "u1.initialterms", value: "{5}" },
      { t: 6, f: 0x80000, name: "u2", params: "n", value: "n^2/4-3", c: 0xff0000, x: "0,0,0,n^2/4-3" },
      { t: 1, f: 256, name: "u2.initialterms", value: "{}" },
    ]);
  });

  it("leaves out one the handheld would draw wrong, and doesn't read one whose initial term has no value", () => {
    const before = graphs({ sequences: [seq(1, "u1(n-1)/2", "8", [8], { nmin: -5 })] });
    expect(rawObjects(graphsCard(before)).some((o) => o.type === "graphseq")).toBe(false);
    expect(graphsSym(before)).toEqual([]);
    const raw = rawObjects(graphsCard(page)).map((o) => (o.fields["graphseq_e.iniv"] === "5\uF000+0" ? { ...o, fields: { ...o.fields, "graphseq_e.iniv": "1.*undef" } } : o));
    const g = readGeoGrapher(raw);
    expect([g.lost, g.sequences.map((s) => s.n)]).toEqual([1, [2, 3, 4]]);
  });
});

describe("measurements and conditions on a graph", () => {
  const objects: GeoObj[] = [
    { id: "A", kind: "point", x: -3, y: 1 },
    { id: "B", kind: "point", x: 0, y: 5 },
    { id: "C", kind: "point", x: 4, y: 1 },
    { id: "s1", kind: "segment", a: "A", b: "B" },
    { id: "m1", kind: "measure", what: "length", of: ["s1"], store: "len" },
    { id: "m2", kind: "measure", what: "dangle", of: ["B", "A", "C"], store: "ang" },
    { id: "r1", kind: "ray", a: "A", b: "C" },
    { id: "D", kind: "transfer", measure: "m1", onto: "r1", from: "A" },
    { id: "c1", kind: "circle", centre: "C", r: 1, cond: { show: "len>k", line: "k+5" } },
    { id: "s2", kind: "transform", op: "rotation", of: "s1", by: ["A", "m2"] },
    { id: "n1", kind: "calc", expr: "k*a", vars: { a: "m1" }, at: { x: 1, y: -2 }, store: "twice" },
  ];
  const page = graphs({ geo: { objects }, sliders: [{ name: "k", value: 2, min: 0, max: 5, step: "auto" }], marks: [{ kind: "point", fn: 1, x: 2, y: 0 }] });

  it("come back the same, and only what Analyze Graph marked is left out", () => {
    const g = readGeoGrapher(rawObjects(graphsCard(page)));
    expect(g.lost).toBe(0);
    // The image's two ends are the handheld's own points, after it.
    expect(g.objects.map((o) => o.kind)).toEqual(objects.flatMap((o) => (o.kind === "transform" ? [o.kind, o.kind, o.kind] : [o.kind])));
    expect(g.objects.find((o) => o.kind === "circle")?.cond).toEqual({ show: "len>k", line: "k+5" });
    expect(g.objects.find((o) => o.kind === "measure" && o.what === "dangle")).toMatchObject({ store: "ang" });
    expect(graphsUnwritten(page)).toEqual(["mark"]);
  });

  it("name a parabola the handheld turns: a slanting directrix, in a window that isn't square", () => {
    const parabola = (bx: number, by: number): GeoObj[] => [
      { id: "F", kind: "point", x: 1, y: 3 },
      { id: "A", kind: "point", x: -2, y: 0 },
      { id: "B", kind: "point", x: bx, y: by },
      { id: "l", kind: "line", a: "A", b: "B" },
      { id: "k", kind: "conic", type: "parabola", of: ["F", "l"] },
    ];
    const lost = (objects: GeoObj[], ymax: number) => graphsUnwritten(graphs({ geo: { objects }, window: { xmin: -8, xmax: 8, ymin: -ymax, ymax, xscl: 1, yscl: 1 } }));
    expect(lost(parabola(4, 1), 8)).toEqual(["parabola"]);
    expect(lost(parabola(4, 1), 16 / 3)).toEqual([]);
    expect(lost(parabola(4, 0), 8)).toEqual([]);
    expect(lost(parabola(-2, 5), 8)).toEqual([]);
  });

  it("name the circle arcs the handheld draws past their ends, images too, in a window that isn't square", () => {
    const objects: GeoObj[] = [
      { id: "A", kind: "point", x: 2, y: -4 },
      { id: "B", kind: "point", x: 5, y: -2 },
      { id: "C", kind: "point", x: 7, y: -4 },
      { id: "a1", kind: "arc", a: "A", b: "B", c: "C" },
      { id: "o1", kind: "transform", op: "symmetry", of: "a1", by: ["A"] },
      { id: "o2", kind: "transform", op: "symmetry", of: "B", by: ["A"] },
    ];
    const lost = (ymax: number) => graphsUnwritten(graphs({ geo: { objects }, window: { xmin: -8, xmax: 8, ymin: -ymax, ymax, xscl: 1, yscl: 1 } }));
    expect(lost(20)).toEqual(["arc", "arc"]);
    expect(lost(16 / 3)).toEqual([]);
  });

  it("put a length's words beside its segment as the page draws it, where the window's scales differ", () => {
    // A segment up the page at 45° on the screen: 2 across is as far as 8 up.
    const objects: GeoObj[] = [
      { id: "A", kind: "point", x: 0, y: 0 },
      { id: "B", kind: "point", x: 2, y: 8 },
      { id: "s1", kind: "segment", a: "A", b: "B" },
      { id: "m1", kind: "measure", what: "length", of: ["s1"] },
    ];
    const window = { xmin: -8, xmax: 8, ymin: -64 / 3, ymax: 64 / 3, xscl: 1, yscl: 1 };
    const raw = rawObjects(graphsCard(graphs({ geo: { objects }, window })));
    const text = raw.find((o) => o.type === "text" && / u$/m.test(o.fields.chrs ?? ""))!;
    expect(text.fields.chrs).toContain("8.246 u");
    // The words' middle, near their foot, half a unit off the segment's middle, square to it on the screen.
    const mid = toPage(window, { x: 1, y: 4 });
    const n = (k: string) => Number(text.fields[k]!.replace(/−/g, "-"));
    const cm = 2; // a unit across
    expect([n("x") + n("w") / 2 - mid.x, n("y") - n("h") - mid.y]).toEqual([expect.closeTo((-0.5 * cm) / Math.SQRT2, 6), expect.closeTo((0.5 * cm) / Math.SQRT2, 6)]);
  });

  it("are the problem's variables, an angle in the file's Graphing Angle", () => {
    const value = (degree?: number) => Object.fromEntries(graphsSym(page, degree).map((v) => [v.name, v.value]));
    expect(value(1)).toMatchObject({ k: "2", len: "5", twice: "10", ang: "306.869897645844" });
    expect(Number(value()["ang"])).toBeCloseTo((306.86989764584 * Math.PI) / 180, 10);
    // The image turned by it is where the page draws it, whichever angle that is.
    const ends = (degree: number) => rawObjects(graphsCard(page, degree)).filter((o) => o.fields["vx_subl.i"] === "1").map((o) => [o.fields.x, o.fields.y]);
    expect(ends(Math.PI / 180)).toEqual(ends(1));
  });
});

describe("custom plots", () => {
  const page = graphs({
    sequences: [seq(1, "0.7*u1(n-1)+1", "6", [6]), seq(2, "n/2", "", []), seq(3, "u3(n-1)/2", "8", [8], { nmin: -5 })],
    customPlots: [{ n: 1, x: 1, y: 2, colour: "#008000", joined: true }, { n: 3, x: 2, y: 1, colour: "#0000ff", hidden: true }],
  });

  it("writes each with its two sequences, look and colour, and reads it back the same", () => {
    const raw = rawObjects(graphsCard(page));
    const g = readGeoGrapher(raw);
    expect(g.lost).toBe(0);
    expect(g.customPlots).toEqual(page.customPlots);
    // Its parents the axes and the pair of sequences, which carries the plot's name.
    const plot = raw.find((o) => o.type === "graphphs")!;
    const pair = raw.find((o) => o.fields.id === plot.fields.par?.split(" ")[1])!;
    expect(pair.fields.lbl).toBe("p1");
    expect(pair.fields.par!.trim().split(" ").map((id) => raw.find((o) => o.fields.id === id)?.fields.expr)).toEqual(["u1(n)", "u2(n)"]);
    // The handheld's own range, whatever its sequences' are.
    expect([plot.fields["graphphs_e.nmin"], plot.fields["graphphs_e.nmax"]]).toEqual(["1", "99"]);
  });

  it("leaves out and counts one whose sequence isn't in the file", () => {
    const p = { ...page, customPlots: [{ n: 1, x: 1, y: 3 }, { n: 2, x: 1, y: 7 }] };
    expect(rawObjects(graphsCard(p)).some((o) => o.type === "graphphs")).toBe(false);
    expect(graphsUnwritten(p)).toEqual(["sequence", "customPlot", "customPlot"]);
  });

  it("counts one in a file that isn't of two sequences as lost", () => {
    const raw = rawObjects(graphsCard(page)).map((o) => (o.type === "graphphs" ? { ...o, fields: { ...o.fields, pre2: "" } } : o));
    const g = readGeoGrapher(raw);
    expect([g.lost, g.customPlots]).toEqual([2, []]);
  });
});

describe("differential equations", () => {
  const de = (n: number, rhs: string, more: Partial<GraphDE> = {}): GraphDE => ({ n, y: n, rhs, row: [], ...more });
  const page = graphs({
    functions: [fn(1, "x")],
    deSettings: { method: "Runge-Kutta", iterations: 4, field: "None", start: -6, end: 8, step: 0.2, resolution: 20 },
    des: [de(1, "0.2*y1*(5-y1)", { x0: -1, y0: 1 }), de(2, "ℯ^(x)-y3/2", { y: 3, x0: -1, y0: -2.5, hidden: true, colour: "Orange" })],
  });
  /** The card's objects and the system from the problem's variables, as import.ts hands them to the reader. */
  const withSystem = (p: GraphsPage, x = deSym(p)[0]?.x ?? "") => [
    ...rawObjects(graphsCard(p)),
    { type: "system", fields: { x, ...Object.fromEntries(deSym(p).slice(1).map((v) => [v.name, v.value.replace(/\uF03F/g, "ℯ")])) } },
  ];

  it("writes the system with its settings, starts and colours, and reads it back the same", () => {
    const raw = withSystem(page);
    const g = readGeoGrapher(raw);
    expect([g.lost, g.app, g.objects]).toEqual([0, "graphs", []]);
    expect(g.des).toEqual(page.des!.map(({ row: _row, ...d }) => d));
    expect(g.deSettings).toEqual(page.deSettings);
    // The system is the page's eight expressions; each equation's solutions are worked out as the page opens (stat).
    const system = raw.find((o) => o.fields.lbl === "DE1")!;
    expect(system.fields.par!.split(" ").slice(0, 3).map((id) => raw.find((o) => o.fields.id === id)?.fields.lbl)).toEqual(["y1p", "y3p", ""]);
    expect(raw.filter((o) => o.type === "diffeqfoc").map((o) => [o.fields.lbl, o.fields.asho, o.fields.stat])).toEqual([["de1_1", "1", "73744"], ["de1_2", "0", "73744"]]);
    expect(raw.filter((o) => o.type === "graphdfq")).toHaveLength(8);
  });

  it("is the problem's variables de1 and y1p", () => {
    expect(deSym(page)).toEqual([
      { t: 5, f: 0x100000, name: "de1", value: '"DIFEQ"', x: '1,0,0,−6,8,0.2,20,4,0.001,0,2,"y1,y3",1,−1,1,−2.5,1,−3,4,1,"","y1"1,2,' },
      { t: 6, name: "y1p", params: "x,y1,y3", value: "0.2*y1*(5-y1)" },
      { t: 6, name: "y3p", params: "x,y1,y3", value: "\uF03F^(x)-y3/2" },
    ]);
    // No initial condition, and a plain y, which only Axiom takes for the equation's own.
    expect(deSym(graphs({ des: [de(1, "y/x")] })).map((v) => v.x ?? v.value)).toEqual(['0,1,0,−10,10,0.1,14,1,0.001,0,1,"y1",0,1,−1,4,1,"","y1"1,2,', "y1/x"]);
  });

  it("leaves out an equation that doesn't start where the first one shown does, and a second page's other system", () => {
    const mixed = graphs({ des: [de(1, "x", { hidden: true }), de(2, "y2", { x0: 0, y0: 1 }), de(3, "y3", { x0: 2, y0: 1 }), de(4, "-x", { x0: 0, y0: 2 })] });
    expect(graphsUnwritten(mixed)).toEqual(["de", "de"]);
    // A ninth that starts where the others do has words of its own.
    expect(graphsUnwritten(graphs({ des: Array.from({ length: 10 }, (_, i) => de(i + 1, "x", { x0: i === 4 ? 1 : 0, y0: 1 })) }))).toEqual(["de", "deMany"]);
    expect(deSym(mixed).map((v) => v.name)).toEqual(["de1", "y2p", "y4p"]);
    const a = { ...page, id: 1 };
    const pages = [{ ...graphs({}), id: 9 }, a, { ...a, id: 2, window: { ...a.window, xmax: 3 } }, { ...a, id: 3, deSettings: undefined }, { ...mixed, id: 4 }];
    expect([...otherSystems(pages)]).toEqual([3, 4]);
    // A page kept as the file had it has the file's own system, wherever it is.
    expect([...otherSystems([...pages.slice(1), { ...mixed, id: 5, xml: "<card/>" }])]).toEqual([1, 2, 3]);
  });

  it("counts what it can't show of a handheld's system", () => {
    const two = graphs({ des: [de(1, "y2", { x0: 0, y0: 2 }), de(2, "-y1", { x0: 0, y0: 0 })] });
    // A direction field on y1 and y2 for axes, and a second initial condition; each equation uses the other's y.
    const g = readGeoGrapher(withSystem(two, '0,2,1,−10,10,0.1,14,1,0,0,2,"y1,y2",2,0,1,2,3,0,4,1,−3,1,1,"y1","y2"1,2,'));
    expect([g.lost, g.unshown]).toEqual([0, 4]);
    expect(g.des.map((d) => [d.rhs, d.x0, d.y0])).toEqual([["y2", 0, 2], ["-y1", 0, 0]]);
    expect(g.deSettings?.field).toBe("None");
    // A y named by the student gets a number.
    const raw = withSystem(graphs({ des: [de(1, "p*y1")] }), '0,1,0,−10,10,0.1,14,1,0.001,0,1,"p",0,1,−1,4,1,"","p"1,2,').map((o) => (o.type === "system" ? { ...o, fields: { x: o.fields.x!, pp: "p*(1-p)" } } : o));
    expect(readGeoGrapher(raw).des).toMatchObject([{ n: 1, y: 1, rhs: "y1*(1-y1)" }]);
    // No system in the problem's variables: nothing to draw, and it's counted.
    const none = readGeoGrapher(rawObjects(graphsCard(page)));
    expect([none.lost, none.des]).toEqual([1, []]);
  });

  // Every x₀, then y1's, then y2's: (0, 2), (1, 3) and (2, −1) for y1, all from 0 for y2. Checked on a real CX II CAS.
  const kept = '1,2,1,−5,8,0.2,14,1,0.005,3,2,"y1,y2",3,0,1,2,2,3,−1,0,0,4,1,−1,1,1,"y1","y2"1,2,';
  const spiral = graphs({ des: [de(1, "y2", { x0: 0, y0: 2 }), de(2, "-y1", { x0: 0, y0: 0 })] });
  /** The page a file with that system opens as. */
  const opened = (x = kept) => {
    const g = readGeoGrapher(withSystem(spiral, x));
    return graphs({ des: g.des.map((d) => ({ ...d, row: [] })), deSettings: g.deSettings });
  };

  it("keeps what it doesn't show of the system through an edit elsewhere on the page", () => {
    const p = opened();
    expect(p.des!.map((d) => [d.x0, d.y0, d.starts])).toEqual([[0, 2, [{ x0: 1, y0: 3 }, { x0: 2, y0: -1 }].map((s, i) => ({ ...s, look: { alco: ["65791", "16646144"][i] } }))], [0, 0, [{ x0: 1, y0: 0 }, { x0: 2, y0: 4 }].map((s, i) => ({ ...s, look: { alco: ["65791", "16646144"][i] } }))]]);
    expect(p.deSettings).toMatchObject({ tolerance: 0.005, direction: 3, axes: ["y1", "y2"] });
    expect(graphsUnwritten(p)).toEqual([]);
    expect(deSym({ ...p, functions: [fn(1, "x")] })[0]!.x).toBe(kept);
    // A y1′ on an axis, and one in x.
    for (const axes of ['0,−1,1,2,"y2","y1"1,2,', '1,−1,4,1,"","y2"1,2,']) {
      const x = kept.replace(/1,−1,1,1,"y1","y2"1,2,$/, axes);
      expect(deSym(opened(x))[0]!.x).toBe(x);
    }
  });

  it("draws each further solution, and one family for axes of its own", () => {
    const p = opened();
    p.des![0]!.starts![0]!.look = { alco: "16646144", adcn: "1" };
    const drawn = (q: GraphsPage) => {
      const raw = rawObjects(graphsCard(q));
      return raw.filter((o) => o.type === "graphdfq").map((g) => {
        const of = (type: string) => raw.find((o) => o.type === type && o.fields.par?.trim() === g.fields.id)!.fields;
        return [of("label").chrs!.replace(/^1 1 3 0 0 0 ?/, ""), of("point").asho, of("point")["pton_gdfq_it.xic"], of("point")["pton_gdfq_it.yic"], g.fields.alco, g.fields.adcn];
      });
    };
    expect(drawn(p).map((g) => g.slice(0, 2))).toEqual([["(y1_1,y2_1)", "1"], ["(y1_2,y2_2)", "1"], ["(y1_3,y2_3)", "1"], ["", "0"]]);
    const plain = drawn({ ...p, deSettings: undefined });
    expect(plain).toHaveLength(8);
    expect(plain[1]).toEqual(["y1_2", "1", "1", "3", "16646144", "1"]);
    expect(plain[6]!.slice(0, 4)).toEqual(["y2_3", "1", "2", "4"]);
  });

  it("gives an equation added since a start of 0 in the further initial conditions, as the handheld does", () => {
    const p = opened();
    const more = { ...p, des: [...p.des!, de(3, "x", { x0: 0, y0: 1 })] };
    expect(deSym(more)[0]!.x).toContain('3,"y1,y2,y3",3,0,1,2,2,3,−1,0,0,4,1,0,0,');
    // The student's own start taken away: the others stay.
    const without = { ...p, des: p.des!.map(({ x0: _x, y0: _y, ...d }) => d) };
    expect(deSym(without)[0]!.x).toContain('2,"y1,y2",2,1,2,3,−1,0,4,');
  });

  it("goes back to x and y, and says so, when an equation the axes name can't be in the file", () => {
    const p = opened();
    const moved = { ...p, des: [p.des![0]!, { ...p.des![1]!, x0: 5 }] };
    expect(graphsUnwritten(moved)).toEqual(["de", "deAxes"]);
    expect(deSym(moved)[0]!.x).toBe('1,0,0,−5,8,0.2,14,1,0.005,0,1,"y1",3,0,1,2,2,3,−1,1,−1,4,1,"","y1"1,2,');
    // Slope, chosen in the settings, takes the direction field's place.
    expect(deSym({ ...p, deSettings: { ...p.deSettings!, field: "Slope" } })[0]!.x).toMatch(/^1,1,1,.*,0\.005,0,2,/);
    // The handheld leaves the tolerance 0 while the method is Euler; Runge-Kutta needs one.
    expect(deSym({ ...p, deSettings: { ...p.deSettings!, tolerance: 0 } })[0]!.x).toContain(",0.001,3,");
  });
});

describe("a function's Set Conditions", () => {
  const when = (text: string) => ({ text, giac: text });
  it("goes on its graph as typed, and comes back", () => {
    const p = graphs({ functions: [fn(1, "x^2", { condition: when("0<a<3"), line: when("a+6"), fill: when("4") }), fn(2, "x+1")] });
    const card = graphsCard(p);
    expect(rawObjects(card).filter((o) => o.type === "graph").map((o) => [o.fields.lhf, o.fields.dlc, o.fields.dfc])).toEqual([["0<a and a<3", "a+6", "4"], [undefined, undefined, undefined]]);
    expect(readGeoGrapher(rawObjects(card)).functions.map((f) => [f.text, f.cond])).toEqual([["x^2", { show: "0<a and a<3", line: "a+6", fill: "4" }], ["x+1", undefined]]);
    // The function itself keeps its whole domain.
    expect(graphsSym(p)[0]).toMatchObject({ name: "f1", value: "x^2" });
  });

  it("leaves a hidden graph its colours, and names the Show When that would bring it back", () => {
    const p = graphs({ functions: [fn(1, "x^2", { hidden: true, condition: when("a>0"), line: when("7") })] });
    expect(graphsUnwritten(p)).toEqual(["cond"]);
    expect(readGeoGrapher(rawObjects(graphsCard(p))).functions).toMatchObject([{ hidden: true, cond: { line: "7" } }]);
  });
});

describe("Set Conditions on everything else on a graph", () => {
  const line = { show: "a<3", line: "4", fill: "8" };
  const page = graphs({
    functions: [fn(1, "x+1")],
    relations: [{ n: 1, text: "x^2+y^2=9", op: "=", row: [], cond: line }],
    parametrics: [
      { n: 1, x: "t", y: "5", xRow: [], yRow: [], tmin: 0, tmax: 1, tstep: 0.1, cond: { line: "a+3" } },
      { n: 1, x: "6", y: "", xRow: [], yRow: [], tmin: 0, tmax: 1, tstep: 0.1, polar: true, cond: { show: "a=2" } },
    ],
    sequences: [
      { n: 1, rhs: "n", row: [], init: "", initValues: [], depth: 0, nmin: 1, nmax: 9, nstep: 1, cond: { line: "7" } },
      { n: 2, rhs: "2*n", row: [], init: "", initValues: [], depth: 0, nmin: 1, nmax: 9, nstep: 1 },
    ],
    customPlots: [{ n: 1, x: 1, y: 2, cond: { show: "a>1" } }],
    texts: [{ x: 1, y: 2, text: "hello", cond: { show: "a=2", line: "8" } }],
    labelConds: { "label:f1": { show: "a=2", line: "6" }, "label:u2": { show: "a>2" } },
    axisConds: { axes: { show: "a<5", line: "3" }, "axis:x": { show: "a>3" }, "axis:y": { show: "a>4" }, "axis:xmin": { line: "4" }, "axis:xmax": { show: "a>1" }, "axis:ymin": { line: "5" }, "axis:ymax": { line: "6" }, "axis:xscl": { line: "7" }, "axis:yscl": { show: "a=2" } },
  });
  const conds = (g: ReturnType<typeof readGeoGrapher>) => [...g.relations, ...g.parametrics, ...g.sequences, ...g.customPlots, ...g.texts].map((o) => o.cond);

  it("goes into the card as typed, and comes back", () => {
    const g = readGeoGrapher(rawObjects(graphsCard(page)));
    expect(conds(g)).toEqual([line, { line: "a+3" }, { show: "a=2" }, { line: "7" }, undefined, { show: "a>1" }, { show: "a=2", line: "8" }]);
    expect(g.labelConds).toEqual(page.labelConds);
    expect(g.axisConds).toEqual(page.axisConds);
    expect(graphsUnwritten(page)).toEqual([]);
    // The variable they read, which the handheld works them out again for as it changes.
    expect(rawObjects(graphsCard(page)).find((o) => o.fields.r_dexpr !== undefined)?.fields.expr).toBe("a");
  });

  it("an axis' name has its Line Color on the axes, as on the name it freezes the handheld", () => {
    const g = readGeoGrapher(rawObjects(graphsCard({ ...page, axisConds: { axes: { show: "a<5", line: "3" }, "axis:y": { show: "a>4", line: "a+1" } } })));
    expect(g.axisConds).toEqual({ axes: { show: "a<5", line: "a+1" }, "axis:y": { show: "a>4" } });
  });

  it("a graph, a text or a label the handheld saved while its Show When was false isn't hidden for good", () => {
    const saved = rawObjects(graphsCard(page)).map((o) => (o.fields.lhf ? { ...o, fields: { ...o.fields, asho: "0" } } : o));
    const g = readGeoGrapher(saved);
    expect(conds(g)).toHaveLength(7);
    expect([...g.relations, ...g.parametrics, ...g.customPlots].map((o) => o.hidden)).toEqual([undefined, undefined, undefined, undefined]);
    expect(g.hiddenLabels).toEqual([]);
    expect(g.axes).toBe(true);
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
  });

  it("keeps a condition with or as it is, and splits only a real chain", () => {
    expect(tiExpression("x+3|x<-4 or x>4")).toBe("piecewise(x+3,x<-4 or x>4)");
    expect(tiExpression("x|x<-1 or 1<x<3")).toBe("piecewise(x,x<-1 or 1<x and x<3)");
    expect(tiExpression("x|x>-2 xor x>1")).toBe("piecewise(x,x>-2 xor x>1)");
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
    // A list a function takes whole, or gives one element of, leaves one graph.
    expect(familyMembers("max({x,1})+{1,2,3}[2]")).toBeNull();
    expect(familyMembers("{1,2}*sum({3,4})*x")).toEqual(["1*sum({3,4})*x", "2*sum({3,4})*x"]);
    // The handheld draws no more than 16.
    expect(familyMembers(`{${Array.from({ length: 20 }, (_, i) => i)}}*x`)).toHaveLength(16);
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
      // Each curve's colour as plain 0xRRGGBB, by its own number: the first of each kind is blue.
      { t: 6, name: "f1", params: "x", value: "piecewise(x^2,x≤2)", c: 0x0000ff },
      { t: 6, name: "rel1", params: "x,y", value: "y>x-3", c: 0x0000ff },
      { t: 6, name: "x1", params: "t", value: "cos(t)", c: 0x0000ff },
      { t: 6, name: "y1", params: "t", value: "sin(t)", c: 0x0000ff },
      { t: 3, name: "a", value: "−1.5" },
    ]);
  });
});

/** What each object works out to, whatever it's called: a point, a circle …, to 6 places. */
const shapesOf = (objects: GeoObj[]) =>
  [...resolve(objects)].map(([id, s]) => JSON.stringify([objects.find((o) => o.id === id)?.hidden ?? false, s], (_, v) => (typeof v === "number" ? Number(v.toFixed(6)) + 0 : v)));

describe("drawings on a graph", () => {
  // Across and up aren't the same scale here: 0.625 and 1.875 units a centimetre.
  const window = { xmin: -4, xmax: 16, ymin: -20, ymax: 20, xscl: 2, yscl: 5 };
  const objects: GeoObj[] = [
    { id: "A", kind: "point", x: 2, y: 10, label: "A" },
    { id: "B", kind: "point", x: 1 / 3, y: -10 },
    { id: "s1", kind: "segment", a: "A", b: "B", attrs: { colour: "Red", weight: "Thick" } },
    { id: "c1", kind: "circle", centre: "A", r: 3 },
    { id: "C", kind: "point", x: 7, y: 5 },
    { id: "D", kind: "point", x: 10, y: 8 },
    { id: "E", kind: "point", x: 8, y: 10, hidden: true },
    { id: "r1", kind: "rectangle", a: "C", b: "D", c: "E" },
    { id: "s2", kind: "transform", op: "rotation", of: "s1", by: ["C"], amount: -50 },
    { id: "m1", kind: "measure", what: "area", of: ["c1"], at: { x: 5, y: -14 } },
    { id: "k1", kind: "calc", expr: "2*a", vars: { a: "m1" }, at: { x: 9, y: -9 } },
    { id: "e1", kind: "coords", of: "B", hang: { t: 0, dx: 0.5, dy: -1 } },
  ];
  const raw = (degree?: number) => rawObjects(graphsCard(graphs({ window, geo: { objects } }), degree));

  it("go in the graph's units, each free point a point of the axes, and read back the same", () => {
    const g = readGeoGrapher(raw(), undefined, Math.PI / 180);
    expect(g.lost).toBe(0);
    const read = shapesOf(g.objects);
    // The handheld's own extra points (an image's ends, a rectangle's other corner) come back too.
    for (const s of shapesOf(objects)) expect(read).toContain(s);
    const points = raw().filter((o) => o.fields.pton_axes !== undefined);
    expect(points.map((o) => [o.fields.par, o.fields["pton_axes.x"], o.fields["pton_axes.y"]])).toEqual([["1", "2", "10"], ["1", "0.3333333333333", "−10"], ["1", "7", "5"], ["1", "10", "8"], ["1", "8", "10"]]);
    expect(raw().find((o) => o.type === "circle")!.fields["circle_p.r"]).toBe("3");
  });

  it("keep where their words are, in cm from what they're about, and a label moved from its point", () => {
    const words: GeoObj[] = [
      { ...objects[0]!, labelAt: { x: -2, y: 1.5 } },
      ...objects.slice(1, 6),
      { id: "l1", kind: "line", a: "C", b: "D" },
      { id: "c2", kind: "circle", centre: "D", through: "C" },
      { id: "t1", kind: "polygon", pts: ["A", "C", "D"] },
      { id: "m1", kind: "measure", what: "length", of: ["s1"], hang: { t: 0.25, dx: 0.5, dy: -0.25 } },
      { id: "m2", kind: "measure", what: "area", of: ["c2"], hang: { t: 1, dx: 0, dy: 0 } },
      { id: "m3", kind: "measure", what: "area", of: ["t1"], hang: { t: 1.5, dx: 0, dy: 0 } },
      { id: "m4", kind: "measure", what: "angle", of: ["A", "C", "D"], hang: { t: 1, dx: 0.2, dy: -0.3 } },
      { id: "e1", kind: "coords", of: "B", hang: { t: 0, dx: 0.5, dy: -1 } },
      { id: "e2", kind: "coords", of: "l1", hang: { t: 2, dx: 0, dy: 0 } },
      { id: "e3", kind: "coords", of: "c1", hang: { t: -0.5, dx: 0, dy: 0 } },
    ];
    const near = (h: object) => Object.fromEntries(Object.entries(h).map(([k, v]) => [k, expect.closeTo(v as number, 6)]));
    const views: Partial<GraphsPage>[] = [{}, { view: "plane" }, { view: "plane", hideAnalytic: false }];
    for (const view of views) {
      const card = graphsCard(graphs({ window, functions: [fn(1, "x")], geo: { objects: words }, ...view }), Math.PI / 180);
      const fig = { type: "fig", fields: Object.fromEntries(find(parse(card), "fig")!.kids.filter((k) => !k.kids.length).map((k) => [k.name, textOf(k).trim()])) };
      const read = readGeoGrapher([...rawObjects(card), fig], undefined, Math.PI / 180);
      expect(read.objects.flatMap((o) => (o.hang ? [o.hang] : []))).toEqual(words.flatMap((o) => (o.hang ? [near(o.hang)] : [])));
      expect(read.objects.find((o) => o.label === "A")!.labelAt).toEqual(near({ x: -2, y: 1.5 }));
    }
  });

  it("measure in u, as the handheld does on a graph", () => {
    const area = raw().find((o) => o.fields.area_c !== undefined)!;
    const text = raw().find((o) => o.type === "text" && o.fields.par?.split(" ")[0] === area.fields.id)!;
    expect(text.fields.chrs).toBe("1 1 1 0 0 1 28.27 u²");
    // Its box's top left corner, in cm: half its width left of the middle.
    const at = toPage(window, { x: 5, y: -14 });
    expect(Number(text.fields.x)).toBeCloseTo(at.x - textWidth("28.27 u²") / 2, 9);
    // It hangs on the axes there, in their units, so Plane Geometry leaves it out.
    expect([text.fields.par, Number(text.fields["an_text_.px"])]).toEqual([`${area.fields.id} 1`, expect.closeTo(5 - (textWidth("28.27 u²") / 2) * (20 / 32), 9)]);
  });

  it("go with the plane's, each on its own surface, in the view the page is in", () => {
    const on = { plane: true as const };
    const objects: GeoObj[] = [
      { id: "A", kind: "point", x: 3, y: 4, ...on },
      { id: "B", kind: "point", x: 0, y: 0, ...on },
      { id: "m1", kind: "measure", what: "length", of: ["A", "B"], ...on },
      { id: "C", kind: "point", x: 3, y: 4 },
      { id: "D", kind: "point", x: 0, y: 8 },
      { id: "m2", kind: "measure", what: "length", of: ["C", "D"], at: { x: 1, y: 2 } },
    ];
    const texts = [{ x: 1, y: 2, text: "on the graph" }, { x: -9, y: 3, text: "on the plane", ...on }];
    // fsmo and mode: 0 and 1 the graph over the whole page, 1 and 2 the plane alone, 1 and 0 the plane with the analytic window on it (checked on a real CX II CAS).
    const views: [Partial<GraphsPage>, string, string, boolean | undefined][] = [
      [{}, "0", "1", undefined],
      [{ view: "plane", hideAnalytic: true, axes: false }, "1", "2", true],
      [{ view: "plane", hideAnalytic: false }, "1", "0", false],
    ];
    // Zoomed in on the plane too, where a text's box is that much smaller.
    for (const [w, [view, fsmo, mode, hideAnalytic]] of [32, 20].flatMap((w) => views.map((v) => [w, v] as const))) {
      const card = graphsCard(graphs({ window, functions: [fn(1, "x")], plane: { x: 2, y: -1, w }, geo: { objects }, texts, ...view }));
      const objs = rawObjects(card);
      const fig = { type: "fig", fields: Object.fromEntries(find(parse(card), "fig")!.kids.filter((k) => !k.kids.length).map((k) => [k.name, textOf(k).trim()])) };
      expect([objs.find((o) => o.type === "axes_system")!.fields.fsmo, fig.fields.mode]).toEqual([fsmo, mode]);
      const read = readGeoGrapher([...objs, fig]);
      expect(read.lost).toBe(0);
      expect(read.functions).toEqual([expect.objectContaining({ text: "x" })]);
      expect(read.hideAnalytic).toBe(hideAnalytic);
      expect(read.plane).toMatchObject({ x: expect.closeTo(2, 6), y: expect.closeTo(-1, 6), w: expect.closeTo(w, 6) });
      for (const k of ["xmin", "xmax", "ymin", "ymax"] as const) expect(read.window[k]).toBeCloseTo(window[k], 6);
      const said = (o: GeoObj) => (o.kind === "point" ? [Boolean(o.plane), Number(o.x.toFixed(6)) + 0, Number(o.y.toFixed(6)) + 0] : [Boolean(o.plane)]);
      expect(read.objects.map(said)).toEqual([[true, 3, 4], [true, 0, 0], [true], [false, 3, 4], [false, 0, 8], [false]]);
      const at = (read.objects.at(-1) as { at: { x: number; y: number } }).at;
      expect([at.x, at.y]).toEqual([expect.closeTo(1, 6), expect.closeTo(2, 6)]);
      expect(read.texts.map((t) => [t.text, Boolean(t.plane), Number(t.x.toFixed(6)), Number(t.y.toFixed(6))])).toEqual([["on the graph", false, 1, 2], ["on the plane", true, -9, 3]]);
    }
  });

  it("turn by a typed angle in degrees whatever the document graphs in", () => {
    for (const [degree, num] of [[Math.PI / 180, "−0.8726646259972"], [1, "−50"], [10 / 9, "−55.5555555555556"]] as const) {
      const n = raw(degree).find((o) => o.fields.num_ !== undefined)!;
      expect([n.fields.num, n.fields.tge]).toEqual([num, "−50°"]);
      expect(readGeoGrapher(raw(degree), undefined, degree).objects.find((o) => o.kind === "transform" && o.op === "rotation")).toMatchObject({ op: "rotation", amount: -50 });
    }
  });
});

describe("the card's pieces", () => {
  it("writes numbers with U+2212 and colours with red's low bit flipped", () => {
    expect([ggNum(-2.5), ggNum(1 / 3), ggNum(12345.678), ggNum(1e-13)]).toEqual(["−2.5", "0.3333333333333", "12345.678", "1\uF000−13"]);
    expect([ggColour("#0000ff"), ggColour("#ff0000"), ggColour("#000000")]).toEqual([65791, 16646144, 65536]);
    // A curve in the handheld's own shades, on the card and as its variable's: any other turns black once a slider redraws it.
    const p = graphs({ functions: ["Teal", "#993300", "#555555", "Red"].map((colour, i) => ({ n: i + 1, text: "k*x", row: [], attrs: { colour } })) });
    expect(graphsSym(p).map((v) => v.c)).toEqual([0x1e90ff, 0x993300, 0x555555, 0xff0000]);
    expect([...graphsCard(p).matchAll(/<gg:acol>(\d+)<\/gg:acol><gg:relv>[^<]*<\/gg:relv><gg:lbl>f\d<\/gg:lbl><gg:stat>8208</g)].map((m) => Number(m[1]))).toEqual([0x1f90ff, 0x9a3300, 0x565555, 0xfe0000]);
    expect(readGeoGrapher(rawObjects(graphsCard(p))).functions.map((g) => g.attrs?.colour)).toEqual(["Teal", "Brown", "#555555", "Red"]);
  });

  it("carry a page from before in the colours it had, and a new one's in the handheld's", () => {
    const over: Partial<GraphsPage> = {
      functions: [1, 2, 3].map((n) => fn(n, `x+${n}`)),
      relations: [{ n: 1, text: "x=2", row: [], op: "=" }],
      scatters: [{ n: 3, x: "a", y: "b" }],
    };
    const colours = (p: GraphsPage) => {
      const g = readGeoGrapher(rawObjects(graphsCard(p)));
      return [...g.functions.map((f) => f.attrs?.colour), g.relations[0]!.colour];
    };
    // Read back, only what isn't the number's own colour is kept: f3's green, and rel1's orange, after the three functions.
    expect(colours(graphs({ ...over, numbered: undefined }))).toEqual([undefined, undefined, "Green", "Orange"]);
    expect(colours(graphs(over))).toEqual([undefined, undefined, undefined, undefined]);
    expect(graphsSym(graphs(over)).map((v) => v.c)).toEqual([0x0000ff, 0xff0000, 0, 0x0000ff]);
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
    // A recursive sequence from before n=0: the handheld would start it again at 0.
    expect(graphsUnwritten(graphs({ sequences: [seq(1, "u1(n-1)/2", "8", [8], { nmin: -5 }), seq(2, "n-1", "", [], { nmin: -5 }), seq(3, "u3(n-1)/2", "8", [8], { nmin: 0 })], geo: { objects: [{ id: "A", kind: "point", x: 0, y: 0 }, { id: "c1", kind: "circle", centre: "A", r: 1 }] } }))).toEqual(["sequence"]);
    // A drawing whose condition the handheld would show it by is named as on a Geometry page.
    expect(graphsUnwritten(graphs({ geo: { objects: [{ id: "A", kind: "point", x: 0, y: 0, hidden: true, cond: { show: "a>1" } }] } }))).toEqual(["cond"]);
  });
});

describe("a relation the handheld draws from its solution", () => {
  const value = (relation: string, x: number) => {
    const r = solvedRelation(relation);
    return r && [r.for, Math.round(evalNumber(r.text, { x, y: x, a: 2 }, "rad") * 1e9) / 1e9];
  };
  it("is solved for y, or else for x", () => {
    expect(value("y=x^2/4-3", 4)).toEqual(["y", 1]);
    expect(value("x+2y=4", 1)).toEqual(["y", 1.5]);
    expect(value("x^2+y=4", 3)).toEqual(["y", -5]);
    expect(value("a*x-y/3=1", 2)).toEqual(["y", 9]);
    expect(value("x=2", 7)).toEqual(["x", 2]);
    expect(value("y^2=6*x", 3)).toEqual(["x", 1.5]);
    expect(value("(y-1)^2=6*(x+2)", 7)).toEqual(["x", 4]);
  });
  it("isn't for a curve that's neither, which the handheld works out", () => {
    for (const r of ["x^2+y^2=4", "x*y=4", "x*y+y=4", "y^2-x^3=1", "y>x-3"]) expect(solvedRelation(r)).toBeNull();
  });
  it("goes in the card as x=… with the relation as it was typed", () => {
    const e = rawObjects(graphsCard(graphs({ relations: [{ n: 1, text: "y^2=6*x", row: [], op: "=" }] }))).find((o) => o.fields.lbl === "rel1")!.fields;
    expect(e).toMatchObject({ expr: "y^2=6*x", xtpe: "2" });
    expect(readGeoGrapher(rawObjects(graphsCard(graphs({ relations: [{ n: 1, text: "y^2=6*x", row: [], op: "=" }] })))).relations[0]!.text).toBe("y^2=6*x");
  });
});

describe("what Analyze Graph marked", () => {
  const functions = [fn(1, "x^2-3"), fn(2, "2*x+1")];
  const zero = { kind: "point" as const, fn: 1, x: Math.sqrt(3), y: 3.9968028886506e-13, title: "zero", within: [1, 3] as [number, number] };
  const marks: GraphsPage["marks"] = [
    zero,
    { kind: "point", fn: 1, x: 0, y: -3, title: "minimum", within: [-2, 2] },
    { kind: "point", fn: 1, x: 1 + Math.sqrt(5), y: 3 + 2 * Math.sqrt(5), title: "intersection", within: [2, 5], other: 2 },
    { kind: "area", fn: 1, a: 2, b: 4, value: 38 / 3 },
    { kind: "area", fn: 1, a: -1, b: 1, value: 22 / 3, other: 2 },
  ];

  it("comes back the same, with the point and the numbers the handheld keeps it as not read as a drawing", () => {
    const page = graphs({ functions, marks });
    const raw = rawObjects(graphsCard(page));
    const g = readGeoGrapher(raw);
    expect(g.marks).toHaveLength(marks.length);
    g.marks.forEach((m, i) => {
      const want = marks[i]!;
      expect(m).toEqual(Object.fromEntries(Object.entries(want).map(([k, v]) => [k, typeof v === "number" && !Number.isInteger(v) ? expect.closeTo(v, 11) : v])));
    });
    expect(g.objects).toEqual([]);
    expect(g.lost).toBe(0);
    expect(graphsUnwritten(page)).toEqual([]);
    // The handheld works each out again from its graphs, so the kinds and bounds are what it needs right.
    expect(raw.filter((o) => o.fields.pgrng !== undefined || o.fields.pggrng !== undefined).map((o) => [o.fields["pgrng.poi"] ?? o.fields["pggrng.poi"], o.fields["pgrng.min"] ?? o.fields["pggrng.min"]])).toEqual([["1", "1"], ["2", "−2"], ["5", "2"]]);
  });

  it("gives a mark from before its bounds were kept ones close about it", () => {
    const [m] = readGeoGrapher(rawObjects(graphsCard(graphs({ functions, marks: [{ ...zero, within: undefined }] })))).marks;
    expect(m).toMatchObject({ title: "zero", within: [expect.closeTo(Math.sqrt(3) - 0.1, 9), expect.closeTo(Math.sqrt(3) + 0.1, 9)] });
  });

  it("counts the marks the card can't hold: an old ellipse's third vertex, one on a whole family, and an intersection with no second graph", () => {
    const vertex = (x: number, y: number) => ({ kind: "point" as const, fn: 0, x, y, title: "vertex", rel: 1 });
    const page = graphs({
      functions: [...functions, fn(3, "{1,2}*x")],
      relations: [{ n: 1, text: "x^2/9+y^2/4=1", row: [], op: "=" }],
      marks: [
        vertex(3, 0),
        vertex(-3, 0),
        vertex(0, 2),
        { kind: "point", fn: 3, x: 0, y: 0, title: "zero" },
        { kind: "point", fn: 1, x: 3, y: 6, title: "intersection" },
        zero,
      ],
    });
    expect(graphsUnwritten(page)).toEqual(["mark", "mark", "mark"]);
    expect(readGeoGrapher(rawObjects(graphsCard(page))).marks).toHaveLength(3);
  });

  it("holds what's marked on a family's graphs, each on its own", () => {
    const family = [fn(1, "{1,2,3}*x-2"), fn(2, "x^2-2")];
    const on: GraphsPage["marks"] = [
      { kind: "point", fn: 1.002, x: 1, y: 0, title: "zero", within: [-1, 3] },
      { kind: "slope", fn: 1.001, x: 6, y: 4, value: 1 },
      { kind: "point", fn: 1.003, x: 3, y: 7, title: "intersection", within: [2, 5], other: 2 },
      { kind: "area", fn: 1.001, a: -2, b: 0, value: 4, other: 1.003 },
    ];
    const page = graphs({ functions: family, marks: on });
    const g = readGeoGrapher(rawObjects(graphsCard(page)));
    expect(g.marks).toEqual(on.map((m) => ("y" in m ? { ...m, x: expect.closeTo(m.x, 9), y: expect.closeTo(m.y, 9) } : m)));
    expect(g.functions.map((f) => f.text)).toEqual(["{1,2,3}*x-2", "x^2-2"]);
    expect([g.objects, g.lost, graphsUnwritten(page)]).toEqual([[], 0, []]);
    expect(on.map((m) => onItsGraph(m, family, 1))).toEqual([true, true, true, true]);
    expect(onItsGraph({ ...on[0]!, fn: 1.003 } as (typeof on)[0], family, 1)).toBe(false);
  });

  it("writes a family whose list is in a variable once it's been drawn, marks and all", () => {
    const zero = { kind: "point" as const, fn: 1.002, x: 1, y: 0, title: "zero", within: [0, 2] as [number, number] };
    const page = graphs({ functions: [fn(1, "a*x-2"), fn(2, "x^2")], families: { 1: 3 }, marks: [zero] });
    const g = readGeoGrapher(rawObjects(graphsCard(page)));
    expect(g.functions.map((f) => f.text)).toEqual(["a*x-2", "x^2"]);
    expect([g.families, g.marks.map((m) => "fn" in m && m.fn), g.lost, graphsUnwritten(page)]).toEqual([{ 1: 3 }, [1.002], 0, []]);
  });

  it("holds dy/dx: the point on the graph and the slope there", () => {
    const slope = { kind: "slope" as const, fn: 1, x: 1.5, y: -0.75, value: 3 };
    const page = graphs({ functions, marks: [slope] });
    const g = readGeoGrapher(rawObjects(graphsCard(page)));
    expect(g.marks).toEqual([{ ...slope, y: expect.closeTo(-0.75, 11) }]);
    expect([g.objects, g.lost, graphsUnwritten(page)]).toEqual([[], 0, []]);
    expect(onItsGraph(slope, functions, 1)).toBe(true);
    expect(onItsGraph(slope, [fn(1, "x^2")], 1)).toBe(false);
  });

  it("leaves a result with something hidden or its label gone to be read as points", () => {
    const raw = rawObjects(graphsCard(graphs({ functions, marks: [zero] })));
    const label = raw.findIndex((o) => "an_text_" in o.fields);
    expect(readGeoGrapher(raw.filter((_, i) => i !== label)).marks).toEqual([]);
    const hidden = raw.map((o) => ("pgrng" in o.fields ? { ...o, fields: { ...o.fields, asho: "0" } } : o));
    expect(readGeoGrapher(hidden).marks).toEqual([]);
  });

  it("isn't shown where its graph has moved away from it, as the handheld hides it", () => {
    expect(onItsGraph(zero, functions, 1)).toBe(true);
    expect(onItsGraph(zero, [fn(1, "x^2-5")], 1)).toBe(false);
    expect(onItsGraph(marks[2]!, [fn(1, "x^2-3"), fn(2, "x")], 1)).toBe(false);
    // A function this can't work out is taken at the file's word.
    expect(onItsGraph(zero, [fn(1, "g(x)")], 1)).toBe(true);
  });
});

describe("what Analyze Conics marked", () => {
  /** The page once each item that applies has been picked, as the shell keeps the results. */
  const analyzed = (text: string, terms: number[]) => {
    const k = exactConic(terms.map(whole))!;
    const of = { fn: 0, rel: 1 };
    const marks = (["center", "vertices", "foci", "axes", "directrix", "asymptotes", "radius", "eccentricity", "latus"] as const).flatMap((f): GraphsPage["marks"] => {
      const r = feature(k, f);
      if (!r) return [];
      return [
        ...r.points.map((q, i) => ({ kind: "point" as const, ...of, ...q, i })),
        ...r.lines.map((q, i) => ({ kind: "line" as const, rel: 1, ...q, i })),
        ...r.chords.map((q, i) => ({ kind: "chord" as const, rel: 1, ...q, i })),
        ...r.values.map((q) => ({ kind: "value" as const, rel: 1, ...q, at: [-7, 5] as [number, number] })),
      ];
    });
    return graphs({ relations: [{ n: 1, text, row: [], op: "=" }], marks });
  };
  /** A line's a, b and c with its largest 1, as its equation can only give them to a factor. */
  const scaled = (m: GraphsPage["marks"][number]) => {
    if (m.kind !== "line") return m;
    const by = Math.abs(m.b) > 1e-9 ? m.b : m.a;
    return { ...m, a: m.a / by, b: m.b / by, c: m.c / by };
  };
  const close = (v: unknown): unknown =>
    typeof v === "number" ? expect.closeTo(v, 9) : Array.isArray(v) ? v.map(close) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, close(x)])) : v;

  const conics: [string, string, number[]][] = [
    ["an ellipse", "x^2/16+y^2/9=1", [9, 0, 16, 0, 0, -144]],
    ["a hyperbola", "x^2/4-y^2/9=1", [9, 0, -4, 0, 0, -36]],
    ["a parabola", "y=x^2/4-3", [1, 0, 0, 0, -4, -12]],
    ["a circle", "(x-1)^2+(y+2)^2=9", [1, 0, 1, -2, 4, -4]],
  ];
  it.each(conics)("comes back the same: %s", (_, text, terms) => {
    const page = analyzed(text, terms);
    const g = readGeoGrapher(rawObjects(graphsCard(page)));
    const order = (m: GraphsPage["marks"][number]) => JSON.stringify([m.kind, "title" in m && m.title, "i" in m && m.i]);
    const sorted = (ms: GraphsPage["marks"]) => ms.map(scaled).sort((a, b) => order(a).localeCompare(order(b)));
    expect(sorted(g.marks)).toEqual(sorted(page.marks).map(close));
    expect([g.objects, g.lost, graphsUnwritten(page)]).toEqual([[], 0, []]);
  });

  it("comes back beside a family with marks, a polar curve and a drawing, nothing taken for another's", () => {
    const hyperbola = analyzed("x^2/4-y^2/9=1", [9, 0, -4, 0, 0, -36]);
    const own: GraphsPage["marks"] = [
      { kind: "point", fn: 1.002, x: 1, y: 0, title: "zero", within: [0, 2] },
      { kind: "slope", fn: 2, x: 3, y: -4, value: 1 / 3 },
    ];
    const page: GraphsPage = {
      ...hyperbola,
      functions: [fn(1, "a*x-2"), fn(2, "x/3-5")],
      families: { 1: 3 },
      parametrics: [{ n: 1, x: "1+cos(θ)", y: "", xRow: [], yRow: [], tmin: 0, tmax: 6.28, tstep: 0.13, polar: true }],
      marks: [...own, ...hyperbola.marks],
      geo: { objects: [{ id: "A", kind: "point", x: -8, y: -5 }, { id: "B", kind: "point", x: -5, y: -3 }, { id: "s", kind: "segment", a: "A", b: "B" }], tool: null, sel: null },
    };
    const g = readGeoGrapher(rawObjects(graphsCard(page)));
    expect([g.functions.map((f) => f.text), g.families, g.relations.length, g.parametrics.map((c) => c.x), g.lost, graphsUnwritten(page)]).toEqual([["a*x-2", "x/3-5"], { 1: 3 }, 1, ["1+cos(θ)"], 0, []]);
    expect(g.marks.slice(0, 2)).toEqual([own[0], expect.objectContaining({ kind: "slope", fn: 2, x: 3 })]);
    expect(g.marks.length).toBe(page.marks.length);
    expect(g.marks.slice(2).every((m) => "rel" in m && m.rel === 1)).toBe(true);
    expect(g.objects.map((o) => o.kind)).toEqual(["point", "point", "segment"]);
  });

  it("draws an Approximate file's lines where they are, not where their rounded equations say", () => {
    const rounded = (text: string, terms: number[], decimals: string[], title: string) => {
      const page = analyzed(text, terms);
      let n = 0;
      const marks = page.marks.filter((m) => m.kind === "line" && m.title === title).map((m) => ({ ...m, text: decimals[n++]! }));
      return readGeoGrapher(rawObjects(graphsCard({ ...page, marks }))).marks.map(scaled);
    };
    const x = 7 / Math.sqrt(3);
    expect(rounded("x^2/7+y^2/4=1", [4, 0, 7, 0, 0, -28], ["x=-4.041", "x=4.041"], "directrix")).toEqual([
      expect.objectContaining({ a: 1, b: 0, c: expect.closeTo(-x, 11), text: "x=-4.041" }),
      expect.objectContaining({ a: 1, b: 0, c: expect.closeTo(x, 11), text: "x=4.041" }),
    ]);
    const m = Math.sqrt(3 / 5);
    expect(rounded("x^2/5-y^2/3=1", [3, 0, -5, 0, 0, -15], ["y=-0.7746*x", "y=0.7746*x"], "asymptote").map((l) => "a" in l && l.a).sort()).toEqual([-m, m].map((v) => expect.closeTo(v, 11)));
    // An equation that isn't one of its lines is taken at its word.
    expect(rounded("x^2/7+y^2/4=1", [4, 0, 7, 0, 0, -28], ["x=-3.9", "x=3.9"], "directrix")).toEqual([expect.objectContaining({ c: -3.9 }), expect.objectContaining({ c: 3.9 })]);
  });

  it("leaves out a parabola's second directrix, which the handheld keeps with no equation", () => {
    const raw = rawObjects(graphsCard(analyzed("y=x^2/4-3", [1, 0, 0, 0, -4, -12])));
    const line = raw.find((o) => o.type === "line" && o.fields.par?.trim() === raw.find((q) => "conic_directx" in q.fields)!.fields.id)!;
    const label = raw.find((o) => o.type === "text" && o.fields.par?.includes(` ${line.fields.id} `))!;
    const g = readGeoGrapher([
      ...raw,
      { ...line, fields: { ...line.fields, id: "900", "obj_seq.i": "1" } },
      { ...label, fields: { ...label.fields, id: "901", par: label.fields.par!.replace(` ${line.fields.id} `, " 900 "), chrs: "1 1 2 1 0 0 y=1.*undef\n" } },
    ]);
    expect(g.marks.filter((m) => "title" in m && m.title === "directrix")).toEqual([expect.objectContaining({ text: "y=-4", i: 0 })]);
    expect([g.objects, g.lost]).toEqual([[], 0]);
  });

  it("places a value from where the handheld starts to draw the conic, which it measures from", () => {
    const off = (page: GraphsPage) => {
      const f = rawObjects(graphsCard(page)).find((o) => o.type === "text" && o.fields["an_text_.px"] === "−7")!.fields;
      const n = (s: string | undefined) => Number(s!.replace("−", "-"));
      // 1.6 cm to a unit in this window.
      return [-7 - n(f["an_text_.dx"]) / 1.6, 5 - n(f["an_text_.dy"]) / 1.6].map((v) => Math.round(v * 1e6) / 1e6 + 0);
    };
    const at = conics.map(([, text, terms]) => off({ ...analyzed(text, terms), marks: analyzed(text, terms).marks.filter((m) => m.kind === "value" && m.title === "eccentricity") }));
    expect(at).toEqual([[4, 0], [2, 0], [0, -3], [4, -2]]);
  });

  it("isn't written for a value with no place of its own, from before it had one", () => {
    const page = graphs({ relations: [{ n: 1, text: "x^2+y^2=9", row: [], op: "=" }], marks: [{ kind: "value", rel: 1, title: "radius", value: 3 }] });
    expect(graphsUnwritten(page)).toEqual(["mark"]);
  });
});
