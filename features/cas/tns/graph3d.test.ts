// SPDX-License-Identifier: GPL-3.0-or-later
// 3D Graphing in the Graphs card, written and read back: Axiom-made pages only (no TI document's content).
import { describe, expect, it } from "vitest";
import { PALETTE } from "../lists/lists-menu";
import { newPage, type GraphsPage } from "../state/document";
import { readGeoGrapher, type RawObj } from "./geographer";
import { GgObjects, graphsCard, graphsSym, graphsUnwritten } from "./geographer-write";
import { objects3d } from "./graph3d";

const graphs = (over: Partial<GraphsPage>): GraphsPage => ({ ...(newPage("graphs", 1) as GraphsPage), editing: null, view: "3d", ...over });

/** The card's objects as import.ts hands them to the reader, its mode among the figure's fields. */
function raw(p: GraphsPage): RawObj[] {
  const xml = graphsCard(p);
  const unesc = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();
  const objs = [.../<gg:objs>(.*)<\/gg:objs>/s.exec(xml)![1]!.matchAll(/<gg:(\w+)><gg:id>(\d+)<\/gg:id>(.*?)<\/gg:\1>/gs)].map(([, type, id, body]) => {
    const fields: Record<string, string> = { id: id! };
    for (const [, k, v] of body!.matchAll(/<gg:(\w+)>((?:<gg:(\w+)>[^<]*<\/gg:\3>)*|[^<]*)<\/gg:\1>/g)) {
      fields[k!] = unesc(v!.replace(/<[^>]*>/g, ""));
      for (const [, kk, vv] of v!.matchAll(/<gg:(\w+)>([^<]*)<\/gg:\1>/g)) fields[`${k}.${kk}`] = unesc(vv!);
    }
    return { type: type!, fields };
  });
  const mode = /<gg:mode>(\d)<\/gg:mode>/.exec(xml)?.[1];
  return [...objs, { type: "fig", fields: mode ? { mode } : {} }];
}
const strip = <T extends { row?: unknown; rows?: unknown }>(s: T) => {
  const { row: _row, rows: _rows, ...rest } = s;
  return rest;
};

describe("surfaces", () => {
  const page = graphs({
    functions: [{ n: 1, text: "x^2", row: [] }],
    surfaces: [
      { n: 1, text: "x*y/5", row: [] },
      { n: 2, text: "3-x^2/4", row: [], hidden: true, look: { style: "wire", line: "#ff0000", xres: 11, yres: 9, noLabel: true } },
      { n: 4, text: "k", row: [], look: { style: "surface", fill: "#ffff00", bottom: "#008000", transparency: 0, shading: 80 } },
      { n: 5, text: "x", row: [], look: { vary: "steepness", when: { text: "k>2", giac: "k>2" } } },
    ],
    psurfaces: [{ n: 1, texts: ["2*cos(t)", "2*sin(t)", "u"], rows: [], range: [0, 6.2831853071796, -3, 2], look: { vary: "height", xres: 25 } }],
  });

  it("come back as they were, looks and all, with the page's 2D graphs", () => {
    const g = readGeoGrapher(raw(page));
    expect(g.lost).toBe(0);
    expect(g.functions.map((f) => f.text)).toEqual(["x^2"]);
    expect(g.shown3d).toBe(true);
    expect(g.view3d).toBeUndefined();
    // A Show When's engine form is worked out again as the page is opened (import.ts).
    expect(g.surfaces).toEqual(page.surfaces!.map(strip).map((s) => (s.look?.when ? { ...s, look: { ...s.look, when: { text: "k>2", giac: "" } } } : s)));
    expect(g.psurfaces).toEqual(page.psurfaces!.map(strip));
  });

  it("keep their Mesh, Top and Bottom Color as typed, with the variables they read, and aren't hidden for good by Show When", () => {
    const e = (text: string) => ({ text, giac: "" });
    const look = { when: e("k>2"), by: { line: e("a+4"), fill: e("7"), bottom: e("a+1") } };
    const saved = raw(graphs({ surfaces: [{ n: 1, text: "x", row: [], look }] })).map((o) => (o.type === "graph3d" ? { ...o, fields: { ...o.fields, asho: "0" } } : o));
    expect(readGeoGrapher(saved).surfaces).toEqual([{ n: 1, text: "x", look }]);
    expect(saved.find((o) => o.fields.r_dexpr !== undefined)?.fields.expr).toBe("a+k");
  });

  it("keep every colour of the palette, and the wire in one the handheld draws", () => {
    for (const [, hex] of PALETTE) {
      const cards = raw(graphs({ surfaces: [{ n: 3, text: "1", row: [], look: { line: hex, fill: hex } }] }));
      expect(readGeoGrapher(cards).surfaces[0]!.look ?? {}).toEqual({ ...(hex === "#000000" ? {} : { line: hex }), ...(hex === "#000000" ? {} : { fill: hex }) });
      const [graph, label] = ["graph3d", "lbl_g3d"].map((k) => cards.find((o) => o.type === k || k in o.fields)!.fields);
      expect(label!.atco).toBe(graph!.alco);
    }
    // Any other goes as it is, drawn in the nearest one there.
    const cards = raw(graphs({ surfaces: [{ n: 1, text: "1", row: [], look: { line: "#00ff00" } }] }));
    expect(cards.find((o) => "lbl_g3d" in o.fields)!.fields.atco).toBe(String(0x008000 ^ 0x010000));
    expect(readGeoGrapher(cards).surfaces[0]!.look).toEqual({ line: "#00ff00" });
  });

  it("are the problem's variables z1(x,y) and xp1(t,u), yp1, zp1", () => {
    expect(graphsSym(page).slice(1).map((v) => `${v.name}(${v.params})=${v.value}`)).toEqual(["z1(x,y)=x*y/5", "z2(x,y)=3-x^2/4", "z4(x,y)=k", "z5(x,y)=x", "xp1(t,u)=2*cos(t)", "yp1(t,u)=2*sin(t)", "zp1(t,u)=u"]);
  });

  it("show in 3D only on a page that does, and cost a page with none nothing", () => {
    expect(readGeoGrapher(raw({ ...page, view: undefined })).shown3d).toBeUndefined();
    const objs = new GgObjects();
    objects3d(objs, graphs({ view: undefined }));
    expect(objs.xml()).toBe("<gg:objs></gg:objs>");
  });

  it("name what the handheld draws nothing for: a condition in the definition, or in a function it calls", () => {
    const surface = (text: string, when?: string) => ({ n: 1, text, row: [], ...(when ? { look: { when: { text: when, giac: when } } } : {}) });
    const of = (text: string, when?: string) => graphsUnwritten(graphs({ surfaces: [surface(text, when)] }), new Map([["h", { body: "piecewise(x>0,x,undef)" }]]));
    expect(of("x*y")).toEqual([]);
    expect(of("when(x>0,1,2)")).toEqual(["surface"]);
    expect(of("x/2|k=2")).toEqual(["surface"]);
    expect(of("h(x)+1")).toEqual(["surface"]);
    // A Show When is asked once there as here, whatever it's about: nothing to say.
    expect(of("x", "x>y")).toEqual([]);
    const tube = { n: 1, texts: ["t", "u", "1"], rows: [], range: [0, 1, 0, 1], look: { when: { text: "u>0", giac: "u>0" } } };
    expect(graphsUnwritten(graphs({ psurfaces: [tube] }))).toEqual([]);
    expect(graphsUnwritten(graphs({ psurfaces: [{ ...tube, texts: ["t", "u|u>0", "1"] }] }))).toEqual(["surface"]);
  });
});

describe("the 3D view", () => {
  const read = (view3d: GraphsPage["view3d"]) => readGeoGrapher(raw(graphs({ surfaces: [], view3d }))).view3d;

  it("keeps the eye, ranges, scales, aspect, toggles and z Trace", () => {
    const view = {
      theta: -30,
      phi: 130.5,
      dist: 2.28,
      range: [-6, 7, -4, 4, -5, 8],
      scale: ["2", "Auto", "2.5"],
      aspect: [2, 1, 1.5],
      hideBox: true,
      hideAxes: true,
      hideLegend: true,
      hideEnds: true,
      perspective: true,
      traceZ: 1.5,
      trace: { colour: "#ff0000", steps: 10, res: 15, transparency: 60 },
    };
    expect(read(view)).toEqual(view);
    // The box shrunk as documents kept it before is the eye further off.
    expect(read({ zoom: 0.5 })).toEqual({ dist: 3.8 });
  });

  it("reads the handheld's four places of a radian as the degrees they stand for", () => {
    const cards = raw(graphs({ view3d: { theta: 35, phi: 160 } }));
    const camera = cards.find((o) => o.type === "camera3d")!;
    Object.assign(camera.fields, { hang: "0.6109", vang: "2.4435" });
    expect(readGeoGrapher(cards).view3d).toEqual({ phi: 140 });
  });
});
