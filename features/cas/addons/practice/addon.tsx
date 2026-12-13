// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Practice: a question at a time on a topic, answered in the calculator's
 * syntax and marked by the engine (addons/kit/check.ts), so any equivalent
 * answer counts. Hints and the answer are a tap away; streaks and totals stay
 * in this browser.
 */
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Eye, Lightbulb, Target } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { StatefulButton, type ButtonState } from "@/components/motion/button/stateful";
import { Card } from "@/components/motion/card";
import { Input } from "@/components/motion/input";
import { NumberTicker } from "@/components/motion/number-ticker";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { pref, setPref } from "../../state/persist";
import { cue } from "../../sound";
import { toast } from "../../toast";
import type { AddonProps } from "../api";
import { engineUp, read, sameAntiderivative, sameExpression, sameValues, splitValues } from "../kit/check";
import { LinearMath } from "../kit/math";
import { AddonPanel } from "../kit/panel";
import { formProblem, question, TOPICS, type Question, type Topic } from "./questions";

type Stats = { correct: number; best: number };
const newSeed = () => Math.floor(Math.random() * 2 ** 31);

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card size="compact" variant="muted" className="items-center gap-0.5 px-2 py-2.5">
      <NumberTicker value={value} startOnView={false} className="text-xl font-semibold tabular-nums" />
      <span className="text-[12px] font-medium tracking-[0.08em] text-muted-foreground uppercase">{label}</span>
    </Card>
  );
}

export default function Practice({ surface, setSurface, host }: AddonProps) {
  const [topic, setTopic] = useState<Topic>("derivative");
  const [q, setQ] = useState<Question>(() => question("derivative", newSeed()));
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

  const next = (t: Topic = topic) => {
    setQ(question(t, newSeed()));
    setAnswer("");
    setState("idle");
    setHint(false);
    setShown(false);
    setSolved(false);
    setSaid("");
    setProblem(null);
    field.current?.focus();
  };
  useEffect(() => {
    if (surface === "panel") field.current?.focus();
  }, [surface]);
  // A hint or answer that opens below the panel's fold is scrolled into view,
  // so pressing the button visibly does something.
  useEffect(() => {
    if (hint || shown) reveal.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [hint, shown]);

  const mark = async () => {
    if (state === "loading") return;
    if (solved) return next();
    // Values split on commas ("2, -3"), so each part must parse; one expression must parse whole.
    const unreadable = q.check === "values" ? !splitValues(answer).every(read) : !read(answer);
    const wrong = formProblem(q, answer) ?? (unreadable ? "That isn't maths the calculator reads. Check your brackets and symbols." : null);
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
    const ev = h.evaluate;
    const ok =
      q.check === "values" ? await sameValues(ev, answer, q.values!) : q.check === "antiderivative" ? await sameAntiderivative(ev, answer, q.answer) : await sameExpression(ev, answer, q.answer);
    if (ok) {
      cue("success");
      setState("success");
      setSolved(true);
      // Shown answers don't count towards the streak.
      if (!shown) {
        const s = streak + 1;
        setStreak(s);
        const next: Stats = { correct: stats.correct + 1, best: Math.max(stats.best, s) };
        setStats(next);
        setPref("practice", next);
      }
      setSaid(shown ? "Right. That one doesn't count towards your streak." : "Correct.");
    } else {
      cue("error");
      setState("error");
      setStreak(0);
      setSaid("Not quite. Check your working, or take a hint.");
      // The button says "Not quite" for a beat, then goes back to Check, so a
      // second try with the same answer reads as a new attempt.
      setTimeout(() => setState((s) => (s === "error" ? "idle" : s)), 1600);
    }
  };

  return (
    <AddonPanel open={surface === "panel"} title="Practice" subtitle={`${TOPICS.find((t) => t.id === topic)?.name} · marked by the calculator`} addon="practice" maxWidth={560} onClose={() => setSurface("off")}>
      <div className="grid grid-cols-1 gap-3 p-3">
        <Tabs
          value={topic}
          onValueChange={(v) => {
            cue("select");
            setTopic(v as Topic);
            setStreak(0);
            next(v as Topic);
          }}
          variant="pill"
        >
          <TabsList>
            {TOPICS.map((t) => (
              <TabsTrigger key={t.id} value={t.id}>
                {t.name}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="grid grid-cols-3 gap-2">
          <Stat label="Streak" value={streak} />
          <Stat label="Best" value={stats.best} />
          <Stat label="Correct" value={stats.correct} />
        </div>

        <Card size="compact" className="gap-3 px-4">
          <p className="text-sm text-muted-foreground">{q.prompt}</p>
          <div className="overflow-x-auto py-2 text-center text-2xl">
            <LinearMath text={q.math} />
          </div>
        </Card>

        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void mark();
          }}
        >
          <Input
            ref={field}
            label="Your answer"
            placeholder={q.check === "values" ? "e.g. 2, -3" : "e.g. 3x^2+2"}
            value={answer}
            error={problem ?? undefined}
            onChange={(v) => {
              setAnswer(v);
              setProblem(null);
              if (state !== "loading" && !solved) setState("idle");
            }}
            data-cuelume-type
            autoComplete="off"
            spellCheck={false}
          />
          {answer.trim() && (
            <div aria-hidden className="min-h-8 overflow-x-auto rounded-xl bg-muted/40 px-3 py-1.5 text-lg">
              <LinearMath text={answer} />
            </div>
          )}
          <div className="grid gap-2">
            {solved ? (
              <Button type="submit" variant="primary" size="md" className="w-full rounded-full">
                Next question <ArrowRight size={15} aria-hidden />
              </Button>
            ) : (
              <StatefulButton type="submit" variant="primary" size="md" state={state} loadingText="Checking" successText="Correct" errorText="Not quite" className="w-full rounded-full">
                Check
              </StatefulButton>
            )}
            <div className="grid grid-cols-3 gap-1 rounded-full bg-white/[0.04] p-1">
              <Button
                type="button"
                variant="ghost"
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
                variant="ghost"
                size="sm"
                className="rounded-full"
                aria-pressed={shown}
                onClick={() => {
                  cue(shown ? "close" : "open");
                  // Showing it the first time is what ends the streak; hiding it again isn't a fresh attempt.
                  if (!shown) setStreak(0);
                  setShown((s) => !s);
                }}
              >
                <Eye size={15} aria-hidden /> Answer
              </Button>
              {solved ? (
                <span />
              ) : (
                <Button type="button" variant="ghost" size="sm" className="rounded-full" onClick={() => (cue("navigate"), next())}>
                  Skip <ArrowRight size={14} aria-hidden />
                </Button>
              )}
            </div>
          </div>
        </form>

        <p role="status" aria-live="polite" className="min-h-5 text-sm text-muted-foreground">
          {said}
        </p>

        <div ref={reveal}>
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
      </div>
    </AddonPanel>
  );
}
