// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * /privacy: Axiom's privacy notice. A plain-language opening comes first (where
 * everything lives, what is never collected, what you control), then the
 * statement itself (PRIVACY.md, the one that counts), cut into numbered
 * sections with a contents list that follows the reader. The address is read,
 * not routed: the host rewrites /privacy to this one page (public/_redirects)
 * and main.tsx picks the page from the path (route.ts).
 */
import * as React from "react";
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import {
  ArrowLeft,
  ArrowUp,
  CloudUpload,
  Download,
  EyeOff,
  FileText,
  Globe,
  GraduationCap,
  HardDrive,
  History,
  KeyRound,
  Lightbulb,
  Link2,
  Lock,
  MessageCircle,
  Package,
  RotateCcw,
  Scale,
  ShieldCheck,
  Sparkles,
  Trash2,
  Usb,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { ButtonLink } from "@/components/motion/button/base";
import { cn } from "@/lib/utils";
import { appHref } from "./route";
import statement from "../PRIVACY.md?raw";

/** The day the notice last changed, written out; PRIVACY.md says the same. */
const UPDATED = "27 December 2026";

const ICON_URL = `${import.meta.env.BASE_URL}icon.svg`;

// The statement is long and Streamdown brings the maths renderer with it, so it
// arrives after the opening, which is plain React.
const LazyMarkdown = React.lazy(() => import("@/components/markdown").then((m) => ({ default: m.Markdown })));

/** What this browser keeps: the notice's "What is stored on your device", by name. */
const KEPT: [LucideIcon, string][] = [
  [FileText, "My Documents"],
  [HardDrive, "Scratchpad and settings"],
  [KeyRound, "Assistant chats and key"],
  [Package, "Add-ons' data"],
  [CloudUpload, "The offline copy"],
];

/** Everything that ever leaves, and when: the notice's "When information leaves your device" (the feedback board included) and "Share links". */
const LEAVES: [LucideIcon, string, string][] = [
  [Sparkles, "Your AI provider", "Only if you install the Assistant and add your own key"],
  [Package, "GitHub", "Packs you install, and the release notes in What's new"],
  [Globe, "The web host", "Sends the app's files once; never sees your documents"],
  [Link2, "Whoever you share with", "A share link holds the document; it goes where you send it"],
  [Usb, "Your TI-Nspire", "Over the USB cable, never over a network"],
  [Lightbulb, "The feedback board", "Only what you post there, for anyone to read"],
];

const NEVER = ["Accounts", "Analytics", "Ads", "Cookies", "Trackers", "Fingerprinting"];

const YOURS: [LucideIcon, string][] = [
  [Download, "Export any document, or back up everything, to a zip or a folder you choose"],
  [Trash2, "Delete a document, a chat or an add-on's data"],
  [RotateCcw, "Restore Factory Defaults to wipe it all"],
];

/** The statement cut at its `##` headings, each with an id for the contents list. */
const SECTIONS = statement
  .replace(/<!--[\s\S]*?-->/, "")
  .split(/^## /m)
  .slice(1)
  .map((part) => {
    const title = part.slice(0, part.indexOf("\n")).trim();
    return { title, id: title.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, ""), body: part.slice(part.indexOf("\n") + 1).trim() };
  });

const SECTION_ICONS: [RegExp, LucideIcon][] = [
  [/who/i, Users],
  [/not collect/i, EyeOff],
  [/stored/i, HardDrive],
  [/leaves/i, CloudUpload],
  [/share/i, Link2],
  [/security/i, Lock],
  [/rights/i, Scale],
  [/children/i, GraduationCap],
  [/changes/i, History],
  [/contact/i, MessageCircle],
];
const iconOf = (title: string) => SECTION_ICONS.find(([re]) => re.test(title))?.[1] ?? FileText;

/** The statement's markdown, in the reading style of What's new. */
const PROSE =
  "text-[15px] leading-[1.7] text-neutral-300 [&_p]:my-0 [&_p+p]:mt-4 [&_ul+p]:mt-4 [&_p+ul]:mt-3 [&_h3]:mt-7 [&_h3]:mb-2 [&_h3]:text-[15px] [&_h3]:font-semibold [&_h3]:text-neutral-100 [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-5 [&_li]:my-1.5 [&_li]:marker:text-emerald-400/70 [&_strong]:font-semibold [&_strong]:text-neutral-100 [&_a]:text-sky-300 [&_a]:underline [&_a]:decoration-sky-300/40 [&_a]:underline-offset-2 [&_code]:rounded [&_code]:bg-white/[0.07] [&_code]:px-1 [&_code]:py-px [&_code]:text-[0.92em]";

const num = (i: number) => String(i + 1).padStart(2, "0");

/** The section in view, for the contents list: the last heading above a line a fifth of the way down. */
function useActive(ids: string[]) {
  const [active, setActive] = useState(ids[0]);
  useEffect(() => {
    const seen = new Set<string>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) seen.add(e.target.id);
          else seen.delete(e.target.id);
        }
        const first = ids.find((id) => seen.has(id));
        if (first) setActive(first);
      },
      { rootMargin: "-20% 0px -60% 0px" },
    );
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [ids]);
  return active;
}

const IDS = SECTIONS.map((s) => s.id);

export function PrivacyPage() {
  useEffect(() => {
    const was = document.title;
    document.title = "Privacy · Axiom";
    return () => {
      document.title = was;
    };
  }, []);
  const back = appHref(location.pathname);
  const active = useActive(IDS);
  return (
    <article id="top" className="w-full pb-12 font-sans">
      <header className="flex items-center justify-between gap-3">
        <a href={back} className="flex items-center gap-2.5 rounded-lg text-[15px] font-semibold text-neutral-100 active:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus">
          <img src={ICON_URL} alt="" width={28} height={28} className="size-7 rounded-lg" />
          Axiom
        </a>
        <ButtonLink href={back} variant="ghost" size="sm" className="text-neutral-400 hover:text-neutral-100">
          <ArrowLeft size={14} aria-hidden className="mr-1.5" />
          Back to Axiom
        </ButtonLink>
      </header>

      {/* The opening: the whole notice in a minute. */}
      <div className="mt-12 max-w-2xl">
        <p className="inline-flex items-center gap-2 rounded-full bg-emerald-500/10 py-1 pr-3 pl-2 text-[13px] font-medium text-emerald-300">
          <ShieldCheck size={14} aria-hidden />
          Privacy notice
        </p>
        <h1 className="mt-4 text-[clamp(2rem,5vw,2.75rem)] leading-[1.1] font-semibold tracking-[-0.03em] text-balance text-neutral-50">
          Your work stays on your device.
        </h1>
        <p className="mt-4 max-w-prose text-[16px] leading-relaxed text-pretty text-neutral-300">
          Axiom is a calculator, not a service. There is no account, no tracking, and no server of ours that holds your work. Here is the short version, then the notice itself.
        </p>
        <p className="mt-3 text-[13px] text-neutral-400">
          Last updated <time className="tabular-nums">{UPDATED}</time>
        </p>
      </div>

      <section aria-labelledby="where" className="mt-12">
        <h2 id="where" className="text-[13px] font-semibold tracking-[0.08em] text-neutral-400 uppercase">
          Where everything lives
        </h2>
        <div className="mt-4 grid gap-4 md:grid-cols-[5fr_7fr]">
          <div className="flex flex-col rounded-xl border border-emerald-400/25 bg-emerald-500/[0.06] p-5">
            <p className="flex items-center gap-2 text-[15px] font-semibold text-neutral-50">
              <span aria-hidden className="grid size-8 place-items-center rounded-lg bg-emerald-500/15 text-emerald-300">
                <HardDrive size={16} />
              </span>
              In this browser, on this device
            </p>
            <p className="mt-2 text-[14px] leading-relaxed text-neutral-300">Saved here and nowhere else. Never uploaded, never synced.</p>
            <ul className="mt-4 grid gap-2">
              {KEPT.map(([Icon, label]) => (
                <li key={label} className="flex items-center gap-2.5 rounded-lg bg-white/[0.04] px-3 py-2 text-[14px] text-neutral-200">
                  <Icon size={15} aria-hidden className="shrink-0 text-emerald-300" />
                  {label}
                </li>
              ))}
            </ul>
            <p className="mt-auto pt-4 text-[13px] leading-relaxed text-neutral-400">Unless you keep a backup, there is no copy anywhere else: clear this browser's data and it is gone.</p>
          </div>
          <div className="rounded-xl border border-dashed border-white/20 p-5">
            <p className="flex items-center gap-2 text-[15px] font-semibold text-neutral-50">
              <span aria-hidden className="grid size-8 place-items-center rounded-lg bg-sky-500/15 text-sky-300">
                <CloudUpload size={16} />
              </span>
              Leaves only when you choose
            </p>
            <p className="mt-2 text-[14px] leading-relaxed text-neutral-300">The complete list. Each one is off, or carries nothing about you, until you act.</p>
            <ul className="mt-4 divide-y divide-white/[0.07]">
              {LEAVES.map(([Icon, label, when]) => (
                <li key={label} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                  <span aria-hidden className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-white/[0.06] text-sky-300">
                    <Icon size={14} />
                  </span>
                  <span>
                    <span className="block text-[14px] font-medium text-neutral-100">{label}</span>
                    <span className="block text-[13px] leading-relaxed text-neutral-400">{when}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
            <h3 className="flex items-center gap-2 text-[15px] font-semibold text-neutral-50">
              <span aria-hidden className="grid size-8 place-items-center rounded-lg bg-rose-500/15 text-rose-300">
                <EyeOff size={16} />
              </span>
              Never collected
            </h3>
            <p className="mt-2 text-[14px] leading-relaxed text-neutral-300">Axiom counts nothing and profiles nobody. There is nothing to switch off.</p>
            <ul className="mt-4 flex flex-wrap gap-2">
              {NEVER.map((n) => (
                <li key={n} className="inline-flex items-center gap-1.5 rounded-full border border-white/10 py-1 pr-3 pl-2 text-[13px] text-neutral-300">
                  <X size={13} aria-hidden className="text-rose-300" />
                  <span className="sr-only">No </span>
                  {n}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
            <h3 className="flex items-center gap-2 text-[15px] font-semibold text-neutral-50">
              <span aria-hidden className="grid size-8 place-items-center rounded-lg bg-violet-500/15 text-violet-300">
                <Scale size={16} />
              </span>
              You decide what is kept
            </h3>
            <p className="mt-2 text-[14px] leading-relaxed text-neutral-300">Nothing sits on a server we could lose. It is yours to keep or clear.</p>
            <ul className="mt-4 grid gap-2">
              {YOURS.map(([Icon, label]) => (
                <li key={label} className="flex items-center gap-2.5 text-[14px] text-neutral-200">
                  <Icon size={15} aria-hidden className="shrink-0 text-violet-300" />
                  {label}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* The notice itself, with its contents beside it on a wide screen. */}
      <div className="mt-16 border-t border-white/10 pt-12 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-12">
        <nav aria-label="On this page" className="hidden lg:block">
          <div className="sticky top-6">
            <p className="text-[13px] font-semibold tracking-[0.08em] text-neutral-400 uppercase">The full notice</p>
            <ol className="mt-4 grid gap-0.5">
              {SECTIONS.map((s, i) => (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    aria-current={active === s.id ? "location" : undefined}
                    className={cn(
                      "relative flex gap-2.5 rounded-md py-1.5 pr-2 pl-3 text-[13px] leading-snug transition-colors active:opacity-80 focus-visible:outline-2 focus-visible:outline-focus",
                      active === s.id ? "text-neutral-50" : "text-neutral-400 hover:text-neutral-200",
                    )}
                  >
                    {active === s.id && (
                      <motion.span layoutId="toc" aria-hidden className="absolute inset-y-1 left-0 w-0.5 rounded-full bg-emerald-400" transition={{ type: "spring", mass: 0.8, stiffness: 320, damping: 28 }} />
                    )}
                    <span className="tabular-nums text-neutral-500">{num(i)}</span>
                    {s.title}
                  </a>
                </li>
              ))}
            </ol>
          </div>
        </nav>

        <div className="max-w-[40rem]">
          <h2 className="text-[13px] font-semibold tracking-[0.08em] text-neutral-400 uppercase lg:sr-only">The full notice</h2>
          {SECTIONS.map((s, i) => {
              const Icon = iconOf(s.title);
              return (
                <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`} className="mt-12 scroll-mt-6 first:mt-6 lg:first:mt-0">
                  <div className="flex items-center gap-3">
                    <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.04] text-emerald-300">
                      <Icon size={17} />
                    </span>
                    <h2 id={`${s.id}-h`} className="text-[20px] font-semibold tracking-[-0.015em] text-neutral-50">
                      <span className="mr-2 tabular-nums text-neutral-500">{num(i)}</span>
                      {s.title}
                    </h2>
                  </div>
                  <div className={cn("mt-4", PROSE)}>
                    <React.Suspense fallback={<p className="whitespace-pre-wrap">{s.body}</p>}>
                      <LazyMarkdown>{s.body}</LazyMarkdown>
                    </React.Suspense>
                  </div>
                </section>
              );
            })}

          <div className="mt-16 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-6">
            <ButtonLink href={back} variant="ghost" size="sm" className="-ml-2.5 text-neutral-400 hover:text-neutral-100">
              <ArrowLeft size={14} aria-hidden className="mr-1.5" />
              Back to Axiom
            </ButtonLink>
            <ButtonLink href="#top" variant="ghost" size="sm" className="text-neutral-400 hover:text-neutral-100">
              <ArrowUp size={14} aria-hidden className="mr-1.5" />
              Back to top
            </ButtonLink>
          </div>
        </div>
      </div>
    </article>
  );
}
