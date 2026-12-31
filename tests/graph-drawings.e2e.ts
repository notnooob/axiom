// SPDX-License-Identifier: GPL-3.0-or-later
import { test, describe } from "@e2e-dev/web";
import { expect } from "e2e";
import type { App, Screen } from "e2e";
import { openCalculator, openGraphs } from "./helpers";
import { exportTns } from "../features/cas/tns/export";
import { DEFAULT_SETTINGS } from "../features/cas/engine/evaluate";
import { parse } from "../features/cas/math/ast";
import { astToRow } from "../features/cas/math/tree";
import { png } from "../features/cas/tns/picture";
import { newPage, type CasDocument, type GraphsPage } from "../features/cas/state/document";

/**
 * A graph 20 across and 40 up with a circle of radius 3 about the origin, a segment from (3,0)
 * to (0,4) with its length, and the right angle between them at the origin, opened from a .tns
 * written by Axiom's own export (never a TI file).
 */
async function openDrawings(app: App, screen: Screen, more: Partial<GraphsPage> = {}) {
  const page = newPage("graphs") as GraphsPage;
  const objects: NonNullable<GraphsPage["geo"]>["objects"] = [
    { id: "O", kind: "point", x: 0, y: 0 },
    { id: "P", kind: "point", x: 3, y: 0 },
    { id: "Q", kind: "point", x: 0, y: 4 },
    { id: "c1", kind: "circle", centre: "O", through: "P" },
    { id: "s1", kind: "segment", a: "P", b: "Q" },
    { id: "m1", kind: "measure", what: "length", of: ["s1"] },
    { id: "m2", kind: "measure", what: "angle", of: ["P", "O", "Q"] },
  ];
  const window = { ...page.window, xmin: -10, xmax: 10, ymin: -20, ymax: 20 };
  const doc: CasDocument = { title: "drawings", active: 0, pages: [{ ...page, editing: null, window, geo: { objects, tool: null, sel: null }, ...more }] };
  const file = Buffer.from(exportTns(doc, DEFAULT_SETTINGS).bytes);

  await openCalculator(app, screen);
  const calculator = screen.getByRole("application", "CAS calculator");
  const keypad = screen.getByRole("group", "Keypad");
  await keypad.getByRole("button", "home").tap();
  await calculator.press("2");
  const documents = screen.getByRole("listbox", "My Documents");
  await documents.waitFor();
  await keypad.getByRole("button", "menu").tap();
  await screen.getByRole("menuitem", /Upload/).setInputFiles({ name: "drawings.tns", mimeType: "application/octet-stream", buffer: file });
  await documents.getByRole("option", /^drawings/).tap();
  await calculator.press("Enter");
  await screen.getByRole("img", /^Geometry: \d+ objects/).waitFor();
}

/** The circle's half-width and half-height, as parts of the graph's width and height. */
function circleOnGraph() {
  const svg = document.querySelector('svg[aria-label^="Geometry:"]')!;
  const plot = svg.getBoundingClientRect();
  const sizes = [...svg.querySelectorAll<SVGGraphicsElement>("circle, ellipse")].map((e) => e.getBBox());
  const drawn = sizes.reduce((a, b) => (b.width > a.width ? b : a));
  return [drawn.width / 2 / plot.width, drawn.height / 2 / plot.height].map((v) => Math.round(v * 1000) / 1000);
}

/** A turn of the wheel towards the graph's top left, on whatever is really under the pointer there. */
function wheelOverGraph() {
  const plot = document.querySelector('svg[aria-label^="Geometry:"]')!.getBoundingClientRect();
  const at = { clientX: plot.left + plot.width / 4, clientY: plot.top + plot.height / 4 };
  document.elementFromPoint(at.clientX, at.clientY)!.dispatchEvent(new WheelEvent("wheel", { ...at, deltaY: -100, bubbles: true, cancelable: true }));
}

/** Where the page's own points are, and where the line drawn across the graph is above or below each, in pixels from the graph's top. */
function pointsAndLine() {
  const graph = document.querySelector<HTMLCanvasElement>('canvas[aria-label^="Graph of"]')!;
  const box = graph.getBoundingClientRect();
  const scale = graph.width / box.width;
  const dots = [...document.querySelectorAll('svg[aria-label^="Geometry:"] circle')].map((e) => e.getBoundingClientRect());
  return dots.map((d) => {
    const x = Math.round((d.x + d.width / 2 - box.x) * scale);
    const column = graph.getContext("2d")!.getImageData(x, 0, 1, graph.height).data;
    // The line's pixels are the coloured ones; the axes and numbers are grey.
    const line = Array.from({ length: graph.height }, (_, y) => y).filter((y) => Math.max(...column.slice(y * 4, y * 4 + 3)) - Math.min(...column.slice(y * 4, y * 4 + 3)) > 60 && column[y * 4 + 3]! > 120);
    return { dot: d.y + d.height / 2 - box.y, line: line.length ? (line[0]! + line.at(-1)! + 1) / 2 / scale : null };
  });
}

/** A 3-4-5 triangle's long side on the graph, its length kept in len, and one twice as long on the page's plane, over f1(x)=x. */
const bothSurfaces: Partial<GraphsPage> = {
  functions: [{ n: 1, text: "x", row: astToRow(parse("x")) }],
  plane: { x: 0, y: 0, w: 32 },
  geo: {
    objects: [
      { id: "P", kind: "point", x: 3, y: 0 },
      { id: "Q", kind: "point", x: 0, y: 4 },
      { id: "s1", kind: "segment", a: "P", b: "Q" },
      { id: "m1", kind: "measure", what: "length", of: ["s1"], store: "len" },
      { id: "A", kind: "point", x: 0, y: 0, plane: true },
      { id: "B", kind: "point", x: 6, y: 8, plane: true },
      { id: "s2", kind: "segment", a: "A", b: "B" },
      { id: "m2", kind: "measure", what: "length", of: ["s2"], plane: true },
    ],
    tool: null,
    sel: null,
  },
};

/** The lengths shown on the page. */
function measurements() {
  return [...document.querySelectorAll('svg[aria-label^="Geometry:"] text')].flatMap((e) => /[\d.]+ (?:cm|u)$/.exec(e.textContent ?? "") ?? []);
}

/** How far to the right of (x, y) in that window words start, and how far below it they do, as parts of the graph's width. */
function wordsFrom([words, x, y]: [string, number, number]) {
  const svg = document.querySelector('svg[aria-label^="Geometry:"]')!;
  const plot = svg.getBoundingClientRect();
  const box = [...svg.querySelectorAll("text")].find((e) => e.textContent === words)!.getBoundingClientRect();
  return [(box.left - plot.left) / plot.width - (x + 10) / 20, (box.top - plot.top - ((20 - y) / 40) * plot.height) / plot.width];
}

/** Clicks on the graph at (x, y) in a window 20 across and 40 up. */
function clickGraph([x, y, button]: number[]) {
  const box = (document.querySelector('canvas[aria-label^="Graph of"]') ?? document.querySelector('svg[aria-label^="Geometry:"]')!).getBoundingClientRect();
  const at = { clientX: box.left + ((x! + 10) / 20) * box.width, clientY: box.top + ((20 - y!) / 40) * box.height };
  const target = document.elementFromPoint(at.clientX, at.clientY)!;
  const send = (type: string) => target.dispatchEvent(new PointerEvent(type, { ...at, pointerId: 1, button, buttons: button ? 2 : 1, bubbles: true, cancelable: true }));
  Element.prototype.setPointerCapture = () => undefined;
  send("pointerdown");
  send("pointerup");
  if (button) target.dispatchEvent(new MouseEvent("contextmenu", { ...at, button, bubbles: true, cancelable: true }));
}

/** The colour of what the graph has drawn in a box, its corners in a window 20 across and 40 up. */
function inkIn([x0, y0, x1, y1]: number[]) {
  const graph = document.querySelector<HTMLCanvasElement>('canvas[aria-label^="Graph of"]')!;
  const [W, H] = [graph.width, graph.height];
  const [left, top] = [Math.round(((x0! + 10) / 20) * W), Math.round(((20 - y0!) / 40) * H)];
  const d = graph.getContext("2d")!.getImageData(left, top, Math.round(((x1! - x0!) / 20) * W), Math.round(((y0! - y1!) / 40) * H)).data;
  let [red, black] = [0, 0];
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3]! < 128 || d[i + 1]! > 128) continue;
    if (d[i]! > 180) red++;
    else black++;
  }
  return red > 2 ? "red" : black > 2 ? "black" : "none";
}

// What's drawn on a graph is in the graph's own units, along both its axes (checked on a real CX II CAS).
describe("drawings on a graph", () => {
  test("a circle and a length follow both axes in a window that isn't square", async ({ app, screen, browser }) => {
    await openDrawings(app, screen);

    // 3 of the 20 across, 3 of the 40 up.
    await expect.poll(() => browser.evaluate(circleOnGraph)).toEqual([0.15, 0.075]);
    await expect(screen.getByText("5 u")).toBeVisible();
  });

  test("points sit on the line through them, and new ones land there, at the top, middle and bottom", async ({ app, screen, browser }) => {
    const at = [-6, 0, 6].map((x, i) => ({ id: "ABC"[i]!, kind: "point" as const, x, y: 3 * x }));
    await openDrawings(app, screen, { functions: [{ n: 1, text: "3x", row: astToRow(parse("3x")) }], geo: { objects: at, tool: null, sel: null } });
    await screen.getByText(/^f1\(x\)=/).waitFor();
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Geometry$/).tap();
    await screen.getByRole("menuitem", /Points & Lines$/).tap();
    await screen.getByRole("menuitem", /^1 Point \(p\)/).tap();

    for (const x of [-5, 1, 5]) await browser.evaluate(clickGraph, [x, 3 * x, 0]);

    await expect(screen.getByRole("img", /^Geometry: 6 objects/)).toBeVisible();
    const off = (await browser.evaluate(pointsAndLine)).map((p) => (p.line === null ? Infinity : Math.abs(p.dot - p.line)));
    expect(off.length).toBe(6);
    expect(Math.max(...off)).toBeLessThan(1);
  });

  test("a right-click on a triangle's side opens its own ctrl menu, and Delete takes the triangle away", async ({ app, screen, browser }) => {
    const corners = [[-6, -12], [6, -12], [0, 6]].map(([x, y], i) => ({ id: "ABC"[i]!, kind: "point" as const, x: x!, y: y! }));
    await openDrawings(app, screen, { geo: { objects: [...corners, { id: "p1", kind: "polygon", pts: ["A", "B", "C"] }], tool: null, sel: null } });

    // Just under the bottom side: outside the triangle, but on its line.
    await browser.evaluate(clickGraph, [2, -12.05, 2]);
    await screen.getByRole("menuitem", /Delete$/).tap();

    await expect(screen.getByRole("img", /^Geometry: 3 objects/)).toBeVisible();
  });

  test("the wheel still zooms the graph once something is drawn on it, and the drawing with it", async ({ app, screen, browser }) => {
    await openDrawings(app, screen);

    await browser.evaluate(wheelOverGraph);

    await expect.poll(() => browser.evaluate(circleOnGraph)).toEqual([0.173, 0.086]);
  });

  test("Display Digits and a Graphing Angle of Gradian are what's measured on the graph is written in", async ({ app, screen }) => {
    await openDrawings(app, screen);
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Settings\.\.\.$/).tap();
    const settings = screen.getByRole("dialog", "Graphs & Geometry Settings");
    await settings.getByRole("button", "Float 4").tap();
    await screen.getByRole("listbox", "Display Digits").getByRole("option", "Fix 2").tap();
    await settings.getByRole("button", "Auto").tap();
    await screen.getByRole("listbox", "Graphing Angle").getByRole("option", "Gradian").tap();

    await settings.getByRole("button", "OK").tap();

    await expect(screen.getByText("100.00 grad")).toBeVisible();
    await expect(screen.getByText("5.00 u")).toBeVisible();
  });

  test("an angle on a graph follows Graphing Angle: the document's radians, then degrees", async ({ app, screen }) => {
    await openDrawings(app, screen);
    await screen.getByText("1.571 rad").waitFor();
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Settings\.\.\.$/).tap();
    const settings = screen.getByRole("dialog", "Graphs & Geometry Settings");
    await settings.getByRole("button", "Auto").tap();
    await screen.getByRole("listbox", "Graphing Angle").getByRole("option", "Degree").tap();

    await settings.getByRole("button", "OK").tap();

    await expect(screen.getByText("90°")).toBeVisible();
    await expect(screen.getByText("1.571 rad")).toHaveCount(0);
  });

  test("a length measured on a graph is written to the right of the click, and below", async ({ app, screen, browser }) => {
    await openDrawings(app, screen);
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Geometry$/).tap();
    await screen.getByRole("menuitem", /Measurement$/).tap();
    await screen.getByRole("menuitem", /Length$/).tap();

    // The left of the circle, whose circumference is 6π.
    await browser.evaluate(clickGraph, [-3, 0, 0]);

    await screen.getByText("18.85 u").waitFor();
    const [x, y] = await browser.evaluate(wordsFrom, ["18.85 u", -3, 0]);
    expect(Math.abs(x! - 1 / 64)).toBeLessThan(0.006);
    expect(y).toBeGreaterThan(0.01);
    expect(y).toBeLessThan(0.1);
  });

  test("Label puts a segment's name where the pointer was on the graph", async ({ app, screen, browser }) => {
    await openDrawings(app, screen);

    // A quarter of the way from (3, 0) to (0, 4).
    await browser.evaluate(clickGraph, [2.25, 1, 2]);
    await screen.getByRole("menuitem", /Label$/).tap();
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.press("k");
    await calculator.press("Enter");

    await screen.getByText("k", { exact: true }).waitFor();
    const [x, y] = await browser.evaluate(wordsFrom, ["k", 2.25, 1]);
    expect(Math.abs(x!)).toBeLessThan(0.006);
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(0.05);
  });

  test("Plane Geometry shows only what's drawn there, and a drawing and the view undo in turn", async ({ app, screen, browser }) => {
    await openDrawings(app, screen, bothSurfaces);
    const calculator = screen.getByRole("application", "CAS calculator");
    const shown = async () => browser.evaluate(measurements);
    const graphing = await shown();
    const menu = screen.getByRole("group", "Keypad").getByRole("button", "menu");
    await menu.tap();
    await calculator.press("2");
    await screen.getByRole("menuitem", /Plane Geometry$/).tap();
    await screen.getByRole("img", /^Geometry: 4 objects/).waitFor();
    const plane = await shown();
    // A segment, on the plane.
    await menu.tap();
    await screen.getByRole("menuitem", /Points & Lines$/).tap();
    await screen.getByRole("menuitem", /Segment$/).tap();
    for (const at of [[-6, -12, 0], [4, -15, 0]]) await browser.evaluate(clickGraph, at);
    await screen.getByRole("img", /^Geometry: 7 objects/).waitFor();
    await calculator.press("Escape");

    // Undo takes the segment and its two points away, and then the view.
    await calculator.press("Control+z");
    await screen.getByRole("img", /^Geometry: 4 objects/).waitFor();
    await calculator.press("Control+z");

    await expect(screen.getByRole("img", /^Graph of f1/)).toBeVisible();
    await expect.poll(shown).toEqual(["5 u", "10 cm"]);
    expect(graphing).toEqual(["5 u", "10 cm"]);
    expect(plane).toEqual(["10 cm"]);
  });

  test("a measurement on the graph keeps its variable while Plane Geometry hides it", async ({ app, screen, browser }) => {
    await openDrawings(app, screen, bothSurfaces);
    const calculator = screen.getByRole("application", "CAS calculator");
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await calculator.press("2");
    await screen.getByRole("menuitem", /Plane Geometry$/).tap();
    await expect.poll(() => browser.evaluate(measurements)).toEqual(["10 cm"]);

    await calculator.press("Control+i");
    await screen.getByRole("menuitem", /Add Calculator$/).tap();
    await calculator.pressSequentially("len+1");
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText(/Result: 6/);
  });

  test("a picture covers the page round the analytic window, and what's drawn on the plane isn't greyed over it", async ({ app, screen, browser }) => {
    await openDrawings(app, screen, { ...bothSurfaces, view: "plane", hideAnalytic: false, plane: { x: 0, y: 0, w: 32, frame: { xmin: -13, xmax: 3, ymin: -9, ymax: 3 } } });
    const greyed = () => document.querySelectorAll('svg[aria-label^="Geometry:"] g[mask]').length;
    const before = await browser.evaluate(greyed);
    const rgba = new Uint8Array(60 * 30 * 4).fill(200);
    await screen.getByRole("group", "Keypad").getByRole("button", /^doc/).tap();
    await screen.getByRole("menuitem", /Insert$/).tap();

    await screen.getByRole("menuitem", /Image/).setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from(png(60, 30, rgba)) });
    await screen.getByRole("status").filter({ hasText: "Image inserted" }).waitFor();

    // Half the page across, not half the window's frame.
    const share = await browser.evaluate(() => document.querySelector('img[src^="data:image"]')!.getBoundingClientRect().width / document.querySelector('svg[aria-label^="Geometry:"]')!.getBoundingClientRect().width);
    expect(share).toBeCloseTo(0.5, 1);
    expect(before).toBeGreaterThan(0);
    expect(await browser.evaluate(greyed)).toBe(0);
  });

  test("Coordinates and Equations offers what's on the graph, and nothing from its Plane Geometry", async ({ app, screen, browser }) => {
    await openDrawings(app, screen, bothSurfaces);
    const calculator = screen.getByRole("application", "CAS calculator");
    await browser.evaluate(clickGraph, [3, 0, 0]);
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await calculator.press("1");
    await screen.getByRole("menuitem", /Coordinates and Equations$/).tap();
    await screen.getByRole("dialog", "Coordinates and Equations").waitFor();

    await calculator.press("ArrowRight");

    await screen.getByRole("listbox").waitFor();
    // The file gives the page's objects names in order: the plane's are C, D and s2.
    expect(await browser.evaluate(() => [...document.querySelectorAll("[role=option]")].map((o) => o.textContent))).toEqual(["A", "B", "s1"]);
  });

  test("a relation goes while its Show When is false, and hiding one that has it offers its conditions instead", async ({ app, screen, browser }) => {
    const slider = { name: "a", value: 1, min: 0, max: 5, step: "auto" as const };
    await openDrawings(app, screen, { relations: [{ n: 1, text: "y=x-2", op: "=", row: astToRow(parse("y=x-2")) }], sliders: [slider] });
    const calculator = screen.getByRole("application", "CAS calculator");
    const menu = screen.getByRole("group", "Keypad").getByRole("button", "menu");
    const labels = () => [...document.querySelectorAll<HTMLElement>('[data-gobj^="label:rel"]')].filter((l) => l.offsetWidth > 0).length;
    const actions = async (item: RegExp) => {
      await menu.tap();
      await calculator.press("1");
      await screen.getByRole("menuitem", item).tap();
    };
    const before = await browser.evaluate(labels);
    await actions(/Set Conditions$/);
    await screen.getByRole("dialog", "Conditional Attributes").waitFor();
    await calculator.pressSequentially("a>2");
    await calculator.press("Enter");
    await expect.poll(() => browser.evaluate(labels)).toBe(0);

    await actions(/Hide\/Show$/);
    await screen.getByRole("dialog", "Hide/Show").getByText("Show rel1").tap();
    await screen.getByRole("dialog", "Hide/Show").getByRole("button", "OK").tap();
    await screen.getByRole("dialog", "Object Has Conditions").getByRole("button", "Modify Conditions").tap();

    await expect(screen.getByRole("dialog", "Conditional Attributes")).toContainText("a>2");
    expect(before).toBe(1);
  });

  // As on the handheld (checked on a real CX II CAS): opaque, but under the axes and curves and over an inequality's half-clear region.
  test("a filled triangle is opaque, over an inequality's region and under the graph", async ({ app, screen, browser }) => {
    const at = [[-6, -12], [6, -12], [0, 6]].map(([x, y], i) => ({ id: "ABC"[i]!, kind: "point" as const, x: x!, y: y! }));
    await openDrawings(app, screen, {
      relations: [{ n: 1, text: "y<x", op: "<", row: astToRow(parse("y<x")) }],
      geo: { objects: [...at, { id: "p1", kind: "polygon", pts: ["A", "B", "C"], attrs: { fill: "#ff8000" } }], tool: null, sel: null },
    });

    const drawn = () =>
      browser.evaluate(() => {
        const [curves, inside] = [document.querySelector<HTMLCanvasElement>('canvas[aria-label^="Graph of"]')!, document.querySelector('[data-figures="graph"] polygon')!];
        const regions = curves.parentElement!.querySelector<HTMLCanvasElement>("canvas[aria-hidden]")!;
        const spot = (c: HTMLCanvasElement) => c.getContext("2d")!.getImageData(Math.round(c.width * 0.8), Math.round(c.height * 0.8), 1, 1).data[3];
        const under = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
        return inside && { fill: getComputedStyle(inside).fill, opacity: getComputedStyle(inside).fillOpacity, order: under(regions, inside) && under(inside, curves), region: spot(regions), curves: spot(curves) };
      });
    await expect.poll(drawn).toEqual({ fill: "rgb(255, 128, 0)", opacity: "1", order: true, region: 128, curves: 0 });
  });

  test("a parametric curve entered again keeps its colour and its conditions", async ({ app, screen, browser }) => {
    const curve = { n: 1, x: "t", y: "3", xRow: astToRow(parse("t")), yRow: astToRow(parse("3")), tmin: -5, tmax: 5, tstep: 0.1, colour: "#00aa00", cond: { show: "a>0" } };
    await openDrawings(app, screen, { functions: [], parametrics: [curve], sliders: [{ name: "a", value: 1, min: 0, max: 5, step: "auto" as const }] });
    const calculator = screen.getByRole("application", "CAS calculator");
    const menu = screen.getByRole("group", "Keypad").getByRole("button", "menu");
    const colour = () => browser.evaluate(() => getComputedStyle(document.querySelector('[data-gobj="label:x1"]')!).color);
    const before = await colour();
    await browser.evaluate(() => {
      const label = document.querySelector('[data-gobj="label:x1"]')!;
      for (const type of ["pointerdown", "pointerup", "dblclick"]) label.dispatchEvent(new PointerEvent(type, { pointerId: 1, bubbles: true, cancelable: true }));
    });

    await calculator.press("Enter");
    await screen.getByRole("status").getByText(/^Plotted x1/).waitFor();
    await menu.tap();
    await calculator.press("1");
    await screen.getByRole("menuitem", /Set Conditions$/).tap();

    await expect(screen.getByRole("dialog", "Conditional Attributes")).toContainText("a>0");
    expect(await colour()).toBe(before);
  });

  // Checked on a real CX II CAS: the axes' numbers keep their own colour, and stay when a Show When hides the axes.
  test("the axes take a Line Color and a Show When from their ctrl menu, their numbers apart", async ({ app, screen, browser }) => {
    await openDrawings(app, screen, { sliders: [{ name: "a", value: 1, min: 0, max: 5, step: "auto" as const }] });
    const calculator = screen.getByRole("application", "CAS calculator");
    const dialog = screen.getByRole("dialog", "Conditional Attributes");
    const conditions = async (at: number[]) => {
      await browser.evaluate(clickGraph, at);
      await screen.getByRole("menuitem", /Conditions\.\.\.$/).tap();
      await dialog.waitFor();
    };
    const axis = () => browser.evaluate(inkIn, [6.2, 0.4, 6.8, -0.4]);
    const number = () => browser.evaluate(inkIn, [8.8, -0.8, 10, -2.4]);
    const before = [await axis(), await number()];

    await conditions([6.5, 0, 2]);
    await calculator.press("Tab");
    await calculator.pressSequentially("a+6");
    await calculator.press("Enter");
    await expect.poll(axis).toBe("red");
    const coloured = await number();
    await conditions([6.5, 0, 2]);
    await calculator.pressSequentially("a>2");
    await calculator.press("Enter");

    await expect.poll(axis).toBe("none");
    expect([before, coloured, await number()]).toEqual([["black", "black"], "black", "black"]);
  });

  test("Conditional Attributes' Colors... shows the numbered colours, and one of them colours a graph and its label", async ({ app, screen, browser }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.pressSequentially("x/2");
    await calculator.press("Enter");
    await screen.getByRole("img", /^Graph of f1/).waitFor();
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await calculator.press("1");
    await screen.getByRole("menuitem", /Set Conditions$/).tap();
    const dialog = screen.getByRole("dialog", "Conditional Attributes");
    // Show When hides a graph only when it is false, and x has no value here, so all of it is drawn.
    await calculator.pressSequentially("x>0");
    await calculator.press("Tab");
    await calculator.pressSequentially("7.9");
    await dialog.getByRole("button", "Colors...").tap();
    const chart = screen.getByRole("dialog", "Conditional Color");
    await chart.waitFor();
    const numbers = await browser.evaluate(() => [...document.querySelectorAll('[aria-label="Colors"] li')].map((li) => li.textContent));

    await chart.getByRole("button", "OK").tap();
    await dialog.getByRole("button", "OK").tap();

    await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('[data-gobj="label:f1"]')!).color)).toBe("rgb(255, 0, 0)");
    expect(numbers).toEqual(Array.from({ length: 15 }, (_, i) => String(i + 1)));
  });

  test("a graph deleted from its page takes the function f1 with it", async ({ app, screen, browser }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    const keypad = screen.getByRole("group", "Keypad");
    for (const k of ["x", "Enter"]) await calculator.press(k);
    // The curve's label shows only once the curve is drawn, and can be clicked.
    await screen.getByText(/^f1\(x\)=/).waitFor();
    // On y = x, a third as high in this window as in clickGraph's.
    await browser.evaluate(clickGraph, [5, 15, 2]);
    await screen.getByRole("menuitem", /Delete$/).tap();
    await screen.getByRole("img", /^Graph of no functions/).waitFor();

    await keypad.getByRole("button", /^var/).tap();

    await expect(screen.getByText("(no variables)")).toBeVisible();
  });
});
