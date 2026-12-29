import Link from "next/link";
import { notFound } from "next/navigation";
import type { schema } from "@/db";
import type { Team } from "@/db/schema";
import { LiveRefresh } from "@/components/public-client";
import { LineupCard, PlayerDiff } from "@/components/lineups";
import { ViolationNotes } from "@/components/violations";
import { matchResult, matchWinner } from "@/lib/standings";
import { Crest, Heading, LiveBadge } from "@/components/ui";
import { STRIPPABLE_CHIPS } from "@/lib/fpl";
import { lineupsFor, playerDiff } from "@/lib/lineups";
import { deadlinePassed, getPublicWorld, liveInfo, seasonEntryRows, sortMembers } from "@/lib/view";
import { fixtureSide, fixtureViolations, tieResult, type World } from "@/lib/world";
import { ScoreText } from "@/components/match-table";
import { lbl, nm, type Locale, type T, type TKey } from "@/lib/i18n";
import { inheritedChips } from "@/lib/chips";
import { headToHead } from "@/lib/history";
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

  // The frozen line-up once the match is over, so later transfers never change it.
  const members = [home, away].flatMap((team) => (team ? fixtureSide(w, f, team.id) : []));
  const memberIds = new Set(members.map((m) => m.fplEntryId));
  const allRows = await seasonEntryRows(w.season.id);
  // Chips a newcomer's place already used this half: shown, but not counted.
  const inherited = inheritedChips(w, allRows);
  const rows = allRows.filter((r) => r.gameweek === gw && memberIds.has(r.fplEntryId));
  const rowByEntry = new Map(rows.map((r) => [r.fplEntryId, r]));
  const hasScore = f.homeScore !== null && f.awayScore !== null;
  const winnerId = matchWinner(f);
  const winner = winnerId === undefined ? undefined : winnerId === null ? null : winnerId === f.homeTeamId ? home : away;
  const violations = fixtureViolations(w, f);
  const tie = f.tieId ? w.tieById.get(f.tieId) : null;
  const agg = tie ? tieResult(w, tie.id) : null;
  const { live, syncedAt } = liveInfo(w, gw);
  // Line-ups exist from the deadline on, before the first match kicks off and the scores go live.
  const waitingForKickoff = f.status === "scheduled" && w.season.isCurrent && (await deadlinePassed(gw));
  const found = home && away && (f.status !== "scheduled" || waitingForKickoff)
    ? await lineupsFor(w, sortMembers(members), gw, { stripChips: !stage.countChips, stripFor: new Set(rows.filter((r) => inherited.has(`${r.fplEntryId}:${gw}`)).map((r) => r.fplEntryId)) })
    : null;
  // FPL takes a while after the deadline to open the squads.
  const lineups = waitingForKickoff && !found?.length ? null : found;
  const homeLineups = lineups?.filter((l) => l.member.teamId === home?.id) ?? [];
  const awayLineups = lineups?.filter((l) => l.member.teamId === away?.id) ?? [];
  const diff = lineups ? playerDiff(homeLineups, awayLineups) : null;
  const h2h = home && away ? (await headToHead(home.id, away.id)).filter((x) => x.f.id !== f.id) : [];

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
              <span className="winner-pill rounded-full px-3 py-0.5 font-display text-sm font-bold tracking-widest">{winner ? t("c.win", { team: winner.short }) : f.forfeit ? t("hv.bothLost") : t("c.draw")}</span>
            ) : <span className="text-xs uppercase tracking-widest text-muted">{t("c.upcoming")}</span>}
            {f.forfeit && f.forfeit !== "both" && <span className="text-xs font-bold text-amber">{t("hv.byRule")}</span>}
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
      <ViolationNotes w={w} violations={violations} />
      {home && away && (
        <div className="-mt-4 text-center">
          <Link href={`/compare?a=${home.id}&b=${away.id}`} className="text-sm text-neon hover:underline">{t("c.next", { label: t("cmp.thisMatch") })}</Link>
          {f.status === "scheduled" && !waitingForKickoff && w.season.isCurrent && (
            <Link href={`/suggestions?f=${f.id}`} className="ms-4 text-sm text-neon hover:underline">{t("c.next", { label: t("sg.forMatch") })}</Link>
          )}
        </div>
      )}
      {!stage.countChips && (
        <p className="text-center text-sm text-amber">{t("c.chipsOffMatch", { stage: nm(locale, stage) })}</p>
      )}

      <section className="grid gap-4 md:grid-cols-2">
        {[home, away].map((team, k) => (
          <TeamBreakdown key={k} w={w} team={team} gw={gw} t={t} countChips={stage.countChips} competitionId={comp.id}
            members={sortMembers(members.filter((m) => m.teamId === team?.id))} rowByEntry={rowByEntry} inherited={inherited}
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
                {list.map((l) => <LineupCard key={l.member.id} lineup={l} team={team} gw={gw} open />)}
              </div>
            ))}
          </div>
          <p className="text-center text-[11px] text-muted">{t("lu.tapHint")}</p>
        </section>
      )}
      {home && away && h2h.length > 0 && <HeadToHead home={home} away={away} rows={h2h} seasonId={w.season.id} t={t} locale={locale} />}
      {home && away && (f.status !== "scheduled" || waitingForKickoff) && !lineups && (
        <p className="text-center text-xs text-muted">{t(waitingForKickoff ? "lu.openSoon" : "lu.unavailable")}</p>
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

function TeamBreakdown({ w, team, gw, t, countChips, competitionId, members, rowByEntry, inherited, score }: {
  w: World; team?: Team | null; t: T; gw: number; countChips: boolean; competitionId: number;
  members: World["members"]; rowByEntry: Map<number, Row>; inherited: Map<string, { by: number }>; score: number | null;
}) {
  if (!team) return <div className="card p-6 text-center text-muted">{t("match.notDecided")}</div>;
  const pens = w.penalties.filter((p) => p.kind === "score" && p.teamId === team.id && p.gameweek === gw && (p.competitionId === null || p.competitionId === competitionId));
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center gap-3 border-b border-line/20 bg-white/[0.03] px-4 py-3">
        <Crest team={team} size={28} />
        <span className="font-display text-xl font-bold">{team.short}</span>
        <span dir="ltr" className="ms-auto font-display text-2xl font-bold tabular-nums">{score ?? "–"}</span>
      </div>
      <ul className="divide-y divide-line/15">
        {members.map((m) => {
          const r = rowByEntry.get(m.fplEntryId);
          // Already used by the manager he replaced, this half: the chip doesn't count for the team.
          const before = r ? inherited.get(`${r.fplEntryId}:${gw}`) : undefined;
          const stripped = !!r && !!r.chip && STRIPPABLE_CHIPS.has(r.chip) && (!countChips || !!before);
          const used = r ? (stripped ? (r.noChipPoints ?? r.points) : r.points) : null;
          const prevName = before ? w.members.find((x) => x.fplEntryId === before.by)?.playerName || `#${before.by}` : null;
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
                    <span className={`rounded px-1.5 ${stripped ? "bg-amber/15 text-amber line-through" : "bg-neon/15 text-neon"}`} title={stripped ? (prevName ? t("match.chipUsedBy", { name: prevName, n: r.points }) : t("match.notCounted", { n: r.points })) : undefined}>
                      {t(`chip.${r.chip}` as TKey)}
                    </span>
                  )}
                  {stripped && prevName && <bdi className="text-amber">{t("match.chipUsedShort", { name: prevName })}</bdi>}
                  {r && r.transferCost > 0 && <span className="text-danger">{t("match.hit", { n: r.transferCost })}</span>}
                </div>
              </div>
              <div className="text-end font-display text-2xl font-bold tabular-nums">
                <bdi dir="ltr">{r ? used! - r.transferCost : "–"}</bdi>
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

/** Past meetings of the two teams across seasons and competitions, from the home team's side. */
function HeadToHead({ home, away, rows, seasonId, t, locale }: {
  home: Team; away: Team; rows: Awaited<ReturnType<typeof headToHead>>; seasonId: number; t: T; locale: Locale;
}) {
  let w = 0, d = 0, l = 0;
  for (const { f } of rows) {
    const res = matchResult(f, home.id);
    if (res === "W") w++; else if (res === "L") l++; else d++;
  }
  return (
    <section className="flex flex-col gap-4">
      <Heading title={t("h2h.title")} />
      <div className="flex items-center justify-center gap-6 font-display">
        <div className="text-center"><div className="text-4xl font-bold text-green">{w}</div><div className="text-xs text-muted">{t("h2h.wins", { team: home.short })}</div></div>
        <div className="text-center"><div className="text-4xl font-bold">{d}</div><div className="text-xs text-muted">{t("form.D")}</div></div>
        <div className="text-center"><div className="text-4xl font-bold text-danger">{l}</div><div className="text-xs text-muted">{t("h2h.wins", { team: away.short })}</div></div>
      </div>
      <ul className="card mx-auto w-full max-w-2xl divide-y divide-line/15">
        {rows.slice(0, 10).map(({ f, round, comp, season }) => {
          const h = f.homeTeamId === home.id ? home : away;
          const a = h === home ? away : home;
          const body = (
            <>
              <span className="w-20 shrink-0 text-xs text-muted">{season.name}</span>
              <span className="hidden min-w-0 flex-1 truncate text-xs text-muted sm:block">{nm(locale, comp)} · {lbl(locale, round)}</span>
              <span className="flex flex-1 items-center justify-end gap-2 font-display text-lg font-bold sm:flex-none">
                <span className={matchWinner(f) === h.id ? "text-win" : ""}>{h.short}</span>
                <span dir="ltr" className="tabular-nums">{f.homeScore}</span><span className="text-muted">:</span><span dir="ltr" className="tabular-nums">{f.awayScore}</span>
                <span className={matchWinner(f) === a.id ? "text-win" : ""}>{a.short}</span>
              </span>
            </>
          );
          return (
            <li key={f.id}>
              {season.id === seasonId
                ? <Link href={`/match/${f.id}`} className="flex items-center gap-3 px-3 py-2 hover:bg-white/[0.03]">{body}</Link>
                : <div className="flex items-center gap-3 px-3 py-2">{body}</div>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
