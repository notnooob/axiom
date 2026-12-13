// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Share, under the screen: one panel for the open document. The link comes
 * first, as it's what most students want; sending a file is second. Not on
 * the handheld, so it lives beside the screen rather than in the doc menu.
 * Nothing is uploaded anywhere: the link carries the document in its
 * #fragment (files/share.ts), and files are made in the browser. A backup of
 * everything isn't sharing, so it lives in My Documents' menu instead.
 * The link also shows as a QR code (drawn here by uqr, offline), for a
 * classmate's phone across the desk; a link too long for one doesn't offer it.
 */
import { useState, type ReactNode } from "react";
import { Download, FileDown, Link, Mail, QrCode, Share2 } from "lucide-react";
import { encode } from "uqr";
import { Button } from "@/components/motion/button/base";
import { CopyButton } from "@/components/motion/copy-button";
import { Input } from "@/components/motion/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/motion/popover";
import { useWebHaptics } from "@/src/hooks/use-web-haptics";
import { cue } from "../sound";
import type { Saved } from "../state/persist";
import { AXIOM_EXT, axiomFile, LONG_LINK, shareFragment } from "../files/share";
import { download } from "./capture";

/** Mail apps cut a mailto: link around here, so a longer one isn't offered by email. */
const MAIL_LIMIT = 1800;

/** The link as one SVG path of dark squares, or null when it's too long for a QR code (about 2,900 characters). */
export function qrPath(link: string): { size: number; d: string } | null {
  try {
    const { size, data } = encode(link, { ecc: "L", border: 2 });
    let d = "";
    data.forEach((row, y) => row.forEach((dark, x) => dark && (d += `M${x} ${y}h1v1h-1z`)));
    return { size, d };
  } catch {
    return null;
  }
}

export function ShareMenu({
  snapshot,
  onDownloadTns,
  say,
  haptics = true,
  className,
  picture,
  iconOnly,
  side = "top",
  align = "start",
}: {
  snapshot: () => Saved;
  onDownloadTns: () => void;
  /** The screen reader's live region. */
  say: (text: string) => void;
  haptics?: boolean;
  className?: string;
  /** A draft layout's Copy image and Download PNG, as the menu's first section (screen/layouts.tsx). */
  picture?: ReactNode;
  /** The trigger as its icon alone, for a phone's strip. */
  iconOnly?: boolean;
  side?: "top" | "bottom";
  align?: "start" | "end";
}) {
  const [open, setOpen] = useState(false);
  const [doc, setDoc] = useState<{ title: string; link: string; qr: { size: number; d: string } | null } | null>(null);
  const [showQr, setShowQr] = useState(false);
  const { trigger } = useWebHaptics();

  // Worked out as the panel opens, not on every render: deflating a big document takes a moment.
  const toggle = (on: boolean) => {
    setOpen(on);
    if (!on) return;
    const s = snapshot();
    const link = `${location.origin}${location.pathname}${shareFragment(s)}`;
    setDoc({ title: s.doc.title, link, qr: qrPath(link) });
    setShowQr(false);
  };
  const done = (said: string) => {
    if (haptics) trigger("success");
    cue("success");
    say(said);
  };
  const share = typeof navigator !== "undefined" && "share" in navigator;
  const long = doc && doc.link.length > LONG_LINK;
  const mailable = doc && doc.link.length <= MAIL_LIMIT;

  return (
    <Popover open={open} onOpenChange={toggle} side={side} align={align} sideOffset={8}>
      <PopoverTrigger>
        <Button variant={picture ? "ghost" : "secondary"} size={iconOnly ? "icon" : undefined} aria-label={iconOnly ? "Share" : undefined} className={className} data-cuelume-tap data-cuelume-emphasis="subtle">
          <Share2 aria-hidden="true" className="size-4" />
          {!iconOnly && "Share"}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="dark w-[min(22rem,calc(100vw-2rem))] p-4 font-sans text-foreground">
        {doc && (
          <div className="flex flex-col gap-4">
            {picture && (
              <div className="border-b border-border pb-3">
                <p className="m-0 mb-2 text-[12px] text-neutral-400">A picture of the screen</p>
                {picture}
              </div>
            )}
            <div>
              <h2 className="m-0 truncate text-[15px] font-medium">Share “{doc.title}”</h2>
              <p className="m-0 mt-1 text-[12px] leading-snug text-neutral-400">
                Anyone with the link opens their own copy. Nothing is uploaded: the document is inside the link.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <Input
                  readOnly
                  aria-label="Share link"
                  value={doc.link}
                  onFocus={(e) => e.currentTarget.select()}
                  leftIcon={<Link className="size-3.5" />}
                  className="min-w-0 flex-1"
                  classNames={{ input: "text-[12px] text-neutral-400" }}
                />
                <CopyButton
                  value={doc.link}
                  showLabel
                  labels={{ copy: "Copy", copied: "Copied" }}
                  onCopy={() => done("Link copied")}
                  className="shrink-0 gap-1.5 px-3"
                />
              </div>
              {long && (
                <p className="m-0 text-[12px] leading-snug text-amber-300/80">
                  This link is long ({Math.round(doc.link.length / 1000)} KB), so some apps may cut it short. If it won't open, send a file instead.
                </p>
              )}
              {(share || mailable || doc.qr) && (
                <div className="flex flex-wrap gap-2">
                  {share && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="gap-1.5 text-neutral-300"
                      onClick={() =>
                        void navigator.share({ title: doc.title, url: doc.link }).then(
                          () => setOpen(false),
                          // Closing the share sheet isn't a failure.
                          (err: Error) => err.name !== "AbortError" && say("Couldn't open the share sheet"),
                        )
                      }
                    >
                      <Share2 className="size-4" />
                      Send with…
                    </Button>
                  )}
                  {mailable && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="gap-1.5 text-neutral-300"
                      onClick={() => {
                        const a = document.createElement("a");
                        a.href = `mailto:?subject=${encodeURIComponent(doc.title)}&body=${encodeURIComponent(`${doc.title} in Axiom:\n${doc.link}`)}`;
                        a.click();
                      }}
                    >
                      <Mail className="size-4" />
                      Email
                    </Button>
                  )}
                  {doc.qr && (
                    <Button variant="ghost" size="sm" className="gap-1.5 text-neutral-300" aria-expanded={showQr} onClick={() => setShowQr((v) => !v)}>
                      <QrCode className="size-4" />
                      QR code
                    </Button>
                  )}
                </div>
              )}
              {showQr && doc.qr && (
                <figure className="m-0 flex flex-col items-center gap-2">
                  {/* Dark on white whatever the theme: phone cameras read it most reliably that way. */}
                  <svg
                    role="img"
                    aria-label={`QR code for the link to “${doc.title}”`}
                    viewBox={`0 0 ${doc.qr.size} ${doc.qr.size}`}
                    shapeRendering="crispEdges"
                    className="aspect-square w-full max-w-64 rounded-lg bg-white"
                  >
                    <path d={doc.qr.d} fill="#000" />
                  </svg>
                  <figcaption className="text-center text-[12px] leading-snug text-neutral-400">Point a phone's camera at it to open the document there.</figcaption>
                </figure>
              )}
            </div>

            <div className="border-t border-border pt-3">
              <p className="m-0 mb-2 text-[12px] text-neutral-400">Or send it as a file</p>
              <div className="grid grid-cols-2 gap-2">
                <FileTile
                  icon={<FileDown className="size-4" />}
                  title="Axiom file"
                  note="Keeps everything"
                  onClick={() => {
                    download(new Blob([axiomFile(snapshot())], { type: "application/json" }), `${doc.title}${AXIOM_EXT}`);
                    done("Axiom file downloaded");
                    setOpen(false);
                  }}
                />
                <FileTile
                  icon={<Download className="size-4" />}
                  title=".tns file"
                  note="For TI's software and the handheld"
                  onClick={() => {
                    onDownloadTns();
                    setOpen(false);
                  }}
                />
              </div>
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function FileTile({ icon, title, note, onClick }: { icon: ReactNode; title: string; note: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex cursor-pointer flex-col items-start gap-1 rounded-xl border border-border px-3 py-2.5 text-left transition-colors duration-150 hover:border-border-strong hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 active:opacity-80 disabled:opacity-50 disabled:pointer-events-none motion-reduce:transition-none"
    >
      <span className="flex items-center gap-1.5 text-[13px] text-neutral-200">
        {icon}
        {title}
      </span>
      <span className="text-[12px] leading-snug text-neutral-500">{note}</span>
    </button>
  );
}
