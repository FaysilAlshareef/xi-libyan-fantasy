"use client";

import { useEffect, useState } from "react";
import { useI18n } from "./i18n-client";

const DAY = 24 * 60 * 60_000;

/** Countdown across the top of every page in the last 24 hours before a deadline; can be hidden per deadline. */
export function DeadlineBar({ gw, at }: { gw: number; at: string }) {
  const { t } = useI18n();
  const deadline = new Date(at).getTime();
  const key = `deadline-hidden:${gw}`;
  const [now, setNow] = useState<number | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    // Read the clock and the "hidden" flag after hydration, so server and browser render the same first.
    const tick = () => {
      let off = false;
      try { off = localStorage.getItem(key) === "1"; } catch { /* private mode */ }
      setHidden(off);
      setNow(Date.now());
    };
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 30_000);
    return () => { clearTimeout(first); clearInterval(id); };
  }, [key]);

  if (now === null || hidden) return null;
  const left = deadline - now;
  if (left <= 0 || left > DAY) return null;
  const h = Math.floor(left / 3_600_000);
  const m = Math.floor((left % 3_600_000) / 60_000);
  const urgent = left < 2 * 3_600_000;
  return (
    <div className={`border-b px-4 py-2 text-sm ${urgent ? "border-danger/40 bg-danger/15 text-danger" : "border-gold/30 bg-gold/10 text-gold"}`}>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-3 gap-y-1">
        <span aria-hidden>⏰</span>
        <span className="font-semibold">{t("dl.left", { n: gw, time: h ? t("dl.hm", { h, m }) : t("dl.m", { m }) })}</span>
        <a href="/deadlines.ics" className="underline underline-offset-2 hover:no-underline">{t("dl.calendar")}</a>
        <button type="button" onClick={() => { setHidden(true); try { localStorage.setItem(key, "1"); } catch { /* ignore */ } }}
          className="rounded px-1.5 text-muted hover:text-text" aria-label={t("dl.hide")} title={t("dl.hide")}>✕</button>
      </div>
    </div>
  );
}
