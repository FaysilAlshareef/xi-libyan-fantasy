import Link from "next/link";
import { notFound } from "next/navigation";
import { PointsChart } from "@/components/points-chart";
import { TransferList } from "@/components/transfers";
import { Crest, Empty, LiveBadge } from "@/components/ui";
import { lbl, nm, type TKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { playerAppearances, playerCareer, playerSummaries } from "@/lib/players";
import { getPublicWorld } from "@/lib/view";

async function load(idParam: string) {
  const id = Number(idParam);
  if (!Number.isInteger(id) || id <= 0) return null;
  const w = await getPublicWorld();
  const p = (await playerSummaries(w)).find((x) => x.fplEntryId === id);
  return p ? { w, p } : null;
}

export async function generateMetadata({ params }: PageProps<"/players/[id]">) {
  const r = await load((await params).id);
  return r ? { title: `${r.p.playerName || r.p.entryName} · ${r.p.team?.short ?? ""}` } : {};
}

export default async function PlayerPage({ params }: PageProps<"/players/[id]">) {
  const r = await load((await params).id);
  if (!r) notFound();
  const { w, p } = r;
  const { t, locale } = await getI18n();
  const [apps, career] = await Promise.all([playerAppearances(w, p.fplEntryId), playerCareer(p.fplEntryId)]);
  const moves = w.transfers.filter((x) => x.fplEntryId === p.fplEntryId);

  let won = 0, drawn = 0, lost = 0;
  for (const a of apps) {
    if (a.f.status !== "final" || a.mine === null || a.theirs === null) continue;
    if (a.mine > a.theirs) won++; else if (a.mine < a.theirs) lost++; else drawn++;
  }
  const chart = p.rows.map((x) => ({ gw: x.gameweek, value: x.points - x.transferCost, live: !x.isFinal }));
  const chipsUsed = p.rows.filter((x) => x.chip);

  const tiles: [string, React.ReactNode, string?][] = [
    [t("pl.sort.total"), p.total],
    [t("pl.sort.avg"), p.avg.toFixed(1)],
    [t("pl.sort.form"), p.form.toFixed(1), t("pl.formHelp")],
    [t("pl.sort.best"), p.best ? <>{p.best.net} <span className="text-xs text-muted">{t("c.gw", { n: p.best.gw })}</span></> : "–"],
    [t("pl.worst"), p.worst ? <>{p.worst.net} <span className="text-xs text-muted">{t("c.gw", { n: p.worst.gw })}</span></> : "–"],
    [t("pl.sort.hits"), p.hits ? <bdi dir="ltr" className="text-danger">−{p.hits}</bdi> : 0],
    [t("pl.matches"), apps.filter((a) => a.f.status !== "scheduled").length],
    [t("pl.record"), <span key="r" className="text-2xl"><span className="text-green">{won}</span>–{drawn}–<span className="text-danger">{lost}</span></span>, t("pl.recordHelp")],
  ];

  return (
    <div className="flex flex-col gap-8">
      <section className="panel relative flex flex-col items-center gap-5 overflow-hidden p-6 sm:flex-row sm:p-8">
        <Crest team={p.team} size={104} />
        <div className="min-w-0 text-center sm:text-start">
          <div className="text-xs uppercase tracking-widest text-neon">{t("pl.cardTag")}</div>
          <h1 dir="auto" className="chrome truncate text-4xl leading-tight sm:text-5xl">{p.playerName || `#${p.fplEntryId}`}</h1>
          <bdi className="block text-lg text-muted">{p.entryName}</bdi>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-sm sm:justify-start">
            {p.team && <Link href={`/teams/${p.team.id}`} className="tag text-sm">{p.team.short} · {nm(locale, p.team)}</Link>}
            {p.member.isCaptain && p.member.toGw === null && <span className="rounded bg-gold/20 px-2 py-0.5 text-xs font-bold text-gold">{t("team.captain")}</span>}
            {p.member.toGw !== null && <span className="rounded bg-white/10 px-2 py-0.5 text-xs">{t("pl.left")}</span>}
            <a href={`https://fantasy.premierleague.com/entry/${p.fplEntryId}/history`} target="_blank" rel="noreferrer" dir="ltr" className="text-xs text-muted hover:text-neon">FPL #{p.fplEntryId} ↗</a>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map(([k, v, help]) => (
          <div key={k} className="card p-4" title={help}>
            <div className="label">{k}</div>
            <div className="font-display text-3xl font-bold tabular-nums">{v}</div>
          </div>
        ))}
      </section>

      {chipsUsed.length > 0 && (
        <section className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">{t("pl.chips")}</span>
          {chipsUsed.map((x) => (
            <span key={x.gameweek} className="rounded bg-neon/15 px-2 py-0.5 text-neon">{t(`chip.${x.chip}` as TKey)} · {t("c.gw", { n: x.gameweek })}</span>
          ))}
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="font-display text-2xl font-bold uppercase tracking-wide">{t("team.pointsByGw")}</h2>
        {chart.length ? <PointsChart data={chart} title={t("pl.chartTitle")} /> : <Empty>{t("team.noPoints")}</Empty>}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-display text-2xl font-bold uppercase tracking-wide">{t("pl.career")}</h2>
        <ul className="card divide-y divide-line/20">
          {career.map(({ member: m, season }) => {
            const team = w.teamById.get(m.teamId);
            return (
              <li key={m.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="w-20 shrink-0 text-muted">{season.name}</span>
                <Crest team={team} size={24} />
                <Link href={`/teams/${m.teamId}`} className="font-display text-lg font-bold hover:text-neon">{team?.short ?? "?"}</Link>
                <span className="truncate text-muted">{nm(locale, team)}</span>
                <span className="ms-auto text-xs text-muted">{t("c.gw", { n: m.fromGw })}{m.toGw ? `–${m.toGw - 1}` : "+"}</span>
              </li>
            );
          })}
        </ul>
      </section>

      {moves.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-2xl font-bold uppercase tracking-wide">{t("mk.history")}</h2>
          <TransferList w={w} transfers={moves} />
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="font-display text-2xl font-bold uppercase tracking-wide">{t("pl.appearances")}</h2>
        {apps.length === 0 ? <Empty>{t("pl.noApps")}</Empty> : (
          <div className="card divide-y divide-line/20">
            {apps.map((a) => {
              const round = w.roundById.get(a.f.roundId)!;
              const comp = w.compById.get(a.competitionId)!;
              const mineTeam = w.teamById.get(a.teamId);
              const opp = w.teamById.get(a.oppId);
              const res = a.mine === null || a.theirs === null || a.f.status !== "final" ? null : a.mine > a.theirs ? "W" : a.mine < a.theirs ? "L" : "D";
              return (
                <Link key={`${a.f.id}:${a.teamId}`} href={`/match/${a.f.id}`} className="flex items-center gap-3 px-3 py-2 text-sm hover:bg-white/[0.03]">
                  <span className="w-14 shrink-0 text-muted">{t("c.gw", { n: a.gw })}</span>
                  <span className="hidden w-44 truncate text-muted sm:block">{nm(locale, comp)} · {lbl(locale, round)}</span>
                  <Crest team={mineTeam} size={20} />
                  <span className="text-muted">{t("c.vs")}</span>
                  <Crest team={opp} size={20} />
                  <span className="flex-1 font-display text-lg font-bold">{opp?.short ?? t("c.tbd")}</span>
                  <span dir="ltr" className="font-display tabular-nums text-muted">{locale === "ar" ? `${a.theirs ?? "–"} : ${a.mine ?? "–"}` : `${a.mine ?? "–"} : ${a.theirs ?? "–"}`}</span>
                  <span className="w-12 text-end font-display text-xl font-bold tabular-nums" title={t("pl.pointsInMatch")}>{a.points ?? "–"}</span>
                  <span className="w-10 text-end">
                    {a.f.status === "live" ? <LiveBadge label="" /> : res && (
                      <span className={`rounded px-1.5 py-0.5 text-xs font-bold ${res === "W" ? "bg-green/80 text-black" : res === "L" ? "bg-danger/80" : "bg-white/25"}`}>{t(`form.${res}`)}</span>
                    )}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
