// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Formula Sheets' cards: standard results, each in the calculator's own
 * linear syntax (so it draws as the calculator draws it and pastes straight
 * into the entry line), with a name and a short note in our own words. A
 * derivative is d(expr,x), the derivative template's own text: "d/dx(…)"
 * would be d divided by dx(…). Names keep their case on the card (Δ, A, F);
 * typed into the entry line, they fold to lower case as the handheld's do.
 */
/** plain: shown as written, not maths the entry line takes (so no Insert). */
export type Formula = { name: string; math: string; note?: string; plain?: boolean };
export type Sheet = { id: string; name: string; formulas: Formula[] };

export const SHEETS: Sheet[] = [
  {
    id: "algebra",
    name: "Algebra",
    formulas: [
      { name: "Quadratic formula", math: "x=(-b+√(b^2-4*a*c))/(2*a)", note: "The other root takes − before the root. Real roots need b²−4ac ≥ 0." },
      { name: "Discriminant", math: "Δ=b^2-4*a*c", note: "Positive: two real roots. Zero: one. Negative: none." },
      { name: "Difference of squares", math: "a^2-b^2=(a-b)*(a+b)" },
      { name: "Perfect square", math: "(a+b)^2=a^2+2*a*b+b^2" },
      { name: "Index laws", math: "a^m*a^n=a^(m+n)", note: "Also a^m ÷ a^n = a^(m−n) and (a^m)^n = a^(mn)." },
      { name: "Logarithm of a product", math: "log(m*n,b)=log(m,b)+log(n,b)" },
      { name: "Change of base", math: "log(x,b)=(ln(x))/(ln(b))" },
      { name: "Arithmetic sequence", math: "t(n)=a+(n-1)*d", note: "Sum of n terms: n/2 · (2a + (n−1)d)." },
      { name: "Geometric sequence", math: "t(n)=a*r^(n-1)", note: "Sum of n terms: a(rⁿ − 1)/(r − 1), for r ≠ 1." },
      { name: "Geometric series to infinity", math: "S=a/(1-r)", note: "Only when −1 < r < 1." },
    ],
  },
  {
    id: "trig",
    name: "Trigonometry",
    formulas: [
      { name: "Pythagorean identity", math: "sin(θ)^2+cos(θ)^2=1" },
      { name: "Tangent", math: "tan(θ)=(sin(θ))/(cos(θ))" },
      { name: "Sine rule", math: "a/sin(A)=b/sin(B)", note: "Each side over the sine of the angle opposite it." },
      { name: "Cosine rule", math: "c^2=a^2+b^2-2*a*b*cos(C)" },
      { name: "Area of a triangle", math: "A=1/2*a*b*sin(C)", note: "Two sides and the angle between them." },
      { name: "Double angle (sine)", math: "sin(2*θ)=2*sin(θ)*cos(θ)" },
      { name: "Double angle (cosine)", math: "cos(2*θ)=cos(θ)^2-sin(θ)^2" },
      { name: "Arc length", math: "l=r*θ", note: "θ in radians." },
      { name: "Sector area", math: "A=1/2*r^2*θ", note: "θ in radians." },
      { name: "Degrees to radians", math: "θ=d*π/180" },
    ],
  },
  {
    id: "calculus",
    name: "Calculus",
    formulas: [
      { name: "Power rule", math: "d(x^n,x)=n*x^(n-1)" },
      { name: "Product rule", math: "d(u*v,x)=u*v'+v*u'" },
      { name: "Quotient rule", math: "d(u/v,x)=(v*u'-u*v')/v^2" },
      { name: "Chain rule", math: "dy/dx=dy/du*du/dx" },
      { name: "Derivative of eˣ", math: "d(ℯ^(k*x),x)=k*ℯ^(k*x)" },
      { name: "Derivative of ln", math: "d(ln(x),x)=1/x" },
      { name: "Derivatives of sine and cosine", math: "d(sin(k*x),x)=k*cos(k*x)", note: "And d/dx cos(kx) = −k sin(kx). x in radians." },
      { name: "Integral of xⁿ", math: "∫(x^n,x)=(x^(n+1))/(n+1)+c", note: "For n ≠ −1; ∫ 1/x dx = ln|x| + c." },
      { name: "Fundamental theorem", math: "∫(f(x),x,a,b)=F(b)-F(a)", note: "F is any antiderivative of f." },
      { name: "Average value", math: "1/(b-a)*∫(f(x),x,a,b)" },
    ],
  },
  {
    id: "stats",
    name: "Statistics",
    formulas: [
      { name: "Mean of a list", math: "mean(L)=(sum(L))/(dim(L))" },
      { name: "Binomial probability", math: "P(X=k)=nCr(n,k)*p^k*(1-p)^(n-k)", note: "binomPdf(n,p,k) on the calculator." },
      { name: "Binomial mean and variance", math: "E(X)=n*p", note: "Var(X) = np(1 − p)." },
      { name: "Standard score", math: "z=(x-μ)/σ" },
      { name: "Variance", math: "Var(X)=E(X^2)-E(X)^2" },
      { name: "Conditional probability", math: "P(A | B) = P(A ∩ B) ÷ P(B)", plain: true, note: "Independent events: P(A ∩ B) = P(A)·P(B)." },
      { name: "Sample proportion interval", math: "p+z*√((p*(1-p))/n)", note: "p is the sample proportion; the lower end takes −. About 95% for z = 1.96." },
    ],
  },
  {
    id: "finance",
    name: "Finance",
    formulas: [
      { name: "Simple interest", math: "I=P*r*t" },
      { name: "Compound interest", math: "A=P*(1+r/n)^(n*t)", note: "n compounding periods a year, for t years." },
      { name: "Continuous growth", math: "A=P*ℯ^(r*t)" },
      { name: "Effective annual rate", math: "i=(1+r/n)^n-1" },
      { name: "Annuity payment", math: "Pmt=(P*i)/(1-(1+i)^(-n))", note: "The Finance Solver (Menu, Finance) works any one of these out." },
    ],
  },
  {
    id: "measure",
    name: "Measurement",
    formulas: [
      { name: "Circle", math: "A=π*r^2", note: "Circumference 2πr." },
      { name: "Sphere", math: "V=4/3*π*r^3", note: "Surface area 4πr²." },
      { name: "Cylinder", math: "V=π*r^2*h", note: "Surface area 2πr² + 2πrh." },
      { name: "Cone", math: "V=1/3*π*r^2*h" },
      { name: "Distance between points", math: "d=√((x2-x1)^2+(y2-y1)^2)" },
      { name: "Gradient", math: "m=(y2-y1)/(x2-x1)" },
      { name: "Trapezium", math: "A=(a+b)/2*h" },
    ],
  },
];

/** Cards whose name, note or maths mention every word searched. */
export function search(q: string): (Formula & { sheet: string })[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return SHEETS.flatMap((s) => s.formulas.map((f) => ({ ...f, sheet: s.name }))).filter((f) =>
    words.every((w) => `${f.name} ${f.note ?? ""} ${f.math} ${f.sheet}`.toLowerCase().includes(w)),
  );
}
