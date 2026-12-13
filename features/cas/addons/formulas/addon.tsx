// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Formula Sheets: reference cards beside the calculator, by topic or by
 * search. Each draws as the calculator draws maths; Insert types it into the
 * entry line, and Copy puts its linear text on the clipboard.
 */
import { useMemo, useState } from "react";
import { BookOpenText, CornerDownLeft, Search } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { Card } from "@/components/motion/card";
import { CopyButton } from "@/components/motion/copy-button";
import { Input } from "@/components/motion/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { cue } from "../../sound";
import { toast } from "../../toast";
import type { AddonProps } from "../api";
import { AddonPanel, PanelHint } from "../kit/panel";
import { LinearMath } from "../kit/math";
import { SHEETS, search, type Formula } from "./sheets";


function FormulaCard({ f, onInsert, sheet, insert = true }: { f: Formula; onInsert: (f: Formula) => void; sheet?: string; insert?: boolean }) {
  return (
    <Card size="compact" variant="muted" className="gap-2 px-4">
      <div className="flex items-start gap-2">
        <div className="mr-auto min-w-0">
          <h3 className="text-sm font-medium">{f.name}</h3>
          {sheet && <p className="text-xs text-muted-foreground">{sheet}</p>}
        </div>
        <CopyButton value={f.math} onCopy={() => cue("success", { emphasis: "subtle" })} labels={{ copy: `Copy ${f.name}`, copied: "Copied" }} />
        {!f.plain && (
          <Button
            size="sm"
            variant="ghost"
            className="h-8 rounded-full px-2.5 text-xs"
            onClick={() => onInsert(f)}
            disabled={!insert}
            title={insert ? undefined : "Open a document to insert it"}
            aria-label={`Insert ${f.name} into the entry line`}
          >
            <CornerDownLeft size={14} aria-hidden /> Insert
          </Button>
        )}
      </div>
      <div className="overflow-x-auto py-1 text-[1.05rem] text-foreground">
        {f.plain ? <span className="font-casmath">{f.math}</span> : <LinearMath text={f.math} keepCase />}
      </div>
      {f.note && <p className="text-xs leading-relaxed text-muted-foreground">{f.note}</p>}
    </Card>
  );
}

export default function FormulaSheets({ surface, setSurface, host }: AddonProps) {
  const [sheet, setSheet] = useState(SHEETS[0]!.id);
  const [query, setQuery] = useState("");
  const q = query.trim();
  // A search spans every sheet, so each card says which one it came from.
  const list: { f: Formula; sheet?: string }[] = useMemo(
    () => (q ? search(q).map((f) => ({ f, sheet: f.sheet })) : (SHEETS.find((s) => s.id === sheet)?.formulas ?? []).map((f) => ({ f }))),
    [q, sheet],
  );
  // Insert types into the entry line, so it needs a document open.
  const onDoc = host!().snapshot().view === "doc";
  const insert = (f: Formula) => {
    const h = host!();
    if (h.snapshot().view !== "doc") {
      cue("error");
      toast("Open a document first, then Insert puts the formula on its entry line.");
      return;
    }
    cue("tap");
    h.key({ k: "paste", text: f.math });
    toast.success(`${f.name} is on the entry line.`, { duration: 2200 });
  };
  return (
    <AddonPanel open={surface === "panel"} title="Formula Sheets" subtitle="Reference cards, ready to insert" addon="formulas" onClose={() => setSurface("off")}>
      <div className="grid grid-cols-1 gap-3 p-3">
        <Input
          type="search"
          aria-label="Search formulas"
          placeholder="Search every sheet"
          value={query}
          onChange={setQuery}
          data-cuelume-type
          leftIcon={<Search size={15} aria-hidden />}
        />
        {!onDoc && (
          <PanelHint id="formulas.open-doc" icon={BookOpenText}>
            Open a document to insert a formula on its entry line. Copy works anywhere.
          </PanelHint>
        )}
        {!q && (
          <Tabs
            value={sheet}
            onValueChange={(v) => {
              cue("select");
              setSheet(v);
            }}
            variant="pill"
          >
            <TabsList>
              {SHEETS.map((s) => (
                <TabsTrigger key={s.id} value={s.id}>
                  {s.name}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        )}
        {list.length ? (
          <div className="grid gap-2 @xl:grid-cols-2">
            {list.map(({ f, sheet: from }) => (
              <FormulaCard key={`${from ?? sheet}:${f.name}`} f={f} onInsert={insert} insert={onDoc} {...(from ? { sheet: from } : {})} />
            ))}
          </div>
        ) : (
          <div className="grid justify-items-center gap-1.5 px-6 py-12 text-center">
            <span aria-hidden className="mb-1 grid size-11 place-items-center rounded-2xl bg-white/[0.05] text-muted-foreground">
              <Search size={20} />
            </span>
            <p className="text-sm font-medium">No formula matches “{q}”</p>
            <p className="max-w-[26ch] text-xs leading-relaxed text-muted-foreground">Try a shorter word, like “sine” or “area”, or browse the sheets by name.</p>
          </div>
        )}
      </div>
    </AddonPanel>
  );
}
