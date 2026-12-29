import Link from "next/link";
import type { Fixture, Team } from "@/db/schema";
import { lbl, nm, ordinalEn, type Locale, type T } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { matchWinner } from "@/lib/standings";
import { groupTable, type World } from "@/lib/world";
import { FavoriteButton, FavoritePicker } from "./public-client";
import { MatchRuleNotes } from "./violations";
import { Crest, LiveBadge } from "./ui";

/** One line per match: crest, team, score – score, team, crest. Flex keeps home on the reading side in RTL too. */
export function MatchMini({ w, f, t, fav, big = false, left }: { w: World; f: Fixture; t: T; fav?: number | null; big?: boolean; left?: { home: number; away: number } }) {
  const home = f.homeTeamId ? w.teamById.get(f.homeTeamId) : null;
  const away = f.awayTeamId ? w.teamById.get(f.awayTeamId) : null;
  const winnerId = matchWinner(f);
  const homeWon = !!winnerId && winnerId === f.homeTeamId;
  const awayWon = !!winnerId && winnerId === f.awayTeamId;
  const mine = !!fav && (f.homeTeamId === fav || f.awayTeamId === fav);
  const crest = big ? 30 : 22;
  const name = big ? "text-xl sm:text-2xl" : "text-base";
  const side = (team: Team | null | undefined, won: boolean, end: boolean) => (
    <span className={`flex min-w-0 flex-1 items-center gap-2 ${end ? "flex-row-reverse text-end" : ""}`}>
      <Crest team={team} size={crest} />
      <span className={`truncate font-display font-bold ${name} ${won ? "text-win" : ""} ${team && team.id === fav ? "underline decoration-gold decoration-2 underline-offset-4" : ""}`}>
        {team?.short ?? t("c.tbd")}
      </span>
    </span>
  );
  const row = (
    <>
      {side(home, homeWon, false)}
      <span className={`flex shrink-0 items-center gap-1 font-display font-bold tabular-nums ${big ? "text-2xl sm:text-3xl" : "text-lg"}`}>
        <span dir="ltr" className={`min-w-[2.2ch] text-center ${homeWon ? "text-win" : ""}`}>{f.homeScore ?? "–"}</span>
        <span className="text-muted">:</span>
        <span dir="ltr" className={`min-w-[2.2ch] text-center ${awayWon ? "text-win" : ""}`}>{f.awayScore ?? "–"}</span>
      </span>
      {side(away, awayWon, true)}
      <span className="w-9 shrink-0 text-end text-[10px] font-bold uppercase">
        {f.status === "live" ? <LiveBadge label="" /> : f.status === "final" ? <span className="text-green">{t("c.ft")}</span> : null}
      </span>
    </>
  );
  const cls = `rounded-lg px-2 py-1.5 transition hover:bg-white/[0.05] ${mine ? "bg-gold/[0.08] ring-1 ring-gold/40" : ""}`;
  if (!left) return <Link href={`/match/${f.id}`} className={`flex items-center gap-2 ${cls}`}>{row}</Link>;
  // Live centre: players each side still has to play, under the score.
  return (
    <Link href={`/match/${f.id}`} className={`flex flex-col ${cls}`}>
      <span className="flex items-center gap-2">{row}</span>
      <span className="flex items-center justify-center gap-2 text-[11px] text-muted" title={t("live.leftHelp")}>
        <span className={`tabular-nums ${left.home ? "text-text" : ""}`}>{left.home}</span>
        <span>{t("live.left")}</span>
        <span className={`tabular-nums ${left.away ? "text-text" : ""}`}>{left.away}</span>
      </span>
    </Link>
  );
}

type Block = { key: string; title: string; href: string; fx: Fixture[] };

/** A gameweek's matches split by competition, then by group (or knockout round), each with a link to its table. */
export async function GameweekMatches({ w, gw, fav, left }: { w: World; gw: number; fav: number | null; left?: Map<number, { home: number; away: number }> }) {
  const { t, locale } = await getI18n();
  const rounds = w.rounds.filter((r) => r.gameweek === gw);
  const comps = new Map<number, { comp: World["competitions"][number]; blocks: Block[] }>();
  for (const r of rounds) {
    const stage = w.stageById.get(r.stageId)!;
    const comp = w.compById.get(stage.competitionId)!;
    const fx = w.fixtures.filter((f) => f.roundId === r.id);
    if (!fx.length) continue;
    if (!comps.has(comp.id)) comps.set(comp.id, { comp, blocks: [] });
    const blocks = comps.get(comp.id)!.blocks;
    if (stage.type === "groups") {
      for (const g of w.groups.filter((x) => x.stageId === stage.id)) {
        const gfx = fx.filter((f) => f.groupId === g.id);
        if (gfx.length) blocks.push({ key: `${r.id}-${g.id}`, title: nm(locale, g), href: `/c/${comp.slug}?stage=${stage.id}`, fx: gfx });
      }
    } else {
      blocks.push({ key: `${r.id}`, title: `${nm(locale, stage)} · ${lbl(locale, r)}`, href: `/c/${comp.slug}?stage=${stage.id}`, fx });
    }
  }
  const list = [...comps.values()].sort((a, b) => a.comp.sort - b.comp.sort || a.comp.id - b.comp.id);
  if (!list.length) return null;
  return (
    <div className="flex flex-col gap-6">
      {list.length > 1 && (
        <nav className="flex flex-wrap gap-2" aria-label={t("home.jumpTo")}>
          {list.map(({ comp }) => <a key={comp.id} href={`#comp-${comp.id}`} className="tag text-sm hover:text-neon">{nm(locale, comp)}</a>)}
        </nav>
      )}
      {list.map(({ comp, blocks }) => (
        <section key={comp.id} id={`comp-${comp.id}`} className="flex scroll-mt-24 flex-col gap-3">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="font-display text-2xl font-bold">{nm(locale, comp)}</h3>
            <Link href={`/c/${comp.slug}`} className="text-sm text-neon hover:underline">{t("home.fullTable")}</Link>
          </div>
          <div className={`grid gap-3 ${blocks.length > 1 ? "md:grid-cols-2" : ""}`}>
            {blocks.map((b) => (
              <div key={b.key} className="card flex flex-col p-2">
                <div className="flex items-center justify-between px-2 pb-1.5 pt-1">
                  <span className="text-xs font-bold uppercase tracking-widest text-neon">{b.title}</span>
                  <Link href={b.href} className="text-[11px] text-muted hover:text-neon">{t("home.groupTable")}</Link>
                </div>
                <div className="flex flex-col divide-y divide-line/10">
                  {b.fx.map((f) => (
                    <div key={f.id}>
                      <MatchMini w={w} f={f} t={t} fav={fav} left={left?.get(f.id)} />
                      <MatchRuleNotes w={w} f={f} t={t} locale={locale} />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** The visitor's team at the top of the home page: its matches this gameweek, its next one, and where it stands. */
export async function MyTeamPanel({ w, gw, fav }: { w: World; gw: number | undefined; fav: number | null }) {
  const { t, locale } = await getI18n();
  if (!fav) {
    const playing = new Set([...w.members.map((m) => m.teamId), ...w.groupTeams.map((g) => g.teamId)]);
    const teams = w.teams.filter((x) => playing.has(x.id) && !x.removed)
      .sort((a, b) => a.short.localeCompare(b.short))
      .map((x) => ({ id: x.id, label: `${x.short} · ${nm(locale, x)}` }));
    if (!teams.length) return null;
    return (
      <section className="card flex flex-col items-center gap-3 p-4 text-center sm:flex-row sm:text-start">
        <span aria-hidden className="text-3xl text-gold">☆</span>
        <div className="flex-1">
          <div className="font-display text-xl font-bold">{t("fav.promptTitle")}</div>
          <p className="text-sm text-muted">{t("fav.promptBody")}</p>
        </div>
        <FavoritePicker teams={teams} />
      </section>
    );
  }
  const team = w.teamById.get(fav)!;
  const mine = w.fixtures
    .filter((f) => f.homeTeamId === fav || f.awayTeamId === fav)
    .map((f) => ({ f, gw: w.roundById.get(f.roundId)!.gameweek }))
    .sort((a, b) => a.gw - b.gw || a.f.id - b.f.id);
  const now = gw ? mine.filter((x) => x.gw === gw) : [];
  const next = mine.find((x) => x.gw > (gw ?? 0) && x.f.status === "scheduled");
  const last = [...mine].reverse().find((x) => x.f.status === "final" && x.gw !== gw);
  // Where it stands: the group it has played most in (its league group, not a cup group yet to start).
  const standing = w.groupTeams.filter((g) => g.teamId === fav).map((g) => {
    const table = groupTable(w, g.groupId);
    const pos = table.findIndex((r) => r.teamId === fav);
    return { groupId: g.groupId, pos, row: table[pos] };
  }).filter((x) => x.row).sort((a, b) => b.row!.played - a.row!.played)[0];
  const group = standing ? w.groupById.get(standing.groupId) : undefined;
  const pos = standing?.pos ?? -1;
  const row = standing?.row;
  const comp = group ? w.compById.get(w.stageById.get(group.stageId)!.competitionId) : undefined;

  const label = (x: { f: Fixture; gw: number }) => {
    const round = w.roundById.get(x.f.roundId)!;
    const c = w.compById.get(w.stageById.get(round.stageId)!.competitionId)!;
    return `${nm(locale, c)} · ${t("c.gw", { n: x.gw })}`;
  };
  return (
    <section className="panel flex flex-col gap-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <Crest team={team} size={48} />
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-bold uppercase tracking-widest text-gold">{t("fav.myTeam")}</div>
          <Link href={`/teams/${team.id}`} className="block font-display text-3xl font-bold leading-tight hover:text-neon">{team.short}</Link>
          <div className="truncate text-sm text-muted">{nm(locale, team)}</div>
        </div>
        {row && group && comp && (
          <Link href={`/c/${comp.slug}?stage=${group.stageId}`} className="text-center hover:text-neon">
            <div className="font-display text-3xl font-bold">{ordinal(locale, pos + 1)}</div>
            <div className="text-xs text-muted">{nm(locale, group)} · {t("fav.pts", { n: row.points })}</div>
          </Link>
        )}
        <FavoriteButton teamId={team.id} active />
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {now.map((x) => (
          <div key={x.f.id} className="card p-2">
            <div className="px-2 pb-1 text-[11px] uppercase tracking-wider text-muted">{label(x)}</div>
            <MatchMini w={w} f={x.f} t={t} fav={fav} big />
          </div>
        ))}
        {now.length === 0 && last && (
          <div className="card p-2">
            <div className="px-2 pb-1 text-[11px] uppercase tracking-wider text-muted">{t("fav.last")} · {label(last)}</div>
            <MatchMini w={w} f={last.f} t={t} fav={fav} big />
          </div>
        )}
        {next && (
          <div className="card p-2">
            <div className="px-2 pb-1 text-[11px] uppercase tracking-wider text-muted">{t("fav.next")} · {label(next)}</div>
            <MatchMini w={w} f={next.f} t={t} fav={fav} big />
          </div>
        )}
      </div>
    </section>
  );
}

const ordinal = (locale: Locale, n: number) => (locale === "ar" ? `#${n}` : ordinalEn(n));
