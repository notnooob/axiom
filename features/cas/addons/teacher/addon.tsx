// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Teacher Kit: write a quiz once, then print it for a room without devices or
 * send it as a link for the ones with. A student answers in a bar over their
 * calculator (student.tsx) and sends back one compressed code; pasting those
 * codes in under Collect marks the choices and equivalent answers at once,
 * and shows the working for the questions only a person can mark.
 *
 * Four kinds of question: a choice (true/false is one with two options), an
 * answer the engine compares (addons/kit/check.ts), or working, which is the
 * student's own calculator history. Nothing is uploaded, and the quiz and the
 * codes stay in this browser.
 */
import { useMemo, useState } from "react";
import { Check, ChevronDown, ClipboardCheck, Loader2, Plus, Presentation, Printer, ShieldCheck, Sparkles, Users, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { appHref } from "@/src/route";
import { AnimatedBadge } from "@/components/motion/animated-badge";
import { Button } from "@/components/motion/button/base";
import { Card } from "@/components/motion/card";
import { CopyButton } from "@/components/motion/copy-button";
import { DeleteButton } from "@/components/motion/delete-button";
import { Input } from "@/components/motion/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/motion/select";
import { Switch } from "@/components/motion/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { cn } from "@/lib/utils";
import { pref, setPref } from "../../state/persist";
import { cue } from "../../sound";
import { toast } from "../../toast";
import type { AddonProps } from "../api";
import { engineUp, sameAnswer } from "../kit/check";
import { escapeHtml, printHtml } from "../kit/files";
import { LinearMath, mathmlOf } from "../kit/math";
import { AddonPanel } from "../kit/panel";
import { ANGLES, angleOf, fingerprint, hasAngles, isMathsAnswer, migrateQuiz, optionText, quizLink, readReport, type Item, type Kind, type Quiz, type Report, type Work } from "./quiz";
import { StudentQuiz } from "./student";

const START: Quiz = { title: "Quiz", items: [{ id: 1, kind: "answer", q: "", a: "" }] };
const KINDS: { kind: Kind; label: string; hint: string }[] = [
  { kind: "answer", label: "Answer", hint: "Typed or from the calculator. The engine marks maths that means the same; anything else is yours to mark." },
  { kind: "choice", label: "Multiple choice", hint: "Pick one of up to six options." },
  { kind: "bool", label: "True / false", hint: "Two buttons, one right." },
  { kind: "work", label: "Working", hint: "The student sends their lines from any page; you mark them." },
];


type Student = { code: string; report: Report; auto: Record<number, boolean>; manual: Record<number, boolean> };

export default function TeacherKit(props: AddonProps) {
  return (
    <>
      {/* A quiz link opens only the bar, whether or not the panel is open. */}
      <StudentQuiz {...(props.host ? { host: props.host } : {})} ptt={props.ptt} />
      <TeacherPanel surface={props.surface} setSurface={props.setSurface} {...(props.host ? { host: props.host } : {})} />
    </>
  );
}

function TeacherPanel({ surface, setSurface, host }: Pick<AddonProps, "surface" | "setSurface" | "host">) {
  const [tab, setTab] = useState<"quiz" | "collect">("quiz");
  const [quiz, setQuizState] = useState<Quiz>(() => migrateQuiz(pref<Quiz>("teacher", START)));
  const [limitText, setLimitText] = useState(() => String(migrateQuiz(pref<Quiz>("teacher", START)).limit ?? ""));
  const [students, setStudentsState] = useState<Student[]>(() => pref<Student[]>("teacherReports", []));
  const [paste, setPaste] = useState("");
  const [adding, setAdding] = useState<"idle" | "loading" | "success">("idle");
  const [expanded, setExpanded] = useState<string | null>(null);
  const items = quiz.items.filter((i) => i.q.trim() || i.a?.trim() || i.options?.some((o) => o.trim()));
  const fp = fingerprint(quiz);
  const fragment = useMemo(() => quizLink(quiz), [quiz]);
  const url = `${location.origin}${appHref(location.pathname)}${fragment}`;

  const setQuiz = (q: Quiz) => {
    setQuizState(q);
    setPref("teacher", q);
  };
  const setStudents = (s: Student[]) => {
    setStudentsState(s);
    setPref("teacherReports", s);
  };
  const edit = (id: number, change: Partial<Item>) => setQuiz({ ...quiz, items: quiz.items.map((i) => (i.id === id ? { ...i, ...change } : i)) });
  const addItem = () => {
    cue("open", { emphasis: "subtle" });
    setQuiz({ ...quiz, items: [...quiz.items, { id: Math.max(0, ...quiz.items.map((x) => x.id)) + 1, kind: "answer", q: "", a: "" }] });
  };
  const removeItem = (id: number) => {
    cue("close");
    setQuiz({ ...quiz, items: quiz.items.filter((i) => i.id !== id) });
  };
  const changeKind = (i: Item, kind: Kind) =>
    edit(i.id, {
      kind,
      unit: undefined,
      ...(kind === "choice" ? { options: i.options?.length ? i.options : ["", ""], correct: Math.min(i.correct ?? 0, 5), a: undefined } : {}),
      ...(kind === "bool" ? { correct: Math.min(i.correct ?? 0, 1), options: undefined, a: undefined } : {}),
      ...(kind === "answer" ? { a: i.a ?? "", options: undefined, correct: undefined } : {}),
      ...(kind === "work" ? { options: undefined, a: undefined, correct: undefined } : {}),
    });

  const setLimit = (text: string) => {
    setLimitText(text);
    const n = Number.parseInt(text, 10);
    setQuiz({ ...quiz, ...(Number.isFinite(n) && n > 0 ? { limit: Math.min(n, 600) } : { limit: undefined }) });
  };

  const print = (withAnswers: boolean) => {
    cue("open");
    const list = quiz.items
      .map((i) => {
        const options = i.kind === "choice" || i.kind === "bool" ? (i.kind === "bool" ? ["True", "False"] : (i.options ?? [])).filter((o) => o.trim()) : [];
        const body = `<div class="q">${escapeHtml(i.unit ? `${i.q} (${ANGLES[i.unit]})` : i.q)}</div>`;
        const choice = options.length ? `<ol type="A" class="opts">${options.map((o) => `<li>${escapeHtml(o)}</li>`).join("")}</ol>` : "";
        const space = !withAnswers && (i.kind === "answer" || i.kind === "work") ? '<span class="blank"></span>' : "";
        const key = withAnswers
          ? `<div class="answer">${i.kind === "answer" ? `Answer: ${i.a ? mathmlOf(i.a) : "—"}` : i.kind === "work" ? "Mark the working" : `Answer: ${String.fromCharCode(65 + (i.correct ?? 0))}`}</div>`
          : "";
        return `<li>${body}${choice}${space}${key}</li>`;
      })
      .join("");
    printHtml(
      `${quiz.title}${withAnswers ? " (answers)" : ""}`,
      `<h1>${escapeHtml(quiz.title)}${withAnswers ? " — answers" : ""}</h1><div class="meta">${withAnswers ? "Answer key" : 'Name: <span class="name"></span>'}</div><ol class="quiz">${list}</ol>`,
    );
  };

  const addStudent = async () => {
    const code = paste.trim();
    const report = readReport(code);
    if (!report) {
      cue("error");
      toast.error("That isn't a quiz code. Copy the whole code the student sent.");
      return;
    }
    if (students.some((s) => s.code === code)) {
      cue("error");
      toast("That code is already in the list.");
      return;
    }
    setAdding("loading");
    const h = host?.();
    const auto: Record<number, boolean> = {};
    for (const item of quiz.items) {
      const given = report.answers.find((a) => a.id === item.id);
      if (!given) continue;
      if (item.kind === "choice" || item.kind === "bool") auto[item.id] = Number(given.v) === item.correct;
      // Maths that means the same is marked here; anything typed as prose is
      // left for the teacher, with a badge saying so.
      else if (item.kind === "answer" && given.v.trim() && item.a?.trim() && isMathsAnswer(given.v) && isMathsAnswer(item.a)) {
        if (!h || !engineUp(h.snapshot().engine)) {
          cue("error");
          toast("The calculator's engine is still starting. Try again in a moment.");
          setAdding("idle");
          return;
        }
        const right = await sameAnswer(h.evaluate, given.v, item.a, angleOf(item));
        // One the engine can't mark (it stores something, say) is the teacher's to read, not wrong.
        if (right !== null) auto[item.id] = right;
      }
    }
    const next = [...students, { code, report, auto, manual: {} }];
    setStudents(next);
    setPaste("");
    setAdding("success");
    cue("success");
    setTimeout(() => setAdding("idle"), 1200);
    if (report.fp !== fp) toast("This code is from a different version of the quiz. It's marked against the first questions that still match.");
  };

  const scoreOf = (s: Student) => quiz.items.filter((i) => s.manual[i.id] ?? s.auto[i.id] ?? false).length;
  /** How many of a student's answers only a person can decide. */
  const needsManual = (s: Student) =>
    quiz.items.reduce((n, i) => {
      const a = s.report.answers.find((x) => x.id === i.id);
      if (!a || s.manual[i.id] !== undefined) return n;
      if (i.kind === "answer") return a.v.trim() && s.auto[i.id] === undefined ? n + 1 : n;
      if (i.kind === "work") return a.work?.length ? n + 1 : n;
      return n;
    }, 0);
  const mark = (code: string, id: number, ok: boolean) => {
    setStudents(students.map((s) => (s.code === code ? { ...s, manual: { ...s.manual, [id]: ok } } : s)));
    cue("toggle", { direction: ok ? "forward" : "back" });
  };
  const rename = (code: string, name: string) => {
    setStudents(students.map((s) => (s.code === code ? { ...s, report: { ...s.report, name } } : s)));
  };
  const removeStudent = (code: string) => {
    cue("close");
    setStudents(students.filter((s) => s.code !== code));
  };

  return (
    <AddonPanel open={surface === "panel"} title="Teacher Kit" subtitle="Write a quiz, send it, collect the codes" addon="teacher" onClose={() => setSurface("off")}>
      <div className="grid grid-cols-1 gap-3 p-3">
        <Tabs
          value={tab}
          onValueChange={(v) => {
            cue("select");
            setTab(v as "quiz" | "collect");
          }}
          variant="segment"
        >
          <TabsList>
            <TabsTrigger value="quiz">Quiz</TabsTrigger>
            <TabsTrigger value="collect">Collect</TabsTrigger>
          </TabsList>
        </Tabs>

        {tab === "quiz" ? (
          <>
            <Input label="Quiz title" value={quiz.title} onChange={(v) => setQuiz({ ...quiz, title: v })} data-cuelume-type maxLength={200} />
            <p className="-mt-1 text-xs leading-relaxed text-muted-foreground">Kept in this browser as you type. Print it, or send a link and the answers come back as codes.</p>
            {quiz.items.map((i, n) => (
              <Card key={i.id} size="compact" variant="muted" className="gap-2 px-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold tracking-[0.08em] text-muted-foreground uppercase">Question {n + 1}</span>
                  <DeleteButton
                    className="ml-auto"
                    labels={{ delete: `Remove question ${n + 1}`, confirm: "Remove it", deleted: "Removed" }}
                    onDelete={() => setTimeout(() => removeItem(i.id), 900)}
                  />
                </div>
                <div className="grid gap-1">
                  <Select value={i.kind} onValueChange={(v) => (cue("select"), changeKind(i, v as Kind))}>
                    <SelectTrigger ariaLabel={`Question ${n + 1} kind`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {KINDS.map((k) => (
                        <SelectItem key={k.kind} value={k.kind}>
                          {k.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <span className="text-[12px] text-muted-foreground">{KINDS.find((k) => k.kind === i.kind)?.hint}</span>
                </div>
                <Input aria-label={`Question ${n + 1}`} placeholder="Solve x² − 5x + 6 = 0." value={i.q} onChange={(v) => edit(i.id, { q: v })} data-cuelume-type maxLength={4000} />
                {(i.kind === "choice" || i.kind === "bool") && (
                  <div className="grid gap-1.5">
                    {(i.kind === "bool" ? ["True", "False"] : (i.options ?? [])).map((o, k) => (
                      <div key={k} className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`Option ${String.fromCharCode(65 + k)} is the answer`}
                          aria-pressed={i.correct === k}
                          onClick={() => (cue("select"), edit(i.id, { correct: k }))}
                          className={cn(
                            "grid size-7 shrink-0 place-items-center rounded-full border text-[12px] font-semibold transition-colors",
                            i.correct === k ? "border-emerald-300/50 bg-emerald-400/20 text-emerald-200" : "border-white/15 text-muted-foreground hover:text-foreground",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 active:opacity-80 disabled:opacity-50 disabled:pointer-events-none")}
                        >
                          {i.correct === k ? <Check size={13} aria-hidden /> : String.fromCharCode(65 + k)}
                        </button>
                        {i.kind === "bool" ? (
                          <span className="text-sm">{o}</span>
                        ) : (
                          <>
                            <Input
                              aria-label={`Option ${String.fromCharCode(65 + k)}`}
                              value={o}
                              onChange={(v) => edit(i.id, { options: (i.options ?? []).map((x, j) => (j === k ? v : x)) })}
                              data-cuelume-type
                              maxLength={200}
                            />
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7 shrink-0"
                              aria-label={`Remove option ${String.fromCharCode(65 + k)}`}
                              disabled={(i.options?.length ?? 0) <= 2}
                              onClick={() => {
                                const options = (i.options ?? []).filter((_, j) => j !== k);
                                edit(i.id, { options, correct: i.correct === k ? 0 : (i.correct ?? 0) > k ? (i.correct ?? 0) - 1 : (i.correct ?? 0) });
                              }}
                            >
                              <X size={13} aria-hidden />
                            </Button>
                          </>
                        )}
                      </div>
                    ))}
                    {i.kind === "choice" && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="justify-self-start rounded-full text-muted-foreground"
                        disabled={(i.options?.length ?? 0) >= 6}
                        onClick={() => (cue("open", { emphasis: "subtle" }), edit(i.id, { options: [...(i.options ?? []), ""] }))}
                      >
                        <Plus size={13} aria-hidden /> Add option
                      </Button>
                    )}
                  </div>
                )}
                {i.kind === "answer" && (
                  <>
                    <Input aria-label={`Answer to question ${n + 1}`} placeholder="Answer, e.g. 2, 3 or 2x+1" value={i.a ?? ""} onChange={(v) => edit(i.id, { a: v })} data-cuelume-type spellCheck={false} maxLength={2000} />
                    {i.a?.trim() && (
                      <div aria-hidden className="overflow-x-auto px-1 text-base">
                        <LinearMath text={i.a} />
                      </div>
                    )}
                    {hasAngles(i) && (
                      <div role="group" aria-label={`Question ${n + 1} angles`} className="grid gap-1 rounded-lg bg-white/[0.02] px-2 py-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="mr-auto text-xs font-medium">Angles in</p>
                          {(["rad", "deg"] as const).map((u) => (
                            <Button key={u} size="sm" variant={angleOf(i) === u ? "primary" : "secondary"} className="h-7 rounded-full px-2.5 text-[12px]" aria-pressed={angleOf(i) === u} onClick={() => (cue("select"), edit(i.id, { unit: u }))}>
                              {u === "rad" ? "Radians" : "Degrees"}
                            </Button>
                          ))}
                        </div>
                        {!angleOf(i) && <p className="text-[12px] leading-relaxed text-muted-foreground">Choose one, or an answer that depends on it is left for you to mark.</p>}
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-3 rounded-lg bg-white/[0.02] px-2 py-1.5">
                      <div className="min-w-0">
                        <p className="text-xs font-medium">Needs working</p>
                        <p className="text-[12px] leading-relaxed text-muted-foreground">The answer must come with the lines they worked it in.</p>
                      </div>
                      <Switch checked={Boolean(i.working)} onCheckedChange={(v) => (cue("toggle", { direction: v ? "forward" : "back" }), edit(i.id, { working: v }))} ariaLabel={`Question ${n + 1} needs working`} />
                    </div>
                  </>
                )}
                {i.kind === "work" && <p className="text-xs leading-relaxed text-muted-foreground">No key: the student sends their lines from any page, and you mark the working under Collect.</p>}
              </Card>
            ))}
            <Button variant="outline" size="sm" className="justify-self-start rounded-full" onClick={addItem}>
              <Plus size={15} aria-hidden /> Add question
            </Button>

            <div className="grid gap-2 border-t border-white/[0.06] pt-3">
              {!items.length && <p className="text-xs leading-relaxed text-muted-foreground">Write a question first. Its answer is what marking compares against.</p>}
              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" size="sm" className="rounded-full" disabled={!items.length} onClick={() => print(false)}>
                  <Printer size={15} aria-hidden /> Print quiz
                </Button>
                <Button variant="secondary" size="sm" className="rounded-full" disabled={!items.length} onClick={() => print(true)}>
                  <Printer size={15} aria-hidden /> Answer key
                </Button>
              </div>
              <div className="grid gap-2 rounded-xl border border-white/[0.08] bg-white/[0.02] p-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">Online quiz</p>
                    <p className="text-[12px] leading-relaxed text-muted-foreground">A link students answer in Axiom. Nothing is uploaded.</p>
                  </div>
                  <Switch checked={Boolean(quiz.live)} onCheckedChange={(v) => (cue("toggle", { direction: v ? "forward" : "back" }), setQuiz({ ...quiz, live: v }))} ariaLabel="Online quiz" />
                </div>
                {quiz.live && (
                  <>
                    <Input label="Time limit (minutes, blank for none)" inputMode="numeric" value={limitText} onChange={setLimit} data-cuelume-type />
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm">Lock the calculator</p>
                        <p className="text-[12px] leading-relaxed text-muted-foreground">Press-to-Test until they finish. Their documents come back, and nothing is deleted.</p>
                      </div>
                      <Switch checked={Boolean(quiz.lock)} onCheckedChange={(v) => (cue("toggle", { direction: v ? "forward" : "back" }), setQuiz({ ...quiz, lock: v }))} ariaLabel="Lock the calculator" />
                    </div>
                    <div className="grid gap-1.5">
                      <code className="max-h-16 overflow-y-auto rounded-lg bg-background/60 p-2 font-mono text-[12px] leading-relaxed break-all text-muted-foreground">{url}</code>
                      <div className="flex flex-wrap items-center gap-2">
                        <CopyButton value={() => url} showLabel disabled={!items.length} labels={{ copy: "Copy quiz link" }} onCopy={() => cue("success", { emphasis: "subtle" })} />
                        <span className="text-[12px] text-muted-foreground">Students need Teacher Kit: opening the link offers it.</span>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">Paste the code a student sends. Choices and maths answers are marked here. Working, prose, and an answer the engine can't compare are yours to mark.</p>
            <Input aria-label="Student's code" placeholder="A1.…" value={paste} onChange={setPaste} spellCheck={false} className="font-mono text-xs" />
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" size="md" className="rounded-full" disabled={!paste.trim() || !items.length || adding === "loading"} onClick={() => void addStudent()}>
                {adding === "loading" ? <Loader2 size={15} className="animate-spin" aria-hidden /> : adding === "success" ? <Check size={15} aria-hidden /> : <ClipboardCheck size={15} aria-hidden />}
                {adding === "loading" ? "Marking" : adding === "success" ? "Added" : "Add student"}
              </Button>
              {students.length > 0 && (
                <CopyButton
                  value={() => students.map((s) => `${s.report.name},${scoreOf(s)},${quiz.items.length}`).join("\n")}
                  labels={{ copy: "Copy scores" }}
                  onCopy={() => cue("success", { emphasis: "subtle" })}
                />
              )}
            </div>

            {students.length ? (
              <div className="grid grid-cols-1 gap-2">
                {students.map((s) => {
                  const open = expanded === s.code;
                  const score = scoreOf(s);
                  const older = s.report.fp !== fp;
                  const need = needsManual(s);
                  return (
                    <Card key={s.code} size="compact" variant="muted" className="gap-2 px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 active:opacity-80 disabled:opacity-50 disabled:pointer-events-none" aria-expanded={open} onClick={() => (cue(open ? "close" : "open", { emphasis: "subtle" }), setExpanded(open ? null : s.code))}>
                          <Users size={14} className="shrink-0 text-muted-foreground" aria-hidden />
                          <span className="min-w-0 flex-1 truncate text-sm font-medium">{s.report.name || "Unnamed"}</span>
                          {need > 0 && <AnimatedBadge size="sm" status="warning">{need} to mark</AnimatedBadge>}
                          {older && <AnimatedBadge size="sm" status="warning">Older</AnimatedBadge>}
                          <span className={cn("text-xs tabular-nums", score === quiz.items.length ? "text-emerald-300" : "text-muted-foreground")}>
                            {score}/{quiz.items.length}
                          </span>
                          <ChevronDown size={14} aria-hidden className={cn("shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
                        </button>
                        <DeleteButton
                          labels={{ delete: `Remove ${s.report.name || "this student"}`, confirm: "Remove them", deleted: "Removed" }}
                          onDelete={() => setTimeout(() => removeStudent(s.code), 900)}
                        />
                      </div>
                      <AnimatePresence initial={false}>
                        {open && (
                          <motion.div
                            initial={{ opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0, transition: { duration: 0.18, ease: [0.23, 1, 0.32, 1] } }}
                            exit={{ opacity: 0, transition: { duration: 0.1 } }}
                            className="grid grid-cols-1 gap-2"
                          >
                            <Input label="Their name" value={s.report.name} onChange={(v) => rename(s.code, v)} data-cuelume-type />
                            {quiz.items.map((i, n) => {
                              const a = s.report.answers.find((x) => x.id === i.id);
                              const auto = s.auto[i.id];
                              const manual = s.manual[i.id];
                              const pending = i.kind === "answer" ? Boolean(a?.v.trim()) && auto === undefined && manual === undefined : i.kind === "work" ? Boolean(a?.work?.length) && manual === undefined : false;
                              const shown = manual ?? auto;
                              return (
                                <div key={i.id} className="grid gap-1 border-t border-white/[0.06] pt-2">
                                  <div className="flex items-baseline gap-2">
                                    <span className="shrink-0 text-[12px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">Q{n + 1}</span>
                                    <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{i.q || "—"}</span>
                                    {pending ? (
                                      <AnimatedBadge size="sm" status="warning">
                                        Mark
                                      </AnimatedBadge>
                                    ) : shown !== undefined ? (
                                      <AnimatedBadge size="sm" status={shown ? "success" : "danger"}>
                                        {shown ? "Right" : "Wrong"}
                                      </AnimatedBadge>
                                    ) : null}
                                  </div>
                                  {i.kind === "choice" || i.kind === "bool" ? (
                                    <div className="flex flex-wrap items-center gap-2 text-sm">
                                      <span>{a?.v ? optionText(i, Number(a.v)) : <span className="text-muted-foreground">No answer</span>}</span>
                                      {!shown && <span className="text-xs text-emerald-300">Answer: {optionText(i, i.correct)}</span>}
                                    </div>
                                  ) : i.kind === "answer" ? (
                                    <div className="grid gap-1">
                                      <div className="text-sm">
                                        {a?.v ? (
                                          isMathsAnswer(a.v) ? (
                                            <div className="overflow-x-auto">
                                              <LinearMath text={a.v} />
                                            </div>
                                          ) : (
                                            <p className="break-words whitespace-pre-wrap">{a.v}</p>
                                          )
                                        ) : (
                                          <span className="text-muted-foreground">No answer</span>
                                        )}
                                      </div>
                                      {i.working && (
                                        <p className={cn("text-[12px]", a?.work?.length ? "text-muted-foreground" : "text-amber-300")}>
                                          {a?.work?.length ? `${a.work.length} line${a.work.length === 1 ? "" : "s"} of working` : "No working sent"}
                                        </p>
                                      )}
                                      {a?.work?.length ? <WorkLines work={a.work} /> : null}
                                      {!shown && i.a?.trim() && (
                                        <p className="text-xs text-emerald-300">
                                          Answer: <LinearMath text={i.a} />
                                        </p>
                                      )}
                                      {auto === undefined && <ManualMark value={manual} onChange={(ok) => mark(s.code, i.id, ok)} />}
                                    </div>
                                  ) : (
                                    <div className="grid gap-1.5">
                                      {a?.work?.length ? <WorkLines work={a.work} /> : <p className="text-xs text-muted-foreground">No working sent.</p>}
                                      <ManualMark value={manual} onChange={(ok) => mark(s.code, i.id, ok)} />
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </Card>
                  );
                })}
                <Card size="compact" variant="muted" className="flex-row items-baseline gap-1 px-4">
                  <Sparkles size={15} className="text-teal-300" aria-hidden />
                  <span className="text-xs text-muted-foreground">{students.length} student{students.length === 1 ? "" : "s"} marked</span>
                </Card>
              </div>
            ) : (
              <div className="grid justify-items-center gap-1.5 px-6 py-10 text-center">
                <span aria-hidden className="mb-1 grid size-11 place-items-center rounded-2xl bg-white/[0.05] text-muted-foreground">
                  <ClipboardCheck size={20} />
                </span>
                <p className="text-sm font-medium">Nothing collected yet</p>
                <p className="max-w-[30ch] text-xs leading-relaxed text-muted-foreground">A student's code goes in above. Choices and equivalent answers are marked as it's added.</p>
                <Button variant="secondary" size="sm" className="mt-2 rounded-full" disabled={!quiz.live} onClick={() => (cue("select"), setTab("quiz"))}>
                  <ShieldCheck size={14} aria-hidden /> {quiz.live ? "Back to the quiz" : "Turn on the online quiz"}
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </AddonPanel>
  );
}

/** The lines a student sent: a calculator entry, or a page's content under its label. */
function WorkLines({ work }: { work: Work[] }) {
  return (
    <div className="grid max-h-40 gap-1 overflow-y-auto rounded-lg bg-background/60 p-2 font-mono text-[12px] leading-relaxed text-foreground/85">
      {work.map((w, k) =>
        w.p ? (
          <div key={k} className="border-t border-white/[0.06] pt-1 first:border-0 first:pt-0">
            <p className="text-[12px] tracking-[0.06em] text-muted-foreground uppercase">{w.i}</p>
            <pre className="whitespace-pre-wrap">{w.o}</pre>
          </div>
        ) : (
          <div key={k} className="break-all">
            {w.i} → {w.o}
          </div>
        ),
      )}
    </div>
  );
}

/** Right or wrong for a question only a person can decide. */
function ManualMark({ value, onChange }: { value?: boolean; onChange: (ok: boolean) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-[12px] text-muted-foreground">Mark</span>
      <Button size="sm" variant={value === true ? "primary" : "secondary"} className="h-7 rounded-full px-2.5 text-[12px]" aria-pressed={value === true} onClick={() => onChange(true)}>
        <Check size={12} aria-hidden /> Right
      </Button>
      <Button size="sm" variant={value === false ? "primary" : "secondary"} className="h-7 rounded-full px-2.5 text-[12px]" aria-pressed={value === false} onClick={() => onChange(false)}>
        <X size={12} aria-hidden /> Wrong
      </Button>
    </div>
  );
}
