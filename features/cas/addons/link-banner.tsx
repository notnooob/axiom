// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The strip across the top when a link opens in an add-on that isn't installed
 * (a Lessons `#L=` link, a quiz's `#Q=`): the store opens that add-on's page
 * by itself, and this stays behind until it's installed or put away. The link
 * stays in the address bar, so the add-on takes it the moment it arrives,
 * which is what makes installing start the lesson or quiz straight away.
 */
import { Alert, AlertAction, AlertClose, AlertContent, AlertDescription, AlertTitle } from "@/components/motion/alert";
import { Button } from "@/components/motion/button/base";
import { cue } from "../sound";
import { AddonIcon } from "./addon-icon";
import type { AddonEntry } from "./registry";

export function AddonLinkBanner({ a, open, onOpen, onDismiss }: { a: AddonEntry; open: boolean; onOpen: () => void; onDismiss: () => void }) {
  return (
    // Above the calculator, under the store's own overlay, so the store's page is
    // what's read first and this is what's left if it's closed again.
    <div className="pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center px-3 pt-3">
      <Alert
        open={open}
        onOpenChange={(o) => !o && onDismiss()}
        variant="info"
        className="pointer-events-auto w-full max-w-lg border border-white/10 bg-[#1d1d1d]/95 p-3 text-neutral-200 shadow-[0_16px_40px_-16px_rgba(0,0,0,0.8)] backdrop-blur-md"
      >
        <AddonIcon id={a.id} size={40} />
        <AlertContent>
          <AlertTitle>This link opens in {a.name}</AlertTitle>
          <AlertDescription className="text-neutral-400">It's an add-on. Install it and the link starts by itself.</AlertDescription>
          <AlertAction>
            <Button size="sm" variant="secondary" className="rounded-full" onClick={onOpen}>
              Show it in Add-ons
            </Button>
          </AlertAction>
        </AlertContent>
        <AlertClose
          className="text-neutral-400 hover:bg-white/10 hover:text-neutral-100"
          onClick={() => {
            cue("close");
          }}
        />
      </Alert>
    </div>
  );
}
