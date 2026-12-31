// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What each Catalog function takes: how many arguments, and of what kind.
 * dim(65) is an error on the handheld, and so are mid("2+3") and
 * augment({1,2},3), where the engine makes something of them. Every line of
 * the table was checked on a real CX II CAS, each argument with numbers,
 * text, a list, a matrix, an undefined name, an expression, true and a
 * condition. An argument is refused only where every kind it could be is;
 * one that can't be told before it's worked out (f(2), l[k]) never is.
 */
import { isCommand, mapAst, parse, type Ast } from "../math/ast";
import { isRelation, isTruth, number } from "./conditions";
import { readDefinition } from "./program";

const FEW = "Error: Too few arguments";
const MANY = "Error: Too many arguments";
const KIND = "Error: Wrong kind of input";
const ARGUMENT = "Error: Argument error";
const DOMAIN = "Error: Domain error";
const TRUTH = "Error: true and false can't be used in a calculation";
const LIST = "Error: Expected a list";
const BOX = "Error: Expected a list or matrix";
const MATRIX = "Error: Expected a matrix";
const VARIABLE = "Error: Expected a variable name";
const TEXT = "Error: Expected text in quotes";

/**
 * The kinds: n a whole number from 1, z 0, - a negative one, q any other
 * number, i a complex one; S text, L a list, M a matrix; x a name with nothing in it,
 * e an expression with one, B true or false, C an inequality, Q an equation.
 */
const ALL = "nz-qiSLMxeBCQ";
const NUMBERS = "nz-q";
const SCALARS = "nz-qixe";

/** What an argument can't be, by the letter the table gives its place, and the error it's refused with. */
const PLACES: Record<string, [kinds: string, error: string][]> = {
  ".": [],
  // A value, and one that can't be a condition either.
  v: [["B", TRUTH]],
  w: [["BC", TRUTH]],
  W: [["BC", TRUTH], ["Q", KIND]],
  // A list; one or the name of one; a list or matrix; a matrix; a square one.
  l: [["nz-qiSMxeBCQ", LIST]],
  j: [["nz-qiSMB", LIST]],
  b: [["nz-qiSxeBCQ", BOX]],
  m: [["nz-qiSLxeBCQ", MATRIX]],
  s: [["nz-qiSLxeBCQ", "Error: Needs a square matrix"]],
  // A whole number from 1, one from 0, and any whole number.
  n: [["iSLMxeBCQ", KIND], ["z-q", DOMAIN]],
  o: [["iSLMxeBCQ", KIND], ["-q", DOMAIN]],
  N: [["qiSLMxeBCQ", DOMAIN]],
  // How many to take, and where to start.
  c: [["-qiSLMxeBCQ", DOMAIN]],
  C: [["z-qiSLMxeBCQ", DOMAIN]],
  h: [["iSLMxeC", DOMAIN], ["B", TRUTH]],
  // The end of an interval, or a limit's point.
  p: [["LM", ARGUMENT], ["B", TRUTH]],
  P: [["LM", ARGUMENT], ["BC", TRUTH]],
  // A distribution's values: one number, or a list of them; degrees of freedom.
  t: [["LM", KIND]],
  T: [["M", KIND]],
  u: [["LM", KIND], ["-q", DOMAIN]],
  // A loan's or a savings account's, a rate's, and a date.
  f: [["SB", ARGUMENT], ["LM", KIND]],
  g: [["iSB", ARGUMENT], ["LM", KIND]],
  G: [["iSB", ARGUMENT], ["M", KIND]],
  // Text; text or a list of it; what left( and rotate( take.
  q: [["nz-qiLMxeBCQ", TEXT]],
  Q: [["nz-qiMxeBC", TEXT]],
  a: [["nz-qiMB", ARGUMENT]],
  r: [["qiMxeBCQ", KIND]],
  x: [["nz-qiSMeBC", VARIABLE]],
  // Each of these is one function's.
  "=": [["nz-qiSxe", "Error: Solve needs an equation or inequality first"]],
  "1": [["nz-qiSLMxeC", "Error: nSolve needs one equation in one unknown"]],
  "'": [["nz-qiSLMxeBC", ARGUMENT]],
  K: [["LM", ARGUMENT]],
  k: [["LM", KIND]],
  "2": [["B", TRUTH], ["S", KIND]],
  E: [["B", TRUTH], ["LM", KIND]],
  y: [["BC", TRUTH], ["LM", KIND]],
  Y: [["SBCLM", KIND]],
  F: [["LMBC", ARGUMENT]],
  H: [["SLMBC", ARGUMENT]],
  I: [["iSB", DOMAIN]],
  d: [["nz-qixeBCQ", "Error: Expected text, a list or a matrix"]],
  e: [["B", TRUTH], ["M", KIND]],
  R: [["B", TRUTH], ["i", DOMAIN]],
  8: [["LM", KIND], ["iSxeBCQ", DOMAIN]],
  7: [["-qiSxeBCQ", DOMAIN]],
  5: [["nz-qiSe", ARGUMENT]],
  3: [["BC", KIND]],
  6: [["iSLMxeBCQ", KIND]],
  J: [["nz-qiSMxeBC", ARGUMENT]],
  V: [["-qnziSB", DOMAIN]],
  // How far a sequence goes.
  0: [["-qiSxeBCQ", DOMAIN], ["M", LIST]],
  "#": [["iSLMxeBCQ", "Error: Argument must be a number"]],
};

/** Each function's arguments, a place each; those after | can be left out, and + is any number more. A function that takes two ways has a line for each. */
const TAKES = new Map<string, string[]>();
for (const line of `
v: abs angle ceiling real imag sign √ sin cos tan csc sec cot sinh cosh tanh csch sech coth sin⁻¹ cos⁻¹ tan⁻¹ csc⁻¹ sec⁻¹ cot⁻¹ sinh⁻¹ cosh⁻¹ tanh⁻¹ csch⁻¹ sech⁻¹ coth⁻¹ ln tExpand
w: conj
.: approx floor int iPart fPart getNum getDenom string tCollect max min
7: char
d: dim
.|.: approxRational exact propFrac expand factor cFactor round
.|+: count piecewise
vv: remain intDiv nPr
RR: P▶Rx P▶Ry R▶Pr R▶Pθ
ww: nCr
..: gcd lcm mod countIf sumIf frequency
.x: exp▶list warnCodes
Kx: domain
Jx: linSolve
s3: charPoly
..|+: completeSquare
...: sumIf
v|.: comDenom
v|v: log
v|e: root
22: max min
vxpp: arcLen Σ Π
RxR: normalLine tangentLine
vx|e: avgRC centralDiff
vx|N: d
vx|pp: ∫
wxPP: nInt
.xp|p: limit
Txhh|h: seq
.0|n: seqn
.l0|n: seqn
.x.|v: taylor
.x|.: dominantTerm
Fx|pp: fMin fMax
Hx|pp: nfMin nfMax
.x|.: nDerivative
=x|+: solve cSolve
Wx|+: zeros cZeros
1x|pp: nSolve
'xx: deSolve
'xx|N: impDif
yy: polyGcd
yy|x: polyQuotient polyRemainder
y|x: polyCoeffs polyDegree
l: polyRoots cPolyRoots delVoid
Yx: polyRoots cPolyRoots
Vv: polyEval
bb: augment dotP crossP
b: diag cumulativeSum ΔList
b|nn: sum product
b|b: mean median stDevPop stDevSamp varPop varSamp
ll: freqTable▶list
ll|+: corrMat
.lll: interpolate
m: rowDim colDim rowNorm colNorm norm mat▶list unitV
m|.: det ref rref
mm: colAugment
mm|.: simult
m|nnnn: subMat
s: trace eigVl eigVc
Emn: mRow
Emnn: mRowAdd
mnn: rowAdd rowSwap
n: identity
nn: newMat randMat
o: newList
l|n: list▶mat
kxxnn: constructMat
|.: rand
88|.: randInt randBin randNorm
l8|.: randSamp
xo: randPoly
a|c: left right
aC|c: mid
r|N: rotate shift
q: expr
Q: ord
#|q: format
tX: Fill
X|+: SortA SortD
x|+: DelVar Lock Unlock
6: RandSeed
x: getLockInfo
.: isVoid
..|.: inString
..|..: when ifFn
Txxl..|.: euler rk23
I: isPrime
tt|tt: normCdf
T|tt: normPdf invNorm
ttt: tCdf
Tt: tPdf invt
Tu: χ²Pdf invχ²
ttu: χ²Cdf
ttuu: FCdf
Tuu: FPdf invF
tT: geomCdf poissCdf
ttt: geomCdf poissCdf
tT: geomPdf poissPdf
ut|T: binomCdf binomPdf
uttt: binomCdf
tut|.: invBinom
ttt|.: invBinomN
GG: dbd eff nom
gj|j: irr
ggj|j: npv
gggj|j: mirr
ffff|fff: tvmN tvmI tvmPV tvmPmt tvmFV
ffff|ffffff: bal amortTbl
fffff|ffffff: ΣInt ΣPrn
`.trim().split("\n")) {
  const at = line.indexOf(":", 1);
  for (const f of line.slice(at + 1).trim().split(" ")) TAKES.set(f, [...(TAKES.get(f) ?? []), line.slice(0, at)]);
}

/** Functions whose answer has a kind whatever they're given (a dimension, a list); of what they're given otherwise. */
const ANSWERS: Record<string, string> = {
  ...Object.fromEntries("seq newList mat▶list polyRoots cPolyRoots polyCoeffs".split(" ").map((f) => [f, "L"])),
  ...Object.fromEntries("identity newMat list▶mat constructMat ref rref randMat colAugment mRow mRowAdd rowAdd rowSwap subMat eigVc".split(" ").map((f) => [f, "M"])),
  ...Object.fromEntries("rowDim colDim getMode polyDegree inString".split(" ").map((f) => [f, "nz"])),
  dim: "nzL",
  string: "S",
  format: "S",
  solve: "BCQ",
};
/** Functions worked out on each item of a list. */
const EACH = new Set("abs √ sin cos tan sin⁻¹ cos⁻¹ tan⁻¹ sinh cosh tanh ln exp".split(" "));

const within = (kinds: string, of: string) => [...kinds].every((k) => of.includes(k));

/** A number's kind. */
const numberKind = (v: number) => (!Number.isFinite(v) ? "q" : !Number.isInteger(v) ? "q" : v > 0 ? "n" : v < 0 ? "-" : "z");

/** Every kind what's typed could turn out to be. held: the kinds a name holds. */
async function kindsOf(a: Ast, held: (name: string) => Promise<string>): Promise<string> {
  const of = (x: Ast) => kindsOf(x, held);
  const v = number(a);
  if (v !== null) return numberKind(v);
  switch (a.k) {
    case "str":
      return "S";
    case "list":
      return "L";
    case "mat":
      return "M";
    case "sym":
      return isTruth(a) ? "B" : a.name === "i" ? "i" : a.name === "∞" ? "q" : a.name === "undef" ? ALL : held(a.name);
    case "neg": {
      const k = await of(a.a);
      return within(k, NUMBERS) ? NUMBERS : within(k, "ixeLM") && k.length === 1 ? (k === "x" ? "e" : k) : ALL;
    }
    case "post":
      return a.op === "!" && within(await of(a.a), NUMBERS) ? NUMBERS : a.op === "ᵀ" ? "M" : ALL;
    case "call": {
      if (ANSWERS[a.f]) return a.f === "dim" && a.args.length === 1 && "LS".includes(await of(a.args[0]!)) ? "nz" : ANSWERS[a.f]!;
      if (a.f === "index" && within(await of(a.args[0]!), "xe")) return "e";
      if (!EACH.has(a.f) || a.args.length !== 1) return ALL;
      const k = await of(a.args[0]!);
      return k === "L" ? k : within(k, NUMBERS) ? `${NUMBERS}i` : within(k, "xe") ? "e" : ALL;
    }
    case "bin": {
      if (!["+", "-", "*", "/", "^", "&", "and", "or"].includes(a.op) && !isRelation(a)) return ALL;
      const [p, q] = [await of(a.a), await of(a.b)];
      if (isRelation(a)) return within(p + q, NUMBERS) ? "B" : !within(p + q, SCALARS) ? ALL : /[xe]/.test(p + q) ? (a.op === "=" || a.op === "≠" ? "Q" : "C") : "BCQ";
      if (a.op === "&") return "S";
      if (a.op === "and" || a.op === "or") return within(p + q, "BCQ") ? "BCQ" : ALL;
      if (within(p + q, NUMBERS)) return a.op === "^" ? `${NUMBERS}i` : NUMBERS;
      if (within(p + q, SCALARS)) return within(p, "xe") || within(q, "xe") ? "e" : p === "i" && within(q, NUMBERS) && "+-".includes(a.op) ? "i" : q === "i" && within(p, NUMBERS) && "+-*".includes(a.op) ? "i" : SCALARS;
      if ([p, q].includes("L") && within(p + q, `${SCALARS}L`)) return "L";
      return p === "M" && q === "M" && a.op !== "/" && a.op !== "^" ? "M" : ALL;
    }
    default:
      return ALL;
  }
}

/** What a function's variable can't be given a number for: g(2) of g(x)=completeSquare(x^2+2*x,x). */
const RIGID = new Set(["completeSquare", "impDif", "solve", "fMin", "fMax"]);

/** Why the handheld refuses a call for what it's given, or null. */
async function callRefused(a: Extract<Ast, { k: "call" }>, held: (name: string) => Promise<string>, given?: Map<string, string>): Promise<string | null> {
  if (a.f === "index") {
    // l[i], l["a"], and two places in a list. l[x] stays as it is.
    const [of, ...at] = await Promise.all(a.args.map((x) => kindsOf(x, held)));
    return (of === "L" && at.length > 1) || at.some((k) => within(k, "iSLMBz-q")) ? "Error: Dimension error" : null;
  }
  const ways = TAKES.get(a.f);
  if (!ways) return null;
  const count = a.args.length;
  const least = (w: string) => w.split("|")[0]!.length;
  const most = (w: string) => (w.endsWith("+") ? Infinity : w.replace("|", "").length);
  const way = ways.find((w) => count >= least(w) && count <= most(w));
  if (way === undefined) return count < Math.min(...ways.map(least)) ? FEW : MANY;
  // piecewise(value, condition, value, condition …).
  const places = a.f === "piecewise" ? ".5".repeat(count) : way.replace(/[|+]/g, "");
  if (RIGID.has(a.f) && a.args[1]?.k === "sym" && given?.has(a.args[1].name) && within(given.get(a.args[1].name)!, NUMBERS)) return VARIABLE;
  const kinds: string[] = [];
  for (const [i, x] of a.args.entries()) {
    const place = places[i] ?? places[places.length - 1]!;
    if (place === "X") {
      // The name of a list, which is changed where it's kept.
      const k = x.k === "sym" ? await held(x.name) : "e";
      if (within(k, "xe")) return VARIABLE;
      if (within(k, NUMBERS) || k === "S") return KIND;
      continue;
    }
    if (place === "x") {
      // A name, whatever it holds; several in a list; and x=1, where one can be given with its value.
      if (x.k === "sym" ? isTruth(x) || x.name === "i" : x.k === "list" ? !x.items.length || x.items.some((y) => y.k === "num" || y.k === "str") : x.k !== "call") {
        const k = await kindsOf(x, async () => "x");
        if (x.k === "list" || within(k, PLACES.x![0]![0])) return VARIABLE;
      }
      kinds.push("x");
      continue;
    }
    const refused = PLACES[place]!;
    // Two lists of bounds: normCdf({0,1},{1,2}).
    if (place === "t" && /Cdf$/.test(a.f) && (await kindsOf(x, held)).includes("L") && [i - 1, i + 1].some((j) => places[j] === "t" && a.args[j]?.k !== "num" && a.args[j])) continue;
    const k = refused.length || places === "bb" ? await kindsOf(x, held) : ALL;
    kinds.push(k);
    if (a.f === "char" && number(x)! > 0xffff) return DOMAIN;
    if (!k || !within(k, refused.map(([r]) => r).join(""))) continue;
    return refused.find(([r]) => r.includes(k[0]!))![1];
  }
  if (a.f === "nSolve" && isRelation(a.args[0]!)) {
    // One unknown: nSolve(x+y=3,x) has two.
    const [of, own] = [a.args[1]!, new Set<string>()];
    if (isRelation(of) && of.a.k === "sym") own.add(of.a.name);
    if (of.k === "sym") own.add(of.name);
    const names: string[] = [];
    mapAst(a.args[0]!, (x) => {
      if (x.k === "call") for (const y of x.args.slice(1)) if (y.k === "sym") own.add(y.name);
      if (x.k === "sym" && number(x) === null && !isTruth(x) && x.name !== "i") names.push(x.name);
      return x;
    });
    for (const n of names) if (!own.has(n) && (await held(n)) === "x") return PLACES["1"]![0]![1];
  }
  // Two lists or two matrices.
  if (places === "bb" && ((kinds[0] === "L" && kinds[1] === "M") || (kinds[0] === "M" && kinds[1] === "L"))) return KIND;
  return null;
}

/** A whole number written as a decimal where one is counted with: newMat(2.,2). */
export const wholeCounts = (a: Ast): Ast =>
  mapAst(a, (x) => {
    if (x.k !== "call") return x;
    const places = TAKES.get(x.f)?.find((w) => w.replace("|", "").length >= x.args.length)?.replace("|", "");
    if (!places || !/[nocC7]/.test(places)) return x;
    return { ...x, args: x.args.map((y, i) => (y.k === "num" && "nocC7".includes(places[i]!) && /^\d+\.0*$/.test(y.v) ? { k: "num", v: y.v.replace(/\..*/, "") } : y)) };
  });

/**
 * The error an entry just typed is refused with for what one of its functions
 * is given, or null. type: what a name holds, in the words getType gives;
 * source: a one-line function of the student's own, looked through with what
 * it's given (f(2) of f(x)=dim(x)).
 */
export async function argumentRefusal(
  text: string,
  type: (name: string) => Promise<string>,
  source: (name: string) => Promise<{ params: string[]; body: Ast } | null> = async () => null,
): Promise<string | null> {
  let a: Ast;
  try {
    if (readDefinition(text)) return null;
    a = parse(text);
  } catch {
    // A syntax error, which the entry's own reading reports.
    return null;
  }
  const known = new Map<string, string>();
  const look = async (x: Ast, own: ReadonlySet<string>, given?: Map<string, string>, inside: string[] = []): Promise<string | null> => {
    const held = async (name: string): Promise<string> => {
      if (given?.has(name) && !own.has(name)) return given.get(name)!;
      // A name another part of the entry gives its value, and the answer before it.
      if (own.has(name) || name === "ans" || /^_|[.\\@]/.test(name)) return ALL;
      if (!known.has(name)) known.set(name, ({ NONE: "x", NUM: NUMBERS, STR: "S", LIST: "L", MAT: "M", EXPR: "iexBCQ" } as Record<string, string>)[await type(name)] ?? ALL);
      return known.get(name)!;
    };
    const each = async (xs: Ast[], names = own) => {
      for (const y of xs) {
        const r = await look(y, names, given, inside);
        if (r) return r;
      }
      return null;
    };
    switch (x.k) {
      case "call": {
        const refused = await callRefused(x, held, given);
        if (refused) return refused;
        const f = isCommand(x.f) || x.f === "index" || inside.includes(x.f) ? null : await source(x.f);
        if (f && f.params.length === x.args.length) {
          const put = new Map<string, string>();
          for (const [i, y] of x.args.entries()) put.set(f.params[i]!, await kindsOf(y, held));
          // What a name in it holds may be a parameter's name here.
          const r = await look(f.body, new Set(), put, [...inside, x.f]);
          if (r) return r;
        }
        // Only the branch when( takes is worked out.
        if (x.f === "when" || x.f === "piecewise") return each(x.args.slice(0, 1));
        const names = x.args.slice(1).flatMap((y) => (y.k === "sym" ? [y.name] : y.k === "list" ? y.items.flatMap((z) => (z.k === "sym" ? [z.name] : [])) : []));
        return each(x.args, TAKES.get(x.f)?.some((w) => w.includes("x")) || ["Σ", "Π", "seqn", "series", "constructMat"].includes(x.f) ? new Set([...own, ...names]) : own);
      }
      case "bin": {
        // What's in a function is looked at when it's called.
        if ((x.op === "→" && x.b.k === "call" && x.b.f !== "index") || (x.op === ":=" && x.a.k === "call" && x.a.f !== "index")) return null;
        if (x.op !== "|" && x.op !== ":") return each([x.a, x.b]);
        const names = new Set(own);
        const read = (c: Ast): void => {
          if (c.k === "sym") names.add(c.name);
          else if (c.k === "bin") [c.a, c.b].forEach(read);
          else if (c.k === "call") c.args.forEach(read);
        };
        read(x.op === "|" ? x.b : x);
        return each([x.a, x.b], names);
      }
      case "neg":
      case "not":
      case "post":
        return each([x.a]);
      case "list":
        return each(x.items);
      case "mat":
        return each(x.rows.flat());
      default:
        return null;
    }
  };
  return look(a, new Set());
}
