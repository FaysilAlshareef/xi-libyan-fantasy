"use client";

import type { Team } from "@/db/schema";
import { useI18n } from "./i18n-client";

export function WinnerPill({ team }: { team?: Pick<Team, "short"> | null }) {
  const { t } = useI18n();
  return (
    <span className="winner-pill inline-flex items-center justify-between gap-3 rounded-lg px-3 py-1.5 font-display text-xl font-bold min-w-28">
      {team ? team.short : t("c.draw")}
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
        <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2" />
        {team && <path d="M7 12.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />}
      </svg>
    </span>
  );
}

/** Pulsing badge. `label` overrides the default "LIVE"; pass "" for the dot only. */
export function LiveBadge({ label }: { label?: string }) {
  const { t } = useI18n();
  const text = label ?? t("c.live");
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-danger/50 bg-danger/10 px-2 py-0.5 text-[11px] font-bold tracking-wider text-danger">
      <span className="live-dot" />{text && <> {text}</>}
    </span>
  );
}
