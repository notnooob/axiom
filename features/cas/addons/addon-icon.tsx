// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * An add-on's icon (marks.ts) as React draws it: in the store, the page's
 * add-on buttons, a panel's header, a link's banner and What's new. One
 * picture everywhere, so a student knows an add-on by it.
 */
import { useId } from "react";
import { markInner } from "./marks";

export function AddonIcon({ id, size, className }: { id: string; size: number; className?: string }) {
  // useId's colons aren't allowed in a url(#…) reference.
  const uid = `ai${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 32 32"
      className={className}
      style={{ flexShrink: 0, display: "block" }}
      // Our own markup from marks.ts, never anything a student or a pack wrote.
      dangerouslySetInnerHTML={{ __html: markInner(id, uid, size) }}
    />
  );
}
