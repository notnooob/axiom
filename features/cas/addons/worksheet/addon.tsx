// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Worksheet Export: the open document as a handout. Pick the pages and
 * whether the answers show (a worksheet leaves blank lines instead), then
 * print it (or save it as a PDF from the print dialog), or download it as
 * Markdown, LaTeX or a Jupyter notebook. Nothing leaves the browser.
 */
import { useEffect, useState } from "react";
import { FileDown, Printer } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { Card } from "@/components/motion/card";
import { Checkbox } from "@/components/motion/checkbox";
import { DownloadButton } from "@/components/motion/download-button";
import { Input } from "@/components/motion/input";
import { Switch } from "@/components/motion/switch";
import { pageLabel } from "../../state/document";
import { cue } from "../../sound";
import { toast } from "../../toast";
import type { AddonProps } from "../api";
import { fileName, printHtml, saveFile } from "../kit/files";
import { AddonPanel, PanelHint } from "../kit/panel";
import { APP_NAMES, printable, sections, toHtml, toLatex, toMarkdown, toNotebook, type Options } from "./build";

const FORMATS = {
  md: [toMarkdown, "text/markdown"],
  tex: [toLatex, "application/x-tex"],
  ipynb: [toNotebook, "application/x-ipynb+json"],
} as const;

export default function WorksheetExport({ surface, setSurface, host }: AddonProps) {
  const snap = host!().snapshot();
  const doc = snap.doc;
  const onDoc = snap.view === "doc";
  const [title, setTitle] = useState(doc.title);
  const [answers, setAnswers] = useState(false);
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  // A different document: its own title, and every page chosen again.
  useEffect(() => {
    setTitle(snap.scratch ? "Worksheet" : doc.title);
    setSkipped(new Set());
  }, [doc.title, snap.scratch]);
  const pages = doc.pages.map((p, i) => ({ i, p })).filter(({ p }) => printable(p));
  const options = (): Options => ({ title: title.trim() || "Worksheet", answers, pages: pages.map((x) => x.i).filter((i) => !skipped.has(i)) });
  const count = sections(doc, options()).length;
  const nothing = !onDoc || count === 0;
  const download = (ext: keyof typeof FORMATS) => async (report: (p: number) => void) => {
    const o = options();
    report(0.5);
    const [build, type] = FORMATS[ext];
    saveFile(fileName(o.title, ext), build(doc, o), type);
    report(1);
    cue("success", { emphasis: "subtle" });
  };

  return (
    <AddonPanel open={surface === "panel"} title="Worksheet Export" subtitle="Print, PDF, Markdown, LaTeX or Jupyter" addon="worksheet" onClose={() => setSurface("off")}>
      <div className="grid grid-cols-1 gap-4 p-3">
        {!onDoc && (
          <PanelHint id="worksheet.open-doc" icon={FileDown}>
            A handout is made from the open document's pages. Open one, and they'll be listed here.
          </PanelHint>
        )}
        <Input label="Title" value={title} onChange={setTitle} data-cuelume-type />
        <Card size="compact" variant="muted" className="gap-3 px-4">
          <Switch
            label="Include answers"
            checked={answers}
            onCheckedChange={(v) => {
              cue("toggle", { direction: v ? "forward" : "back" });
              setAnswers(v);
            }}
          />
          <p className="text-xs text-muted-foreground">
            {answers ? "An answer key: every result shows." : "A worksheet: results become blank lines, and worked-out columns are left empty."}
          </p>
        </Card>
        <section className="grid gap-2" aria-labelledby="ws-pages">
          <h3 id="ws-pages" className="text-sm font-medium">
            Pages
          </h3>
          {pages.length ? (
            pages.map(({ i, p }) => (
              <Checkbox
                key={p.id}
                label={`${pageLabel(doc, i)} ${APP_NAMES[p.kind]}`}
                checked={!skipped.has(i)}
                onCheckedChange={(v) => {
                  cue("toggle", { direction: v ? "forward" : "back", emphasis: "subtle" });
                  setSkipped((s) => {
                    const n = new Set(s);
                    if (v) n.delete(i);
                    else n.add(i);
                    return n;
                  });
                }}
              />
            ))
          ) : (
            <p className="text-sm text-muted-foreground">This document has no pages a handout can show.</p>
          )}
        </section>
        <div className="grid gap-2 border-t border-white/[0.06] pt-4">
          <Button
            variant="primary"
            size="md"
            className="rounded-full"
            disabled={nothing}
            onClick={() => {
              cue("open");
              printHtml(options().title, toHtml(doc, options()));
              toast("Pick “Save as PDF” as the printer for a PDF.", { duration: 3000 });
            }}
          >
            <Printer size={16} aria-hidden /> Print or save as PDF
          </Button>
          <div className="flex flex-wrap gap-2">
            <DownloadButton width={170} disabled={nothing} onDownload={download("md")} labels={{ download: "Markdown", downloading: "Saving", downloaded: "Saved" }} />
            <DownloadButton width={170} disabled={nothing} onDownload={download("tex")} labels={{ download: "LaTeX", downloading: "Saving", downloaded: "Saved" }} />
            <DownloadButton width={170} disabled={nothing} onDownload={download("ipynb")} labels={{ download: "Jupyter", downloading: "Saving", downloaded: "Saved" }} />
          </div>
          <p className="text-xs text-muted-foreground">{onDoc ? `${count} ${count === 1 ? "section" : "sections"} from “${doc.title}”.` : ""}</p>
        </div>
      </div>
    </AddonPanel>
  );
}
