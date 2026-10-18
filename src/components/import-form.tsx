"use client";

import { useActionState } from "react";
import { runImport, type ImportState } from "@/app/admin/actions";
import { useI18n } from "./i18n-client";

const levelStyle = { ok: "text-green", warn: "text-amber", error: "text-danger" } as const;

export function ImportForm({ kind, placeholder }: { kind: "teams" | "fixtures"; placeholder: string }) {
  const { t } = useI18n();
  const [state, action, pending] = useActionState<ImportState, FormData>(runImport, { report: null, text: "", kind, nonce: 0 });
  const r = state.report;
  const errors = r?.lines.filter((l) => l.level === "error").length ?? 0;

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="kind" value={kind} />
      <textarea
        key={state.nonce}
        name="text"
        defaultValue={state.text}
        rows={8}
        dir="ltr"
        spellCheck={false}
        placeholder={placeholder}
        className="input font-mono text-xs leading-relaxed"
      />
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2 text-muted">
          {t("imp.orFile")}
          <input type="file" name="file" accept=".csv,.tsv,.txt,text/csv" className="text-xs file:me-2 file:rounded file:border-0 file:bg-neon/20 file:px-2 file:py-1 file:text-neon" />
        </label>
        {kind === "fixtures" && (
          <label className="flex items-center gap-2"><input type="checkbox" name="replace" className="accent-[#ff5470]" /> {t("imp.replace")}</label>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <button name="mode" value="preview" disabled={pending} className="btn btn-ghost">{pending ? t("a.working") : t("imp.preview")}</button>
        <button
          name="mode"
          value="apply"
          disabled={pending}
          className="btn"
          onClick={(e) => { if (!window.confirm(t("imp.confirmApply"))) e.preventDefault(); }}
        >
          {pending ? t("a.working") : t("imp.apply")}
        </button>
      </div>

      {r && (
        <div className={`rounded-lg border p-3 text-sm ${r.applied ? "border-green/50 bg-green/5" : errors ? "border-danger/50 bg-danger/5" : "border-line/40 bg-black/20"}`}>
          <div className="mb-2 font-semibold">
            {r.applied ? `✓ ${t("imp.done")}` : errors ? t("imp.fixErrors", { n: errors }) : t("imp.previewOk")}
            {r.summary && <span className="ms-2 font-normal text-muted">{r.summary}</span>}
          </div>
          <ul className="flex max-h-80 flex-col gap-0.5 overflow-y-auto scrollbar-thin text-xs">
            {r.lines.map((l, i) => <li key={i} className={levelStyle[l.level]}>{l.level === "error" ? "✕ " : l.level === "warn" ? "! " : "• "}{l.text}</li>)}
          </ul>
        </div>
      )}
    </form>
  );
}
