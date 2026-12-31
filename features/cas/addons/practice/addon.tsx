// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Practice: a question at a time on a topic, answered in the calculator's
 * syntax and marked by the engine (mark.ts), so any equivalent answer counts.
 * Hints and the answer are a tap away; streaks and totals stay in this browser.
 *
 * A question answered wrong, or whose answer was shown, waits in Review
 * (review.ts). It stays there even when the next try is right, since that try
 * had the miss to go on: it leaves once it's answered right in Review, without
 * showing the answer that time.
 */
import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Eye, Lightbulb, RotateCcw } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { StatefulButton, type ButtonState } from "@/components/motion/button/stateful";
import { Card } from "@/components/motion/card";
import { Input } from "@/components/motion/input";
import { NumberTicker } from "@/components/motion/number-ticker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/motion/select";
import { pref, setPref } from "../../state/persist";
import { cue } from "../../sound";
import { toast } from "../../toast";
import type { AddonProps } from "../api";
import { engineUp } from "../kit/check";
import { LinearMath } from "../kit/math";
import { AddonPanel, PanelNotice } from "../kit/panel";
import { example, formProblem, mark, preview } from "./mark";
import { question, TOPICS, type Question, type Topic } from "./questions";
import { drop, keep, loadReview, saveReview } from "./review";

type Stats = { correct: number; best: number };
type Mode = "topics" | "review";
const nameOf = (t: Topic) => TOPICS.find((x) => x.id === t)!.name;
const newSeed = () => Math.floor(Math.random() * 2 ** 31);

/**
 * Scrolls the panel, and only the panel, until el is in view, its top first when it's taller:
 * scrollIntoView would move the page behind too, in the themes that slide a panel out from the edge.
 */
function show(el: HTMLElement | null, body: HTMLElement | null, behavior: ScrollBehavior = "auto") {
  const scroller = body?.parentElement;
  if (!el || !scroller) return;
  const [a, b] = [el.getBoundingClientRect(), scroller.getBoundingClientRect()];
  const gap = 12;
  const by = a.top < b.top || a.height > b.height ? a.top - b.top - gap : Math.max(0, a.bottom - b.bottom + gap);
  if (by) scroller.scrollBy({ top: by, behavior });
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    // Clipped: the ticker's other digits hang below it unseen, and would give the panel an empty stretch to scroll.
    <Card size="compact" variant="muted" className="items-center gap-0.5 overflow-hidden px-2 py-2.5">
      <NumberTicker value={value} startOnView={false} className="text-xl font-semibold tabular-nums" />
      <span className="text-[12px] font-medium tracking-[0.08em] text-muted-foreground uppercase">{label}</span>
    </Card>
  );
}

/** A question's data in rows, each headed by what it is. */
function Data({ rows }: { rows: string[][] }) {
  // A first row that starts empty heads the columns too (a two-way table).
  const heads = rows[0]![0] === "";
  return (
    <div className="overflow-x-auto">
      <table className="mx-auto border-collapse text-sm tabular-nums">
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) =>
                j === 0 && !cell ? (
                  <td key={j} />
                ) : j === 0 || (heads && i === 0) ? (
                  <th key={j} scope={j === 0 ? "row" : "col"} className="border border-border px-2 py-1 font-medium whitespace-nowrap text-muted-foreground">
                    {cell}
                  </th>
                ) : (
                  <td key={j} className="border border-border px-2 py-1 text-center">
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Practice({ surface, setSurface, host }: AddonProps) {
  const [mode, setMode] = useState<Mode>("topics");
  const [topic, setTopic] = useState<Topic>("derivative");
  /** The question being asked; none in Review with nothing waiting. */
  const [q, setQ] = useState<Question | null>(() => question("derivative", newSeed()));
  /** The questions waiting in Review, the next one first. */
  const [waiting, setWaiting] = useState(loadReview);
  const [answer, setAnswer] = useState("");
  const [state, setState] = useState<ButtonState>("idle");
  const [hint, setHint] = useState(false);
  const [shown, setShown] = useState(false);
  const [solved, setSolved] = useState(false);
  const [streak, setStreak] = useState(0);
  const [stats, setStats] = useState<Stats>(() => pref<Stats>("practice", { correct: 0, best: 0 }));
  const [said, setSaid] = useState("");
  /** What's wrong with the answer's form, shown under the field (the field shakes). */
  const [problem, setProblem] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  /** The hint or the answer, when it's shown below the fold. */
  const reveal = useRef<HTMLDivElement>(null);
  const empty = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);

  const card = useId();
  /** Counts the questions asked, for a check that comes back after its own is gone. */
  const asked = useRef(0);
  /** A topic's question left unanswered while the student is in Review. */
  const left = useRef<Question | null>(null);

  const put = (list: Question[]) => {
    setWaiting(list);
    saveReview(list);
  };
  const ask = (to: Question | null) => {
    asked.current++;
    setQ(to);
    setAnswer("");
    setState("idle");
    setHint(false);
    setShown(false);
    setSolved(false);
    setSaid("");
    setProblem(null);
    // Now, so a phone's keyboard comes up with the tap; the question itself is what's kept in view.
    field.current?.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      if (!to) return empty.current?.focus();
      field.current?.focus({ preventScroll: true });
      show(document.getElementById(card), body.current);
    });
  };
  const next = () => ask(mode === "review" ? (waiting[0] ?? null) : question(topic, newSeed()));
  const skip = () => {
    cue("navigate");
    if (mode !== "review") return next();
    // Behind the others, so skipping goes round them all.
    const list = keep(waiting, q!);
    put(list);
    ask(list[0]!);
  };
  const go = (to: Mode) => {
    cue("select");
    setMode(to);
    if (to === "review") {
      left.current = solved || shown ? null : q;
      ask(waiting[0] ?? null);
    } else ask(left.current ?? question(topic, newSeed()));
  };
  useEffect(() => {
    if (surface === "panel") field.current?.focus({ preventScroll: true });
  }, [surface]);
  // A hint or answer that opens below the panel's fold is scrolled into view,
  // so pressing the button visibly does something.
  useEffect(() => {
    if (hint || shown) show(reveal.current, body.current, "smooth");
  }, [hint, shown]);

  const check = async () => {
    if (!q || state === "loading") return;
    if (solved) return next();
    const wrong = formProblem(q, answer);
    if (wrong) {
      cue("warning");
      setProblem(wrong);
      setSaid("");
      return;
    }
    setProblem(null);
    const h = host!();
    if (!engineUp(h.snapshot().engine)) {
      cue("error");
      toast("The calculator's engine is still starting. Try again in a moment.");
      return;
    }
    cue("tap");
    setState("loading");
    const turn = asked.current;
    const result = await mark(h.evaluate, q, answer);
    // Skipped, or another topic picked, while it was being checked: this mark is for a question that's gone.
    if (asked.current !== turn) return;
    if (result === "unsure") {
      cue("error");
      setState("idle");
      setSaid("The calculator couldn't check that just now. Try it again.");
    } else if (result === "right") {
      cue("success");
      setState("success");
      setSolved(true);
      // Shown answers don't count towards the streak, or clear a question from Review.
      if (!shown) {
        const s = streak + 1;
        setStreak(s);
        const next: Stats = { correct: stats.correct + 1, best: Math.max(stats.best, s) };
        setStats(next);
        setPref("practice", next);
      }
      if (mode === "review") {
        const list = shown ? keep(waiting, q) : drop(waiting, q);
        put(list);
        setSaid(shown ? "Right, but you'd seen the answer, so it stays in Review." : list.length ? `Correct. That one's done, ${list.length} to go.` : "Correct. That was the last one.");
      } else setSaid(shown ? "Right. That one doesn't count towards your streak." : drop(waiting, q).length < waiting.length ? "Correct. It's still in Review, for a fresh try later." : "Correct.");
    } else {
      cue("error");
      setState("error");
      setStreak(0);
      put(keep(waiting, q));
      setSaid(`Not quite. Check your working, or take a hint.${mode === "review" ? "" : " It's in Review for later."}`);
      // The button says "Not quite" for a beat, then goes back to Check, so a
      // second try with the same answer reads as a new attempt.
      setTimeout(() => setState((s) => (s === "error" ? "idle" : s)), 1600);
    }
  };

  return (
    <AddonPanel open={surface === "panel"} title="Practice" subtitle={`${mode === "review" ? "Review" : nameOf(topic)} · marked by the calculator`} addon="practice" maxWidth={560} onClose={() => setSurface("off")}>
      <div ref={body} className="grid grid-cols-1 gap-3 p-3">
        <div className="flex items-center gap-2">
          <Select
            className="min-w-0 flex-1"
            value={mode === "topics" ? topic : ""}
            onValueChange={(v) => {
              cue("select");
              const t = v as Topic;
              if (t !== topic) setStreak(0);
              setTopic(t);
              setMode("topics");
              left.current = null;
              ask(question(t, newSeed()));
            }}
          >
            <SelectTrigger ariaLabel={mode === "topics" ? `Topic: ${nameOf(topic)}` : "Pick a topic"}>
              <SelectValue placeholder="Pick a topic" />
            </SelectTrigger>
            <SelectContent>
              {TOPICS.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button type="button" variant={mode === "review" ? "primary" : "secondary"} size="md" className="shrink-0 rounded-full px-4" aria-pressed={mode === "review"} onClick={() => go(mode === "review" ? "topics" : "review")}>
            <RotateCcw size={15} aria-hidden /> Review
            {waiting.length > 0 && (
              <span className="tabular-nums">
                {waiting.length}
                <span className="sr-only"> waiting</span>
              </span>
            )}
          </Button>
        </div>

        {!q ? (
          <div ref={empty} tabIndex={-1} className="rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring/40">
            <PanelNotice
              icon={RotateCcw}
              title="Nothing to review"
              body="A question you get wrong, or whose answer you look up, waits here until you get it right."
              action={
                <Button type="button" variant="secondary" size="sm" className="rounded-full" onClick={() => go("topics")}>
                  Back to {nameOf(topic).toLowerCase()}
                </Button>
              }
            />
          </div>
        ) : (
          <>
            <Card id={card} size="compact" className="gap-3 px-4">
              {mode === "review" && <p className="text-xs font-medium text-muted-foreground">{nameOf(q.topic)}</p>}
              <p className={q.math || q.table ? "text-sm leading-relaxed" : "text-base leading-relaxed"}>{q.prompt}</p>
              {q.table && <Data rows={q.table} />}
              {q.math && (
                <div className="overflow-x-auto py-2 text-center text-2xl">
                  <LinearMath text={q.math} />
                </div>
              )}
            </Card>

            <form
              className="grid gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void check();
              }}
            >
              <Input
                ref={field}
                label="Your answer"
                placeholder={example(q)}
                value={answer}
                error={problem ?? undefined}
                onChange={(v) => {
                  setAnswer(v);
                  setProblem(null);
                  if (state !== "loading" && !solved) setState("idle");
                }}
                data-cuelume-type
                // What's asked, heard with the field; a problem with the answer takes its place.
                {...(problem ? {} : { "aria-describedby": card })}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
              />
              {answer.trim() && (
                <div aria-hidden className="min-h-8 overflow-x-auto rounded-xl bg-muted/40 px-3 py-1.5 text-lg">
                  <LinearMath text={preview(q, answer)} />
                </div>
              )}
              <div className="grid gap-2">
                {solved ? (
                  <Button type="submit" variant="primary" size="md" className="w-full rounded-full">
                    {mode === "review" && !waiting.length ? "Done" : "Next question"} <ArrowRight size={15} aria-hidden />
                  </Button>
                ) : (
                  <StatefulButton type="submit" variant="primary" size="md" state={state} loadingText="Checking" successText="Correct" errorText="Not quite" className="w-full rounded-full">
                    Check
                  </StatefulButton>
                )}
                <div className="grid grid-cols-3 gap-1 rounded-full bg-white/[0.04] p-1">
                  <Button
                    type="button"
                    variant={hint ? "secondary" : "ghost"}
                    size="sm"
                    className="rounded-full"
                    aria-pressed={hint}
                    onClick={() => {
                      cue(hint ? "close" : "open");
                      setHint((h) => !h);
                    }}
                  >
                    <Lightbulb size={15} aria-hidden /> Hint
                  </Button>
                  <Button
                    type="button"
                    variant={shown ? "secondary" : "ghost"}
                    size="sm"
                    className="rounded-full"
                    aria-pressed={shown}
                    onClick={() => {
                      cue(shown ? "close" : "open");
                      // Showing it before it's right ends the streak and keeps the question for Review;
                      // hiding it again isn't a fresh attempt, and looking after it's right costs nothing.
                      if (!shown && !solved) {
                        setStreak(0);
                        put(keep(waiting, q));
                        setSaid(mode === "review" ? "It stays in Review until you get it without looking." : "It's in Review, for another go later.");
                      }
                      setShown((s) => !s);
                    }}
                  >
                    <Eye size={15} aria-hidden /> Answer
                  </Button>
                  {solved ? (
                    <span />
                  ) : (
                    <Button type="button" variant="ghost" size="sm" className="rounded-full" onClick={skip}>
                      Skip <ArrowRight size={14} aria-hidden />
                    </Button>
                  )}
                </div>
              </div>
            </form>

            <p role="status" aria-live="polite" className="min-h-5 text-sm text-muted-foreground">
              {said}
            </p>

            <div ref={reveal} className="grid gap-3">
            <AnimatePresence initial={false}>
              {hint && (
                <motion.div key="hint" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }}>
                  <Card size="compact" variant="muted" className="gap-1 px-4">
                    <p className="text-xs font-semibold tracking-[0.08em] text-amber-300 uppercase">Hint</p>
                    <p className="text-sm">{q.hint}</p>
                  </Card>
                </motion.div>
              )}
              {shown && (
                <motion.div key="answer" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }}>
                  <Card size="compact" variant="muted" className="gap-1 px-4">
                    <p className="text-xs font-semibold tracking-[0.08em] text-sky-300 uppercase">One answer</p>
                    <div className="overflow-x-auto py-1 text-lg">
                      <LinearMath text={q.answer} />
                    </div>
                  </Card>
                </motion.div>
              )}
            </AnimatePresence>
            </div>
          </>
        )}

        <div className="grid grid-cols-3 gap-2">
          <Stat label="Streak" value={streak} />
          <Stat label="Best" value={stats.best} />
          <Stat label="Correct" value={stats.correct} />
        </div>
      </div>
    </AddonPanel>
  );
}
