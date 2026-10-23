import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Team } from "@/db/schema";
import { LiveRefresh } from "@/components/public-client";
import { LineupCard, PlayerDiff } from "@/components/lineups";
import { Crest, Heading, LiveBadge } from "@/components/ui";
import { memberActive } from "@/lib/engine";
import { STRIPPABLE_CHIPS } from "@/lib/fpl";
import { lineupsFor, playerDiff } from "@/lib/lineups";
import { getPublicWorld, liveInfo, sortMembers } from "@/lib/view";
import { tieResult, type World } from "@/lib/world";
import { ScoreText } from "@/components/match-table";
import { lbl, nm, type Locale, type T, type TKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";

export async function generateMetadata() {
  return { title: (await getI18n()).t("match.title") };
}

export default async function MatchPage({ params }: PageProps<"/match/[id]">) {
  const id = Number((await params).id);
  const { t, locale } = await getI18n();
  const w = await getPublicWorld();
  const f = w.fixtures.find((x) => x.id === id);
  if (!f) notFound();
  const round = w.roundById.get(f.roundId)!;
  const stage = w.stageById.get(round.stageId)!;
  const comp = w.compById.get(stage.competitionId)!;
  const group = f.groupId ? w.groupById.get(f.groupId) : null;
  const home = f.homeTeamId ? w.teamById.get(f.homeTeamId) : null;
  const away = f.awayTeamId ? w.teamById.get(f.awayTeamId) : null;
  const gw = round.gameweek;

  const teamIds = [home?.id, away?.id].filter(Boolean) as number[];
  const members = w.members.filter((m) => teamIds.includes(m.teamId) && memberActive(m, gw));
  const rows = members.length
    ? await db.select().from(schema.entryGameweeks).where(and(eq(schema.entryGameweeks.seasonId, w.season.id), eq(schema.entryGameweeks.gameweek, gw), inArray(schema.entryGameweeks.fplEntryId, members.map((m) => m.fplEntryId))))
    : [];
  const rowByEntry = new Map(rows.map((r) => [r.fplEntryId, r]));
  const hasScore = f.homeScore !== null && f.awayScore !== null;
  const winner = hasScore ? (f.homeScore! > f.awayScore! ? home : f.awayScore! > f.homeScore! ? away : null) : undefined;
  const tie = f.tieId ? w.tieById.get(f.tieId) : null;
  const agg = tie ? tieResult(w, tie.id) : null;
  const { live, syncedAt } = liveInfo(w, gw);
  // Line-ups exist once the deadline has passed (the gameweek is live or over).
  const lineups = home && away && f.status !== "scheduled"
    ? await lineupsFor(w, sortMembers(members), gw, { stripChips: !stage.countChips, live })
    : null;
  const homeLineups = lineups?.filter((l) => l.member.teamId === home?.id) ?? [];
  const awayLineups = lineups?.filter((l) => l.member.teamId === away?.id) ?? [];
  const diff = lineups ? playerDiff(homeLineups, awayLineups) : null;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
        <Link href={`/c/${comp.slug}?stage=${stage.id}`} className="tag text-sm">{nm(locale, comp)}</Link>
        <span className="tag text-sm">{group ? nm(locale, group) : nm(locale, stage)}</span>
        <Link href={`/gw/${gw}`} className="tag text-sm">{lbl(locale, round)} · {t("c.gw", { n: gw })}</Link>
      </div>

      <section className="panel relative overflow-hidden px-4 py-8 sm:px-10">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-8">
          <ScoreSide team={home} won={!!home && winner === home} t={t} locale={locale} />
          <div className="flex flex-col items-center gap-2">
            <div className="font-display text-5xl font-bold tabular-nums sm:text-7xl">
              {hasScore ? <ScoreText home={f.homeScore} away={f.awayScore} locale={locale} /> : <span className="text-3xl text-muted">{t("c.vs")}</span>}
            </div>
            {f.status === "live" ? <LiveBadge /> : f.status === "final" ? (
              <span className="winner-pill rounded-full px-3 py-0.5 font-display text-sm font-bold tracking-widest">{winner ? t("c.win", { team: winner.short }) : t("c.draw")}</span>
            ) : <span className="text-xs uppercase tracking-widest text-muted">{t("c.upcoming")}</span>}
            {agg && tie && (
              <span className="text-xs text-muted">{t("ko.aggregateLabel")}{" "}
                <ScoreText locale={locale} home={f.homeTeamId === tie.teamAId ? agg.aggA : agg.aggB} away={f.homeTeamId === tie.teamAId ? agg.aggB : agg.aggA} />
                {agg.decided && agg.winnerId ? ` · ${t("ko.through", { team: w.teamById.get(agg.winnerId)?.short ?? "" })}` : ""}</span>
            )}
          </div>
          <ScoreSide team={away} won={!!away && winner === away} t={t} locale={locale} />
        </div>
      </section>

      <LiveRefresh live={live} syncedAt={syncedAt} />
      {home && away && (
        <div className="-mt-4 text-center">
          <Link href={`/compare?a=${home.id}&b=${away.id}`} className="text-sm text-neon hover:underline">{t("c.next", { label: t("cmp.thisMatch") })}</Link>
        </div>
      )}
      {!stage.countChips && (
        <p className="text-center text-sm text-amber">{t("c.chipsOffMatch", { stage: nm(locale, stage) })}</p>
      )}

      <section className="grid gap-4 md:grid-cols-2">
        {[home, away].map((team, k) => (
          <TeamBreakdown key={k} w={w} team={team} gw={gw} t={t} countChips={stage.countChips} competitionId={comp.id}
            members={sortMembers(members.filter((m) => m.teamId === team?.id))} rowByEntry={rowByEntry}
            score={k === 0 ? f.homeScore : f.awayScore} />
        ))}
      </section>
      {f.status === "live" && (
        <p className="text-center text-xs text-muted">{t("match.liveNote")}</p>
      )}

      {home && away && diff && (
        <section className="flex flex-col gap-4">
          <Heading title={t("lu.diffTitle")} />
          <PlayerDiff home={home} away={away} rows={diff.rows} shared={diff.shared} />
        </section>
      )}
      {home && away && lineups && (
        <section className="flex flex-col gap-4">
          <Heading title={t("lu.lineups")} />
          <div className="grid gap-4 md:grid-cols-2">
            {[{ team: home, list: homeLineups }, { team: away, list: awayLineups }].map(({ team, list }) => (
              <div key={team.id} className="flex flex-col gap-2">
                <div className="flex items-center justify-center gap-2"><Crest team={team} size={24} /><span className="font-display text-xl font-bold">{team.short}</span></div>
                {list.map((l) => <LineupCard key={l.member.id} lineup={l} />)}
              </div>
            ))}
          </div>
          <p className="text-center text-[11px] text-muted">{t("lu.tapHint")}</p>
        </section>
      )}
      {home && away && f.status !== "scheduled" && !lineups && (
        <p className="text-center text-xs text-muted">{t("lu.unavailable")}</p>
      )}
    </div>
  );
}

function ScoreSide({ team, won, t, locale }: { team?: Team | null; won: boolean; t: T; locale: Locale }) {
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <div className={won ? "drop-shadow-[0_0_18px_rgba(200,255,46,0.45)]" : ""}><Crest team={team} size={88} /></div>
      {team ? (
        <Link href={`/teams/${team.id}`} className="hover:text-neon">
          <div className={`font-display text-3xl font-bold sm:text-4xl ${won ? "text-win" : ""}`}>{team.short}</div>
          <div className="text-xs text-muted sm:text-sm">{nm(locale, team)}</div>
        </Link>
      ) : <div className="font-display text-3xl font-bold text-muted">{t("c.tbd")}</div>}
    </div>
  );
}

type Row = typeof schema.entryGameweeks.$inferSelect;

function TeamBreakdown({ w, team, gw, t, countChips, competitionId, members, rowByEntry, score }: {
  w: World; team?: Team | null; t: T; gw: number; countChips: boolean; competitionId: number;
  members: World["members"]; rowByEntry: Map<number, Row>; score: number | null;
}) {
  if (!team) return <div className="card p-6 text-center text-muted">{t("match.notDecided")}</div>;
  const pens = w.penalties.filter((p) => p.kind === "score" && p.teamId === team.id && p.gameweek === gw && (p.competitionId === null || p.competitionId === competitionId));
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center gap-3 border-b border-line/20 bg-white/[0.03] px-4 py-3">
        <Crest team={team} size={28} />
        <span className="font-display text-xl font-bold">{team.short}</span>
        <span className="ms-auto font-display text-2xl font-bold tabular-nums">{score ?? "–"}</span>
      </div>
      <ul className="divide-y divide-line/15">
        {members.map((m) => {
          const r = rowByEntry.get(m.fplEntryId);
          const stripped = !!r && !countChips && !!r.chip && STRIPPABLE_CHIPS.has(r.chip);
          const used = r ? (stripped ? (r.noChipPoints ?? r.points) : r.points) : null;
          return (
            <li key={m.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <a href={`https://fantasy.premierleague.com/entry/${m.fplEntryId}/event/${gw}`} target="_blank" rel="noreferrer" className="truncate font-semibold hover:text-neon">
                    {m.playerName || `#${m.fplEntryId}`}
                  </a>
                  {m.isCaptain && <span className="rounded bg-gold/20 px-1.5 text-[10px] font-bold text-gold" title={t("team.captain")}>C</span>}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                  <span className="truncate">{m.entryName}</span>
                  {r?.chip && (
                    <span className={`rounded px-1.5 ${stripped ? "bg-amber/15 text-amber line-through" : "bg-neon/15 text-neon"}`} title={stripped ? t("match.notCounted", { n: r.points }) : undefined}>
                      {t(`chip.${r.chip}` as TKey)}
                    </span>
                  )}
                  {r && r.transferCost > 0 && <span className="text-danger">{t("match.hit", { n: r.transferCost })}</span>}
                </div>
              </div>
              <div className="text-end font-display text-2xl font-bold tabular-nums">
                {r ? used! - r.transferCost : "–"}
                {stripped && <div className="text-[10px] font-normal text-muted">{t("match.was", { n: r!.points - r!.transferCost })}</div>}
              </div>
            </li>
          );
        })}
        {members.length === 0 && <li className="px-4 py-3 text-sm text-muted">{t("match.noManagers")}</li>}
        {pens.map((p) => (
          <li key={p.id} className="flex items-center gap-3 bg-danger/5 px-4 py-2 text-sm">
            <span className="flex-1 text-danger">{t("match.deduction", { reason: p.reason })}</span>
            <span className="font-display text-xl font-bold text-danger">−{p.points}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
