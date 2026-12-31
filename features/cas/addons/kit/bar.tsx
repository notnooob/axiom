// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * An add-on's bar (the "bar" permission): a small floating strip over the page
 * rather than on the calculator's screen, for controls that should stay in
 * view without a panel: Lessons' player and a quiz. It sits at the bottom by
 * default; a quiz's can be dragged anywhere by its grip, so it never has to
 * cover the calculator's entry line. AddonGlow is the light round the window's
 * edge while an add-on is working the calculator, so the student can see it
 * isn't them.
 */
import { useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useDragControls, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export function AddonBar({
  open,
  label,
  className,
  position = "bottom",
  draggable = false,
  children,
}: {
  open: boolean;
  label: string;
  className?: string;
  position?: "top" | "bottom";
  /** A grip along the top lets it be moved anywhere in the window (a quiz). */
  draggable?: boolean;
  children: ReactNode;
}) {
  const top = position === "top";
  const bounds = useRef<HTMLDivElement>(null);
  const drag = useDragControls();
  return createPortal(
    <>
      <div ref={bounds} aria-hidden className="pointer-events-none fixed inset-3" />
      <div className={cn("pointer-events-none fixed inset-0 z-50 flex justify-center p-3", top ? "items-start" : "items-end")}>
        <AnimatePresence>
          {open && (
            <motion.section
              role="region"
              aria-label={label}
              drag={draggable}
              dragControls={drag}
              dragListener={false}
              dragMomentum={false}
              dragElastic={0}
              dragConstraints={bounds}
              initial={{ opacity: 0, y: top ? -16 : 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1, transition: { type: "spring", duration: 0.4, bounce: 0.2 } }}
              exit={{ opacity: 0, y: top ? -12 : 12, scale: 0.98, transition: { duration: 0.15 } }}
              className={cn(
                "dark pointer-events-auto relative max-h-[calc(100dvh-24px)] w-[min(560px,calc(100vw-24px))] overflow-y-auto rounded-2xl border border-white/[0.08] bg-[#141414]/95 font-sans text-foreground shadow-2xl shadow-black/40 backdrop-blur-xl",
                className,
              )}
            >
              {draggable && (
                <button
                  type="button"
                  aria-label="Move the quiz"
                  title="Drag to move it"
                  onPointerDown={(e) => {
                    if (e.button === 0) drag.start(e);
                  }}
                  style={{ touchAction: "none" }}
                  className="group flex h-5 w-full cursor-grab items-center justify-center rounded-t-2xl transition-colors active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50 disabled:opacity-50 disabled:pointer-events-none"
                >
                  <span aria-hidden className="h-[3px] w-9 rounded-full bg-neutral-500 transition-colors group-hover:bg-neutral-400 motion-reduce:transition-none" />
                </button>
              )}
              {children}
            </motion.section>
          )}
        </AnimatePresence>
      </div>
    </>,
    document.body,
  );
}

/** A soft, breathing light round the window's edge while on (still when the student asks for less motion). */
export function AddonGlow({ on, colour = "168 85 247" }: { on: boolean; colour?: string }) {
  const still = useReducedMotion();
  return createPortal(
    <AnimatePresence>
      {on && (
        <motion.div
          aria-hidden
          className="pointer-events-none fixed inset-0 z-40"
          style={{ boxShadow: `inset 0 0 0 2px rgb(${colour} / 0.55), inset 0 0 48px rgb(${colour} / 0.35)` }}
          initial={{ opacity: 0 }}
          animate={still ? { opacity: 0.8 } : { opacity: [0.45, 1, 0.45], transition: { duration: 2.2, repeat: Infinity, ease: "easeInOut" } }}
          exit={{ opacity: 0, transition: { duration: 0.3 } }}
        />
      )}
    </AnimatePresence>,
    document.body,
  );
}
