// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The student's side of a quiz: a link opens a bar over the calculator and
 * nothing else. Choices are tapped; a short answer is typed in its box or
 * taken from the calculator; a question that needs work sends it as the lines
 * they choose (this page or the whole document, whichever app they worked
 * in). At the end Axiom gives one compressed code to send back; nothing is
 * uploaded.
 *
 * A locked quiz turns Press-to-Test on as it starts and reloads into the
 * test's own storage: the student's documents are put away, and there's no
 * way out until the quiz is finished. Finishing moves anything made during
 * the quiz into My Documents, so nothing is deleted.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Clock3, Keyboard, Lock, Paperclip, Send, SquarePen, X } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { CopyButton } from "@/components/motion/copy-button";
import { Input } from "@/components/motion/input";
import { cn } from "@/lib/utils";
import { mergeTestFiles } from "../../files/store";
import { pref, setPref } from "../../state/persist";
import { quizTest, setPtt, type PressToTest } from "../../state/ptt";
import { cue } from "../../sound";
import { toast } from "../../toast";
import type { AgentHost } from "../api";
import { AddonBar } from "../kit/bar";
import { captureDocument, capturePage } from "./capture";
import { ANGLES, encodeReport, fingerprint, LINK, readQuizLink, type Answer, type Item, type Quiz, type Work } from "./quiz";

type Attempt = { start: number; name: string; answers: Record<number, Answer>; finished: boolean };
const PREFS = "teacherAttempts";

const attempts = () => pref<Record<string, Attempt>>(PREFS, {});
const saveAttempt = (fp: string, a: Attempt) => {
  setPref(PREFS, { ...attempts(), [fp]: a });
};

/** "3:05" from milliseconds left. */
const clockOf = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor((ms % 60_000) / 1000)).padStart(2, "0")}`;

export function StudentQuiz({ host, ptt }: { host?: () => AgentHost; ptt: PressToTest | null }) {
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [fp, setFp] = useState("");
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [name, setName] = useState("");
  const [step, setStep] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  /** The quiz whose Calculator page was opened on this visit, so StrictMode doesn't open two. */
  const opened = useRef<string | null>(null);

  // A quiz link (#Q=…). It stays in the address bar until the quiz is closed,
  // so a locked quiz reloads straight back into it.
  useEffect(() => {
    const take = () => {
      if (!location.hash.startsWith(LINK)) return;
      const q = readQuizLink(location.hash);
      if (!q) {
        toast.error("That quiz link couldn't be read. It may have been cut short when it was sent.");
        return;
      }
      setQuiz(q);
      setFp(fingerprint(q));
    };
    take();
    window.addEventListener("hashchange", take);
    return () => window.removeEventListener("hashchange", take);
  }, []);

  // A reload (a locked quiz entering Press-to-Test, say) keeps the answers.
  useEffect(() => {
    if (!fp) return;
    const a = attempts()[fp] ?? null;
    setAttempt(a);
    setName(a?.name ?? "");
    setStep(0);
    setNow(Date.now());
  }, [fp]);

  useEffect(() => {
    if (!attempt || attempt.finished) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [attempt?.finished, attempt?.start]);

  // Time up: the answers are closed and the code is made.
  useEffect(() => {
    if (!quiz?.limit || !attempt || attempt.finished) return;
    if (now < attempt.start + quiz.limit * 60_000) return;
    const a = { ...attempt, finished: true };
    saveAttempt(fp, a);
    setAttempt(a);
    cue("close");
  }, [now, quiz, attempt, fp]);

  // A quiz needs somewhere to work: a fresh Calculator page when the student
  // isn't already on one (after the lock's reload, they're on Home), never
  // over a document they have open.
  useEffect(() => {
    if (!attempt || attempt.finished || !quiz || !host) return;
    if (opened.current === fp) return;
    const h = host();
    if (h.snapshot().view !== "home") return;
    opened.current = fp;
    void h.newDoc("calculator", quiz.title);
  }, [attempt?.start, attempt?.finished, quiz, fp, host]);

  const write = (a: Attempt) => {
    saveAttempt(fp, a);
    setAttempt(a);
  };

  const start = async () => {
    if (!quiz || !fp || !name.trim()) return;
    cue("open");
    const a: Attempt = { start: Date.now(), name: name.trim(), answers: {}, finished: false };
    write(a);
    if (!quiz.lock || ptt?.quiz === fp) return;
    // Save what's open before the test's own storage takes over.
    try {
      const h = host?.();
      const s = h?.snapshot();
      if (h && s?.view === "doc" && s.dirty) await h.save();
    } catch {
      // A document that can't be saved doesn't stop the quiz; the test keeps its own copy.
    }
    if (!setPtt(quizTest(fp))) {
      toast.error("The browser wouldn't keep the test's state, so the quiz can't lock the calculator.");
      return;
    }
    location.reload();
  };

  const answer = (i: Item, a: Answer) => {
    if (!attempt || attempt.finished) return;
    write({ ...attempt, answers: { ...attempt.answers, [i.id]: a } });
    cue(i.kind === "choice" || i.kind === "bool" ? "select" : "tap");
  };

  /** The last result on the student's Calculator page, into an answer's box. */
  const useEntry = (i: Item) => {
    const h = host?.();
    if (!h) return;
    const s = h.snapshot();
    const page = s.doc.pages[s.doc.active];
    const entries = page?.kind === "calculator" ? page.history.filter((e) => !e.error && e.outputText.trim()) : [];
    const last = entries.at(-1);
    if (!last) {
      cue("error");
      toast("Work it out on a Calculator page first: the result comes from its history.");
      return;
    }
    // The result goes in the box; a question that needs working takes this
    // page's lines too, and more can be attached.
    const work = i.working ? entries.slice(-40).map((e) => ({ i: e.inputText, o: e.outputText })) : undefined;
    answer(i, { id: i.id, v: last.outputText, ...(work ? { work } : attempt?.answers[i.id]?.work ? { work: attempt.answers[i.id]!.work! } : {}) });
  };

  const setText = (i: Item, v: string) => {
    if (!attempt || attempt.finished) return;
    const prev = attempt.answers[i.id] ?? { id: i.id, v: "" };
    write({ ...attempt, answers: { ...attempt.answers, [i.id]: { ...prev, v } } });
  };

  /** The lines to send: this page (whatever app it is), or the whole document. */
  const attach = (i: Item, scope: "page" | "document") => {
    const h = host?.();
    if (!h) return;
    const s = h.snapshot();
    const work = scope === "document" ? captureDocument(s.doc) : capturePage(s.doc);
    if (!work.length) {
      cue("error");
      toast("Nothing to attach yet. Work it out on a page first.");
      return;
    }
    const prev = attempt?.answers[i.id];
    answer(i, { id: i.id, v: prev?.v ?? "", work });
    toast(`${work.length} line${work.length === 1 ? "" : "s"} attached.`);
  };

  const clearWork = (i: Item) => {
    if (!attempt) return;
    const prev = attempt.answers[i.id] ?? { id: i.id, v: "" };
    write({ ...attempt, answers: { ...attempt.answers, [i.id]: { id: i.id, v: prev.v } } });
    cue("close", { emphasis: "subtle" });
  };

  const finish = () => {
    if (!attempt || !quiz) return;
    const needsWorking = quiz.items.findIndex((i) => i.working && !attempt.answers[i.id]?.work?.length);
    if (needsWorking >= 0) {
      setStep(needsWorking);
      cue("error");
      toast(`Question ${needsWorking + 1} needs your working before you finish.`);
      return;
    }
    write({ ...attempt, finished: true });
    cue("success");
  };

  const close = async () => {
    // The code has been copied; the next student on this browser starts clean.
    const forget = () => {
      const all = attempts();
      delete all[fp];
      setPref(PREFS, all);
    };
    if (ptt?.quiz && ptt.quiz === fp) {
      await mergeTestFiles().catch(() => toast.error("The quiz is finished, but what you made during it couldn't be moved into My Documents."));
      // Only let go of the quiz once the test is really off, so a failed unlock
      // leaves the link and the answers to try again.
      if (!setPtt(null)) {
        toast.error("The browser wouldn't let the test end. Copy the code above, then try finishing again.");
        return;
      }
      history.replaceState(null, "", location.pathname + location.search);
      forget();
      location.reload();
      return;
    }
    history.replaceState(null, "", location.pathname + location.search);
    forget();
    setQuiz(null);
    setAttempt(null);
    setFp("");
    cue("close");
  };

  const code = useMemo(
    () => (quiz && attempt && fp ? encodeReport({ fp, name: attempt.name, answers: quiz.items.map((i) => attempt.answers[i.id] ?? { id: i.id, v: "" }) }) : ""),
    [quiz, attempt, fp],
  );

  if (!quiz) return null;

  const total = quiz.items.length;
  const item = quiz.items[Math.min(step, total - 1)];
  const left = quiz.limit && attempt ? Math.max(0, attempt.start + quiz.limit * 60_000 - now) : null;
  const done = (q: Item) => {
    const a = attempt?.answers[q.id];
    return Boolean(a && (a.v.trim() || a.work?.length));
  };
  const answered = quiz.items.filter(done).length;
  const work = item && attempt ? attempt.answers[item.id]?.work : undefined;
  const lockedElsewhere = ptt?.quiz && ptt.quiz !== fp;

  return (
    <AddonBar open label="Quiz" draggable className="w-[min(600px,calc(100vw-24px))]">
      <div className="grid gap-2.5 p-3">
        <div className="flex items-center gap-2">
          <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-lg bg-linear-to-br text-white", "from-teal-400 via-cyan-500 to-sky-600")}>
            <Check size={13} strokeWidth={3} />
          </span>
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{quiz.title}</span>
          {ptt?.quiz === fp && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/10 px-2 py-0.5 text-[12px] font-medium text-amber-200">
              <Lock size={11} aria-hidden /> Locked
            </span>
          )}
          {left !== null && attempt && !attempt.finished && (
            <span role="timer" aria-live="off" className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-medium tabular-nums", left < 60_000 ? "bg-rose-400/10 text-rose-300" : "bg-white/[0.06] text-neutral-300")}>
              <Clock3 size={11} aria-hidden /> {clockOf(left)}
            </span>
          )}
          {attempt && !attempt.finished && <span className="text-[12px] text-neutral-400">{answered}/{total} answered</span>}
        </div>

        {!attempt ? (
          <>
            <p className="text-sm font-medium">{total} question{total === 1 ? "" : "s"}</p>
            <p className="text-xs leading-relaxed text-neutral-400">
              Answer on the calculator or type your answer; a question that needs working asks for the lines you did it in. Your answers are recorded for your teacher, and nothing is uploaded.
            </p>
            {quiz.limit ? <p className="text-xs text-neutral-400">You have {quiz.limit} minutes once you start.</p> : null}
            {quiz.lock && ptt?.quiz !== fp ? (
              <p className="rounded-lg bg-amber-400/10 px-2.5 py-2 text-xs leading-relaxed text-amber-200/90">
                Starting puts your documents away and locks the calculator until you finish. Nothing is deleted: they come back, and anything you make during the quiz is kept.
              </p>
            ) : null}
            {lockedElsewhere ? (
              <p className="text-xs text-rose-300">Press-to-Test is on for another quiz. Finish that one first.</p>
            ) : (
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <Input aria-label="Your name" placeholder="Your name" value={name} onChange={setName} data-cuelume-type maxLength={60} />
                </div>
                <Button variant="primary" size="md" className="shrink-0 rounded-full" disabled={!name.trim()} onClick={() => void start()}>
                  Start quiz
                </Button>
              </div>
            )}
          </>
        ) : attempt.finished ? (
          <>
            <p className="text-sm font-medium">Finished. Send this code to your teacher.</p>
            <code className="max-h-28 overflow-y-auto rounded-xl border border-white/[0.08] bg-black/30 p-2.5 font-mono text-[12px] leading-relaxed break-all text-neutral-300">{code}</code>
            <div className="flex flex-wrap items-center gap-2">
              <CopyButton value={() => code} showLabel labels={{ copy: "Copy code" }} onCopy={() => cue("success", { emphasis: "subtle" })} />
              <Button variant="secondary" size="sm" className="rounded-full" onClick={() => void close()}>
                <Send size={14} aria-hidden /> {ptt?.quiz === fp ? "Finish and unlock" : "Close quiz"}
              </Button>
            </div>
            {ptt?.quiz === fp && <p className="text-[12px] leading-relaxed text-neutral-500">Finishing brings your own documents back. What you made during the quiz is kept in My Documents.</p>}
          </>
        ) : item ? (
          <>
            <div className="flex gap-1" aria-hidden>
              {quiz.items.map((q, n) => (
                <span key={q.id} className={cn("h-1 flex-1 rounded-full", done(q) ? "bg-teal-400" : n === step ? "bg-white/30" : "bg-white/10")} />
              ))}
            </div>
            <div className="flex items-start gap-2">
              <span className="mt-0.5 shrink-0 text-[12px] font-semibold tracking-[0.08em] text-neutral-500 uppercase">
                {step + 1}/{total}
              </span>
              <p className="min-w-0 flex-1 text-sm leading-snug font-medium whitespace-pre-wrap">
                {item.q || "—"}
                {item.unit && <span className="font-normal text-neutral-400"> ({ANGLES[item.unit]})</span>}
              </p>
            </div>

            {item.kind === "choice" || item.kind === "bool" ? (
              <div className={cn("grid gap-1.5", (item.kind === "bool" ? 2 : item.options?.length ?? 0) > 2 ? "grid-cols-1" : "grid-cols-2")}>
                {(item.kind === "bool" ? ["True", "False"] : (item.options ?? [])).map((o, n) => {
                  const on = attempt.answers[item.id]?.v === String(n);
                  return (
                    <Button key={n} variant={on ? "primary" : "secondary"} size="sm" className={cn("justify-start rounded-xl", on && "ring-1 ring-teal-300/40")} aria-pressed={on} onClick={() => answer(item, { id: item.id, v: String(n) })}>
                      <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border text-[12px] font-semibold", on ? "border-white/60 bg-white/15" : "border-white/20 text-neutral-400")}>
                        {String.fromCharCode(65 + n)}
                      </span>
                      <span className="truncate">{o}</span>
                    </Button>
                  );
                })}
              </div>
            ) : (
              <>
                {item.kind === "answer" && (
                  <Input
                    aria-label={`Your answer to question ${step + 1}`}
                    placeholder="Type your answer, or send the calculator's result"
                    value={attempt.answers[item.id]?.v ?? ""}
                    onChange={(v) => setText(item, v)}
                    data-cuelume-type
                    spellCheck={false}
                  />
                )}
                <div className="flex flex-wrap items-center gap-2">
                  {item.kind === "answer" && (
                    <Button variant="secondary" size="sm" className="rounded-full" onClick={() => useEntry(item)}>
                      <Keyboard size={14} aria-hidden /> Use the calculator's result
                    </Button>
                  )}
                  {item.working ? (
                    <span className="inline-flex items-center gap-1 text-[12px] font-medium text-amber-200/90">
                      <Paperclip size={11} aria-hidden /> Working required
                    </span>
                  ) : null}
                </div>
                {(item.kind === "work" || item.working) && (
                  <div className="grid gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.02] p-2">
                    <div className="flex items-center gap-2">
                      <span className="flex-1 text-[12px] tracking-[0.06em] text-neutral-500 uppercase">Working</span>
                      {work?.length ? (
                        <span className="text-[12px] text-neutral-400">
                          {work.length} line{work.length === 1 ? "" : "s"}
                        </span>
                      ) : null}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <Button variant="secondary" size="sm" className="rounded-full" onClick={() => attach(item, "page")}>
                        <Paperclip size={13} aria-hidden /> This page
                      </Button>
                      <Button variant="secondary" size="sm" className="rounded-full" onClick={() => attach(item, "document")}>
                        <Paperclip size={13} aria-hidden /> Whole document
                      </Button>
                    </div>
                    {work?.length ? (
                      <>
                        <div className="max-h-24 overflow-y-auto rounded-lg bg-black/20 p-2 font-mono text-[12px] leading-relaxed text-neutral-400">
                          {work.slice(-8).map((w, k) => (
                            <div key={k} className="break-all">
                              {w.p ? `${w.i}: ${w.o}` : `${w.i} → ${w.o}`}
                            </div>
                          ))}
                        </div>
                        <Button variant="ghost" size="sm" className="justify-self-start rounded-full text-neutral-400" onClick={() => clearWork(item)}>
                          <X size={12} aria-hidden /> Clear working
                        </Button>
                      </>
                    ) : (
                      <p className="text-[12px] leading-relaxed text-neutral-500">Attach the lines you worked out. Several lines are fine, and they can come from any page.</p>
                    )}
                  </div>
                )}
                {item.kind === "work" && !work?.length ? (
                  <p className="text-xs leading-relaxed text-neutral-400">Send the work you did: the calculator's history, a spreadsheet's columns, a construction or a note.</p>
                ) : null}
              </>
            )}

            <div className="flex items-center gap-2 border-t border-white/[0.06] pt-2">
              <Button variant="ghost" size="sm" className="rounded-full" disabled={step === 0} onClick={() => (cue("navigate", { direction: "back" }), setStep(step - 1))}>
                <ChevronLeft size={15} aria-hidden /> Back
              </Button>
              <span className="flex-1" />
              {step < total - 1 ? (
                <Button variant="primary" size="sm" className="rounded-full" onClick={() => (cue("navigate", { direction: "forward" }), setStep(step + 1))}>
                  Next <ChevronRight size={15} aria-hidden />
                </Button>
              ) : (
                <Button variant="primary" size="sm" className="rounded-full" onClick={finish}>
                  <SquarePen size={14} aria-hidden /> Finish
                </Button>
              )}
            </div>
          </>
        ) : null}
      </div>
    </AddonBar>
  );
}
