// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The foot of the page: Axiom's mark and name, who made it (nobody at Texas
 * Instruments), and the way to the privacy notice (src/privacy.tsx). Quiet by
 * design: two short lines under the calculator, so it never competes with the
 * work on screen. Its colours are the theme's ink (--color-ink), so a light
 * theme such as Paper reads it too. The mark isn't a link: the calculator has
 * no address of its own to return to. Feedback opens the feedback board
 * (feedback/, its own site) in a new tab, so the work on screen stays put;
 * Press-to-Test hides it, as nothing leaves the calculator during a test.
 * Report a bug opens a new bug report there with the details already in it
 * (bugReportUrl). Source, at the row's far end, opens the GitHub repository
 * (GPL v3 §5d asks an interactive program to show where its source is), also
 * in a new tab and also hidden in Press-to-Test.
 */
import { cn } from "@/shared/lib/utils";
import { Bug, MessageSquarePlus, ShieldCheck } from "lucide-react";
import { privacyHref } from "@/src/route";
import { PTT } from "../state/ptt";

export const FEEDBACK_URL = "https://feedback.useaxiom.app";
/** Axiom's source code (Settings' GPL line links it too). */
export const REPO_URL = "https://github.com/notnooob/axiom";

/**
 * GitHub's mark (Primer's mark-github octicon, MIT), drawn here rather than taken
 * from lucide, which is dropping its brand icons. Filled in the text's colour.
 */
function GitHubMark({ size = 13 }: { size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} fill="currentColor" aria-hidden className="shrink-0">
      <path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" />
    </svg>
  );
}

/**
 * The board with a bug report ready to write: tagged Bug report, with Axiom's version, the kind of
 * page and the browser under the student's own words. They ride in the fragment, which the browser
 * never sends, so nothing leaves until Post; the board's composer reads them (feedback/src/board.tsx).
 */
export function bugReportUrl(app: string): string {
  const body = `What happened: \n\nWhat I expected: \n\n---\n\n- Axiom: v${__APP_VERSION__}\n- Page: ${app}\n- Browser: ${navigator.userAgent}`;
  return `${FEEDBACK_URL}/#${new URLSearchParams({ tag: "bug", body })}`;
}

const LINK =
  "flex items-center gap-1.5 rounded-md underline-offset-4 transition-colors hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:opacity-80 aria-disabled:opacity-50 aria-disabled:pointer-events-none motion-reduce:transition-none";

/** `app` is the active page's app, for a bug report. */
export function Footer({ app, className }: { app: string; className?: string }) {
  return (
    <footer className={cn("mt-6 flex w-full flex-col gap-2 px-1 text-[12px] text-ink/60", className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <span className="flex items-center gap-2">
          <img src="icon.svg" alt="" width={16} height={16} className="size-4 rounded-[4px] opacity-80" />
          <span className="font-medium tracking-[-0.01em] text-ink/85">Axiom</span>
          <span className="max-sm:hidden">Free software, no account, no tracking</span>
        </span>
        {/* The links fill the rest of the row, so Source, last, sits at its far end; on a phone they
            take a line of their own under the mark, where all four fit. */}
        <span className="flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:w-full sm:min-w-max sm:flex-1">
          {!PTT && (
            <>
              <a href={bugReportUrl(app)} target="_blank" rel="noopener" className={LINK}>
                <Bug size={13} aria-hidden />
                Report a bug
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              <a href={FEEDBACK_URL} target="_blank" rel="noopener" className={LINK}>
                <MessageSquarePlus size={13} aria-hidden />
                Feedback
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </>
          )}
          <a href={privacyHref(location.pathname)} className={LINK}>
            <ShieldCheck size={13} aria-hidden />
            Privacy
          </a>
          {!PTT && (
            <a href={REPO_URL} target="_blank" rel="noopener" className={cn(LINK, "sm:ml-auto")}>
              <GitHubMark />
              Source
              <span className="sr-only"> on GitHub (opens in a new tab)</span>
            </a>
          )}
        </span>
      </div>
      <p className="text-ink/45">An independent project, not made, approved or endorsed by Texas Instruments.</p>
    </footer>
  );
}
