"use client";

import { useI18n } from "./i18n-client";
import { SIDE_COLORS } from "./side-colors";

type Series = { label: string; weeks: { gw: number; value: number; live: boolean }[] };

/** Paired bars per gameweek for two sides, one tooltip per gameweek. Time always runs left→right. */
export function CompareChart({ a, b, title }: { a: Series; b: Series; title: string }) {
  const { t } = useI18n();
  const gws = [...new Set([...a.weeks, ...b.weeks].map((x) => x.gw))].sort((x, y) => x - y);
  if (!gws.length) return null;
  const val = (s: Series, gw: number) => s.weeks.find((x) => x.gw === gw);
  const max = Math.max(...[...a.weeks, ...b.weeks].map((x) => x.value), 1);
  const sides = [a, b];

  return (
    <figure className="card p-4">
      <figcaption className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold">{title}</span>
        <span className="flex flex-wrap gap-3 text-xs text-muted">
          {sides.map((s, i) => (
            <span key={i} className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: SIDE_COLORS[i] }} />
              <bdi className="text-text">{s.label}</bdi>
            </span>
          ))}
        </span>
      </figcaption>
      <div className="relative h-44" dir="ltr">
        <div className="flex h-full items-end gap-[3px]">
          {gws.map((gw) => {
            const va = val(a, gw), vb = val(b, gw);
            return (
              <div key={gw} className="group relative flex h-full flex-1 items-end justify-center gap-[2px]" tabIndex={0}
                aria-label={`${t("c.gw", { n: gw })}: ${a.label} ${va?.value ?? "–"}, ${b.label} ${vb?.value ?? "–"}`}>
                {[va, vb].map((v, i) => (
                  <div key={i} className={`w-full max-w-5 rounded-t-[4px] transition group-hover:brightness-125 group-focus:brightness-125 ${v?.live ? "opacity-60" : ""}`}
                    style={{ height: `${v ? Math.max((v.value / max) * 100, 2) : 0}%`, background: SIDE_COLORS[i] }} />
                ))}
                <div className="pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-md border border-line/50 bg-panel-solid px-2 py-1 text-xs shadow-lg group-hover:block group-focus:block">
                  <div className="font-semibold">{t("c.gw", { n: gw })}{va?.live || vb?.live ? ` ${t("team.liveSuffix")}` : ""}</div>
                  {sides.map((s, i) => {
                    const v = i === 0 ? va : vb;
                    return (
                      <div key={i} className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-sm" style={{ background: SIDE_COLORS[i] }} />
                        <bdi>{s.label}</bdi> <b className="ms-auto tabular-nums">{v?.value ?? "–"}</b>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="mt-1 flex gap-[3px] border-t border-white/10 pt-1" dir="ltr">
        {gws.map((gw, i) => (
          <span key={gw} className="flex-1 text-center text-[10px] text-muted tabular-nums">
            {gws.length <= 12 || i % 5 === 0 || i === gws.length - 1 ? gw : ""}
          </span>
        ))}
      </div>
    </figure>
  );
}
