import Link from "next/link";
import { getI18n } from "@/lib/i18n-server";
import type { ManagerSort, ManagerTotal } from "@/lib/managers";
import { nameAlign, ranks } from "./managers";
import { Crest, TeamLink } from "./ui";

// rank | manager | total | avg | (sm+) GWs | best | hits
const COLS = "grid-cols-[2.2rem_minmax(0,1fr)_3.4rem_3rem] sm:grid-cols-[2.8rem_minmax(0,1fr)_2.8rem_4.2rem_3.6rem_4.6rem_3.4rem]";

/** Season table of managers' points in one competition. Column headers re-sort through `sortHref`. */
export async function ManagerTotalsTable({ rows, sort, sortHref }: { rows: ManagerTotal[]; sort: ManagerSort; sortHref: (s: ManagerSort) => string }) {
  const { t, locale } = await getI18n();
  const value = (r: ManagerTotal) => (sort === "avg" ? Math.round(r.avg * 10) : sort === "best" ? (r.best?.net ?? 0) : sort === "hits" ? r.hits : r.total);
  const places = ranks(rows.map(value));
  const head = (s: ManagerSort, label: string, cls = "") => (
    <Link href={sortHref(s)} scroll={false} aria-current={sort === s ? "true" : undefined}
      className={`text-center hover:text-text ${sort === s ? "text-text underline decoration-neon decoration-2 underline-offset-4" : ""} ${cls}`}>
      {label}
    </Link>
  );

  return (
    <section className="panel p-3 sm:p-4">
      <div className={`grid ${COLS} items-center gap-1 px-1 pb-2 text-[11px] font-bold uppercase tracking-wider text-neon/80`}>
        <span className="text-center">{t("t.pos")}</span>
        <span className="ps-1">{t("mt.manager")}</span>
        <span className="hidden text-center sm:block">{t("mt.gws")}</span>
        {head("total", t("mt.total"))}
        {head("avg", t("mt.avg"))}
        {head("best", t("mt.best"), "hidden sm:block")}
        {head("hits", t("mt.hits"), "hidden sm:block")}
      </div>
      <ol className="flex flex-col gap-1">
        {rows.map((r, i) => (
          <li key={`${r.team.id}:${r.member.fplEntryId}`} className={`row-cell grid ${COLS} items-center gap-1 rounded-lg py-1.5`}>
            <span className={`text-center font-display text-xl font-bold tabular-nums ${places[i] === 1 ? "text-gold" : places[i] <= 3 ? "text-neon" : "text-muted"}`}>{places[i]}</span>
            <div className="flex min-w-0 items-center gap-2 ps-1">
              <Crest team={r.team} size={24} />
              <div className="min-w-0">
                <Link href={`/players/${r.member.fplEntryId}`} dir="auto" className={`block truncate text-sm font-semibold hover:text-neon ${nameAlign(r.member.playerName, locale)}`}>{r.member.playerName}</Link>
                <div className="truncate text-[11px] text-muted"><TeamLink team={r.team} /> · <bdi>{r.member.entryName}</bdi></div>
              </div>
            </div>
            <span className="hidden text-center text-sm tabular-nums text-muted sm:block">{r.gws}</span>
            <span className="text-center font-display text-xl font-bold tabular-nums">{r.total}</span>
            <span className="text-center text-sm tabular-nums">{r.avg.toFixed(1)}</span>
            <span className="hidden text-center text-sm tabular-nums sm:block">
              {r.best ? <>{r.best.net} <span className="text-[10px] text-muted">{t("c.gw", { n: r.best.gw })}</span></> : "–"}
            </span>
            <bdi dir="ltr" className={`hidden text-center text-sm tabular-nums sm:block ${r.hits ? "text-danger" : "text-muted"}`}>{r.hits ? `−${r.hits}` : "0"}</bdi>
          </li>
        ))}
      </ol>
    </section>
  );
}
