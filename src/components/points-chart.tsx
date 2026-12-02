"use client";

import { useI18n } from "./i18n-client";

/** Single-series bar chart: team net points per gameweek, with per-bar hover tooltip. Time always runs left→right. */
export function PointsChart({ data, title }: { data: { gw: number; value: number; live?: boolean }[]; title?: string }) {
  const { t } = useI18n();
  if (data.length === 0) return null;
  const max = Math.max(...data.map((d) => d.value), 1);
  const avg = data.reduce((s, d) => s + d.value, 0) / data.length;
  const best = data.reduce((a, b) => (b.value > a.value ? b : a));

  return (
    <figure className="card p-4">
      <figcaption className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-semibold">{title ?? t("team.chartTitle")}</span>
        <span className="text-xs text-muted">
          {t("team.avg")} <b className="text-text tabular-nums">{Math.round(avg)}</b> · {t("team.best")} <b className="text-text tabular-nums">{best.value}</b> ({t("c.gw", { n: best.gw })})
        </span>
      </figcaption>
      <div className="relative h-40" dir="ltr">
        {/* average reference line */}
        <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-white/20" style={{ bottom: `${(avg / max) * 100}%` }}>
          <span className="absolute -top-4 right-0 text-[10px] text-muted">{t("team.avg")}</span>
        </div>
        <div className="flex h-full items-end gap-[2px]">
          {data.map((d) => (
            <div key={d.gw} className="group relative flex h-full flex-1 items-end justify-center" tabIndex={0} aria-label={`${t("c.gw", { n: d.gw })}: ${d.value}`}>
              <div
                className={`w-full max-w-7 rounded-t-[4px] transition ${d.live ? "bg-neon/40 outline outline-1 outline-dashed outline-neon" : "bg-neon/80"} group-hover:bg-neon group-focus:bg-neon`}
                style={{ height: `${Math.max((d.value / max) * 100, 2)}%` }}
              />
              <div className="pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-md border border-line/50 bg-panel-solid px-2 py-1 text-xs shadow-lg group-hover:block group-focus:block">
                {t("c.gw", { n: d.gw })} · <b className="tabular-nums">{d.value}</b>{d.live ? ` ${t("team.liveSuffix")}` : ""}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-1 flex gap-[2px] border-t border-white/10 pt-1" dir="ltr">
        {data.map((d, i) => (
          <span key={d.gw} className="flex-1 text-center text-[10px] text-muted tabular-nums">
            {data.length <= 12 || i % 5 === 0 || i === data.length - 1 ? d.gw : ""}
          </span>
        ))}
      </div>
    </figure>
  );
}
