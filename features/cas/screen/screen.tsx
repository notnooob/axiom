// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 VCE Hub. Part of the /cas calculator: https://github.com/vcehub/cas
import { useState, type ReactNode } from "react";
import { cn } from "@/shared/lib/utils";

/**
 * The calculator screen: a 4:3 panel with the top bar (page tabs, document
 * title, angle mode, battery) over the active app. Every size is in container
 * units (cqw) so the proportions hold at any width, the way a screenshot of
 * the handheld scales.
 */
export function Screen({
  variant = "doc",
  pageLabels,
  active,
  title,
  angle,
  onSelectPage,
  onToggleAngle,
  onClose,
  children,
  overlay,
  locked,
}: {
  /** Press-to-Test is on: a lock in the top bar, as the handheld shows. */
  locked?: boolean;
  /** The home screen and My Documents have a plain bar: no page tabs. */
  variant?: "doc" | "home" | "browse";
  pageLabels: string[];
  active: number;
  title: string;
  angle: string;
  onSelectPage: (i: number) => void;
  /** A click on RAD or DEG switches to the other. */
  onToggleAngle?: () => void;
  /** The X: back to the home screen. */
  onClose?: () => void;
  children: ReactNode;
  overlay?: ReactNode;
}) {
  return (
    <div className="relative aspect-4/3 w-full select-none overflow-hidden bg-casScreen font-casui text-[3.4cqw] text-casInk @container">
      <div className="absolute inset-0 flex flex-col">
        <TopBar
          variant={variant}
          pageLabels={pageLabels}
          active={active}
          title={title}
          angle={angle}
          onSelectPage={onSelectPage}
          onToggleAngle={onToggleAngle}
          onClose={onClose}
          locked={locked}
        />
        <div className="relative min-h-0 flex-1">{children}</div>
      </div>
      {overlay}
    </div>
  );
}

const TABS_SHOWN = 3;

function TopBar({
  variant,
  pageLabels,
  active,
  title,
  angle,
  onSelectPage,
  onToggleAngle,
  onClose,
  locked,
}: {
  locked?: boolean;
  variant: "doc" | "home" | "browse";
  pageLabels: string[];
  active: number;
  title: string;
  angle: string;
  onSelectPage: (i: number) => void;
  onToggleAngle?: () => void;
  onClose?: () => void;
}) {
  // At most three tabs show at once; the window moves only when the active
  // page would leave it, as the handheld's tab strip does. The arrows go to the page before or after.
  const [first, setFirst] = useState(0);
  const lo = Math.max(0, Math.min(first, pageLabels.length - TABS_SHOWN));
  const start = active < lo ? active : active >= lo + TABS_SHOWN ? active - TABS_SHOWN + 1 : lo;
  if (start !== first) setFirst(start);

  // Equal side columns keep the title centred; a side never shrinks below its contents, so three tabs push the
  // title right (and truncate it) instead of running under it.
  return (
    <div className="grid h-[8.4cqw] shrink-0 grid-cols-[minmax(max-content,1fr)_auto_minmax(max-content,1fr)] items-end bg-casBar text-[3.4cqw] text-casScreen">
      <div className="flex h-full min-w-0 items-end pl-[0.8cqw]">
        {variant === "home" && <HomeGlyph />}
        {variant === "doc" && <Arrow dir="left" dim={active === 0} onClick={() => onSelectPage(active - 1)} />}
        {pageLabels.slice(start, start + TABS_SHOWN).map((label, j) => {
          const i = start + j;
          return (
            <button
              key={label}
              type="button"
              tabIndex={-1}
              aria-label={`Page ${label}`}
              aria-current={i === active ? "page" : undefined}
              onClick={() => onSelectPage(i)}
              className={cn(
                "mx-[0.25cqw] flex shrink-0 items-center px-[2.2cqw] text-[3.7cqw]",
                i === active ? "h-[7.4cqw] bg-casTab text-casInk" : "mb-[0.5cqw] h-[5.6cqw] bg-casTabIdle text-casInk",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 hover:opacity-90 disabled:opacity-50 disabled:pointer-events-none")}
            >
              {label}
            </button>
          );
        })}
        {variant === "doc" && <Arrow dir="right" dim={active === pageLabels.length - 1} onClick={() => onSelectPage(active + 1)} />}
      </div>
      {/* The ellipsis goes on a span: on the centred flex box itself a long title overflowed both ends (its first letter gone). */}
      <div className={cn("flex h-full min-w-0 max-w-[40cqw] items-center justify-center px-[1cqw]", variant === "home" && "text-[4.6cqw] font-bold")}>
        <span className="truncate">{title}</span>
      </div>
      <div className="flex h-full items-center justify-end gap-[1.2cqw] pr-[1.4cqw]">
        {locked && (
          <svg role="img" aria-label="Press-to-Test" viewBox="0 0 10 12" className="h-[3.2cqw] w-[2.7cqw]">
            <title>Press-to-Test</title>
            <path d="M2.5 5.5 V3.5 a2.5 2.5 0 0 1 5 0 V5.5" fill="none" stroke="currentColor" strokeWidth={1.2} />
            <rect x={1} y={5.5} width={8} height={6} rx={1} fill="currentColor" />
          </svg>
        )}
        <button
          type="button"
          tabIndex={-1}
          aria-label={
            // A page with an angle setting of its own (Geometry's Degree) shows it, and the click doesn't change it.
            !onToggleAngle
              ? { RAD: "Radians", DEG: "Degrees", GRAD: "Gradians" }[angle] ?? angle
              : angle === "RAD" ? "Radians. Switch to degrees" : angle === "DEG" ? "Degrees. Switch to gradians" : "Gradians. Switch to radians"
          }
          onClick={onToggleAngle}
          className="text-[2.9cqw] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 hover:opacity-90 disabled:opacity-50 disabled:pointer-events-none"
        >
          {angle}
        </button>
        <Battery />
        <button className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 hover:opacity-90 disabled:opacity-50 disabled:pointer-events-none" type="button" tabIndex={-1} aria-label="Home" title="Home (Ctrl+H)" onMouseDown={(e) => e.preventDefault()} onClick={onClose}>
          <svg aria-hidden viewBox="0 0 10 10" className="h-[3.2cqw] w-[3.2cqw]">
            <path d="M1 1 L9 9 M9 1 L1 9" stroke="currentColor" strokeWidth={1} />
          </svg>
        </button>
      </div>
    </div>
  );
}

function HomeGlyph() {
  return (
    <svg aria-hidden viewBox="0 0 12 12" className="mb-[1.6cqw] ml-[1cqw] h-[5cqw] w-[5cqw]">
      <path d="M1 6.2 L6 1.6 L11 6.2 M2.6 5 L2.6 10.6 L9.4 10.6 L9.4 5 M5 10.6 L5 7.6 L7 7.6 L7 10.6" fill="none" stroke="currentColor" strokeWidth="0.9" />
    </svg>
  );
}

function Arrow({ dir, dim, onClick }: { dir: "left" | "right"; dim: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={dir === "left" ? "Previous page" : "Next page"}
      disabled={dim}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="mb-[2cqw] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 hover:opacity-90 disabled:opacity-50 disabled:pointer-events-none"
    >
      <svg aria-hidden viewBox="0 0 6 10" className={cn("block h-[3.2cqw] w-[1.9cqw]", dim ? "text-casDim" : "text-casStrip")}>
        <path d={dir === "left" ? "M5.5 0.5 L0.5 5 L5.5 9.5 Z" : "M0.5 0.5 L5.5 5 L0.5 9.5 Z"} fill="currentColor" />
      </svg>
    </button>
  );
}

function Battery() {
  return (
    <svg aria-hidden viewBox="0 0 8 14" className="h-[4.2cqw] w-[2.4cqw]">
      <rect x="2.5" y="0.5" width="3" height="1.5" fill="currentColor" />
      <rect x="0.5" y="2" width="7" height="11.5" fill="none" stroke="currentColor" strokeWidth={0.8} />
      <rect x="1.6" y="3.1" width="4.8" height="9.3" className="fill-casBattery" />
    </svg>
  );
}
