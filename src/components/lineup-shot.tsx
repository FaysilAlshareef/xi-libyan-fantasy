"use client";

import { useRef, useState } from "react";
import { useI18n } from "./i18n-client";

/** Wraps a line-up and saves exactly what's inside as a PNG (shared to apps on phones that allow it). */
export function LineupShot({ fileName, children }: { fileName: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!ref.current || busy) return;
    setBusy(true);
    try {
      const { toPng } = await import("html-to-image");
      const bg = getComputedStyle(document.body).backgroundColor;
      const root = ref.current;
      // Images from FPL's servers are swapped for our copies while the picture is taken (their
      // servers don't let other sites read images), and parts meant only for the picture are shown.
      const swapped = [...root.querySelectorAll<HTMLImageElement>("img[data-shot]")].map((img) => ({ img, src: img.src }));
      await Promise.all(swapped.map(({ img }) => new Promise<void>((done) => {
        img.addEventListener("load", () => done(), { once: true });
        img.addEventListener("error", () => done(), { once: true });
        img.src = img.dataset.shot!;
      })));
      root.classList.add("shot-capture");
      const url = await toPng(root, { pixelRatio: 2, backgroundColor: bg, includeQueryParams: true })
        .finally(() => {
          root.classList.remove("shot-capture");
          for (const { img, src } of swapped) img.src = src;
        });
      const file = new File([await (await fetch(url)).blob()], fileName, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] }).catch(() => {});
      } else {
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName;
        a.click();
      }
    } catch {
      alert(t("lu.saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div ref={ref}>{children}</div>
      <button type="button" onClick={save} disabled={busy}
        className="inline-flex items-center gap-1.5 self-center rounded-full border border-line/50 px-3 py-1 text-sm text-muted transition hover:border-neon hover:text-neon disabled:opacity-50">
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.4"><path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19h14" /></svg>
        {busy ? t("lu.saving") : t("lu.save")}
      </button>
    </div>
  );
}
