// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The Catalog's functions Giac has no word for, each as a Giac expression of
 * its own (their answers and refusals checked on a real CX II CAS). Written so
 * one works inside a student's function too, where its arguments are only known
 * when it's called: what's a list or a number is asked of Giac then.
 */
import { bin, mapAst, num, sym, type Ast } from "../math/ast";
import { print } from "../math/print";
import { EngineError } from "./format";
import type { Ctx } from "./translate";

const SIZES = '"Error: Sizes do not match"';
const DOMAIN = '"Error: Domain error"';
const DIMENSION = '"Error: Dimension error"';
const DATA = "Error: Wrong kind of input";
const KIND = JSON.stringify(DATA);

const isList = (v: string) => `type(${v})==DOM_LIST`;
/** A vector, flat in Giac, as the one-row matrix it is. */
const rows = (v: string) => `ifte(${isList(`${v}[0]`)},${v},[${v}])`;

/** fn(A_,B_) for each element of two lists or matrices, or of one with a number beside it. */
export function pointwise(fn: string, a: string, b: string): string {
  const one = (box: string, call: (x: string) => string) => `map(${box},R_->ifte(${isList("R_")},map(R_,T_->${call("T_")}),${call("R_")}))`;
  const f = `(${fn})`;
  return (
    `((A_,B_)->ifte(${isList("A_")},ifte(${isList("B_")},ifte(dim(A_)==dim(B_),zip(${f},A_,B_),${SIZES}),${one("A_", (x) => `${f}(${x},B_)`)}),` +
    `ifte(${isList("B_")},${one("B_", (x) => `${f}(A_,${x})`)},${f}(A_,B_))))(${a},${b})`
  );
}

/** The same of one value. */
const each = (fn: string, a: string) => `((A_)->ifte(${isList("A_")},map(A_,R_->ifte(${isList("R_")},map(R_,${fn}),(${fn})(R_))),(${fn})(A_)))(${a})`;

/**
 * A number as the first of its continued fractions within the tolerance, a
 * part of the number's size and never looser than 1/100, as the handheld finds
 * it: approxRational(π,0.01) is 22/7 and approxRational(0.37,0.1) 7/19. The
 * number is taken at the 14 digits the handheld keeps; one with a name in it
 * only has its decimals made fractions.
 */
const FRACTION =
  "((X_,E_,D_)->{local Y_,R_,Q_,P_,Pp_,Qp_,T_,K_,N_; " +
  `if(size(lname(X_))>0 or im(X_)!=0) return exact(X_); if(D_==0 and (type(X_)==DOM_INT or type(X_)==DOM_RAT)) return X_; ` +
  "Y_:=evalf(X_,30); if(Y_==0) return 0; N_:=13-floor(evalf(log10(abs(Y_)))); Y_:=floor(abs(Y_)*10^N_+1/2)/10^N_; " +
  "T_:=min(exact(E_),1/100); P_:=floor(Y_); Q_:=1; Pp_:=1; Qp_:=0; R_:=Y_-P_; " +
  "for(K_:=0;K_<60 and R_!=0 and (P_==0 or abs(1-Y_*Q_/P_)>T_);K_++){ R_:=1/R_; N_:=floor(R_); R_:=R_-N_; [P_,Pp_]:=[N_*P_+Pp_,P_]; [Q_,Qp_]:=[N_*Q_+Qp_,Q_]; } " +
  "return ifte(evalf(X_)<0,-P_/Q_,P_/Q_);})";

/** The quotient a difference is over, with its variable's value: avgRC and centralDiff. */
function quotient(args: Ast[], t: (a: Ast) => string, back: boolean): string | null {
  const [f, at, step] = args;
  if (!f || !at || args.length > 3) return null;
  if ((at.k === "bin" && at.op === "=" ? at.a : at).k !== "sym") throw new EngineError("Error: Expected a variable name");
  const [x, v] = at.k === "bin" && at.op === "=" ? [t(at.a), t(at.b)] : [t(at), t(at)];
  const h = t(step ?? num("0.001"));
  const F = t(f);
  const low = back ? `subst(${F},${x},(${v})-H_)` : `subst(${F},${x},${v})`;
  // A polynomial is worked out; anything else is left as the difference over its step.
  const of = (H: string) =>
    `((H_)->{local D_; if(H_==0) return undef; D_:=subst(${F},${x},(${v})+H_)-(${low}); return ifte(size(lvar(D_))==size(lname(D_)) and size(lname(denom(D_)))==0,ifte(type(H_)==DOM_FLOAT,evalf(normal(exact(D_/(${back ? 2 : 1}*H_)))),normal(D_/(${back ? 2 : 1}*H_))),(1/(${back ? 2 : 1}*H_))*D_);})(${H})`;
  return step?.k === "list" ? `[${step.items.map((y) => of(t(y))).join(",")}]` : of(h);
}

/** A comparison for each element of a list, true, false or undecided; ifFn's test. */
function test(a: Ast, t: (a: Ast) => string): string {
  const OPS: Record<string, string> = { "=": "==", "≠": "!=", "<": "<", ">": ">", "≤": "<=", "≥": ">=" };
  if (a.k !== "bin" || !(a.op in OPS)) return t(a);
  // Giac stops at an order between texts: neither, and "?" for it, as an undef in a list given to a function loses its place.
  const text = a.op === "=" || a.op === "≠" ? "" : "type(P_)==DOM_STRING or type(Q_)==DOM_STRING";
  const fn = `(P_,Q_)->${text ? `ifte(${text},"?",evalb(P_${OPS[a.op]}Q_))` : `evalb(P_${OPS[a.op]}Q_)`}`;
  return pointwise(fn, t(a.a), t(a.b));
}

/** Those whose answer is a count, or what it was given as it was: a decimal going in doesn't make it one. */
export const OWN_NUMBERS = new Set(["invBinom", "invBinomN", "ifFn", "freqTable▶list", "frequency", "randBin", "randPoly", "getType", "count", "dim"]);
/** Those that want a list or a number whole, so a function of theirs is worked out when it's called. */
export const WHOLE = /(?:approxRational|colAugment|constructMat|domain|freqTable▶list|frequency|getDenom|getNum|getType|ifFn|interpolate|invBinomN?|P▶R[xy]|R▶P[rθ]|rand(?:Bin|Poly)|c?[zZ]eros|c?[pP]olyRoots)\(|(?<!\d)\.[-+*/^]/;
/** Those that answer a matrix whatever they're given. */
export const MATRICES = new Set(["constructMat", "colAugment"]);

/** One of them as Giac's text; null for any other call, or one with the wrong arguments. */
export function catalogToGiac(f: string, args: Ast[], s: Ctx, toGiac: (a: Ast, s: Ctx) => string): string | null {
  const t = (a: Ast) => toGiac(a, s);
  const [a0, a1, a2, a3] = args;
  const n = args.length;
  if (!a0) return null;
  switch (f) {
    case "▶approxFraction":
    case "approxRational": {
      if (n > 2) return null;
      // Each decimal typed as the fraction it is; one typed as a fraction stays that one.
      const x = toGiac(a0, { ...s, mode: "exact" });
      let typed = 0;
      mapAst(a0, (y) => (y.k === "num" && /[.E]/.test(y.v) && (typed = 1), y));
      return `((E_)->${each(`X_->${FRACTION}(X_,E_,${typed})`, x)})(${a1 ? t(a1) : "5e-14"})`;
    }
    case "avgRC":
      return quotient(args, t, false);
    case "centralDiff":
      return quotient(args, t, true);
    case "coth⁻¹":
      return each("T_->ln((T_+1)/(T_-1))/2", t(a0));
    case "sinh":
    case "cosh":
    case "tanh":
    case "csch":
    case "sech":
    case "coth": {
      // Of a log they work out: cosh(ln(2)) is 5/4.
      if (n !== 1 || !/\bln\(/.test(print(a0))) return null;
      const inner = t(a0);
      return `simplify(hyp2exp(${f === "csch" ? `1/sinh(${inner})` : f === "sech" ? `1/cosh(${inner})` : f === "coth" ? `1/tanh(${inner})` : `${f}(${inner})`}))`;
    }
    case "count":
      // Its numbers, in a list, a matrix or alone; a name or text isn't one.
      return `size(select(T_->type(evalf(T_))==DOM_FLOAT or type(evalf(T_))==DOM_COMPLEX,flatten([${args.map(t).join(",")}])))`;
    case "inString":
      // Giac counts from 0.
      return n === 2 || n === 3 ? `(inString(${t(a0)},${t(a1!)}${a2 ? `,(${t(a2)})-1` : ""})+1)` : null;
    // No value here is void (the handheld's _), so none is dropped; a name without a value stays as it is.
    case "isVoid":
      return n === 1 ? each("T_->ifte(type(T_)==DOM_IDENT,isVoid(T_),false)", t(a0)) : null;
    case "delVoid":
      return n === 1 ? t(a0) : null;
    case "ord":
      return a0.k === "str" && !a0.v ? "0" : null;
    case "colAugment":
      if (n !== 2) return null;
      if (a0.k === "list" || a1!.k === "list") throw new EngineError(DATA);
      return `((A_,B_)->ifte(coldim(A_)==coldim(B_),[op(A_),op(B_)],${DIMENSION}))(${rowsOf(t(a0))},${rowsOf(t(a1!))})`;
    case "colNorm":
      return n === 1 ? `((V_)->ifte(type(evalf(V_))==DOM_FLOAT,V_,${DOMAIN}))(colNorm(${rowsOf(t(a0))}))` : null;
    case "rowNorm":
      return n === 1 ? `rowNorm(${rowsOf(t(a0))})` : null;
    case "constructMat": {
      if (n !== 5) return null;
      if ([a1!, a2!].some((v) => v.k !== "sym" || v.name === "i")) throw new EngineError("Error: Expected a variable name");
      if (a0.k === "list" || a0.k === "mat") throw new EngineError(DATA);
      const [r, c] = [t(a3!), t(args[4]!)];
      // One name for both counts the columns.
      const row = print(a1!) === print(a2!) ? "R_" : t(a1!);
      return `ifte(type(${r})==DOM_INT and type(${c})==DOM_INT and ${r}>0 and ${c}>0,seq(seq(${t(a0)},${t(a2!)},1,${c}),${row},1,${r}),${DOMAIN})`;
    }
    case "dominantTerm": {
      if (n < 2 || n > 3 || a1!.k !== "sym") return null;
      const [e, x, at] = [t(a0), t(a1!), a2 ? t(a2) : "0"];
      // Written in x−a for a term at a, as −(x−π) of sin(x) at π.
      const away = a2 && !/inf/.test(at);
      const [from, back] = away ? [`subst(F_,${x}=${x}+(${at}))`, (r: string) => `subst(${r},${x}=${x}-(${at}))`] : ["F_", (r: string) => r];
      // The first term of the first series long enough to have one.
      return (
        `((F_)->{local S_,N_; for(N_:=1;N_<=9;N_:=2*N_+1){ S_:=convert(series(${from},${x}=${away ? "0" : at},N_),polynom); if(string(S_)!="0") break; } ` +
        `if(size(select(T_->T_==undef,lname(S_)))>0 or string(S_)=="undef" or (string(S_)=="0" and string(normal(F_))!="0")) return quote(dominantTerm(${e},${x},${at})); ` +
        `if(sommet(S_)=='+') S_:=op(S_)[0]; return ${back(`ifte(size(lvar(S_))==size(lname(S_)),factor(S_),S_)`)};})(${e})`
      );
    }
    case "freqTable▶list":
      if (n !== 2) return null;
      return (
        `((L_,F_)->ifte(not(${isList("L_")}) or not(${isList("F_")}),${KIND},ifte(size(L_)!=size(F_),${SIZES},ifte(size(select(T_->type(T_)!=DOM_INT or T_<0,F_))>0,${DOMAIN},` +
        `flatten(seq(ifte(F_[K_]==0,[],[L_[K_]$F_[K_]]),K_,0,size(L_)-1))))))(${t(a0)},${t(a1!)})`
      );
    case "frequency":
      if (n !== 2) return null;
      if (a0.k === "mat") throw new EngineError(DATA);
      // How many are up to the first bin's end, up to the next's, and past the last; only numbers count.
      return (
        `((L_,B_)->{local R_,K_,J_,V_; if(not(${isList("B_")})) B_:=[B_]; if(not(${isList("L_")})) L_:=[L_]; R_:=[0$(size(B_)+1)]; ` +
        `if(size(select(T_->type(evalf(T_))!=DOM_FLOAT,B_))>0) return R_; ` +
        `for(K_:=0;K_<size(L_);K_++){ V_:=evalf(L_[K_]); if(type(V_)==DOM_FLOAT){ J_:=0; while(J_<size(B_) and V_>evalf(B_[J_])) J_++; R_[J_]:=R_[J_]+1; } } return R_;})(${t(a0)},${t(a1!)})`
      );
    case "getType":
      // A name's own kind is asked before this (eval-text.ts); here it's what a function was given.
      if (n !== 1) return null;
      return (
        `((V_)->ifte(${isList("V_")},ifte(size(V_)>0 and ${isList("V_[0]")},"MAT","LIST"),ifte(type(V_)==DOM_STRING,"STR",` +
        `ifte(string(V_)!="true" and string(V_)!="false" and (type(V_)==DOM_INT or type(V_)==DOM_RAT or type(V_)==DOM_FLOAT),"NUM","EXPR"))))(${t(a0)})`
      );
    case "ifFn": {
      if (n < 2 || n > 4) return null;
      const part = (v: string) => `ifte(${isList(v)},${v}[K_],${v})`;
      const pick = (c: string, a: string, b: string, u: string) => `ifte(string(${c})=="true" or ${c}==1,${a},ifte(string(${c})=="false" or ${c}==0,${b},${u}))`;
      return (
        `((C_,A_,B_,U_)->ifte(not(${isList("C_")}),${pick("C_", "A_", "B_", "U_")},ifte(${isList("C_[0]")},map(C_,R_->map(R_,T_->${pick("T_", "A_", "B_", "U_")})),` +
        `ifte((${isList("A_")} and size(A_)!=size(C_)) or (${isList("B_")} and size(B_)!=size(C_)),${SIZES},seq(${pick("C_[K_]", part("A_"), part("B_"), part("U_"))},K_,0,size(C_)-1)))))` +
        `(${test(a0, t)},${t(a1!)},${a2 ? t(a2) : "undef"},${a3 ? t(a3) : "undef"})`
      );
    }
    case "interpolate":
      if (n !== 4) return null;
      // Between two points, the cubic with their values and slopes; a name past working out stays as it is.
      return (
        `((P_,X_,Y_,D_)->ifte(not(${isList("X_")}) or not(${isList("Y_")}) or not(${isList("D_")}),${KIND},ifte(size(X_)!=size(Y_) or size(X_)!=size(D_),${SIZES},((R_)->ifte(${isList("P_")},R_,R_[0]))(map(ifte(${isList("P_")},P_,[P_]),` +
        `V_->{local K_,H_,S_; if(type(evalf(V_))!=DOM_FLOAT) return quote(interpolate(${args.map(t).join(",")})); ` +
        `for(K_:=0;K_<size(X_)-1;K_++){ if((V_-X_[K_])*(V_-X_[K_+1])<=0){ H_:=X_[K_+1]-X_[K_]; S_:=(V_-X_[K_])/H_; ` +
        `return normal((1-S_)^2*((1+2*S_)*Y_[K_]+S_*H_*D_[K_])+S_^2*((3-2*S_)*Y_[K_+1]+(S_-1)*H_*D_[K_+1])); } } return undef;})))))(${args.map(t).join(",")})`
      );
    case "invBinom":
    case "invBinomN": {
      const [p, q, r] = f === "invBinom" ? [a0, a2, a1] : [a0, a1, a2];
      if (n < 3 || n > 4 || (f === "invBinom" && n === 3)) return null;
      const both = a3 ? `${t(a3)}!=0` : "false";
      // How likely up to K_ successes in N_ trials is; one more step goes from under the area to it, or for the trials from over it.
      const cdf = (N: string, K: string) => `ifte(${K}<0,0,ifte(${K}>=${N},1.0,binomial_cdf(${N},Q_,0,${K})))`;
      return f === "invBinom"
        ? `((P_,Q_,N_)->{local K_; if(P_<0 or P_>1 or Q_<0 or Q_>1 or N_<0) return ${DOMAIN}; for(K_:=0;K_<N_ and ${cdf("N_", "K_")}<P_-1e-12;K_++); ` +
            `return ifte(${both},ifte(K_==0 or abs(${cdf("N_", "K_")}-P_)<1e-12,[[K_,${cdf("N_", "K_")}]],[[K_-1,${cdf("N_", "(K_-1)")}],[K_,${cdf("N_", "K_")}]]),K_);})(${t(p)},${t(q!)},${t(r!)})`
        : `((P_,Q_,K_)->{local N_; K_:=floor(K_); if(P_<=0 or P_>1 or Q_<=0 or Q_>1 or K_<0) return ${DOMAIN}; if(P_==1) return 0; for(N_:=K_;N_<100000 and ${cdf("N_", "K_")}>P_+1e-12;N_++); ` +
            `return ifte(${both},ifte(abs(${cdf("N_", "K_")}-P_)<1e-12,[[N_,${cdf("N_", "K_")}]],[[N_-1,${cdf("(N_-1)", "K_")}],[N_,${cdf("N_", "K_")}]]),N_);})(${t(p)},${t(q!)},${t(r!)})`;
    }
    case "P▶Rx":
    case "P▶Ry":
      return n === 2 ? pointwise(`(P_,Q_)->P_*${f === "P▶Rx" ? "cos" : "sin"}(Q_)`, t(a0), t(a1!)) : null;
    case "R▶Pr":
      return n === 2 ? pointwise("(P_,Q_)->ifte(Q_==0,abs(P_),ifte(P_==0,abs(Q_),simplify(sqrt(P_^2+Q_^2))))", t(a0), t(a1!)) : null;
    case "R▶Pθ": {
      if (n !== 2) return null;
      const half = s.halfTurn ?? (s.angle === "deg" ? "180" : s.angle === "grad" ? "200" : "pi");
      // By where the point is, or for one with a name in it the one line that says it for all but the x-axis.
      const at = `ifte(P_>0,atan(Q_/P_),ifte(Q_==0,${half},ifte(Q_>0,${half}/2,-${half}/2)-ifte(P_==0,0,atan(P_/Q_))))`;
      return pointwise(
        `(P_,Q_)->ifte(type(evalf(P_))==DOM_FLOAT and type(evalf(Q_))==DOM_FLOAT,ifte(P_==0 and Q_==0,undef,${at}),` +
          `ifte(Q_==0,${half}*(1-sign(P_))/2,ifte(type(evalf(P_))==DOM_FLOAT and evalf(P_)>0,atan(Q_/P_),${half}*sign(Q_)/2-atan(P_/Q_))))`,
        t(a0),
        t(a1!),
      );
    }
    case "randBin":
      if (n !== 2 && n !== 3) return null;
      return n === 2 ? `randbinomial(${t(a0)},${t(a1!)})` : `((N_)->ifte(N_<1,${DOMAIN},seq(randbinomial(${t(a0)},${t(a1!)}),K_,1,N_)))(${t(a2!)})`;
    case "randPoly":
      return n === 2 && a0.k === "sym"
        ? `((N_)->randint(1,9)*(1-2*randint(0,1))*${t(a0)}^N_+ifte(N_==0,0,sum(seq(randint(-9,9)*${t(a0)}^K_,K_,0,N_-1))))(${t(a1!)})`
        : null;
  }
  return null;
}
const rowsOf = (v: string) => `((V_)->${rows("V_")})(${v})`;

/**
 * The Catalog's functions that are another's in other words, as that one:
 * seqn is a seqGen whose n counts from 1, system the equations joined by and,
 * csch⁻¹(x) is sinh⁻¹(1/x), and derivative( typed in letters is the template's d.
 */
const SAME: Record<string, string> = { derivative: "d", integral: "∫", sumSeq: "Σ", prodSeq: "Π" };
export function inOtherWords(a: Ast): Ast {
  if (a.k !== "call") return a;
  if (SAME[a.f]) return inOtherWords({ ...a, f: SAME[a.f]! });
  if ((a.f === "csch⁻¹" || a.f === "sech⁻¹") && a.args.length === 1) return { k: "call", f: a.f === "csch⁻¹" ? "sinh⁻¹" : "cosh⁻¹", args: [bin("/", num(1), a.args[0]!)] };
  if (a.f === "seqn" && a.args.length > 1) {
    const [e, first, last, most] = a.args[1]!.k === "list" ? a.args : [a.args[0]!, { k: "list", items: [] } as Ast, a.args[1]!, a.args[2]];
    if (!e || !first || !last) return a;
    return { k: "call", f: "seqGen", args: [e, sym("n"), sym("u"), { k: "list", items: [num(1), last] }, first, num(1), ...(most ? [most] : [])] };
  }
  if (["solve", "cSolve", "linSolve"].includes(a.f) && a.args[0]?.k === "call" && a.args[0].f === "system")
    return { ...a, args: [a.args[0].args.reduce((p, q) => bin("and", p, q)), ...a.args.slice(1)] };
  if (a.f === "system") return { k: "list", items: a.args };
  // d(x^3,x,-1) goes the other way: the integral, as often as the order says.
  const order = (a.f === "d" || a.f === "derivative") && a.args[2]?.k === "neg" && a.args[2].a.k === "num" ? Number(a.args[2].a.v) : 0;
  if (Number.isInteger(order) && order > 0 && order < 10) return Array.from({ length: order }).reduce<Ast>((e) => ({ k: "call", f: "∫", args: [e, a.args[1]!] }), a.args[0]!);
  if (a.f === "root" && a.args.length === 1) return { ...a, f: "√" };
  return a;
}
