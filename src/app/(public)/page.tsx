import Link from "next/link";
import { LiveRefresh } from "@/components/public-client";
import { BrandMark, Crest, Empty, LiveBadge, TeamLink } from "@/components/ui";
import {
  currentGameweek, fixturesInGameweek, gameweekLeaders, getPublicWorld, liveInfo, nextDeadline, scheduledGameweeks,
} from "@/lib/view";
import { fmtDate, nm, type T, type TKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { groupTable, tieResult } from "@/lib/world";
import type { Team } from "@/db/schema";

export default async function Home() {
  const { t, locale } = await getI18n();
  const w = await getPublicWorld();
  const fplGw = await currentGameweek(w);
  const gws = scheduledGameweeks(w);
  // Matches: current GW if scheduled, else the latest played one.
  const matchGw = fplGw && gws.includes(fplGw) ? fplGw : gws.filter((g) => !fplGw || g <= fplGw).at(-1) ?? gws[0];
  const statGw = fplGw ?? matchGw;
  const fx = matchGw ? fixturesInGameweek(w, matchGw) : [];
  const { live, syncedAt } = liveInfo(w, statGw);
  const [leaders, deadline] = await Promise.all([statGw ? gameweekLeaders(w, statGw) : null, nextDeadline()]);

  const biggestWin = fx
    .filter((f) => f.homeScore !== null && f.awayScore !== null && f.homeScore !== f.awayScore)
    .map((f) => ({ f, margin: Math.abs(f.homeScore! - f.awayScore!) }))
    .sort((a, b) => b.margin - a.margin)[0];
  const topTeam = leaders?.teams[0];
  const topManager = leaders?.managers[0];

  // Managers of the week per league group: groups that have a round in this gameweek
  // (so after the group stage it follows e.g. the المظاليم final stage automatically).
  const groupManagers = !leaders || !statGw ? [] : w.competitions
    .filter((c) => c.kind === "league")
    .flatMap((c) => w.stages.filter((st) => st.competitionId === c.id && st.type === "groups")
      .filter((st) => w.rounds.some((r) => r.stageId === st.id && r.gameweek === statGw))
      .flatMap((st) => w.groups.filter((g) => g.stageId === st.id).map((g) => {
        const teamIds = new Set(w.groupTeams.filter((gt) => gt.groupId === g.id).map((gt) => gt.teamId));
        const ms = leaders.managers.filter((m) => teamIds.has(m.team.id));
        return { key: g.id, title: `${nm(locale, c)} · ${nm(locale, g)}`, top: ms.slice(0, 3), worst: ms.length > 3 ? ms[ms.length - 1] : undefined };
      })))
    .filter((x) => x.top.length > 0);

  return (
    <div className="flex flex-col gap-12">
      <section className="panel relative overflow-hidden px-6 py-10 text-center sm:py-12">
        <div className="dots pointer-events-none absolute start-6 top-6 h-10 w-16 opacity-50" />
        <div className="dots pointer-events-none absolute end-6 top-6 h-10 w-16 opacity-50" />
        <div className="pointer-events-none absolute -bottom-24 left-1/2 h-48 w-[70%] -translate-x-1/2 rounded-full bg-neon/20 blur-3xl" />
        <div className="relative flex flex-col items-center gap-3">
          <BrandMark size={76} />
          <h1 className="chrome text-4xl sm:text-6xl">XI Libyan Fantasy</h1>
          <p className="font-display text-sm uppercase tracking-[0.35em] text-muted sm:text-base">{t("brand.tagline")}</p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            {statGw && <Link href={matchGw ? `/gw/${matchGw}` : "/gameweeks"} className="tag text-lg">{t("c.gwLong", { n: String(statGw).padStart(2, "0") })}</Link>}
            {live && <LiveBadge label={t("c.liveNow")} />}
          </div>
          {deadline && (
            <p className="text-sm text-muted">
              {t("home.nextDeadline")} · <span className="text-text">{t("c.gw", { n: deadline.gw })}</span> ·{" "}
              {fmtDate(locale, deadline.at, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{" "}
              <span className="text-muted/70">{t("home.libya")}</span>
            </p>
          )}
        </div>
      </section>

      <LiveRefresh live={live} syncedAt={syncedAt} />

      {statGw && (topTeam || topManager) && (
        <section className="grid gap-3 sm:grid-cols-3">
          {topTeam && (
            <Highlight label={t("home.teamOfGw", { n: statGw })} href={`/teams/${topTeam.team.id}`} team={topTeam.team} value={topTeam.total}
              title={<span className="font-display text-2xl font-bold">{topTeam.team.short}</span>}
              sub={nm(locale, topTeam.team)} />
          )}
          {topManager && (
            <Highlight label={t("home.managerOfGw", { n: statGw })} href={`/teams/${topManager.team.id}`} team={topManager.team} value={topManager.net}
              title={<bdi className="font-semibold">{topManager.member.playerName}</bdi>}
              sub={<><bdi>{topManager.member.entryName}</bdi> · {topManager.team.short}</>} />
          )}
          {biggestWin ? (() => {
            const { f, margin } = biggestWin;
            const homeWon = f.homeScore! > f.awayScore!;
            const winner = w.teamById.get((homeWon ? f.homeTeamId : f.awayTeamId)!);
            const loser = w.teamById.get((homeWon ? f.awayTeamId : f.homeTeamId)!);
            return (
              <Highlight label={t("home.biggestWin")} href={`/match/${f.id}`} team={winner} value={`+${margin}`}
                title={<span className="font-display text-2xl font-bold">{winner?.short}</span>}
                sub={<>{t("home.beat", { team: loser?.short ?? "" })} · <bdi dir="ltr" className="tabular-nums">{Math.max(f.homeScore!, f.awayScore!)}–{Math.min(f.homeScore!, f.awayScore!)}</bdi></>} />
            );
          })() : leaders && leaders.managers.length > 1 ? (
            <Highlight label={t("home.average", { n: statGw })} value={Math.round(leaders.managers.reduce((s, m) => s + m.net, 0) / leaders.managers.length)}
              title={<span className="text-sm text-muted">{t("c.managersCount", { n: leaders.managers.length })}</span>} />
          ) : null}
        </section>
      )}

      <section className="flex flex-col gap-4">
        <SectionTitle title={matchGw ? t("home.matchesTitle", { n: matchGw }) : t("home.matches")} href={matchGw ? `/gw/${matchGw}` : undefined} link={t("c.next", { label: t("c.allResults") })} />
        {fx.length === 0 ? (
          <Empty>
            <div className="font-display text-xl text-text">{t("home.noFixturesTitle")}</div>
            <p className="mt-1 text-sm">{t("home.noFixturesBody")}</p>
          </Empty>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {fx.map((f) => {
              const round = w.roundById.get(f.roundId)!;
              const stage = w.stageById.get(round.stageId)!;
              const comp = w.compById.get(stage.competitionId)!;
              const group = f.groupId ? w.groupById.get(f.groupId) : null;
              const sides = [
                { t: f.homeTeamId ? w.teamById.get(f.homeTeamId) : null, s: f.homeScore, won: f.homeScore !== null && f.awayScore !== null && f.homeScore > f.awayScore },
                { t: f.awayTeamId ? w.teamById.get(f.awayTeamId) : null, s: f.awayScore, won: f.homeScore !== null && f.awayScore !== null && f.awayScore > f.homeScore },
              ];
              return (
                <Link key={f.id} href={`/match/${f.id}`} className="card group p-3 transition hover:border-neon/60 hover:shadow-[0_0_18px_rgba(41,182,255,0.18)]">
                  <div className="mb-2 flex items-center justify-between gap-2 text-[11px] uppercase tracking-wider text-muted">
                    <span className="truncate">{nm(locale, comp)} · {group ? nm(locale, group) : nm(locale, stage)}</span>
                    {f.status === "live" ? <LiveBadge /> : f.status === "final" ? <span className="text-green">{t("c.ft")}</span> : null}
                  </div>
                  {sides.map(({ t: team, s, won }, k) => (
                    <div key={k} className="flex items-center gap-2 py-0.5">
                      <Crest team={team} size={24} />
                      <span className={`flex-1 font-display text-xl font-bold ${won ? "text-win" : ""}`}>{team?.short ?? t("c.tbd")}</span>
                      <span className={`font-display text-xl font-bold tabular-nums ${won ? "text-win" : ""}`}>{s ?? "–"}</span>
                    </div>
                  ))}
                  <div className="mt-1 text-end text-[11px] text-muted opacity-0 transition group-hover:opacity-100">{t("c.next", { label: t("c.details") })}</div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {groupManagers.length > 0 && (
        <section className="flex flex-col gap-4">
          <SectionTitle title={t("home.groupManagers", { n: statGw! })} />
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {groupManagers.map(({ key, title, top, worst }) => (
              <div key={key} className="card flex flex-col p-3">
                <div className="mb-2 truncate text-[11px] font-bold uppercase tracking-widest text-neon">{title}</div>
                <ol className="flex flex-col divide-y divide-line/15">
                  {top.map((m, i) => (
                    <ManagerLine key={m.member.id} m={m} rank={i + 1} highlight={i === 0 ? "text-gold" : "text-muted"} t={t} />
                  ))}
                </ol>
                {worst && (
                  <div className="mt-2 border-t border-danger/30 pt-2">
                    <div className="mb-1 text-[10px] font-bold uppercase tracking-widest text-danger">{t("home.worst")}</div>
                    <ManagerLine m={worst} rank={null} highlight="text-danger" t={t} />
                  </div>
                )}
              </div>
            ))}
          </div>
          <p className="text-[11px] text-muted">{t("home.netNote")}{live ? ` · ${t("home.provisional")}` : ""}</p>
        </section>
      )}

      <section className="flex flex-col gap-4">
        <SectionTitle title={t("home.competitions")} />
        {w.competitions.length === 0 ? (
          <Empty>{t("home.noCompetitions")}</Empty>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {w.competitions.map((c) => {
              const stages = w.stages.filter((s) => s.competitionId === c.id);
              const groupStage = stages.find((s) => s.type === "groups");
              const groups = groupStage ? w.groups.filter((g) => g.stageId === groupStage.id) : [];
              const lastKo = [...stages].reverse().find((s) => s.type === "knockout");
              const finalTie = lastKo ? w.ties.filter((x) => x.stageId === lastKo.id).at(-1) : undefined;
              const champion = finalTie ? tieResult(w, finalTie.id) : null;
              const teamCount = new Set(w.groupTeams.filter((gt) => groups.some((g) => g.id === gt.groupId)).map((gt) => gt.teamId)).size;
              return (
                <Link key={c.id} href={`/c/${c.slug}`} className="panel block p-5 transition hover:brightness-125">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs uppercase tracking-widest text-neon">{t(`kind.${c.kind}` as TKey)} · {w.season.name}</div>
                      <div className="font-display text-3xl font-bold">{nm(locale, c)}</div>
                    </div>
                    {champion?.decided && champion.winnerId ? (
                      <div className="text-end">
                        <div className="text-[10px] uppercase tracking-widest text-gold">{t("c.champion")}</div>
                        <div className="flex items-center gap-2"><Crest team={w.teamById.get(champion.winnerId)} size={28} /><span className="font-display text-xl font-bold text-gold">{w.teamById.get(champion.winnerId)?.short}</span></div>
                      </div>
                    ) : teamCount > 0 ? <span className="text-xs text-muted">{t("c.teamsCount", { n: teamCount })}</span> : null}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1">
                    {stages.map((s) => (
                      <span key={s.id} className="rounded border border-line/30 px-1.5 py-0.5 text-[11px] text-muted">{nm(locale, s)}</span>
                    ))}
                  </div>
                  {groups.some((g) => w.groupTeams.some((gt) => gt.groupId === g.id)) && (
                    <div className="mt-4 grid grid-cols-2 gap-3">
                      {groups.slice(0, 4).map((g) => {
                        const top = groupTable(w, g.id).slice(0, 3);
                        return (
                          <div key={g.id} className="rounded-lg border border-line/30 bg-black/20 p-2">
                            <div className="mb-1 text-[11px] font-bold uppercase tracking-widest text-neon">{nm(locale, g)}</div>
                            {top.map((r, i) => (
                              <div key={r.teamId} className="flex items-center gap-2 text-sm">
                                <span className="w-4 text-muted">{i + 1}</span>
                                <span className="flex-1 font-display font-bold">{w.teamById.get(r.teamId)?.short}</span>
                                <span className="font-display font-bold tabular-nums">{r.points}</span>
                              </div>
                            ))}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

type Leader = NonNullable<Awaited<ReturnType<typeof gameweekLeaders>>>["managers"][number];

function ManagerLine({ m, rank, highlight, t }: { m: Leader; rank: number | null; highlight: string; t: T }) {
  return (
    <li className="flex list-none items-center gap-2 py-1.5">
      {rank !== null && <span className={`w-4 text-center font-display text-lg font-bold ${highlight}`}>{rank}</span>}
      <Crest team={m.team} size={22} />
      <div className="min-w-0 flex-1">
        {/* dir="auto": Latin names truncate at their end even inside the Arabic layout */}
        <div dir="auto" className="truncate text-start text-sm font-semibold">{m.member.playerName}</div>
        <div className="truncate text-[11px] text-muted"><TeamLink team={m.team} /> · <bdi>{m.member.entryName}</bdi></div>
      </div>
      {m.hit > 0 && <span className="text-[10px] text-danger">−{m.hit}</span>}
      {m.chip && <span className="rounded bg-neon/15 px-1 text-[10px] text-neon">{t(`chipShort.${m.chip}` as TKey)}</span>}
      <span className={`font-display text-xl font-bold tabular-nums ${rank === null ? "text-danger" : ""}`}>{m.net}</span>
    </li>
  );
}

function SectionTitle({ title, href, link }: { title: string; href?: string; link?: string }) {
  return (
    <div className="flex items-end justify-between gap-3 border-b border-line/20 pb-2">
      <h2 className="font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">{title}</h2>
      {href && link && <Link href={href} className="text-sm text-neon hover:underline">{link}</Link>}
    </div>
  );
}

/** Headline stat card: crest, a title with a subtitle, and the number pinned to the far end (left in Arabic, right in English). */
function Highlight({ label, href, team, title, sub, value }: {
  label: string; href?: string; team?: Team | null; title: React.ReactNode; sub?: React.ReactNode; value: number | string;
}) {
  const body = (
    <div className="card flex h-full flex-col gap-2 p-4 transition hover:border-neon/60">
      <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-neon">{label}</span>
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {team !== undefined && <Crest team={team} size={44} />}
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate">{title}</div>
          {sub && <div className="truncate text-xs text-muted">{sub}</div>}
        </div>
        {/* the number is isolated, so "+50" keeps its sign in Arabic without flipping the card's layout */}
        <bdi dir="ltr" className="shrink-0 font-display text-4xl font-bold leading-none tabular-nums text-win">{value}</bdi>
      </div>
    </div>
  );
  return href ? <Link href={href} className="block h-full">{body}</Link> : body;
}
