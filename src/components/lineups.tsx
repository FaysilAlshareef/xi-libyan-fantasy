import Link from "next/link";
import type { Team } from "@/db/schema";
import type { T, TKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import type { DiffRow, LineupPlayer, ManagerLineup } from "@/lib/lineups";
import { Crest, NumSeq } from "./ui";

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

/** Players that separate the two sides (teams, or two managers with `labels`), one list per side, biggest impact first. */
export async function PlayerDiff({ home, away, rows, shared, labels }: { home: Team; away: Team; rows: DiffRow[]; shared: DiffRow[]; labels?: [string, string] }) {
  const { t } = await getI18n();
  const [homeLabel, awayLabel] = labels ?? [home.short, away.short];
  const sides = [
    { key: "home", team: home, label: homeLabel, list: rows.filter((r) => r.diff > 0), own: (r: DiffRow) => r.home, other: (r: DiffRow) => r.away },
    { key: "away", team: away, label: awayLabel, list: rows.filter((r) => r.diff < 0), own: (r: DiffRow) => r.away, other: (r: DiffRow) => r.home },
  ];
  const net = rows.reduce((s, r) => s + r.impact, 0);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-2">
        {sides.map(({ key, team, label, list, own, other }) => {
          const sum = list.reduce((s, r) => s + Math.abs(r.impact), 0);
          return (
            <div key={key} className="card overflow-hidden">
              <div className="flex items-center gap-3 border-b border-line/20 bg-white/[0.03] px-4 py-2.5">
                <Crest team={team} size={26} />
                <bdi className="min-w-0 truncate font-display text-lg font-bold">{t("lu.edge", { team: label })}</bdi>
                <bdi dir="ltr" className="ms-auto font-display text-2xl font-bold tabular-nums text-win">{signed(sum)}</bdi>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_3.2rem_2.6rem_3.2rem] gap-1 px-4 pt-2 text-[10px] font-bold uppercase tracking-wider text-neon/80">
                <span>{t("lu.player")}</span>
                <span className="text-center" title={t("lu.countHelp")}>{t("lu.count")}</span>
                <span className="text-center">{t("lu.pts")}</span>
                <span className="text-center">{t("lu.impact")}</span>
              </div>
              {list.length === 0 ? <p className="px-4 py-3 text-sm text-muted">{t("lu.noDiff")}</p> : (
                <ul className="divide-y divide-line/10 px-4 pb-2">
                  {list.map((r) => (
                    <li key={r.element} className="grid grid-cols-[minmax(0,1fr)_3.2rem_2.6rem_3.2rem] items-center gap-1 py-1.5">
                      <span className="min-w-0 truncate text-sm">
                        <bdi className="font-semibold">{r.name}</bdi> <span className="text-[11px] text-muted">{r.club} · {t(`pos.${r.type}` as TKey)}</span>
                      </span>
                      <span className="text-center text-sm"><NumSeq values={[own(r), <span key="o" className="text-muted">{other(r)}</span>]} /></span>
                      <span className="text-center text-sm tabular-nums text-muted">{r.points}</span>
                      <bdi dir="ltr" className={`text-center font-display text-lg font-bold tabular-nums ${r.impact ? "text-win" : "text-muted"}`}>{signed(Math.abs(r.impact))}</bdi>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-center text-sm">
        {t("lu.net")}:{" "}
        <bdi className="font-display text-lg font-bold">{net === 0 ? t("c.draw") : `${net > 0 ? homeLabel : awayLabel} `}</bdi>
        {net !== 0 && <bdi dir="ltr" className="font-display text-lg font-bold tabular-nums text-win">{signed(Math.abs(net))}</bdi>}
        <span className="block text-[11px] text-muted">{t("lu.netHelp")}</span>
      </p>
      {shared.length > 0 && (
        <div className="flex flex-col items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-widest text-muted">{t("lu.shared")}</span>
          <div className="flex flex-wrap justify-center gap-1.5">
            {shared.map((r) => (
              <span key={r.element} className="rounded-full border border-line/30 px-2 py-0.5 text-xs text-muted">
                <bdi>{r.name}</bdi> <NumSeq values={[r.home, r.away]} />
              </span>
            ))}
          </div>
        </div>
      )}
      <p className="text-center text-[11px] text-muted">{t("lu.countHelp")}</p>
    </div>
  );
}

/** One manager's squad: summary line (opens on tap) with the XI after auto-subs, then the bench. */
export async function LineupCard({ lineup }: { lineup: ManagerLineup }) {
  const { t } = await getI18n();
  const total = lineup.players.reduce((s, p) => s + p.points * p.mult, 0);
  const armband = lineup.players.find((p) => p.armband);
  const xi = lineup.players.filter((p) => p.mult > 0).sort((a, b) => a.pick.element_type - b.pick.element_type || a.pick.position - b.pick.position);
  const bench = lineup.players.filter((p) => p.mult === 0);
  return (
    <details className="card group overflow-hidden">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-white/[0.03]">
        <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden className="shrink-0 text-muted transition group-open:rotate-90 rtl:-scale-x-100">
          <path d="M8 4l8 8-8 8" fill="none" stroke="currentColor" strokeWidth="3" />
        </svg>
        <div className="min-w-0 flex-1">
          <div dir="auto" className="truncate font-semibold">{lineup.member.playerName || `#${lineup.member.fplEntryId}`}</div>
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
            {lineup.member.fplEntryId > 0 && <Link href={`/players/${lineup.member.fplEntryId}`} className="text-neon/80 hover:text-neon">{t("pl.card")}</Link>}
            {armband && <span>{t("lu.captainShort")}: <bdi className="text-text">{armband.name}</bdi></span>}
            {lineup.chip && <span className="rounded bg-neon/15 px-1.5 text-neon">{t(`chip.${lineup.chip}` as TKey)}</span>}
          </div>
        </div>
        <span className="font-display text-2xl font-bold tabular-nums">{total}</span>
      </summary>
      <ul className="divide-y divide-line/10 border-t border-line/20 px-4 pb-2">
        {xi.map((p) => <PlayerLine key={p.pick.element} p={p} t={t} />)}
      </ul>
      <div className="border-t border-line/20 bg-black/20 px-4 pb-2 pt-1.5">
        <div className="text-[10px] font-bold uppercase tracking-widest text-muted">{t("lu.bench")}</div>
        <ul className="divide-y divide-line/10 opacity-70">
          {bench.map((p) => <PlayerLine key={p.pick.element} p={p} t={t} />)}
        </ul>
      </div>
    </details>
  );
}

function PlayerLine({ p, t }: { p: LineupPlayer; t: T }) {
  const waiting = !p.done && p.minutes === 0;
  return (
    <li className="flex items-center gap-2 py-1 text-sm">
      <span className="w-9 shrink-0 text-[10px] font-bold uppercase text-muted">{t(`pos.${p.pick.element_type}` as TKey)}</span>
      <span className="min-w-0 flex-1 truncate">
        <bdi className="font-semibold">{p.name}</bdi> <span className="text-[11px] text-muted">{p.club}</span>
      </span>
      {p.subIn && <span className="text-[11px] font-bold text-green" title={t("lu.subIn")}>▲</span>}
      {p.subOut && <span className="text-[11px] font-bold text-danger" title={t("lu.subOut")}>▼</span>}
      {p.armband && (
        <span className="rounded bg-gold/20 px-1 text-[10px] font-bold text-gold" title={t("lu.captain")}>
          {p.pick.is_captain ? t("lu.c") : t("lu.v")}{p.mult === 3 ? " ×3" : ""}
        </span>
      )}
      <span className={`w-8 text-end font-display text-lg font-bold tabular-nums ${waiting ? "text-muted" : ""}`} title={waiting ? t("lu.notPlayedYet") : undefined}>
        {p.mult > 1 ? p.points * p.mult : p.points}
      </span>
    </li>
  );
}
