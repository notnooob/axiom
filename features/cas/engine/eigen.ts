// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A real matrix's eigenvalues in the order the handheld lists them (eigVl):
 * the order the classic balance, reduce-to-Hessenberg and shifted-QR method
 * finds them in, each at its place on the diagonal. Giac's are in another
 * order, and sorting doesn't give the handheld's: eigVl([[3,8][1,2]]) is
 * {5.37228,−0.372281}, eigVl([[2,0][0,−3]]) is {2.,−3.} and
 * eigVl([[1,0,0][0,−2,0][0,0,2]]) is {1.,−2.,2.} there (checked on a real
 * CX II CAS).
 *
 * And its eigenvectors (eigVc), the columns in the same order, each of length
 * one and with the sign the same method leaves it. That sign depends on every
 * step of it: the handheld's are those of LAPACK 3.0's dgeev (reflections,
 * two real shifts where the last corner has real eigenvalues, and dlanv2's
 * turn for the last two), which is written here from its description. Of 66
 * matrices checked, only four differ: three with an eigenvalue twice and one
 * with no inverse, where what's left of rounding decides.
 */

const RADIX = 2;
const ULP = 2 ** -52;
const TINY = 1e-290;

type Matrix = number[][];
const sign = (a: number, b: number) => (b >= 0 ? Math.abs(a) : -Math.abs(a));
const swap = <T>(list: T[], i: number, j: number) => ([list[i], list[j]] = [list[j]!, list[i]!]);

/**
 * Balances a: first moves rows and columns that already isolate an eigenvalue
 * (a row or column with nothing off the diagonal) to the bottom or the left,
 * then scales the rest so row and column norms are close. Returns the rows
 * low…high still to be worked; the others' eigenvalues are on the diagonal.
 * And what was done to each: the row it changed places with, or its scale.
 */
function balance(a: Matrix): { low: number; high: number; scale: number[] } {
  const n = a.length;
  const scale = new Array<number>(n).fill(1);
  let k = 0;
  let l = n - 1;
  const exchange = (j: number, m: number) => {
    scale[m] = j;
    if (j === m) return;
    for (let i = 0; i <= l; i++) swap(a[i]!, j, m);
    for (let i = k; i < n; i++) [a[j]![i], a[m]![i]] = [a[m]![i]!, a[j]![i]!];
  };
  const alone = (at: (i: number) => number, j: number, from: number) => {
    for (let i = from; i <= l; i++) if (i !== j && at(i) !== 0) return false;
    return true;
  };
  // Rows isolating an eigenvalue, pushed down, then columns, pushed left.
  for (let j = l; j >= 0; j--)
    if (alone((i) => a[j]![i]!, j, 0)) {
      if (l === 0) return { low: 0, high: 0, scale };
      exchange(j, l);
      j = l--;
    }
  for (let j = k; j <= l; j++)
    if (alone((i) => a[i]![j]!, j, k)) {
      exchange(j, k);
      j = k++;
    }
  for (let changed = true; changed; ) {
    changed = false;
    for (let i = k; i <= l; i++) {
      let [c, r] = [0, 0];
      for (let j = k; j <= l; j++)
        if (j !== i) {
          c += Math.abs(a[j]![i]!);
          r += Math.abs(a[i]![j]!);
        }
      if (c === 0 || r === 0) continue;
      const s = c + r;
      let f = 1;
      for (; c < r / RADIX; f *= RADIX) [c, r] = [c * RADIX, r / RADIX];
      for (; c / RADIX >= r; f /= RADIX) [c, r] = [c / RADIX, r * RADIX];
      if (c + r >= 0.95 * s) continue;
      changed = true;
      scale[i]! *= f;
      for (let j = k; j < n; j++) a[i]![j]! /= f;
      for (let j = 0; j <= l; j++) a[j]![i]! *= f;
    }
  }
  return { low: k, high: l, scale };
}

/** The reflection that leaves v only its first element: that element, and the reflection's own vector (its first is 1) and factor. */
function reflection(v: number[]): { first: number; u: number[]; t: number } {
  const [a, ...rest] = v as [number, ...number[]];
  const norm = Math.hypot(...rest);
  if (norm === 0) return { first: a, u: [1, ...rest], t: 0 };
  const first = -sign(Math.hypot(a, norm), a);
  return { first, u: [1, ...rest.map((x) => x / (a - first))], t: (first - a) / first };
}
/** A reflection of the rows from `at` on, in the columns from `from` on. */
function reflectRows(a: Matrix, at: number, { u, t }: { u: number[]; t: number }, from: number): void {
  for (let j = from; j < a.length; j++) {
    const s = t * u.reduce((sum, x, i) => sum + x * a[at + i]![j]!, 0);
    u.forEach((x, i) => (a[at + i]![j]! -= s * x));
  }
}
/** And of the columns, in the rows up to `to`. */
function reflectColumns(a: Matrix, at: number, { u, t }: { u: number[]; t: number }, to: number): void {
  for (let i = 0; i <= to; i++) {
    const s = t * u.reduce((sum, x, j) => sum + x * a[i]![at + j]!, 0);
    u.forEach((x, j) => (a[i]![at + j]! -= s * x));
  }
}

/** The turn (c, s) that takes the corner a b, c d to triangular form, and the corner after it; its last number isn't 0 where the eigenvalues are complex. */
function corner(a: number, b: number, c: number, d: number): { at: [number, number, number, number]; cos: number; sin: number } {
  if (c === 0) return { at: [a, b, c, d], cos: 1, sin: 0 };
  if (b === 0) return { at: [d, -c, 0, a], cos: 0, sin: 1 };
  if (a === d && b < 0 !== c < 0) return { at: [a, b, c, d], cos: 1, sin: 0 };
  const apart = a - d;
  const p = 0.5 * apart;
  const most = Math.max(Math.abs(b), Math.abs(c));
  const least = Math.min(Math.abs(b), Math.abs(c)) * Math.sign(b) * Math.sign(c);
  const scale = Math.max(Math.abs(p), most);
  let z = (p / scale) * p + (most / scale) * least;
  if (z >= 4 * ULP) {
    z = p + sign(Math.sqrt(scale) * Math.sqrt(z), p);
    const long = Math.hypot(c, z);
    return { at: [d + z, b - c, 0, d - (most / z) * least], cos: z / long, sin: c / long };
  }
  // Complex, or all but equal: the two on the diagonal made the same.
  const both = b + c;
  const long = Math.hypot(both, apart);
  const cos = Math.sqrt(0.5 * (1 + Math.abs(both) / long));
  const sin = -(p / (long * cos)) * sign(1, both);
  const [aa, bb, cc, dd] = [a * cos + b * sin, -a * sin + b * cos, c * cos + d * sin, -c * sin + d * cos];
  const [e, f, g, h] = [aa * cos + cc * sin, bb * cos + dd * sin, -aa * sin + cc * cos, -bb * sin + dd * cos];
  const mid = 0.5 * (e + h);
  if (g === 0) return { at: [mid, f, 0, mid], cos, sin };
  if (f === 0) return { at: [mid, -g, 0, mid], cos: -sin, sin: cos };
  if (f < 0 !== g < 0) return { at: [mid, f, g, mid], cos, sin };
  const [x, y] = [Math.sqrt(Math.abs(f)), Math.sqrt(Math.abs(g))];
  const over = 1 / Math.sqrt(Math.abs(f + g));
  const more = sign(x * y, g);
  return { at: [mid + more, f - g, 0, mid - more], cos: cos * x * over - sin * y * over, sin: cos * y * over + sin * x * over };
}

/** Takes an upper Hessenberg matrix to triangular form by shifted QR steps, collecting what they did in z; false if it doesn't settle. */
function triangular(h: Matrix, z: Matrix, low: number, high: number): boolean {
  const n = h.length;
  const norm = Math.max(...h.map((_, j) => h.reduce((s, row, i) => s + (i <= j + 1 ? Math.abs(row[j]!) : 0), 0)));
  for (let i = high; i >= low; ) {
    let l = low;
    for (let step = 0; ; step++) {
      let k = i;
      for (; k > l; k--) if (Math.abs(h[k]![k - 1]!) <= Math.max(ULP * (Math.abs(h[k - 1]![k - 1]!) + Math.abs(h[k]![k]!) || norm), TINY)) break;
      l = k;
      if (l > low) h[l]![l - 1] = 0;
      if (l >= i - 1) break;
      if (step === 30) return false;
      // The shifts: the last corner's eigenvalues, or the nearer one twice where they're real.
      let [last, before, product] = [h[i]![i]!, h[i - 1]![i - 1]!, h[i]![i - 1]! * h[i - 1]![i]!];
      if (step === 10 || step === 20) {
        const s = Math.abs(h[i]![i - 1]!) + Math.abs(h[i - 1]![i - 2]!);
        last = before = 0.75 * s + h[i]![i]!;
        product = -0.4375 * s * s;
      } else {
        const half = (before - last) * 0.5;
        const d = half * half + product;
        if (d > 0) {
          const mean = 0.5 * (before + last);
          const far = sign(Math.sqrt(d), mean) + mean;
          last = before = Math.abs(before) > Math.abs(last) ? (before * last - product) / far : far;
          product = 0;
        }
      }
      let v: number[] = [];
      let m = i - 2;
      for (; ; m--) {
        const [p, q] = [h[m]![m]!, h[m + 1]![m + 1]!];
        const [x, y] = [last - p, before - p];
        v = [(y * x - product) / h[m + 1]![m]! + h[m]![m + 1]!, q - p - y - x, h[m + 2]![m + 1]!];
        const s = v.reduce((sum, u) => sum + Math.abs(u), 0);
        v = v.map((u) => u / s);
        if (m === l || Math.abs(h[m]![m - 1]!) * (Math.abs(v[1]!) + Math.abs(v[2]!)) <= ULP * Math.abs(v[0]!) * (Math.abs(h[m - 1]![m - 1]!) + Math.abs(p) + Math.abs(q))) break;
      }
      for (let k = m; k < i; k++) {
        const size = Math.min(3, i - k + 1);
        const r = reflection(k > m ? Array.from({ length: size }, (_, j) => h[k + j]![k - 1]!) : v.slice(0, size));
        if (k > m) for (let j = 0; j < size; j++) h[k + j]![k - 1] = j ? 0 : r.first;
        else if (m > l) h[k]![k - 1] = -h[k]![k - 1]!;
        reflectRows(h, k, r, k);
        reflectColumns(h, k, r, Math.min(k + 3, i));
        reflectColumns(z, k, r, n - 1);
      }
    }
    if (l === i - 1) {
      const { at, cos, sin } = corner(h[i - 1]![i - 1]!, h[i - 1]![i]!, h[i]![i - 1]!, h[i]![i]!);
      [h[i - 1]![i - 1], h[i - 1]![i], h[i]![i - 1], h[i]![i]] = at;
      const turn = (x: number, y: number): [number, number] => [cos * x + sin * y, cos * y - sin * x];
      for (let j = i + 1; j < n; j++) [h[i - 1]![j], h[i]![j]] = turn(h[i - 1]![j]!, h[i]![j]!);
      for (let j = 0; j < i - 1; j++) [h[j]![i - 1], h[j]![i]] = turn(h[j]![i - 1]!, h[j]![i]!);
      for (const row of z) [row[i - 1], row[i]] = turn(row[i - 1]!, row[i]!);
    }
    i = l - 1;
  }
  return true;
}

type Form = { h: Matrix; z: Matrix; low: number; high: number; scale: number[] };
/** A square matrix in triangular form, with what took it there; null for one that isn't square or numbers, or doesn't settle. */
function form(m: Matrix): Form | null {
  const n = m.length;
  if (!n || m.some((row) => row.length !== n || row.some((v) => !Number.isFinite(v)))) return null;
  const h = m.map((row) => [...row]);
  const { low, high, scale } = balance(h);
  const z = h.map((_, i) => h.map((_, j) => Number(i === j)));
  for (let k = low; k < high - 1; k++) {
    const r = reflection(Array.from({ length: high - k }, (_, i) => h[k + 1 + i]![k]!));
    for (let i = k + 1; i <= high; i++) h[i]![k] = i === k + 1 ? r.first : 0;
    reflectColumns(h, k + 1, r, high);
    reflectRows(h, k + 1, r, k + 1);
    reflectColumns(z, k + 1, r, n - 1);
  }
  return triangular(h, z, low, high) ? { h, z, low, high, scale } : null;
}

/** A square matrix's eigenvalues in the handheld's order, or null (not square, not numbers, no convergence). */
export function eigenvalues(m: Matrix): { re: number; im: number }[] | null {
  const f = form(m);
  if (!f) return null;
  const { h } = f;
  return h.map((row, i) => {
    const [above, below] = [i ? row[i - 1]! : 0, h[i + 1]?.[i] ?? 0];
    const im = above ? Math.sqrt(Math.abs(above)) * Math.sqrt(Math.abs(h[i - 1]![i]!)) : below ? -Math.sqrt(Math.abs(below)) * Math.sqrt(Math.abs(row[i + 1]!)) : 0;
    return { re: row[i]!, im };
  });
}

/** A square matrix's eigenvectors as the handheld gives them, the columns in `eigenvalues`' order; null where they aren't all real. */
export function eigenvectors(m: Matrix): Matrix | null {
  const f = form(m);
  if (!f) return null;
  const { h, z, low, high, scale } = f;
  const n = h.length;
  if (h.some((row, i) => i > 0 && row[i - 1] !== 0)) return null;
  // The triangular matrix's own, a column at a time from its diagonal up, then the original's.
  const out = h.map(() => new Array<number>(n).fill(0));
  for (let c = 0; c < n; c++) {
    const value = h[c]![c]!;
    const least = Math.max(ULP * Math.abs(value), TINY);
    const x = new Array<number>(n).fill(0);
    x[c] = 1;
    for (let i = c - 1; i >= 0; i--) {
      let sum = 0;
      for (let j = i + 1; j <= c; j++) sum += h[i]![j]! * x[j]!;
      const by = h[i]![i]! - value;
      x[i] = -sum / (Math.abs(by) < least ? least : by);
    }
    for (let i = 0; i < n; i++) out[i]![c] = z[i]!.reduce((s, v, j) => s + v * x[j]!, 0) * (i >= low && i <= high ? scale[i]! : 1);
  }
  // The balancing's exchanges undone, last one first.
  for (let i = low - 1; i >= 0; i--) swap(out, i, scale[i]!);
  for (let i = high + 1; i < n; i++) swap(out, i, scale[i]!);
  const lengths = h.map((_, j) => Math.hypot(...out.map((row) => row[j]!)));
  return out.map((row) => row.map((v, j) => v / lengths[j]!));
}
