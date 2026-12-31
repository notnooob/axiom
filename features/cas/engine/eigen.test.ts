// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { eigenvalues, eigenvectors } from "./eigen";

const near = (a: number[][], b: number[][]) => a.forEach((row, i) => row.forEach((v, j) => expect(v).toBeCloseTo(b[i]![j]!, 5)));

describe("eigenvectors", () => {
  // Each checked on a real CX II CAS, signs included.
  it.each([
    [[[2, 0], [0, 3]], [[1, 0], [0, 1]]],
    [[[2, 1], [1, 2]], [[0.707107, -0.707107], [0.707107, 0.707107]]],
    [[[-1, -6], [-5, -1]], [[0.738549, 0.738549], [-0.6742, 0.6742]]],
    [[[1, 2], [3, 4]], [[-0.824565, -0.415974], [0.565767, -0.909377]]],
    [[[0, 0], [7, -5]], [[0, 0.581238], [1, 0.813733]]],
    [[[1, 1], [0, 1]], [[1, -1], [0, 0]]],
    [[[1, 2, 3], [0, 4, 5], [0, 0, 6]], [[1, 0.5547, 0.510841], [0, 0.83205, 0.798189], [0, 0, 0.319275]]],
    [[[1, 2, 3], [2, 4, 5], [3, 5, 6]], [[-0.327985, -0.736976, 0.591009], [-0.591009, -0.327985, -0.736976], [-0.736976, 0.591009, 0.327985]]],
    [[[1, 2, 3], [4, 5, 6], [7, 8, 10]], [[-0.223513, -0.865846, 0.278296], [-0.503946, 0.085651, -0.831847], [-0.834314, 0.492925, 0.48019]]],
    [[[1, 2, 1], [6, -1, 0], [-1, -2, -1]], [[-0.408248, 0.485071, -0.069673], [0.816497, 0.727607, -0.41804], [0.408248, -0.485071, 0.905753]]],
    [[[3, 1, 0], [1, 3, 1], [0, 1, 3]], [[0.5, 0.707107, 0.5], [-0.707107, 0, 0.707107], [0.5, -0.707107, 0.5]]],
    [[[1, 5, 2], [3, 1, 4], [2, 2, 1]], [[-0.660002, -0.84131, -0.842361], [-0.617662, 0.504206, 0.22855], [-0.427658, 0.194869, 0.488049]]],
    [[[4, 6, -2], [9, 0, 2], [-6, -2, 7]], [[0.529835, -0.45685, 0.011816], [-0.840169, -0.223278, 0.320189], [0.115717, 0.861066, 0.94728]]],
  ])("%j has the handheld's", (m, wanted) => near(eigenvectors(m)!, wanted));

  it("are each its own eigenvalue's, of length one", () => {
    let seed = 7;
    const next = () => (seed = (seed * 48271) % 2147483647) % 19;
    for (let k = 0; k < 300; k++) {
      const n = 2 + (k % 4);
      const half = Array.from({ length: n }, () => Array.from({ length: n }, () => next() - 9));
      // A symmetric one always has real ones; of the others, those that do.
      const m = k % 2 ? half : half.map((row, i) => row.map((v, j) => v + half[j]![i]!));
      const vectors = eigenvectors(m);
      const values = eigenvalues(m)!;
      if (values.some((v) => v.im !== 0)) {
        expect(vectors).toBeNull();
        continue;
      }
      for (let j = 0; j < n; j++) {
        const v = vectors!.map((row) => row[j]!);
        expect(Math.hypot(...v)).toBeCloseTo(1, 9);
        m.forEach((row, i) => expect(row.reduce((s, x, c) => s + x * v[c]!, 0)).toBeCloseTo(values[j]!.re * v[i]!, 6));
      }
    }
  });
});
