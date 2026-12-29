import Link from "next/link";
import { notFound } from "next/navigation";
import { PointsChart } from "@/components/points-chart";
import { ChipPlanner } from "@/components/chip-planner";
import { FavoriteButton } from "@/components/public-client";
import { TransferList } from "@/components/transfers";
import { Crest, Empty, LiveBadge } from "@/components/ui";
import { countedPoints, inheritedChips } from "@/lib/chips";
import { currentGameweek, favoriteTeamId, nextDeadline, getPublicWorld, seasonEntryRows, sortMembers } from "@/lib/view";
import { memberActive } from "@/lib/engine";
import { lbl, nm, type TKey } from "@/lib/i18n";
import { ViolationNotes } from "@/components/violations";
import { matchResult } from "@/lib/standings";
import { getI18n } from "@/lib/i18n-server";

export async function generateMetadata({ params }: PageProps<"/teams/[id]">) {
  const team = (await getPublicWorld()).teamById.get(Number((await params).id));
  return team ? { title: `${team.short} · ${nm((await getI18n()).locale, team)}` } : {};
}

export default async function TeamPage({ params }: PageProps<"/teams/[id]">) {
  const id = Number((await params).id);
  const { t, locale } = await getI18n();
  const w = await getPublicWorld();
  const team = w.teamById.get(id);
  if (!team) notFound();
  const members = sortMembers(w.members.filter((m) => m.teamId === id));
  const entryIds = members.map((m) => m.fplEntryId);
  const idSet = new Set(entryIds);
  const [allRows, fav, next, fplGw] = await Promise.all([seasonEntryRows(w.season.id), favoriteTeamId(w), nextDeadline(), currentGameweek(w)]);
  // Chips are planned for the next deadline (its half of the season) in the season being played.
  const chipGw = w.season.isCurrent ? (next?.gw ?? fplGw) : null;
  const active = chipGw ? members.filter((m) => memberActive(m, chipGw)) : [];
  // A chip his place already used this half doesn't count for the team.
  const inherited = inheritedChips(w, allRows);
  const pts = (r: (typeof allRows)[number]) => countedPoints(r, true, inherited) - r.transferCost;
  const rows = allRows.filter((r) => idSet.has(r.fplEntryId));
  const byKey = new Map(rows.map((r) => [`${r.fplEntryId}:${r.gameweek}`, r]));
  const gws = [...new Set(rows.map((r) => r.gameweek))].sort((a, b) => b - a);

  const chart = [...gws].reverse().map((gw) => {
    let value = 0, live = false;
    for (const m of members) {
      const r = byKey.get(`${m.fplEntryId}:${gw}`);
      if (r && memberActive(m, gw)) { value += pts(r); live ||= !r.isFinal; }
    }
    return { gw, value, live };
  });
  const latestGw = gws[0];
  const moves = w.transfers.filter((x) => x.fromTeamId === id || x.toTeamId === id);

  const fixtures = w.fixtures
    .filter((f) => f.homeTeamId === id || f.awayTeamId === id)
    .map((f) => ({ f, round: w.roundById.get(f.roundId)! }))
    .sort((a, b) => a.round.gameweek - b.round.gameweek);

  let won = 0, drawn = 0, lost = 0;
  for (const { f } of fixtures) {
    if (f.status !== "final" || f.homeScore === null || f.awayScore === null) continue;
    const res = matchResult(f, id);
    if (res === "W") won++; else if (res === "L") lost++; else drawn++;
  }

  return (
    <div className="flex flex-col gap-8">
      <section className="panel flex flex-col items-center gap-4 p-6 sm:flex-row sm:p-8">
        <Crest team={team} size={96} />
        <div className="text-center sm:text-start">
          <div className="chrome text-5xl">{team.short}</div>
          <div className="text-lg text-muted">{nm(locale, team)}</div>
          {!team.removed && <FavoriteButton teamId={team.id} active={fav === team.id} className="mt-2" />}
          {team.removed && <div className="mt-1 text-sm text-danger">{t("team.removed")}{team.removedReason ? ` — ${team.removedReason}` : ""}</div>}
        </div>
        <div className="flex gap-6 sm:ms-auto font-display">
          {([["W", won, "text-green"], ["D", drawn, "text-text"], ["L", lost, "text-danger"]] as const).map(([k, v, c]) => (
            <div key={k} className="text-center">
              <div className={`text-4xl font-bold ${c}`}>{v}</div>
              <div className="text-xs text-muted">{t(`form.${k}`)}</div>
            </div>
          ))}
        </div>
      </section>

      <ViolationNotes w={w} violations={w.violations.filter((v) => v.teamId === id && !v.waived)} />

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-2xl font-bold uppercase tracking-wide">{t("team.managers")}</h2>
          {active.length > 0 && !team.removed && <Link href={`/suggestions?t=${id}`} className="text-sm text-neon hover:underline">{t("c.next", { label: t("sg.title") })}</Link>}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {members.map((m) => {
            const season = gws.reduce((sum, gw) => {
              const r = byKey.get(`${m.fplEntryId}:${gw}`);
              return r && memberActive(m, gw) ? sum + pts(r) : sum;
            }, 0);
            const latest = latestGw ? byKey.get(`${m.fplEntryId}:${latestGw}`) : undefined;
            return (
              <Link key={m.id} href={`/players/${m.fplEntryId}`}
                className={`card flex flex-col gap-2 p-4 transition hover:border-neon/60 ${m.toGw ? "opacity-50" : ""}`}>
                <div className="flex items-center gap-2">
                  <span className="truncate font-semibold">{m.playerName || t("team.managerFallback", { id: m.fplEntryId })}</span>
                  {m.isCaptain && <span className="rounded bg-gold/20 px-1.5 text-[10px] font-bold text-gold" title={t("team.captain")}>C</span>}
                </div>
                <div className="truncate text-sm text-muted">{m.entryName}</div>
                <div className="mt-1 grid grid-cols-2 gap-2 border-t border-line/15 pt-2">
                  <div>
                    <div className="text-[10px] uppercase tracking-widest text-muted">{t("c.gw", { n: latestGw ?? "–" })}</div>
                    <div className="font-display text-2xl font-bold tabular-nums">{latest ? pts(latest) : "–"}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-widest text-muted">{t("team.season")}</div>
                    <div className="font-display text-2xl font-bold tabular-nums">{season}</div>
                  </div>
                </div>
                <div className="text-[11px] text-muted/70">
                  FPL #{m.fplEntryId} · {t("team.from", { n: m.fromGw })}{m.toGw ? ` · ${t("team.leftBefore", { n: m.toGw })}` : ""}
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {chipGw && active.length > 0 && <ChipPlanner w={w} members={active} rows={allRows} gw={chipGw} />}

      {moves.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-2xl font-bold uppercase tracking-wide">{t("mk.teamMoves")}</h2>
          <TransferList w={w} transfers={moves} teamId={id} />
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="font-display text-2xl font-bold uppercase tracking-wide">{t("team.matches")}</h2>
        {fixtures.length === 0 ? <Empty>{t("team.noMatches")}</Empty> : (
          <div className="card divide-y divide-line/20">
            {fixtures.map(({ f, round }) => {
              const stage = w.stageById.get(round.stageId)!;
              const comp = w.compById.get(stage.competitionId)!;
              const oppId = f.homeTeamId === id ? f.awayTeamId : f.homeTeamId;
              const opp = oppId ? w.teamById.get(oppId) : null;
              const mine = f.homeTeamId === id ? f.homeScore : f.awayScore;
              const theirs = f.homeTeamId === id ? f.awayScore : f.homeScore;
              const res = matchResult(f, id);
              return (
                <div key={f.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <Link href={`/gw/${round.gameweek}`} className="w-14 text-muted hover:text-neon">{t("c.gw", { n: round.gameweek })}</Link>
                  <span className="hidden w-48 truncate text-muted sm:block">{nm(locale, comp)} · {lbl(locale, round)}</span>
                  <span className="w-6 text-muted">{f.homeTeamId === id ? t("c.home") : t("c.away")}</span>
                  <Crest team={opp} size={22} />
                  <span className="flex-1 font-display text-lg font-bold">{opp ? <Link href={`/teams/${opp.id}`} className="hover:text-neon">{opp.short}</Link> : t("c.tbd")}</span>
                  {/* this team's score sits on the reading-start side in both languages */}
                  <span dir="ltr" className="font-display text-lg tabular-nums">{locale === "ar" ? `${theirs ?? "–"} : ${mine ?? "–"}` : `${mine ?? "–"} : ${theirs ?? "–"}`}</span>
                  <span className="w-12 text-end">
                    {f.status === "live" ? <LiveBadge label="" /> : res && (
                      <span className={`rounded px-1.5 py-0.5 text-xs font-bold ${res === "W" ? "bg-green/80 text-black" : res === "L" ? "bg-danger/80" : "bg-white/25"}`}>{t(`form.${res}`)}</span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-display text-2xl font-bold uppercase tracking-wide">{t("team.pointsByGw")}</h2>
        <PointsChart data={chart} />
        {gws.length === 0 ? <Empty>{t("team.noPoints")}</Empty> : (
          <div className="card overflow-x-auto scrollbar-thin">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="text-start text-xs uppercase tracking-wider text-muted">
                  <th className="px-3 py-2">{t("c.gw", { n: "" })}</th>
                  {members.map((m) => <th key={m.id} className="px-3 py-2">{m.playerName.split(" ")[0] || m.fplEntryId}</th>)}
                  <th className="px-3 py-2 text-end">{t("team.total")}</th>
                </tr>
              </thead>
              <tbody>
                {gws.map((gw) => {
                  let total = 0;
                  return (
                    <tr key={gw} className="border-t border-line/15">
                      <td className="px-3 py-2 font-display text-base font-bold">{gw}</td>
                      {members.map((m) => {
                        const r = byKey.get(`${m.fplEntryId}:${gw}`);
                        const active = memberActive(m, gw);
                        if (r && active) total += pts(r);
                        const lost = !!r && inherited.has(`${r.fplEntryId}:${r.gameweek}`);
                        return (
                          <td key={m.id} className={`px-3 py-2 tabular-nums ${active ? "" : "opacity-30"}`}>
                            {r ? (
                              <span>
                                {pts(r)}
                                {r.transferCost > 0 && <span className="ms-1 text-xs text-danger">(-{r.transferCost})</span>}
                                {r.chip && (
                                  <span className={`ms-1 rounded px-1 text-[10px] ${lost ? "bg-amber/15 text-amber line-through" : "bg-neon/20 text-neon"}`} title={lost ? t("match.chipUsedBefore", { n: r.points - r.transferCost }) : undefined}>
                                    {t(`chipShort.${r.chip}` as TKey)}
                                  </span>
                                )}
                                {!r.isFinal && <span className="ms-1 text-[10px] text-danger">{t("c.live")}</span>}
                              </span>
                            ) : "–"}
                          </td>
                        );
                      })}
                      <td className="px-3 py-2 text-end font-display text-base font-bold tabular-nums">{total}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="px-3 py-2 text-[11px] text-muted">{t("team.netNote")}</p>
          </div>
        )}
      </section>
    </div>
  );
}
