// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A look inside a document on the handheld before opening it: its problems
 * and pages, how many entries and variables, and the first few entries in the
 * calculator's own words. Read with the same decoder that opens it, so what's
 * here is what opening it gives.
 */
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { FileText } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { CenterMorphModal, CenterMorphModalContent } from "@/components/motion/center-morph-modal";
import { decodeTns } from "../../tns/decode";
import { importTns } from "../../tns/import";
import { pageLabel } from "../../state/document";
import { baseName, onOneLine } from "./logic";
import type { Entry } from "../../link/navnet";
import type { HandheldLink } from "../api";

const APP: Record<string, string> = {
  calculator: "Calculator",
  graphs: "Graphs",
  lists: "Lists & Spreadsheet",
  datastats: "Data & Statistics",
  notes: "Notes",
  geometry: "Geometry",
  python: "Python",
  pyshell: "Python Shell",
  program: "Program Editor",
  unsupported: "an app Axiom can't show",
};

type Inside = { title: string; problems: number; pages: { name: string; app: string }[]; entries: number; vars: number; first: string[] };

/** What a .tns holds, without opening it as a document. A .tns keeps no title: its file name is its title. */
export function readInside(bytes: Uint8Array, name: string): Inside {
  const { doc } = importTns(decodeTns(bytes), name.replace(/\.tns$/i, ""));
  const calc = doc.pages.filter((p) => p.kind === "calculator");
  const entries = calc.reduce((n, p) => n + (p.kind === "calculator" ? p.history.length : 0), 0);
  const vars = Object.values(doc.pendingSym ?? {}).reduce((n, list) => n + list.length, 0);
  const first = calc
    .flatMap((p) => (p.kind === "calculator" ? p.history : []))
    .slice(0, 4)
    .map((h) => onOneLine(h.input));
  return {
    title: doc.title,
    problems: new Set(doc.pages.map((p) => p.problem ?? 1)).size,
    pages: doc.pages.map((p, i) => ({ name: pageLabel(doc, i), app: APP[p.kind] ?? p.kind })),
    entries,
    vars,
    first,
  };
}

export function Preview({
  entry,
  path,
  link,
  onClose,
  onOpen,
}: {
  entry: Entry | null;
  path: string | null;
  link: HandheldLink;
  onClose: () => void;
  onOpen: (path: string, bytes: Uint8Array, date?: number) => void;
}) {
  const [inside, setInside] = useState<Inside | null>(null);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!entry || !path) return;
    let live = true;
    setInside(null);
    setBytes(null);
    setError(null);
    link
      .read(path)
      .then((b) => {
        if (!live) return;
        setBytes(b);
        setInside(readInside(b, entry.name));
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [entry, path, link]);

  return (
    <CenterMorphModal open={Boolean(entry)} onOpenChange={(o) => !o && onClose()}>
      <CenterMorphModalContent ariaLabel="Look inside" showCloseButton className="dark max-w-sm font-sans text-foreground">
        {/* In a short window what's inside scrolls, between the title and the buttons. */}
        <div className="flex max-h-[85vh] flex-col gap-3 p-5">
          <div className="shrink-0">
            <h2 className="truncate text-base font-semibold">{inside?.title || (entry ? baseName(entry.name) : "")}</h2>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">{entry ? baseName(entry.name) : ""}</p>
          </div>

          <div className="min-h-0 overflow-y-auto">
            <AnimatePresence mode="wait" initial={false}>
              {error ? (
                <motion.p key="err" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-sm text-destructive">
                  {error}
                </motion.p>
              ) : !inside ? (
                <motion.p key="wait" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="py-6 text-sm text-muted-foreground">
                  Reading it…
                </motion.p>
              ) : (
                <motion.div key="in" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.22 } }} className="grid gap-2.5">
                  <div className="flex flex-wrap gap-1.5 text-[12px]">
                    <span className="rounded-full bg-white/[0.06] px-2 py-0.5">
                      {inside.pages.length} page{inside.pages.length === 1 ? "" : "s"}
                    </span>
                    <span className="rounded-full bg-white/[0.06] px-2 py-0.5">
                      {inside.problems} problem{inside.problems === 1 ? "" : "s"}
                    </span>
                    {inside.entries > 0 && (
                      <span className="rounded-full bg-white/[0.06] px-2 py-0.5">
                        {inside.entries} entr{inside.entries === 1 ? "y" : "ies"}
                      </span>
                    )}
                    {inside.vars > 0 && (
                      <span className="rounded-full bg-white/[0.06] px-2 py-0.5">
                        {inside.vars} variable{inside.vars === 1 ? "" : "s"}
                      </span>
                    )}
                  </div>
                  <ul className="max-h-52 overflow-y-auto rounded-xl border border-white/[0.07] text-sm">
                    {inside.pages.map((p, i) => (
                      <li key={i} className="flex items-center gap-2 border-b border-white/[0.05] px-2.5 py-1.5 last:border-0">
                        <FileText size={13} className="shrink-0 text-muted-foreground" aria-hidden />
                        <span className="w-8 shrink-0 tabular-nums text-muted-foreground">{p.name}</span>
                        <span className="truncate">{p.app}</span>
                      </li>
                    ))}
                  </ul>
                  {inside.first.length > 0 && (
                    <div className="rounded-xl bg-black/25 p-2 font-mono text-[12px] leading-relaxed text-muted-foreground">
                      {inside.first.map((t, i) => (
                        <p key={i} className="truncate">
                          {t}
                        </p>
                      ))}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="flex shrink-0 justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={onClose}>
              Close
            </Button>
            <Button size="sm" disabled={!bytes || Boolean(error)} onClick={() => path && bytes && onOpen(path, bytes, entry?.date)}>
              Open it
            </Button>
          </div>
        </div>
      </CenterMorphModalContent>
    </CenterMorphModal>
  );
}
