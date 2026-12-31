// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { newPage, type GraphsPage } from "../state/document";
import { curveVariables } from "./variables";

describe("curveVariables", () => {
  it("names each curve and surface as the handheld does, and leaves out one with nothing typed", () => {
    const at = { tmin: 0, tmax: 6, tstep: 0.1, xRow: [], yRow: [] };
    const page: GraphsPage = {
      ...(newPage("graphs") as GraphsPage),
      functions: [{ n: 1, text: "x^2", row: [] }],
      relations: [{ n: 1, text: "x^2+y^2=4", row: [], op: "=" }],
      parametrics: [{ n: 1, x: "cos(t)", y: "sin(t)", ...at }, { n: 2, x: "2", y: "", polar: true, ...at }],
      surfaces: [{ n: 1, text: "x*y", row: [] }, { n: 2, text: "", row: [] }],
      psurfaces: [{ n: 1, texts: ["t", "u", "t*u"], rows: [], range: [] }],
    };
    expect(curveVariables(page).map((v) => `${v.name}(${v.params})=${v.text}`)).toEqual(["f1(x)=x^2", "rel1(x,y)=x^2+y^2=4", "x1(t)=cos(t)", "y1(t)=sin(t)", "r2(θ)=2", "z1(x,y)=x*y", "xp1(t,u)=t", "yp1(t,u)=u", "zp1(t,u)=t*u"]);
  });
});
