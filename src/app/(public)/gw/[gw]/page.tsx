import Link from "next/link";
import { TeamOfWeek } from "@/components/team-of-week";
import { notFound } from "next/navigation";
import { GroupManagersCard } from "@/components/managers";
import { MatchTable } from "@/components/match-table";
import { Empty, Heading } from "@/components/ui";
import { LiveRefresh } from "@/components/public-client";
import { gameweekLeaders, getPublicWorld, groupManagersOfWeek, liveInfo, scheduledGameweeks } from "@/lib/view";
import { lbl, nm } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";

export async function generateMetadata({ params }: PageProps<"/gw/[gw]">) {
  return { title: (await getI18n()).t("c.gwLong", { n: (await params).gw }) };
}

export default async function GameweekPage({ params }: PageProps<"/gw/[gw]">) {
  const gw = Number((await params).gw);
  if (!Number.isInteger(gw) || gw < 1 || gw > 38) notFound();
  const { t, locale } = await getI18n();
  const w = await getPublicWorld();
  const gws = scheduledGameweeks(w);
  const prev = gws.filter((g) => g < gw).at(-1);
  const next = gws.find((g) => g > gw);
  const rounds = w.rounds.filter((r) => r.gameweek === gw);

  // Sections: competition -> stage round -> group (or knockout)
  const sections = rounds.flatMap((r) => {
    const stage = w.stageById.get(r.stageId)!;
    const comp = w.compById.get(stage.competitionId)!;
    const fx = w.fixtures.filter((f) => f.roundId === r.id);
    if (stage.type === "groups") {
      return w.groups
        .filter((g) => g.stageId === stage.id)
        .map((g) => ({ key: `${r.id}-${g.id}`, comp, stage, round: r, title: nm(locale, g), fx: fx.filter((f) => f.groupId === g.id) }))
        .filter((s) => s.fx.length);
    }
    return fx.length ? [{ key: `${r.id}`, comp, stage, round: r, title: lbl(locale, r), fx }] : [];
  });
  sections.sort((a, b) => a.comp.sort - b.comp.sort || a.comp.id - b.comp.id || a.stage.sort - b.stage.sort);
  const leaders = rounds.length ? await gameweekLeaders(w, gw) : null;
  // Each league gets its own team of the week once the gameweek has started.
  const leagueIds = [...new Set(sections.filter((x) => x.comp.kind === "league" && x.stage.type === "groups" && x.fx.some((f) => f.status !== "scheduled")).map((x) => x.comp.id))];
  const groupManagers = leaders ? groupManagersOfWeek(w, gw, leaders.managers) : [];

  return (
    <div className="flex flex-col gap-10">
      <Heading title={t("h.matchResults")} tags={[t("c.gwLong", { n: String(gw).padStart(2, "0") })]} />
      <LiveRefresh {...liveInfo(w, gw)} />
      <div className="flex justify-between text-sm">
        {prev ? <Link className="text-neon hover:underline" href={`/gw/${prev}`}>{t("c.prev", { label: t("c.gw", { n: prev }) })}</Link> : <span />}
        {next ? <Link className="text-neon hover:underline" href={`/gw/${next}`}>{t("c.next", { label: t("c.gw", { n: next }) })}</Link> : <span />}
      </div>
      {sections.length === 0 && <Empty>{t("gw.noMatches")}</Empty>}
      {leagueIds.length > 0 && (
        <section className="flex flex-col gap-4">
          <Heading title={t("totw.heading")} />
          <div className={`grid gap-6 ${leagueIds.length > 1 ? "lg:grid-cols-2" : ""}`}>
            {leagueIds.map((id) => <TeamOfWeek key={id} w={w} gw={gw} competitionId={id} />)}
          </div>
        </section>
      )}
      {sections.map((s) => (
        <section key={s.key} className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link href={`/c/${s.comp.slug}?stage=${s.stage.id}`} className="tag text-base">{nm(locale, s.comp)}</Link>
            <span className="tag text-base">{s.title}</span>
            {s.stage.type === "groups" && <span className="tag text-base">{lbl(locale, s.round)}</span>}
          </div>
          {!s.stage.countChips && (
            <p className="text-center text-xs text-amber">{t("c.chipsOff", { stage: nm(locale, s.stage) })}</p>
          )}
          <MatchTable w={w} fixtures={s.fx} />
        </section>
      ))}
      {groupManagers.length > 0 && (
        <section className="flex flex-col gap-4">
          <Heading title={t("wk.managersTitle", { n: gw })} />
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {groupManagers.map(({ comp, stage, group, managers }) => {
              const round = rounds.find((r) => r.stageId === stage.id);
              return (
                <GroupManagersCard key={group.id} title={`${nm(locale, comp)} · ${nm(locale, group)}`} managers={managers} limit={3}
                  moreHref={`/c/${comp.slug}?stage=${stage.id}&view=week${round ? `&round=${round.id}` : ""}`} />
              );
            })}
          </div>
          <p className="text-[11px] text-muted">{t("home.netNote")}</p>
        </section>
      )}
    </div>
  );
}
