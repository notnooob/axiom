// SPDX-License-Identifier: GPL-3.0-or-later
// Tests for running the assistant's tools.
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../../engine/evaluate";
import { newPage, type Page } from "../../state/document";
import { describeScreen, pageContent, runTool, type AgentHost, type AgentSnapshot } from "./tools";

describe("runTool", () => {
  it("runs tools called at once one after another, in order", async () => {
    const log: string[] = [];
    // evaluate's host call takes longer for the first expression: run together, it would finish last.
    const host = {
      evaluate: async (expr: string) => {
        log.push(`start ${expr}`);
        await new Promise((r) => setTimeout(r, expr === "slow" ? 30 : 1));
        log.push(`end ${expr}`);
        return { ok: true, text: expr };
      },
    } as unknown as AgentHost;
    await Promise.all([runTool("evaluate", { expression: "slow" }, host), runTool("evaluate", { expression: "fast" }, host)]);
    expect(log).toEqual(["start slow", "end slow", "start fast", "end fast"]);
  });
});

describe("analyze_graph", () => {
  const graphs = { ...newPage("graphs"), functions: [{ n: 1, text: "a*x-2", row: [] }, { n: 2, text: "x^2", row: [] }], families: { 1: 3 } } as Extract<Page, { kind: "graphs" }>;
  /** A page whose Analyze Graph leaves the mark it's given, and what was asked of it. */
  const host = (mark: Extract<Page, { kind: "graphs" }>["marks"][number]) => {
    const doc = { title: "t", pages: [graphs as Page], active: 0 };
    const asked: unknown[] = [];
    const h = {
      snapshot: () => ({ view: "doc", doc, dialog: null }),
      analyzeGraph: async (spec: unknown) => {
        asked.push(spec);
        doc.pages = [{ ...graphs, marks: [mark] }];
        return mark;
      },
    } as unknown as AgentHost;
    return { h, asked };
  };

  const answer = async (args: Record<string, unknown>, h: AgentHost) => {
    const r = await runTool("analyze_graph", args, h);
    return r.ok ? (JSON.parse(r.text) as unknown) : r.text;
  };

  it("works on one graph of a family, and says which there are when it isn't told", async () => {
    const { h, asked } = host({ kind: "point", fn: 1.002, x: 1, y: 0, title: "zero" });
    expect(await answer({ type: "zero", fn: 1, member: 2, lower: 0, upper: 3 }, h)).toMatchObject({ fn: "f1_2(x)", zero: { x: 1, y: 0 } });
    await runTool("analyze_graph", { type: "intersection", fn: 2, other: 1, otherMember: 3, lower: 0, upper: 1 }, h);
    await runTool("analyze_graph", { type: "intersection", fn: 1, member: 1, other: 1, otherMember: 3, lower: -1, upper: 1 }, h);
    expect(asked).toMatchObject([{ fn: 1.002 }, { fn: 2, other: 1.003 }, { fn: 1.001, other: 1.003 }]);
    expect(await answer({ type: "zero", fn: 1, lower: 0, upper: 3 }, h)).toContain("member 1 is f1_1; shown: f1_1, f1_2, f1_3, f2");
    expect(await answer({ type: "zero", fn: 1, member: 4, lower: 0, upper: 3 }, h)).toContain("f1_4(x) isn't shown");
  });

  it("leaves dy/dx marked on the graph", async () => {
    const { h, asked } = host({ kind: "slope", fn: 2, x: 3, y: 9, value: 6 });
    expect(await answer({ type: "dydx", fn: 2, x: 3 }, h)).toEqual({ fn: "f2(x)", x: 3, dydx: 6, shown: "marked on the graph" });
    expect(asked).toEqual([{ type: "dydx", fn: 2, x: 3 }]);
  });

  it("reads a family with its graphs' names", () => {
    const page = { ...graphs, marks: [{ kind: "slope" as const, fn: 1.002, x: 3, y: 4, value: 2 }] };
    expect(pageContent({ title: "t", pages: [page], active: 0 }, 0, {}, DEFAULT_SETTINGS)).toMatchObject({ functions: [{ graphs: ["f1_1", "f1_2", "f1_3"] }, { name: "f2(x)" }], marks: [{ fn: "f1_2" }] });
  });
});

describe("pageContent", () => {
  const corner = [
    { id: "O", kind: "point", x: 0, y: 0 },
    { id: "P", kind: "point", x: 3, y: 0 },
    { id: "Q", kind: "point", x: 0, y: 4 },
    { id: "s1", kind: "segment", a: "P", b: "Q" },
    { id: "m1", kind: "measure", what: "length", of: ["s1"] },
    { id: "m2", kind: "measure", what: "angle", of: ["P", "O", "Q"] },
  ] as const;
  const shown = (page: Page, key: "construction" | "objects", angle?: "rad" | "deg" | "grad", fix?: number) => {
    const c = pageContent({ title: "t", pages: [page], active: 0 }, 0, {}, { ...DEFAULT_SETTINGS, ...(angle ? { angle } : {}), ...(fix !== undefined ? { fix } : {}) });
    return [...(c[key] as { shown?: string }[]).flatMap((o) => o.shown ?? []), c.constructionUnits ?? c.units];
  };

  it("gives a graph's figure in u and its Graphing Angle, the document's unless the page has its own", () => {
    const graph = { ...newPage("graphs"), geo: { objects: [...corner], tool: null, sel: null } } as unknown as Extract<Page, { kind: "graphs" }>;
    expect(shown(graph, "construction", "rad")).toEqual(["5 u", "1.571 rad", "lengths in u, angles in radians"]);
    expect(shown(graph, "construction", "deg")).toEqual(["5 u", "90°", "lengths in u, angles in degrees"]);
    expect(shown({ ...graph, gsettings: { graphAngle: "Degree" } }, "construction", "rad")).toEqual(["5 u", "90°", "lengths in u, angles in degrees"]);
    expect(shown({ ...graph, gsettings: { graphAngle: "Auto" } }, "construction", "rad")[1]).toBe("1.571 rad");
  });

  it("gives a graph's to its Display Digits, and look_at_screen's words list it", () => {
    const graph = { ...newPage("graphs"), gsettings: { digits: "Fix 2", graphAngle: "Gradian" }, geo: { objects: [...corner], tool: null, sel: null } } as unknown as Page;
    expect(shown(graph, "construction", "rad")).toEqual(["5.00 u", "100.00 grad", "lengths in u, angles in gradians"]);
    const said = describeScreen({ view: "doc", doc: { title: "t", pages: [graph], active: 0 }, settings: { angle: "grad" }, geoValues: {}, highlights: [], variables: [], files: [] } as unknown as AgentSnapshot);
    expect(said).toContain("in gradian mode");
    expect(said).toMatch(/Drawn on the graph: .*"id":"s1","kind":"segment".*"shown":"5.00 u".*"shown":"100.00 grad"/);
  });

  it("takes Display Digits Auto as the document's", () => {
    const geo = { ...newPage("geometry"), gsettings: { digits: "Auto" }, objects: [...corner] } as unknown as Page;
    expect(shown(geo, "objects", "rad", 1).slice(0, 2)).toEqual(["5.0 cm", "90.0°"]);
  });

  it("gives a Geometry page's in cm and its own Geometry Angle", () => {
    const geo = { ...newPage("geometry"), objects: [...corner] } as unknown as Extract<Page, { kind: "geometry" }>;
    expect(shown(geo, "objects", "rad")).toEqual(["5 cm", "90°", expect.stringMatching(/^lengths in cm, angles in degrees;/)]);
    expect(shown({ ...geo, gsettings: { geoAngle: "Radian" } }, "objects", "deg")).toEqual(["5 cm", "1.571 rad", expect.stringMatching(/^lengths in cm, angles in radians/)]);
  });

  it("tells a graph's two surfaces apart, and look_at_screen's words keep to the one Plane Geometry shows", () => {
    const objects = [...corner.slice(0, 3), { id: "A", kind: "point", x: 0, y: 0, plane: true }, { id: "B", kind: "point", x: 6, y: 8, plane: true }, { id: "m3", kind: "measure", what: "length", of: ["A", "B"], plane: true }];
    const graph = { ...newPage("graphs"), functions: [{ n: 1, text: "x", row: [] }], view: "plane", hideAnalytic: true, geo: { objects, tool: null, sel: null } } as unknown as Page;
    expect(shown(graph, "construction", "rad")).toEqual(["10 cm", expect.stringMatching(/^lengths in u, angles in radians; an object with onPlane .* in cm, angles in degrees$/)]);
    const words = (page: Page) => describeScreen({ view: "doc", doc: { title: "t", pages: [page], active: 0 }, settings: { angle: "rad" }, geoValues: {}, highlights: [], variables: [], files: [] } as unknown as AgentSnapshot);
    const said = words(graph);
    expect(said).toContain("Plane Geometry, the analytic window hidden");
    expect(said).toMatch(/Drawn on the plane: .*"id":"A".*"shown":"10 cm"/);
    expect(said).not.toMatch(/Graphed|"id":"P"/);
    expect(words({ ...graph, view: undefined } as Page)).toMatch(/Graphed: f1\(x\)=x\.[^]*Drawn on the graph: .*"id":"P".*"id":"B"/);
  });
});

describe("construct_geometry", () => {
  it("draws on a Graphs page, on the surface its view is of, and joins no figure to both", async () => {
    let page = { ...newPage("graphs"), id: 1 } as Extract<Page, { kind: "graphs" }>;
    const host = {
      snapshot: () => ({ view: "doc", doc: { title: "t", pages: [page], active: 0 }, settings: DEFAULT_SETTINGS, geoValues: {}, highlights: [], dialog: null }),
      setGeometry: (fn: (p: { objects: unknown[] }) => { objects: unknown[] }) => {
        page = { ...page, geo: { objects: fn({ objects: page.geo?.objects ?? [] }).objects, tool: null, sel: null } } as typeof page;
      },
    } as unknown as AgentHost;
    const point = (name: string) => ({ objects: [{ type: "point", name, x: 1, y: 2 }] });
    await runTool("construct_geometry", point("A"), host);
    page = { ...page, view: "plane", hideAnalytic: true };
    await runTool("construct_geometry", point("B"), host);
    expect(page.geo!.objects.map((o) => [o.id, Boolean(o.plane)])).toEqual([["A", false], ["B", true]]);
    const joined = await runTool("construct_geometry", { objects: [{ type: "segment", points: ["A", "B"] }] }, host);
    expect(joined).toMatchObject({ ok: false, text: expect.stringMatching(/nothing joins the two.*Nothing was changed/) });
    expect(page.geo!.objects.length).toBe(2);
  });
});
