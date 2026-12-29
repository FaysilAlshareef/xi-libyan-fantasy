import Link from "next/link";
import { getI18n } from "@/lib/i18n-server";
import { matchResult } from "@/lib/standings";
import type { World } from "@/lib/world";
import { ranks } from "./managers";
import { Crest, LiveBadge, Pad2, TeamLink } from "./ui";

// rank | team | result vs opponent | points
const COLS = "grid-cols-[2.6rem_minmax(0,1fr)_minmax(0,auto)_3.4rem] sm:grid-cols-[3rem_minmax(0,1fr)_minmax(0,auto)_4.2rem]";

/** One round of a group ranked by the fantasy points each team scored that week, with its result. */
export async function WeekPointsTable({ w, groupId, roundId, title }: { w: World; groupId: number; roundId: number; title?: string }) {
  const { t } = await getI18n();
  const fx = w.fixtures.filter((f) => f.roundId === roundId && f.groupId === groupId && f.homeTeamId && f.awayTeamId);
  const rows = fx
    .flatMap((f) => [
      { teamId: f.homeTeamId!, oppId: f.awayTeamId!, score: f.homeScore, opp: f.awayScore, f },
      { teamId: f.awayTeamId!, oppId: f.homeTeamId!, score: f.awayScore, opp: f.homeScore, f },
    ])
    .filter((r) => !w.teamById.get(r.teamId)?.removed)
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  const places = ranks(rows.map((r) => r.score ?? -1));
  const live = fx.some((f) => f.status === "live");
  const split = rows.length >= 10;
  const cut = Math.ceil(rows.length / 2);
  const halves = split ? [rows.slice(0, cut), rows.slice(cut)] : [rows];

  return (
    <section className="panel p-3 sm:p-4">
      {(title || live) && (
        <div className="mb-3 flex flex-wrap items-center justify-center gap-3">
          {title && <span className="tag text-base sm:text-lg">{title}</span>}
          {live && <LiveBadge label={t("c.liveTable")} />}
        </div>
      )}
      <div className={`grid gap-x-4 gap-y-1.5 ${split ? "xl:grid-cols-2" : ""}`}>
        {halves.map((half, hi) => (
          <div key={hi} className="flex min-w-0 flex-col gap-1.5">
            <div className={`grid ${COLS} items-center gap-1 px-1 pb-1 text-[11px] font-bold uppercase tracking-wider text-neon/80 ${hi > 0 ? "hidden xl:grid" : ""}`}>
              <span className="text-center">{t("t.pos")}</span>
              <span className="ps-1">{t("t.team")}</span>
              <span className="text-center">{t("wk.result")}</span>
              <span className="text-center">{t("wk.gwPts")}</span>
            </div>
            {half.map((r, i) => {
              const idx = (hi === 0 ? 0 : cut) + i;
              const team = w.teamById.get(r.teamId);
              const opp = w.teamById.get(r.oppId);
              const has = r.score !== null && r.opp !== null;
              const res = matchResult(r.f, r.teamId);
              return (
                <div key={`${r.f.id}-${r.teamId}`} className={`row-cell grid ${COLS} items-center gap-1 rounded-lg py-1.5 font-display`}>
                  <span className={`text-center text-2xl font-bold leading-none tabular-nums sm:text-3xl ${places[idx] === 1 && has ? "text-gold" : "text-neon"}`}>{Pad2(places[idx])}</span>
                  <span className="flex min-w-0 items-center gap-2 ps-1">
                    <Crest team={team} size={28} />
                    <TeamLink team={team} className="truncate text-xl font-bold sm:text-2xl" />
                  </span>
                  <Link href={`/match/${r.f.id}`} className="flex items-center justify-center gap-1.5 px-1 text-sm hover:text-neon">
                    {res && (
                      <span title={t(`form.${res}`)} className={`grid h-5 w-5 place-items-center rounded text-[11px] font-bold text-bg ${res === "W" ? "bg-green" : res === "L" ? "bg-danger" : "bg-amber"}`}>
                        {t(`wk.res.${res}`)}
                      </span>
                    )}
                    <span className="text-muted">{t("c.vs")}</span>
                    <span className="font-bold">{opp?.short}</span>
                    {has && <bdi dir="ltr" className="hidden tabular-nums text-muted sm:inline">({r.opp})</bdi>}
                  </Link>
                  <span dir="ltr" className="text-center text-xl font-bold tabular-nums sm:text-2xl">{r.score ?? "–"}</span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}
