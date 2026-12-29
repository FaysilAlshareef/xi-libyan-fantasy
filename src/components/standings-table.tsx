import type { Zone } from "@/db/schema";
import type { TableRow } from "@/lib/standings";
import type { T } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { expulsions, groupTableWithMovement, type World } from "@/lib/world";
import { Crest, LiveBadge, Pad2, TeamLink } from "./ui";

const zoneColor: Record<Zone["color"], string> = {
  green: "var(--green)",
  blue: "var(--neon)",
  amber: "var(--amber)",
  red: "var(--danger)",
};

// rank | team | movement | points | played | GF | last 5
const COLS = "grid-cols-[2.6rem_minmax(0,1fr)_2.4rem_2.6rem_2.2rem_3.6rem] sm:grid-cols-[3rem_minmax(0,1fr)_2.8rem_3rem_2.6rem_4rem_5.6rem]";

/**
 * Group table in the league's blue "standings" style: big position with a zone bar, crest + code,
 * movement since the previous round, points, played, total fantasy points and the last five results.
 * Groups of 10+ teams split into two halves side by side on wide screens.
 */
export async function StandingsTable({ w, groupId, zones, title, upToGameweek }: { w: World; groupId: number; zones: Zone[]; title?: string; upToGameweek?: number }) {
  const { t, locale } = await getI18n();
  const { rows, moves } = groupTableWithMovement(w, groupId, upToGameweek);
  const zoneFor = (pos: number) => zones.find((z) => pos >= z.from && pos <= z.to);
  const anyLive = rows.some((r) => r.live);
  const split = rows.length >= 10;
  const cut = Math.ceil(rows.length / 2);
  const halves = split ? [rows.slice(0, cut), rows.slice(cut)] : [rows];

  return (
    <section className="panel p-3 sm:p-4">
      {(title || anyLive) && (
        <div className="mb-3 flex flex-wrap items-center justify-center gap-3">
          {title && <span className="tag text-base sm:text-lg">{title}</span>}
          {anyLive && <LiveBadge label={t("c.liveTable")} />}
        </div>
      )}
      <div className={`grid gap-x-4 gap-y-1.5 ${split ? "xl:grid-cols-2" : ""}`}>
        {halves.map((half, hi) => (
          <div key={hi} className="flex min-w-0 flex-col gap-1.5">
            <div className={`grid ${COLS} items-center gap-1 px-1 pb-1 text-[11px] font-bold uppercase tracking-wider text-neon/80 ${hi > 0 ? "hidden xl:grid" : ""}`}>
              <span className="text-center">{t("t.pos")}</span>
              <span className="ps-1">{t("t.team")}</span>
              <span className="text-center">±</span>
              <span className="text-center">{t("t.pts")}</span>
              <span className="text-center">{t("t.p")}</span>
              <span className="text-center">{t("t.gf")}</span>
              <span className="hidden text-center sm:block">{t("t.form")}</span>
            </div>
            {half.map((r, i) => {
              const pos = (hi === 0 ? 0 : cut) + i + 1;
              return <Row key={r.teamId} w={w} r={r} pos={pos} move={moves.get(r.teamId) ?? 0} zone={zoneFor(pos)} t={t} />;
            })}
          </div>
        ))}
      </div>
      {zones.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          {zones.map((z, i) => (
            <span key={i} className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: zoneColor[z.color] }} />
              {locale === "ar" && z.labelAr ? z.labelAr : z.label} ({z.from === z.to ? z.from : `${z.from}–${z.to}`})
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

function Row({ w, r, pos, move, zone, t }: { w: World; r: TableRow; pos: number; move: number; zone?: Zone; t: T }) {
  const team = w.teamById.get(r.teamId);
  const color = zone ? zoneColor[zone.color] : "var(--neon)";
  return (
    <div className={`row-cell grid ${COLS} items-center gap-1 rounded-lg py-1.5 font-display`}>
      {/* zone bar is a border, not an overlay, so nothing stacks on top of the row */}
      <span className="border-s-4 text-center text-2xl font-bold leading-none tabular-nums sm:text-3xl" style={{ borderColor: zone ? color : "transparent", color }}>
        {Pad2(pos)}
      </span>
      <span className="flex min-w-0 items-center gap-2 ps-1">
        <Crest team={team} size={28} />
        <TeamLink team={team} className="truncate text-xl font-bold sm:text-2xl" />
        {expulsions(w.violations).has(r.teamId) && <span className="rounded bg-danger/20 px-1.5 text-[10px] text-danger">{t("c.removed")}</span>}
      </span>
      <span className="text-center text-xs font-bold tabular-nums">
        {move > 0 ? <span className="text-green">▲{move}</span> : move < 0 ? <span className="text-danger">▼{-move}</span> : <span className="text-muted">●</span>}
      </span>
      <span className="text-center text-xl font-bold tabular-nums sm:text-2xl">
        {r.points}
        {r.penalty > 0 && <sup className="ms-0.5 text-[10px] text-danger" title={t("t.deduction", { n: r.penalty })}>−{r.penalty}</sup>}
      </span>
      <span className="text-center text-base tabular-nums text-muted">{r.played}</span>
      <span className="text-center text-base tabular-nums">{r.gf}</span>
      <span className="hidden justify-center gap-1 sm:flex">
        {r.form.map((x, k) => (
          <span key={k} title={t(`form.${x}`)} className={`h-2.5 w-2.5 rounded-full ${x === "W" ? "bg-green" : x === "L" ? "bg-danger" : "bg-amber"}`} />
        ))}
      </span>
    </div>
  );
}
