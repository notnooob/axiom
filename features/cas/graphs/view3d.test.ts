// SPDX-License-Identifier: GPL-3.0-or-later
// Tests for 3D Graphing's view: the eye, the box, the menus' actions, keys and dialogs.
import { describe, expect, it } from "vitest";
import { graph3dContextMenu } from "../menus/graphs-menu";
import { newPage, type GraphsPage } from "../state/document";
import { editPicked3d } from "./graph-keys";
import { basis, clipToRange, defaultFill, graph3dDone, graph3dKey, graph3dView, graph3dWizard, lit, picked3d, projector, refused3d, resolve3d, tickStep, tinted, turn3d, undrawn3d } from "./view3d";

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

  it("shrinks and magnifies the box by 1.2, by the eye's distance", () => {
    const p = graph3dKey(page(), { k: "char", c: "÷" })!;
    expect(p.view3d?.dist).toBe(2.28);
    expect(resolve3d(p.view3d).zoom).toBeCloseTo(1 / 1.2, 9);
    expect(resolve3d(graph3dKey(graph3dKey(p, { k: "char", c: ">" })!, { k: "char", c: "×" })!.view3d).zoom).toBeCloseTo(1.2, 9);
    // A box shrunk before then is as small, and its eye as far off as the handheld has it.
    expect(resolve3d({ zoom: 0.5 })).toMatchObject({ dist: 3.8, zoom: 0.5 });
    expect(graph3dKey({ ...page(), view3d: { zoom: 0.5 } }, { k: "char", c: "÷" })!.view3d).toEqual({ dist: 4.56 });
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

  it("keeps Conditional Attributes as typed, for the engine too, over the surface's own colours", () => {
    const engine = (s: string) => `(${s})`;
    const own = { ...page(), surfaces: page().surfaces!.map((s) => ({ ...s, hidden: true, look: { line: "#000000", vary: "height" as const } })) };
    const p = graph3dDone(own, "g3dwhen:z1:x>0:a+4:7:", PALETTE, Number, engine) as GraphsPage;
    const by = { line: { text: "a+4", giac: "(a+4)" }, fill: { text: "7", giac: "(7)" } };
    // Its Show When is what hides it from now on (checked on a real CX II CAS).
    expect(p.surfaces![0]).toMatchObject({ hidden: undefined, look: { when: { text: "x>0", giac: "(x>0)" }, line: "#000000", vary: "height", by } });
    expect((graph3dDone(p, "g3dwhen:z1::::", PALETTE) as GraphsPage).surfaces![0]!.look).toEqual({ line: "#000000", vary: "height" });
    // Below 1 is white and 15 or more black; one with no value leaves the surface's own (checked on a real CX II CAS).
    const look = p.surfaces![0]!.look!;
    expect(tinted("z1", look, { line: 16, fill: 0.5, bottom: 9.7 })).toMatchObject({ line: "#000000", fill: "#ffffff", bottom: "#ffff00", vary: undefined });
    expect(tinted("z2", {}, { fill: 9 })).toEqual({ fill: "#ffff00", vary: undefined, bottom: "#ff0000" });
    expect(tinted("z1", look, { line: NaN })).toMatchObject({ line: "#000000", vary: "height" });
  });

  it("opens Set Conditions with the graph to pick first, then its own conditions", () => {
    const p = graph3dDone(page(), "g3dwhen:z1:a>1::a+1:", PALETTE) as GraphsPage;
    const w = graph3dWizard(p, "setConditions", PALETTE);
    if ("error" in w) throw new Error(w.error);
    expect(w.fields.map((f) => f.label)).toEqual(["Graph:"]);
    const next = w.then!(["z1"]);
    expect(next.fields.map((f) => [f.label, f.value, f.hint])).toEqual([
      ["Show When:", "a>1", "<Enter condition>"],
      ["Mesh Color:", "", "<Enter expression>"],
      ["Top Color:", "a+1", "<Enter expression>"],
      ["Bottom Color:", "", "<Enter expression>"],
    ]);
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

describe("what a 3D graph can't have, which the handheld refuses", () => {
  const own = new Map([
    ["h", { body: "piecewise(x>0,x,undef)" }],
    ["g", { body: "h(x)+y" }],
    ["loop", { body: "loop(x)+1" }],
    ["sq", { body: "x^2" }],
    ["q", { body: "x*2", given: true as const }],
    ["w", { body: "q(x)+1" }],
    // As the engine keeps max(x,2), mod(x,2), round(x,1), a Func block, and answers it wraps.
    ["m", { body: "max(x,2)" }],
    ["mo", { body: "(((A_,B_)->when(B_==0,A_,A_-B_*floor(A_/B_)))(x,2))" }],
    ["ro", { body: "evalf(sign((x)*10^(1))*floor(abs((x)*10^(1))*(1+10^(-13))+1/2)/10^(1))" }],
    ["r", { body: "{return(regroup(x^2));}" }],
    ["n", { body: "m(x)+1" }],
    // As the engine keeps x*5%, (x+1)° and x and true, and a hundredth of x+1 that isn't a percentage.
    ["pc", { body: "regroup(x*((5)/100))" }],
    ["deg", { body: "regroup(((x+1)*acos(-1)/180)*2)" }],
    ["both", { body: "x and true" }],
    ["cent", { body: "regroup(x*(x+1)/100)" }],
    ["fine", { body: "regroup(normal(sec(x))*surd(asin(x),3)+logb(x,2))" }],
  ]);
  it("a condition: a |, a comparison, when or piecewise, typed or in a function it calls", () => {
    for (const t of ["x/2+1|x>y", "x/2|k=2", "x>y", "x=y", "when(x>y,1,2)", "piecewise(x,x>y,1)", "h(x)", "2*g(x,y)", "q(x)", "w(y)"]) expect(refused3d(t, own), t).toBe("condition");
    for (const t of ["x*y/5", "sq(x)-abs(y)", "sin(x)*k", "loop(x)"]) expect(refused3d(t, own), t).toBeNull();
  });
  it("the same in what was typed for a function, where it's kept", () => {
    const typed = new Map([
      ["q", { body: "x*2", source: "x*k|k=2" }],
      ["dd", { body: "2*x", source: "d(x^2,x)" }],
      ["sq", { body: "x^2", source: "x*x" }],
      ["ap", { body: "x*0.333333333333", source: "approx(x/3)" }],
      // One from before the text was kept.
      ["old", { body: "sin(evalf(x))" }],
    ]);
    expect(["q(x)", "dd(x)", "sq(x)*y", "ap(x)", "old(x)"].map((t) => refused3d(t, typed))).toEqual(["condition", "dd(", null, "ap(", "old("]);
  });
  it("any function but its own few, in the graph or in a function it calls", () => {
    const says: [string, string][] = [["max(x,y)", "max("], ["2*Σ(n*x,n,1,3)", "Σ("], ["d(x^2,x)", "d("], ["gcd(6,4)*x", "gcd("], ["approx(x)", "approx("], ["m(x)", "m("], ["n(x)", "n("], ["mo(x)", "mo("], ["ro(x)", "ro("], ["r(x)*y", "r("], ["median(x)", "median("], ["pc(x)", "pc("], ["deg(x)", "deg("], ["both(x)", "both("]];
    for (const [t, what] of says) expect(refused3d(t, own), t).toBe(what);
    // k(x+1) calls k, and a function that isn't there is no use either.
    expect([refused3d("k(x+1)", own), refused3d("x(y+1)", own)]).toEqual(["k(", "x("]);
    for (const [t, sign] of [["x!", "!"], ["{1,x}", "{"], ["∫(t,t,0,x)", "∫"], ["x%*y", "%"], ["30°*x", "°"], ["x and true", "and"], ["x or y", "or"], ["not x", "not"], ["x xor y", "xor"]] as const) expect(refused3d(t, own), t).toBe(sign);
    // true and false are taken, and nothing is drawn; anything the handheld refuses comes first.
    const logic = new Map([["t", { body: "x", source: "true*x" }], ["u", { body: "x!", source: "x!" }]]);
    expect(["true*x", "x+FALSE", "t(x)+y", "t(x)+u(x)", "true*x!", "x>true", "true(x)", "trues*x"].map((t) => refused3d(t, logic))).toEqual(["true", "false", "true", "u(", "!", "condition", "true(", null]);
    expect(["true", "false", "true(", "!"].map(undrawn3d)).toEqual([true, true, false, false]);
    for (const t of ["abs(x)-sign(y)", "int(x)+floor(y)+ceiling(x)", "ℯ^(x)*ln(y)+log(x,2)", "√(x)+root(y,3)", "real(x)+imag(y)+conj(x)", "sin⁻¹(x/5)+tanh(y)+coth⁻¹(x)", "fine(x)", "cent(x)", "android*x+nor2"]) expect(refused3d(t, own), t).toBeNull();
  });
});

describe("how a surface looks, as the handheld draws it", () => {
  it("fills them blue, red, black, magenta, green, orange and brown in turn, z1 and xp1 alike", () => {
    const seven = ["#0000ff", "#ff0000", "#000000", "#ff00ff", "#008000", "#ff9933", "#993300"];
    expect(Array.from({ length: 9 }, (_, i) => defaultFill(`z${i + 1}`))).toEqual([...seven, ...seven.slice(0, 2)]);
    expect([defaultFill("xp1"), defaultFill("xp2")]).toEqual(["#0000ff", "#ff0000"]);
  });

  // The green of a blue plane z=ax+by at Shading 100, read off a real CX II CAS's screen (its 6 bits of green are 4 apart).
  it.each([
    [35, 160, 0, 0, 73], [35, 160, -1.5, 0, 219], [35, 160, -1.5, 0.7, 243], [35, 160, -0.7, 1.5, 138], [35, 160, 0, 1.5, 52], [35, 160, 0.7, 0.7, 4], [35, 160, 1.5, -1.5, 8], [35, 160, 0, -0.7, 0],
    [100, 130, 0, 0, 178], [100, 130, 1, 0, 36], [100, 130, -1, 0, 97], [100, 130, 0, -1, 211],
  ])("lights the plane from the eye θ %i°, φ %i° when z=%dx+%dy", (theta, phi, a, b, green) => {
    const [r, g, blue] = lit([0, 0, 255], [-a, -b, 1], theta, phi, 100);
    expect(Math.abs(g - green)).toBeLessThanOrEqual(4);
    expect([r, blue]).toEqual([g, 255]);
  });

  it("whitens by its Shading, and not at all at 0", () => {
    const at = (s: number) => lit([0, 0, 0], [0, 0, 1], 35, 160, s)[0];
    expect(at(0)).toBe(0);
    expect(at(100) / at(50)).toBeCloseTo(2, 1);
  });

  // The planes z=5 and z=−5 from straight above: how much wider the near one is, measured on a real CX II CAS (141 and 83 pixels at 1.9).
  it("draws near things bigger in Perspective View by the eye's distance in box sides", () => {
    const wide = (dist: number, z: number) => projector({ ...resolve3d({ dist, theta: 0, phi: 90, perspective: true }) })(5, 0, z)[0] / dist;
    expect(wide(1.9, 5) / wide(1.9, -5)).toBeCloseTo(141 / 83, 1);
    // At 0.9 the far plane is as wide on screen as the near one at 1.9.
    expect(wide(0.9, -5)).toBeCloseTo(wide(1.9, 5), 9);
  });
});
