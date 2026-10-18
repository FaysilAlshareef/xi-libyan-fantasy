import Link from "next/link";
import { notFound } from "next/navigation";
import { MatchTable } from "@/components/match-table";
import { StandingsTable } from "@/components/standings-table";
import { TieCard } from "@/components/tie-card";
import { Empty, Heading } from "@/components/ui";
import { ChipStrip, LiveRefresh } from "@/components/public-client";
import { currentGameweek, getPublicWorld, liveInfo } from "@/lib/view";
import { lbl, nm, type Locale, type T, type TKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { zonesOf } from "@/lib/world";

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

  return (
    <div className="flex flex-col gap-8">
      <Heading title={nm(locale, comp)} tags={[t(`kind.${comp.kind}` as TKey), w.season.name]} />

      {stages.length > 1 && (
        <nav className="flex flex-wrap justify-center gap-2">
          {stages.map((s) => (
            <Link
              key={s.id}
              href={`/c/${comp.slug}?stage=${s.id}`}
              scroll={false}
              aria-current={s.id === stage?.id ? "true" : undefined}
              className={`rounded-full border px-4 py-1.5 font-display text-lg font-bold uppercase tracking-wide ${s.id === stage?.id ? "border-neon bg-neon/15 text-neon" : "border-line/40 text-muted hover:text-text"}`}
            >
              {nm(locale, s)}
            </Link>
          ))}
        </nav>
      )}

      <LiveRefresh {...live} />
      {!stage && <Empty>{t("comp.noStages")}</Empty>}
      {stage && !stage.countChips && (
        <p className="text-center text-sm text-amber">{t("c.chipsOff", { stage: nm(locale, stage) })}</p>
      )}
      {stage?.type === "groups" && <GroupStage w={w} stageId={stage.id} slug={comp.slug} roundParam={sp.round} t={t} locale={locale} />}
      {stage?.type === "knockout" && <KnockoutStage w={w} stageId={stage.id} t={t} locale={locale} />}
    </div>
  );
}

function GroupStage({ w, stageId, slug, roundParam, t, locale }: { w: Awaited<ReturnType<typeof getPublicWorld>>; stageId: number; slug: string; roundParam?: string | string[]; t: T; locale: Locale }) {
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
          <ChipStrip active={round?.id} className="flex gap-1.5 overflow-x-auto scrollbar-thin pb-2">
            {rounds.map((r) => {
              const live = w.fixtures.some((f) => f.roundId === r.id && f.status === "live");
              return (
                <Link
                  key={r.id}
                  href={`/c/${slug}?stage=${stageId}&round=${r.id}`}
                  scroll={false}
                  aria-current={r.id === round?.id ? "true" : undefined}
                  className={`shrink-0 rounded-md border px-3 py-1 text-sm tabular-nums ${r.id === round?.id ? "border-neon bg-neon/15 text-neon" : live ? "border-danger/60 text-danger" : "border-line/30 text-muted hover:text-text"}`}
                  title={`${lbl(locale, r)} · ${t("c.gw", { n: r.gameweek })}`}
                >
                  {locale === "ar" ? "م" : "R"}{String(r.number).padStart(2, "0")}
                </Link>
              );
            })}
          </ChipStrip>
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

function KnockoutStage({ w, stageId, t, locale }: { w: Awaited<ReturnType<typeof getPublicWorld>>; stageId: number; t: T; locale: Locale }) {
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
