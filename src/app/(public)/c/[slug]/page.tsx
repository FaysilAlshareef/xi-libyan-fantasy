import Link from "next/link";
import { RaceView } from "@/components/race";
import { TeamOfWeek } from "@/components/team-of-week";
import { notFound } from "next/navigation";
import { ManagerTotalsTable } from "@/components/manager-totals";
import { GroupManagersCard } from "@/components/managers";
import { MatchTable } from "@/components/match-table";
import { StandingsTable } from "@/components/standings-table";
import { TieCard } from "@/components/tie-card";
import { Empty, Heading } from "@/components/ui";
import { WeekPointsTable } from "@/components/week-table";
import { ChipStrip, LiveRefresh } from "@/components/public-client";
import { competitionManagerTotals, sortTotals, type ManagerSort } from "@/lib/managers";
import { currentGameweek, gameweekLeaders, getPublicWorld, groupManagersOfWeek, liveInfo } from "@/lib/view";
import { lbl, nm, type Locale, type T, type TKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { zonesOf, type World } from "@/lib/world";

type View = "standings" | "week" | "race" | "managers";
type Query = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Link within the competition page, keeping the query small and readable. */
function compHref(slug: string, q: Record<string, string | number | undefined>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== "") p.set(k, String(v));
  const qs = p.toString();
  return `/c/${slug}${qs ? `?${qs}` : ""}`;
}

export default async function CompetitionPage({ params, searchParams }: PageProps<"/c/[slug]">) {
  const { slug } = await params;
  const sp = await searchParams;
  const { t, locale } = await getI18n();
  const w = await getPublicWorld();
  const comp = w.competitions.find((c) => c.slug === slug);
  if (!comp) notFound();
  const stages = w.stages.filter((s) => s.competitionId === comp.id);

  // Default stage: the latest one that has started, else the first.
  const started = stages.filter((s) => w.rounds.some((r) => r.stageId === s.id && w.fixtures.some((f) => f.roundId === r.id && f.status !== "scheduled")));
  const stage = stages.find((s) => String(s.id) === sp.stage) ?? started.at(-1) ?? stages[0];
  const live = liveInfo(w, await currentGameweek(w));
  const requested = one(sp.view);
  const view: View = requested === "managers" ? "managers" : (requested === "week" || requested === "race") && stage?.type === "groups" ? requested : "standings";
  const views: { v: View; label: string; href: string }[] = [
    { v: "standings", label: stage?.type === "knockout" ? t("cv.knockout") : t("cv.standings"), href: compHref(comp.slug, { stage: stage?.id }) },
    ...(stage?.type === "groups" ? [
      { v: "week" as const, label: t("cv.week"), href: compHref(comp.slug, { stage: stage.id, view: "week" }) },
      { v: "race" as const, label: t("cv.race"), href: compHref(comp.slug, { stage: stage.id, view: "race" }) },
    ] : []),
    { v: "managers", label: t("cv.managers"), href: compHref(comp.slug, { stage: stage?.id, view: "managers" }) },
  ];

  return (
    <div className="flex flex-col gap-8">
      <Heading title={nm(locale, comp)} tags={[t(`kind.${comp.kind}` as TKey), w.season.name]} />

      {stages.length > 1 && view !== "managers" && (
        <nav className="flex flex-wrap justify-center gap-2">
          {stages.map((s) => (
            <Link
              key={s.id}
              href={compHref(comp.slug, { stage: s.id, view: (view === "week" || view === "race") && s.type === "groups" ? view : undefined })}
              scroll={false}
              aria-current={s.id === stage?.id ? "true" : undefined}
              className={`rounded-full border px-4 py-1.5 font-display text-lg font-bold uppercase tracking-wide ${s.id === stage?.id ? "border-neon bg-neon/15 text-neon" : "border-line/40 text-muted hover:text-text"}`}
            >
              {nm(locale, s)}
            </Link>
          ))}
        </nav>
      )}

      {stage && (
        <nav aria-label={t("cv.views")} className="mx-auto flex w-full max-w-md rounded-xl border border-line/40 bg-black/20 p-1">
          {views.map((x) => (
            <Link key={x.v} href={x.href} scroll={false} aria-current={x.v === view ? "page" : undefined}
              className={`flex-1 rounded-lg px-3 py-1.5 text-center text-sm font-semibold transition ${x.v === view ? "bg-neon/15 text-neon shadow-[inset_0_0_0_1px_var(--neon)]" : "text-muted hover:text-text"}`}>
              {x.label}
            </Link>
          ))}
        </nav>
      )}

      <LiveRefresh {...live} />
      {!stage && <Empty>{t("comp.noStages")}</Empty>}
      {stage && view !== "managers" && !stage.countChips && (
        <p className="text-center text-sm text-amber">{t("c.chipsOff", { stage: nm(locale, stage) })}</p>
      )}
      {view === "standings" && stage?.type === "groups" && <GroupStage w={w} stageId={stage.id} slug={comp.slug} roundParam={one(sp.round)} t={t} locale={locale} />}
      {view === "standings" && stage?.type === "knockout" && <KnockoutStage w={w} stageId={stage.id} t={t} locale={locale} />}
      {view === "week" && stage && <WeekView w={w} stageId={stage.id} slug={comp.slug} sp={sp} t={t} locale={locale} />}
      {view === "race" && stage && <RaceView w={w} stageId={stage.id} t={t} locale={locale} />}
      {view === "managers" && stage && <ManagersView w={w} competitionId={comp.id} slug={comp.slug} stageId={stage.id} sp={sp} t={t} locale={locale} />}
    </div>
  );
}

function GroupStage({ w, stageId, slug, roundParam, t, locale }: { w: World; stageId: number; slug: string; roundParam?: string; t: T; locale: Locale }) {
  const stage = w.stageById.get(stageId)!;
  const groups = w.groups.filter((g) => g.stageId === stageId);
  const rounds = w.rounds.filter((r) => r.stageId === stageId).sort((a, b) => a.number - b.number);
  const played = rounds.filter((r) => w.fixtures.some((f) => f.roundId === r.id && f.status !== "scheduled"));
  const round = rounds.find((r) => String(r.id) === roundParam) ?? played.at(-1) ?? rounds[0];
  const zones = zonesOf(stage);

  return (
    <>
      {/* big groups get the full width (each splits in two halves); small cup groups sit two per row */}
      <section className={`grid gap-6 ${groups.length > 1 && groups.every((g) => w.groupTeams.filter((x) => x.groupId === g.id).length < 10) ? "lg:grid-cols-2" : ""}`}>
        {groups.map((g) => (
          <StandingsTable key={g.id} w={w} groupId={g.id} zones={zones} title={nm(locale, g)} />
        ))}
        {groups.length === 0 && <Empty>{t("comp.noGroups")}</Empty>}
      </section>

      {rounds.length > 0 && (
        <section className="flex flex-col gap-5">
          <Heading title={t("h.matchResults")} tags={round ? [lbl(locale, round), t("c.gwLong", { n: round.gameweek })] : []} />
          <RoundChips w={w} stageId={stageId} active={round?.id} href={(id) => compHref(slug, { stage: stageId, round: id })} t={t} locale={locale} />
          {round &&
            groups.map((g) => {
              const fx = w.fixtures.filter((f) => f.roundId === round.id && f.groupId === g.id);
              if (!fx.length) return null;
              return (
                <div key={g.id} className="flex flex-col gap-3">
                  {groups.length > 1 && <div className="text-center"><span className="tag">{nm(locale, g)}</span></div>}
                  <MatchTable w={w} fixtures={fx} />
                </div>
              );
            })}
        </section>
      )}
    </>
  );
}

function KnockoutStage({ w, stageId, t, locale }: { w: World; stageId: number; t: T; locale: Locale }) {
  const ties = w.ties.filter((t) => t.stageId === stageId);
  const rounds = w.rounds.filter((r) => r.stageId === stageId).sort((a, b) => a.gameweek - b.gameweek);
  return (
    <div className="flex flex-col gap-8">
      {rounds.length > 0 && (
        <div className="flex flex-wrap justify-center gap-2 text-sm text-muted">
          {rounds.map((r) => (
            <Link key={r.id} href={`/gw/${r.gameweek}`} className="rounded-md border border-line/30 px-3 py-1 hover:text-neon">
              {lbl(locale, r)} · {t("c.gw", { n: r.gameweek })}
            </Link>
          ))}
        </div>
      )}
      {ties.length === 0 ? (
        <Empty>{t("ko.noTies")}</Empty>
      ) : (
        <div className={`grid gap-4 ${ties.length > 1 ? "md:grid-cols-2" : "mx-auto w-full max-w-lg"}`}>
          {ties.map((t) => <TieCard key={t.id} w={w} tie={t} />)}
        </div>
      )}
      {rounds.map((r) => {
        const fx = w.fixtures.filter((f) => f.roundId === r.id);
        if (!fx.length) return null;
        return (
          <section key={r.id} className="flex flex-col gap-3">
            <div className="text-center"><span className="tag">{lbl(locale, r)} · {t("c.gw", { n: r.gameweek })}</span></div>
            <MatchTable w={w} fixtures={fx} />
          </section>
        );
      })}
    </div>
  );
}

/** Rounds of a group stage as chips; the selected one stays centred. */
function RoundChips({ w, stageId, active, href, t, locale }: { w: World; stageId: number; active?: number; href: (roundId: number) => string; t: T; locale: Locale }) {
  const rounds = w.rounds.filter((r) => r.stageId === stageId).sort((a, b) => a.number - b.number);
  return (
    <ChipStrip active={active} className="flex gap-1.5 overflow-x-auto scrollbar-thin pb-2">
      {rounds.map((r) => {
        const live = w.fixtures.some((f) => f.roundId === r.id && f.status === "live");
        return (
          <Link
            key={r.id}
            href={href(r.id)}
            scroll={false}
            aria-current={r.id === active ? "true" : undefined}
            className={`shrink-0 rounded-md border px-3 py-1 text-sm tabular-nums ${r.id === active ? "border-neon bg-neon/15 text-neon" : live ? "border-danger/60 text-danger" : "border-line/30 text-muted hover:text-text"}`}
            title={`${lbl(locale, r)} · ${t("c.gw", { n: r.gameweek })}`}
          >
            {locale === "ar" ? "م" : "R"}{String(r.number).padStart(2, "0")}
          </Link>
        );
      })}
    </ChipStrip>
  );
}

/** One round of a group stage: the table after it (or that week's points), its managers by group and its matches. */
async function WeekView({ w, stageId, slug, sp, t, locale }: { w: World; stageId: number; slug: string; sp: Query; t: T; locale: Locale }) {
  const stage = w.stageById.get(stageId)!;
  const groups = w.groups.filter((g) => g.stageId === stageId);
  const rounds = w.rounds.filter((r) => r.stageId === stageId).sort((a, b) => a.number - b.number);
  const played = rounds.filter((r) => w.fixtures.some((f) => f.roundId === r.id && f.status !== "scheduled"));
  const round = rounds.find((r) => String(r.id) === one(sp.round)) ?? played.at(-1) ?? rounds[0];
  if (!round) return <Empty>{t("wk.noRounds")}</Empty>;
  const table = one(sp.table) === "after" ? "after" : "points";
  const zones = zonesOf(stage);
  const leaders = await gameweekLeaders(w, round.gameweek, stage.countChips);
  const byGroup = new Map(groupManagersOfWeek(w, round.gameweek, leaders.managers, stage.competitionId)
    .filter((x) => x.stage.id === stageId).map((x) => [x.group.id, x.managers]));
  const href = (q: { round?: number; table?: string }) =>
    compHref(slug, { stage: stageId, view: "week", round: q.round ?? round.id, table: (q.table ?? table) === "after" ? "after" : undefined });
  const wide = groups.length > 1 && groups.every((g) => w.groupTeams.filter((x) => x.groupId === g.id).length < 10);
  const isPlayed = played.includes(round);

  return (
    <>
      <div className="flex flex-col gap-4">
        <RoundChips w={w} stageId={stageId} active={round.id} href={(id) => href({ round: id })} t={t} locale={locale} />
        <Heading title={lbl(locale, round)} tags={[t("c.gwLong", { n: round.gameweek })]} />
        {isPlayed && <TeamOfWeek w={w} gw={round.gameweek} competitionId={stage.competitionId} />}
        <div className="flex justify-center">
          <div className="inline-flex rounded-lg border border-line/40 p-0.5 text-sm">
            {(["points", "after"] as const).map((k) => (
              <Link key={k} href={href({ table: k })} scroll={false} aria-current={table === k ? "true" : undefined}
                className={`rounded-md px-3 py-1 ${table === k ? "bg-neon/15 text-neon" : "text-muted hover:text-text"}`}>
                {k === "points" ? t("wk.points") : t("wk.after", { round: lbl(locale, round) })}
              </Link>
            ))}
          </div>
        </div>
      </div>

      <section className={`grid gap-6 ${wide ? "lg:grid-cols-2" : ""}`}>
        {groups.map((g) =>
          table === "after"
            ? <StandingsTable key={g.id} w={w} groupId={g.id} zones={zones} title={nm(locale, g)} upToGameweek={round.gameweek} />
            : <WeekPointsTable key={g.id} w={w} groupId={g.id} roundId={round.id} title={nm(locale, g)} />,
        )}
      </section>

      <section className="flex flex-col gap-4">
        <Heading title={t("wk.managersTitle", { n: round.gameweek })} />
        {!isPlayed || byGroup.size === 0 ? (
          <Empty>{t("wk.noManagers")}</Empty>
        ) : (
          <>
            <div className={`grid gap-4 ${byGroup.size > 1 ? "md:grid-cols-2" : "mx-auto w-full max-w-xl"}`}>
              {groups.filter((g) => byGroup.has(g.id)).map((g) => (
                <GroupManagersCard key={g.id} title={nm(locale, g)} managers={byGroup.get(g.id)!} />
              ))}
            </div>
            <p className="text-[11px] text-muted">{t("home.netNote")}{!stage.countChips ? ` · ${t("wk.noChips")}` : ""}</p>
          </>
        )}
      </section>

      <section className="flex flex-col gap-4">
        <Heading title={t("h.matchResults")} />
        {groups.map((g) => {
          const fx = w.fixtures.filter((f) => f.roundId === round.id && f.groupId === g.id);
          if (!fx.length) return null;
          return (
            <div key={g.id} className="flex flex-col gap-3">
              {groups.length > 1 && <div className="text-center"><span className="tag">{nm(locale, g)}</span></div>}
              <MatchTable w={w} fixtures={fx} />
            </div>
          );
        })}
      </section>
    </>
  );
}

/** Every manager's points in this competition, filterable by group and sortable by column. */
async function ManagersView({ w, competitionId, slug, stageId, sp, t, locale }: { w: World; competitionId: number; slug: string; stageId: number; sp: Query; t: T; locale: Locale }) {
  const groupStages = w.stages.filter((s) => s.competitionId === competitionId && s.type === "groups");
  const groups = w.groups.filter((g) => groupStages.some((s) => s.id === g.stageId));
  const group = groups.find((g) => String(g.id) === one(sp.group));
  const sortParam = one(sp.sort);
  const sort: ManagerSort = sortParam === "avg" || sortParam === "best" || sortParam === "hits" ? sortParam : "total";
  const all = await competitionManagerTotals(w, competitionId);
  const inGroup = group ? new Set(w.groupTeams.filter((gt) => gt.groupId === group.id).map((gt) => gt.teamId)) : null;
  const rows = sortTotals(inGroup ? all.filter((r) => inGroup.has(r.team.id)) : all, sort);
  const href = (q: { group?: number | null; sort?: ManagerSort }) => compHref(slug, {
    stage: stageId, view: "managers",
    group: q.group === null ? undefined : (q.group ?? group?.id),
    sort: (q.sort ?? sort) === "total" ? undefined : (q.sort ?? sort),
  });
  const groupLabel = (g: (typeof groups)[number]) => {
    const st = w.stageById.get(g.stageId)!;
    return groupStages.length > 1 ? `${nm(locale, st)} · ${nm(locale, g)}` : nm(locale, g);
  };

  return (
    <section className="flex flex-col gap-4">
      <p className="text-center text-sm text-muted">{t("mt.help")}</p>
      {groups.length > 1 && (
        <div className="flex flex-wrap justify-center gap-1.5">
          {[{ id: null as number | null, label: t("mt.allGroups") }, ...groups.map((g) => ({ id: g.id as number | null, label: groupLabel(g) }))].map((x) => {
            const active = (group?.id ?? null) === x.id;
            return (
              <Link key={x.id ?? "all"} href={href({ group: x.id })} scroll={false} aria-current={active ? "true" : undefined}
                className={`rounded-full border px-3 py-1 text-sm ${active ? "border-neon bg-neon/15 text-neon" : "border-line/40 text-muted hover:text-text"}`}>
                {x.label}
              </Link>
            );
          })}
        </div>
      )}
      {rows.length === 0 ? <Empty>{t("mt.empty")}</Empty> : (
        <>
          <ManagerTotalsTable rows={rows} sort={sort} sortHref={(s) => href({ sort: s })} />
          <p className="text-[11px] text-muted">{t("c.managersCount", { n: rows.length })} · {t("mt.sortHint")}</p>
        </>
      )}
    </section>
  );
}
