// SPDX-License-Identifier: GPL-3.0-or-later
// Tests for 3D Graphing's view: the eye, the box, the menus' actions, keys and dialogs.
import { describe, expect, it } from "vitest";
import { graph3dContextMenu } from "../menus/graphs-menu";
import { newPage, type GraphsPage } from "../state/document";
import { editPicked3d } from "./graph-keys";
import { basis, clipToRange, graph3dDone, graph3dKey, graph3dView, graph3dWizard, picked3d, projector, resolve3d, tickStep, turn3d } from "./view3d";

const PALETTE: [string, string][] = [
  ["Navy", "#000080"],
  ["Blue", "#0000ff"],
  ["Red", "#ff0000"],
  ["Light Blue", "#3399ff"],
  ["Black", "#000000"],
];

const page = (): GraphsPage => ({
  ...(newPage("graphs") as GraphsPage),
  view: "3d",
  surfaces: [{ n: 1, text: "(x^2-y^2)/5", row: [] }],
  psurfaces: [{ n: 1, texts: ["cos(t)", "sin(t)", "u"], rows: [[], [], []], range: [0, 6.28, 0, 3.14] }],
});
const close = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 9));

describe("the eye", () => {
  it("starts where the handheld's does: θ 35°, φ 160°, distance 1.9, −5 to 5 on every axis", () => {
    const v = resolve3d(undefined);
    expect([v.theta, v.phi, v.dist]).toEqual([35, 160, 1.9]);
    expect(v.range).toEqual([-5, 5, -5, 5, -5, 5]);
    expect([v.box, v.axes, v.legend, v.ends, v.perspective]).toEqual([true, true, true, true, false]);
  });

  it("looks straight down in the x-y view, x to the right and y up the screen", () => {
    const b = basis(0, 90);
    close(b.eye, [0, 0, 1]);
    close(b.right, [1, 0, 0]);
    close(b.up, [0, 1, 0]);
  });

  it("looks level along x in the y-z view and along y in the x-z view, z up", () => {
    close(basis(90, 180).right, [0, 1, 0]);
    close(basis(90, 180).up, [0, 0, 1]);
    close(basis(0, 180).right, [1, 0, 0]);
    close(basis(0, 180).up, [0, 0, 1]);
  });

  it("draws x toward the viewer and right, y away and right, from the start (as the handheld's box is drawn)", () => {
    const p = projector(resolve3d(undefined));
    const [ox, , od] = p(0, 0, 0);
    const [xx, , xd] = p(5, 0, 0);
    const [yx, , yd] = p(0, 5, 0);
    expect(xx).toBeGreaterThan(ox);
    expect(xd).toBeGreaterThan(od);
    expect(yx).toBeGreaterThan(ox);
    expect(yd).toBeLessThan(od);
  });

  it("makes the near edge of the box longer than the far one in Perspective View, and not otherwise", () => {
    const edge = (perspective: boolean, x: number, y: number) => {
      const p = projector({ ...resolve3d(undefined), perspective });
      return Math.abs(p(x, y, 5)[1] - p(x, y, -5)[1]);
    };
    expect(edge(true, 5, -5)).toBeGreaterThan(edge(true, -5, 5) * 1.5);
    expect(edge(false, 5, -5)).toBeCloseTo(edge(false, -5, 5), 9);
  });

  it("stretches an axis by its share of Aspect Ratio", () => {
    const p = projector({ ...resolve3d({ aspect: [1, 1, 2] }), theta: 0, phi: 180 });
    expect(p(0, 0, 5)[1]).toBeCloseTo(1, 9);
    expect(p(5, 0, 0)[0]).toBeCloseTo(0.5, 9);
  });
});

describe("the box", () => {
  it("cuts a patch where it leaves the z range", () => {
    const poly = clipToRange(
      [
        [0, 0, 0],
        [1, 0, 0],
        [1, 1, 10],
        [0, 1, 10],
      ],
      [-5, 5, -5, 5, -5, 5],
    );
    expect(Math.max(...poly.map((q) => q[2]))).toBeCloseTo(5, 9);
    expect(poly.length).toBe(4);
  });

  it("drops a patch wholly outside it", () => {
    expect(
      clipToRange(
        [
          [0, 0, 6],
          [1, 0, 7],
          [1, 1, 8],
        ],
        [-5, 5, -5, 5, -5, 5],
      ),
    ).toEqual([]);
  });

  it("puts Auto's ticks 1 apart on −5 to 5, or at the scale typed", () => {
    expect(tickStep("Auto", -5, 5)).toBe(1);
    expect(tickStep("Auto", -50, 50)).toBe(10);
    expect(tickStep("0.5", -5, 5)).toBe(0.5);
  });
});

describe("turning", () => {
  it("turns 0.05 radians an arrow press: ► takes θ down, ▲ takes φ up (checked on a real CX II CAS)", () => {
    const right = graph3dKey(page(), { k: "right" })!;
    const up = graph3dKey(right, { k: "up" })!;
    expect(up.view3d?.theta).toBeCloseTo(32.135212, 5);
    expect(up.view3d?.phi).toBeCloseTo(162.864789, 5);
  });

  it("takes the orientation keys to the handheld's views", () => {
    const at = (c: string) => {
      const v = graph3dKey(turn3d(page(), 3, 2), { k: "char", c })!.view3d!;
      return [v.theta, v.phi];
    };
    expect(at("z")).toEqual([0, 90]);
    expect(at("x")).toEqual([90, 180]);
    expect(at("y")).toEqual([0, 180]);
    expect(at("o")).toEqual([35, 160]);
  });

  it("shrinks and magnifies the box by 1.2", () => {
    const p = graph3dKey(page(), { k: "char", c: "÷" })!;
    expect(p.view3d?.zoom).toBeCloseTo(1 / 1.2, 9);
    expect(graph3dKey(graph3dKey(p, { k: "char", c: ">" })!, { k: "char", c: "×" })!.view3d?.zoom).toBeCloseTo(1.2, 9);
  });

  it("starts and stops Auto Rotation with a, and Esc stops it", () => {
    const on = graph3dKey(page(), { k: "char", c: "a" })!;
    expect(on.view3d?.mode).toBe("auto");
    expect(graph3dKey(on, { k: "char", c: "a" })!.view3d?.mode).toBeUndefined();
    expect(graph3dKey(on, { k: "esc" })!.view3d?.mode).toBeUndefined();
  });

  it("leaves other letters to the entry line", () => {
    expect(graph3dKey(page(), { k: "char", c: "s" })).toBeNull();
    expect(graph3dKey(page(), { k: "enter" })).toBeNull();
  });
});

describe("z Trace", () => {
  it("starts the plane at z = 0 and moves it a twentieth of the z range with shift ▲ ▼", () => {
    const on = graph3dView(page(), "ztrace");
    expect(on.view3d?.mode).toBe("ztrace");
    expect(on.view3d?.traceZ).toBe(0);
    const upped = graph3dKey(on, { k: "selectUp" })!;
    expect(upped.view3d?.traceZ).toBe(0.5);
    expect(graph3dKey(graph3dKey(upped, { k: "selectDown" })!, { k: "selectDown" })!.view3d?.traceZ).toBe(-0.5);
  });

  it("keeps the plane inside the z range", () => {
    let p = graph3dView(page(), "ztrace");
    for (let i = 0; i < 30; i++) p = graph3dKey(p, { k: "selectUp" })!;
    expect(p.view3d?.traceZ).toBe(5);
  });

  it("takes Trace Setup's steps", () => {
    const set = graph3dDone(page(), "g3dtrace:Red:10:21:20", PALETTE) as GraphsPage;
    expect(set.view3d?.trace).toEqual({ colour: "#ff0000", steps: 10, res: 21, transparency: 20 });
    expect(graph3dKey(graph3dView(set, "ztrace"), { k: "selectUp" })!.view3d?.traceZ).toBe(1);
  });
});

describe("the View toggles", () => {
  it("hides and shows the box, the axes, the legend and the end values", () => {
    let p = page();
    for (const id of ["box", "axes", "legend", "ends"]) p = graph3dView(p, id);
    const v = resolve3d(p.view3d);
    expect([v.box, v.axes, v.legend, v.ends]).toEqual([false, false, false, false]);
    for (const id of ["box", "axes", "legend", "ends"]) p = graph3dView(p, id);
    expect(p.view3d).toEqual({});
  });

  it("switches to Perspective View and back", () => {
    const p = graph3dView(page(), "persp");
    expect(resolve3d(p.view3d).perspective).toBe(true);
    expect(resolve3d(graph3dView(p, "ortho").view3d).perspective).toBe(false);
  });
});

describe("the dialogs", () => {
  it("opens 3D Range Settings with the handheld's twelve fields and values", () => {
    const w = graph3dWizard(page(), "range", PALETTE);
    if ("error" in w) throw new Error(w.error);
    expect(w.fields.map((f) => f.label)).toEqual(["XMin:", "XMax:", "XScale:", "YMin:", "YMax:", "YScale:", "ZMin:", "ZMax:", "ZScale:", "eye θ°:", "eye φ°:", "eye distance:"]);
    expect(w.fields.map((f) => f.value)).toEqual(["-5", "5", "Auto", "-5", "5", "Auto", "-5", "5", "Auto", "35", "160", "1.9"]);
  });

  it("takes Range Settings' ranges and eye", () => {
    const p = graph3dDone(page(), "g3drange:-2:2:Auto:-3:3:Auto:0:10:2:0:90:3", PALETTE) as GraphsPage;
    expect(p.view3d?.range).toEqual([-2, 2, -3, 3, 0, 10]);
    expect(p.view3d?.scale).toEqual(["Auto", "Auto", "2"]);
    expect([p.view3d?.theta, p.view3d?.phi, p.view3d?.dist]).toEqual([0, 90, 3]);
  });

  it("refuses a range whose minimum isn't below its maximum", () => {
    expect(graph3dDone(page(), "g3drange:5:-5:Auto:-5:5:Auto:-5:5:Auto:35:160:1.9", PALETTE)).toEqual({ error: "Error: Invalid value(s). Minimums must be smaller than maximums" });
  });

  it("takes Aspect Ratio, and forgets it at 1 : 1 : 1", () => {
    const p = graph3dDone(page(), "g3daspect:1:1:2", PALETTE) as GraphsPage;
    expect(p.view3d?.aspect).toEqual([1, 1, 2]);
    expect((graph3dDone(p, "g3daspect:1:1:1", PALETTE) as GraphsPage).view3d?.aspect).toBeUndefined();
    expect(graph3dDone(p, "g3daspect:1:0:1", PALETTE)).toEqual({ error: "Error: Invalid value(s)" });
  });

  it("opens Attributes on the picked surface with the handheld's defaults", () => {
    const w = graph3dWizard(graph3dView(page(), "pick:z1"), "attributes", PALETTE);
    if ("error" in w) throw new Error(w.error);
    expect(w.fields.map((f) => f.value)).toEqual(["z1", "Surface + Wire", "21", "21", "30", "50"]);
  });

  it("sets a surface's style, resolution, transparency and shading", () => {
    const p = graph3dDone(page(), "g3dattrs:xp1:Wire only:11:31:0:80", PALETTE) as GraphsPage;
    expect(p.psurfaces![0]!.look).toEqual({ style: "wire", xres: 11, yres: 31, transparency: 0, shading: 80 });
    expect(graph3dDone(page(), "g3dattrs:z1:Surface only:1:21:30:50", PALETTE)).toEqual({ error: "Error: Invalid value(s)" });
  });

  it("sets Custom Plot Colors", () => {
    const p = graph3dDone(page(), "g3dcolors:z1:Vary color by height:Blue:Red:Navy", PALETTE) as GraphsPage;
    expect(p.surfaces![0]!.look).toEqual({ vary: "height", fill: "#0000ff", bottom: "#ff0000", line: "#000080" });
  });

  it("hides and shows surfaces from Hide/Show", () => {
    const p = graph3dDone(page(), "g3dhideshow:z1,xp1:No:Yes", PALETTE) as GraphsPage;
    expect(p.surfaces![0]!.hidden).toBe(true);
    expect(p.psurfaces![0]!.hidden).toBeUndefined();
  });

  it("takes Conditional Attributes' Show When for the engine, and colour numbers 1 to 15", () => {
    const p = graph3dDone(page(), "g3dwhen:z1:x>0:15:7:", PALETTE, Number, (s) => `(${s})`) as GraphsPage;
    expect(p.surfaces![0]!.look).toEqual({ when: { text: "x>0", giac: "(x>0)" }, line: "#000000", fill: "#ff0000" });
    expect(graph3dDone(p, "g3dwhen:z1::::", PALETTE).valueOf()).toMatchObject({ surfaces: [{ look: { line: "#000000", fill: "#ff0000" } }] });
    expect(graph3dDone(page(), "g3dwhen:z1:x>0:16::", PALETTE)).toEqual({ error: "Error: Invalid value(s)" });
  });

  it("opens Set Conditions with the graph to pick first", () => {
    const w = graph3dWizard(page(), "setConditions", PALETTE);
    if ("error" in w) throw new Error(w.error);
    expect(w.fields.map((f) => f.label)).toEqual(["Graph:", "Show When:", "Mesh Color:", "Top Color:", "Bottom Color:"]);
  });

  it("asks for a graph before the surface dialogs open", () => {
    expect(graph3dWizard({ ...page(), surfaces: [], psurfaces: [] }, "attributes", PALETTE)).toEqual({ error: "Error: No graphs on this page" });
  });
});

describe("the context menu", () => {
  it("acts on the surface last picked, or the last one shown", () => {
    expect(picked3d(page())).toBe("xp1");
    expect(picked3d(graph3dView(page(), "pick:z1"))).toBe("z1");
  });

  it("is the handheld's surface menu when there's a surface", () => {
    expect(graph3dContextMenu(page(), [], PALETTE).map((m) => m.label)).toEqual(["Recent", "Hide Label", "Attributes", "Hide", "Delete", "Edit Relation", "Trace", "Color", "Conditions..."]);
    const color = graph3dContextMenu(page(), [], PALETTE).find((m) => m.label === "Color")!;
    expect(color.items!.map((m) => m.label)).toEqual(["Line Color", "Fill Color", "Text Color", "Custom Plot Color..."]);
  });

  it("is the entry line's kinds with no surface", () => {
    expect(graph3dContextMenu({ ...page(), surfaces: [], psurfaces: [] }).map((m) => m.label)).toEqual(["Graph Entry/Edit", "Select From History...", "Attributes"]);
  });

  it("hides, deletes, recolours and relabels the picked surface", () => {
    const p = graph3dView(page(), "pick:z1");
    expect(graph3dView(p, "hide").surfaces![0]!.hidden).toBe(true);
    expect(graph3dView(p, "delete").surfaces).toEqual([]);
    expect(graph3dView(p, "fill:#ff0000").surfaces![0]!.look).toEqual({ fill: "#ff0000" });
    expect(graph3dView(p, "line:#000080").surfaces![0]!.look).toEqual({ line: "#000080" });
    expect(graph3dView(p, "label").surfaces![0]!.look).toEqual({ noLabel: true });
    expect(graph3dContextMenu(graph3dView(p, "label"))[1]!.label).toBe("Show Label");
  });

  it("opens Edit Relation on the picked surface", () => {
    const p = editPicked3d(graph3dView(page(), "pick:z1"));
    expect([p.editing, p.entryKind]).toEqual([1, "z"]);
    expect(editPicked3d(page()).entryKind).toBe("zp");
  });
});
