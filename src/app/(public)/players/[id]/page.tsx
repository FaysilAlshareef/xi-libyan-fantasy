import Link from "next/link";
import { notFound } from "next/navigation";
import { PlayerCard, flagOf, plBadge } from "@/components/player-card";
import { PointsChart } from "@/components/points-chart";
import { RankChart } from "@/components/rank-chart";
import { TransferList } from "@/components/transfers";
import { Crest, Empty, LiveBadge } from "@/components/ui";
import { memo } from "@/lib/cache";
import { fmtDate, fmtNum, lbl, nm, type Locale, type TKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { RATING_KEYS, RATING_WEIGHTS, playerAppearances, playerCareer, playerSummaries, type RatingKey } from "@/lib/players";
import { syncProfiles } from "@/lib/sync";
import { getPublicWorld } from "@/lib/view";
import type { World } from "@/lib/world";

async function load(idParam: string) {
  const id = Number(idParam);
  if (!Number.isInteger(id) || id <= 0) return null;
  const w = await getPublicWorld();
  let p = (await playerSummaries(w)).find((x) => x.fplEntryId === id);
  // No FPL profile yet (the daily sync adds them): fetch his once now, at most every 10 minutes.
  if (p && !p.profile && w.season.isCurrent) {
    await memo(`profile-try:${id}`, () => syncProfiles([id]).catch(() => ""));
    p = (await playerSummaries(await getPublicWorld())).find((x) => x.fplEntryId === id) ?? p;
  }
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
      <section className="grid items-center gap-8 md:grid-cols-[auto_1fr]">
        <div className="flex justify-center"><PlayerCard p={p} size="lg" link={false} /></div>
        <div className="flex min-w-0 flex-col gap-4 text-center md:text-start">
          <div>
            <div className="text-xs uppercase tracking-widest text-neon">{t("pl.cardTag")}</div>
            <h1 dir="auto" className="chrome text-4xl leading-tight sm:text-5xl">{p.playerName || `#${p.fplEntryId}`}</h1>
            <bdi className="block text-lg text-muted">{p.entryName}</bdi>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 text-sm md:justify-start">
            {p.team && <Link href={`/teams/${p.team.id}`} className="tag text-sm">{p.team.short} · {nm(locale, p.team)}</Link>}
            {p.member.isCaptain && p.member.toGw === null && <span className="rounded bg-gold/20 px-2 py-0.5 text-xs font-bold text-gold">{t("team.captain")}</span>}
            {p.member.toGw !== null && <span className="rounded bg-white/10 px-2 py-0.5 text-xs">{t("pl.left")}</span>}
            <a href={`https://fantasy.premierleague.com/entry/${p.fplEntryId}/history`} target="_blank" rel="noreferrer" dir="ltr" className="text-xs text-muted hover:text-neon">FPL #{p.fplEntryId} ↗</a>
          </div>
          <FplHighlights p={p} w={w} locale={locale} t={t} />
        </div>
      </section>

      <RatingBreakdown p={p} locale={locale} t={t} />

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map(([k, v, help]) => (
          <div key={k} className="card p-4" title={help}>
            <div className="label">{k}</div>
            <div className="font-display text-3xl font-bold tabular-nums">{v}</div>
          </div>
        ))}
      </section>

      <FplDetails p={p} locale={locale} t={t} />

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

type Summary = NonNullable<Awaited<ReturnType<typeof load>>>["p"];
type Tr = Awaited<ReturnType<typeof getI18n>>["t"];

/** "Top 0.4%" from a rank out of a count. */
function topShare(rank: number | null | undefined, count: number | null | undefined) {
  if (!rank || !count) return null;
  const pct = (rank / count) * 100;
  return pct < 1 ? pct.toFixed(2) : pct < 10 ? pct.toFixed(1) : Math.round(pct).toString();
}

/** Country name in the page's language from its ISO code ("LY" → ليبيا), else FPL's English name. */
function countryName(locale: Locale, iso: string | null, fallback: string | null) {
  try {
    if (iso) return new Intl.DisplayNames([locale], { type: "region" }).of(iso.toUpperCase()) ?? fallback;
  } catch { /* unknown code */ }
  return fallback;
}

/** A Premier League club in the page's language: our team with the same badge has its Arabic name. */
function clubName(w: World, locale: Locale, code: number | null, fallback: string | null) {
  if (!code) return fallback;
  const team = w.teams.find((x) => x.logoUrl?.endsWith(`/t${code}.png`));
  return team ? nm(locale, team) : fallback;
}

/** Each card rating next to the number it came from and what it adds to the overall. */
function RatingBreakdown({ p, locale, t }: { p: Summary; locale: Locale; t: Tr }) {
  const r = p.ratings;
  const one = (v: number) => v.toFixed(1);
  const basisText = (k: RatingKey) => {
    const b = r.basis[k];
    if (b.value === null) return k === "rnk" && p.gws ? t("rt.noRank") : k === "ben" && p.gws ? t("rt.noBench") : t("rt.notPlayed");
    return t(`rt.basis.${k}` as TKey, { v: k === "rnk" ? fmtNum(locale, b.value) : one(b.value) });
  };
  const league = (k: RatingKey) => {
    const b = r.basis[k];
    if (k === "rnk" && b.value !== null) {
      const top = topShare(b.value, p.profile?.overallCount);
      return top ? t("fp.top", { pct: top }) : "";
    }
    return b.beat === null ? "" : t("rt.beat", { pct: Math.round(b.beat * 100) });
  };
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-2xl font-bold uppercase tracking-wide">{t("rt.breakdown")}</h2>
        <Link href="/players/ratings" className="text-sm text-neon hover:underline">ⓘ {t("rt.link")}</Link>
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs uppercase tracking-wider text-muted">
              <th className="px-3 py-2 text-start">{t("rt.colRating")}</th>
              <th className="px-3 py-2 text-start">{t("rt.colBasis")}</th>
              <th className="hidden px-3 py-2 text-start sm:table-cell">{t("rt.colLeague")}</th>
              <th className="hidden px-3 py-2 text-end sm:table-cell">{t("rt.colWeight")}</th>
              <th className="px-3 py-2 text-end">{t("rt.colAdds")}</th>
            </tr>
          </thead>
          <tbody>
            {RATING_KEYS.map((k) => (
              <tr key={k} className="border-t border-line/15 align-top">
                <td className="px-3 py-2">
                  <div className="flex items-baseline gap-2">
                    <span className="w-8 font-display text-xl font-extrabold tabular-nums">{r[k]}</span>
                    <span className="font-display font-bold text-neon">{t(`card.${k}` as TKey)}</span>
                    {locale === "en" && <span className="hidden text-muted md:inline">{t(`rt.${k}.name` as TKey)}</span>}
                  </div>
                  <div className="mt-1 h-1 w-16 overflow-hidden sm:w-28 rounded-full bg-white/10">
                    <div className="h-full bg-neon" style={{ width: `${((r[k] - 40) / 59) * 100}%` }} />
                  </div>
                </td>
                <td className="px-2 py-2 sm:px-3"><bdi>{basisText(k)}</bdi><div className="text-xs text-muted sm:hidden">{league(k)}</div></td>
                <td className="hidden px-3 py-2 text-muted sm:table-cell">{league(k)}</td>
                <td className="hidden px-3 py-2 text-end tabular-nums text-muted sm:table-cell">{Math.round(RATING_WEIGHTS[k] * 100)}%</td>
                <td className="px-3 py-2 text-end font-display text-base font-bold tabular-nums">
                  {(RATING_WEIGHTS[k] * r[k]).toFixed(1)}
                  <div className="font-sans text-[11px] font-normal text-muted sm:hidden">{t("rt.colWeight")} {Math.round(RATING_WEIGHTS[k] * 100)}%</div>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-line/40">
              <td colSpan={2} className="px-3 py-2 font-display text-base font-bold">{t("rt.total")}</td>
              <td className="hidden sm:table-cell" />
              <td className="hidden sm:table-cell" />
              <td className="px-3 py-2 text-end font-display text-2xl font-extrabold tabular-nums text-neon">{r.overall}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

/** Global, country and club rank next to the card. */
function FplHighlights({ p, w, locale, t }: { p: Summary; w: World; locale: Locale; t: Tr }) {
  const f = p.profile;
  if (!f) return <p className="text-sm text-muted">{t("fp.pending")}</p>;
  const club = plBadge(f.favouriteCode);
  const country = countryName(locale, f.regionIso, f.regionName);
  const clubLabel = clubName(w, locale, f.favouriteCode, f.favouriteClub);
  const items = [
    { label: t("fp.globalRank"), icon: <span aria-hidden>🌍</span>, rank: f.overallRank, count: f.overallCount },
    { label: country ? t("fp.countryRank", { country }) : t("fp.countryRankPlain"), icon: <span aria-hidden>{flagOf(f.regionIso) ?? "🏳️"}</span>, rank: f.countryRank, count: f.countryCount },
    { label: clubLabel ? t("fp.clubRank", { club: clubLabel }) : t("fp.clubRankPlain"), icon: club ? <Crest team={{ id: 0, short: "", logoUrl: club }} size={20} /> : null, rank: f.clubRank, count: f.clubCount },
  ].filter((x) => x.rank);
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {items.map((x) => {
        const top = topShare(x.rank, x.count);
        return (
          <div key={x.label} className="panel flex flex-col gap-1 p-4 text-start">
            <div className="flex items-center gap-2 text-xs tracking-wide text-muted">{x.icon}<span className="truncate">{x.label}</span></div>
            <div className="font-display text-3xl font-bold tabular-nums" dir="ltr">{fmtNum(locale, x.rank!)}</div>
            <div className="text-xs text-muted">
              {x.count ? t("fp.ofCount", { n: fmtNum(locale, x.count) }) : ""}{top ? <> · <span className="text-neon">{t("fp.top", { pct: top })}</span></> : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Everything else FPL knows: value, transfers, bench points, rank over the season, past seasons. */
function FplDetails({ p, locale, t }: { p: Summary; locale: Locale; t: Tr }) {
  const f = p.profile;
  if (!f) return null;
  const history = JSON.parse(f.historyJson) as { gw: number; rank: number | null; overallRank: number | null; value: number | null; bench: number; transfers: number }[];
  const past = (JSON.parse(f.pastJson) as { season: string; points: number; rank: number }[]).slice().reverse();
  const ranked = history.filter((h) => h.overallRank);
  const bestRank = ranked.reduce<(typeof ranked)[number] | null>((b, h) => (!b || h.overallRank! < b.overallRank! ? h : b), null);
  const bestGwRank = history.filter((h) => h.rank).reduce<(typeof history)[number] | null>((b, h) => (!b || h.rank! < b.rank! ? h : b), null);
  const money = (v: number | null) => (v === null ? "–" : `£${(v / 10).toFixed(1)}m`);
  const tiles: [string, React.ReactNode, string?][] = [
    [t("fp.fplPoints"), f.overallPoints !== null ? fmtNum(locale, f.overallPoints) : "–"],
    [t("fp.gwRank"), f.eventRank ? fmtNum(locale, f.eventRank) : "–"],
    [t("fp.bestRank"), bestRank ? <>{fmtNum(locale, bestRank.overallRank!)} <span className="text-xs text-muted">{t("c.gw", { n: bestRank.gw })}</span></> : "–"],
    [t("fp.bestGwRank"), bestGwRank ? <>{fmtNum(locale, bestGwRank.rank!)} <span className="text-xs text-muted">{t("c.gw", { n: bestGwRank.gw })}</span></> : "–"],
    [t("fp.value"), <bdi key="v" dir="ltr">{money(f.value)}</bdi>],
    [t("fp.bank"), <bdi key="b" dir="ltr">{money(f.bank)}</bdi>],
    [t("fp.transfers"), f.totalTransfers ?? "–"],
    [t("fp.bench"), f.benchPoints ?? "–", t("fp.benchHelp")],
    [t("fp.years"), f.yearsActive ?? "–", t("fp.yearsHelp")],
    [t("fp.started"), f.startedEvent ? t("c.gw", { n: f.startedEvent }) : "–"],
  ];
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-2xl font-bold uppercase tracking-wide">{t("fp.title")}</h2>
        <span className="text-xs text-muted">{t("fp.updated", { at: fmtDate(locale, f.updatedAt, { dateStyle: "medium", timeStyle: "short" }) })}</span>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {tiles.map(([k, v, help]) => (
          <div key={k} className="card p-3" title={help}>
            <div className="label">{k}</div>
            <div className="font-display text-2xl font-bold tabular-nums">{v}</div>
          </div>
        ))}
      </div>
      {ranked.length > 1 && <RankChart data={ranked.map((h) => ({ gw: h.gw, rank: h.overallRank! }))} title={t("fp.rankChart")} locale={locale} />}
      {past.length > 0 && (
        <div className="card overflow-x-auto">
          <div className="px-3 pt-3 text-sm font-semibold">{t("fp.past")}</div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs uppercase tracking-wider text-muted">
                <th className="px-3 py-2 text-start">{t("fp.season")}</th>
                <th className="px-3 py-2 text-end">{t("fp.points")}</th>
                <th className="px-3 py-2 text-end">{t("fp.globalRank")}</th>
              </tr>
            </thead>
            <tbody>
              {past.map((x) => (
                <tr key={x.season} className="border-t border-line/15">
                  <td className="px-3 py-2 font-display text-base font-bold">{x.season}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{fmtNum(locale, x.points)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{fmtNum(locale, x.rank)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
