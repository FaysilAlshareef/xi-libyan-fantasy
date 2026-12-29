import Link from "next/link";
import type { Fixture, Team } from "@/db/schema";
import { lbl, type Locale, type T } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { matchWinner } from "@/lib/standings";
import { sourceLabel, type World } from "@/lib/world";
import { MatchRuleNotes } from "./violations";
import { Crest, LiveBadge, Pad2, TeamLink, WinnerPill } from "./ui";

/** "home : away" laid out to match the row: in RTL the home team sits on the right. */
export function ScoreText({ home, away, locale }: { home: number | null; away: number | null; locale: Locale }) {
  return <span dir="ltr">{locale === "ar" ? `${away ?? "–"} : ${home ?? "–"}` : `${home ?? "–"} : ${away ?? "–"}`}</span>;
}

/** Poster-style results table (mirrors the "MATCH RESULTS" graphics). */
export async function MatchTable({ w, fixtures, showRound = false }: { w: World; fixtures: Fixture[]; showRound?: boolean }) {
  const { t, locale } = await getI18n();
  return (
    <div className="panel p-3 sm:p-5">
      <div className="hidden sm:grid grid-cols-[3rem_1fr_3.5rem_1fr_9rem_9rem] gap-2 px-1 pb-3 font-display text-lg font-bold uppercase tracking-wide text-neon">
        <span className="text-center">{t("t.pos")}</span>
        <span className="ps-16">{t("t.homeTeam")}</span>
        <span className="text-center">{t("c.vs")}</span>
        <span className="ps-16">{t("t.awayTeam")}</span>
        <span className="text-center">{t("t.score")}</span>
        <span className="text-center">{t("t.winner")}</span>
      </div>
      <div className="flex flex-col gap-2">
        {fixtures.map((f, i) => (
          <div key={f.id}>
            <MatchRow w={w} f={f} n={i + 1} showRound={showRound} t={t} locale={locale} />
            <MatchRuleNotes w={w} f={f} t={t} locale={locale} />
          </div>
        ))}
      </div>
    </div>
  );
}

function MatchRow({ w, f, n, showRound, t, locale }: { w: World; f: Fixture; n: number; showRound: boolean; t: T; locale: Locale }) {
  const home = f.homeTeamId ? w.teamById.get(f.homeTeamId) : null;
  const away = f.awayTeamId ? w.teamById.get(f.awayTeamId) : null;
  const round = w.roundById.get(f.roundId);
  const hasScore = f.homeScore !== null && f.awayScore !== null;
  const winnerId = matchWinner(f);
  const winner = winnerId === undefined ? undefined : winnerId === null ? null : winnerId === f.homeTeamId ? home : away;
  const byRule = hasScore && f.forfeit && <span className="block text-center text-[10px] font-bold text-amber">{t(f.forfeit === "both" ? "hv.bothLost" : "hv.byRule")}</span>;
  const tie = f.tieId ? w.tieById.get(f.tieId) : null;
  const placeholder = (isHome: boolean) => {
    if (!tie) return null;
    const src = isHome !== (round?.leg === 2) ? tie.sourceA : tie.sourceB;
    return src ? sourceLabel(w, src, t, locale) : null;
  };
  const gwText = t("c.gw", { n: round?.gameweek ?? "" });
  const roundText = round ? `${lbl(locale, round)} · ${gwText}` : "";

  return (
    <div className="grid grid-cols-[2.2rem_minmax(0,1fr)_4.25rem] sm:grid-cols-[3rem_1fr_3.5rem_1fr_9rem_9rem] items-stretch gap-2">
      <div className="row-cell grid place-items-center rounded-s-xl font-display text-xl sm:text-2xl font-bold text-neon">{Pad2(n)}</div>

      {/* mobile: stacked teams */}
      <div className="row-cell flex flex-col justify-center gap-1 px-3 py-2 sm:hidden">
        <TeamLine team={home} score={f.homeScore} win={winner === home && !!home} placeholder={placeholder(true)} />
        <TeamLine team={away} score={f.awayScore} win={winner === away && !!away} placeholder={placeholder(false)} />
        {showRound && round && <span className="text-[11px] text-muted">{roundText}</span>}
      </div>
      <Link href={`/match/${f.id}`} aria-label={t("c.details")} className="row-cell grid place-items-center rounded-e-xl px-2 hover:border-neon sm:hidden">
        {f.status === "live" ? <LiveBadge /> : f.status === "final" ? <span className="text-win font-display font-bold">{winner ? winner.short : f.forfeit ? "–" : t("c.draw")}</span> : <span className="text-muted text-xs">{gwText}</span>}
        {byRule}
      </Link>

      {/* desktop: poster columns */}
      <div className="row-cell hidden sm:flex items-center gap-4 px-4 py-2">
        <Crest team={home} size={44} />
        <div className="min-w-0">
          <TeamLink team={home} className="font-display text-3xl font-bold" />
          {!home && placeholder(true) && <div className="text-xs text-muted truncate">{placeholder(true)}</div>}
          {showRound && round && <div className="text-[11px] text-muted">{roundText}</div>}
        </div>
      </div>
      <div className="hidden sm:grid place-items-center">
        <div className="vs-hex h-12 w-14 p-[1.5px]"><span className="grid h-full w-full place-items-center font-display text-xl font-bold text-neon">{t("c.vs")}</span></div>
      </div>
      <div className="row-cell hidden sm:flex items-center gap-4 px-4 py-2">
        <Crest team={away} size={44} />
        <div className="min-w-0">
          <TeamLink team={away} className="font-display text-3xl font-bold" />
          {!away && placeholder(false) && <div className="text-xs text-muted truncate">{placeholder(false)}</div>}
        </div>
      </div>
      <Link href={`/match/${f.id}`} title={t("c.details")} className="row-cell group hidden sm:grid place-items-center font-display text-3xl font-bold tabular-nums transition hover:border-neon hover:shadow-[0_0_14px_rgba(41,182,255,0.35)]">
        {hasScore ? (
          <span className={f.status === "live" ? "text-white/90" : ""}><ScoreText home={f.homeScore} away={f.awayScore} locale={locale} /></span>
        ) : (
          <span className="text-xl text-muted">{gwText}</span>
        )}
      </Link>
      <div className="hidden sm:grid place-items-center rounded-e-xl">
        {f.status === "final" && f.forfeit !== "both" ? <WinnerPill team={winner} /> : f.status === "live" ? <LiveBadge label={winner ? `${t("c.live")} · ${winner.short}` : undefined} /> : f.status === "scheduled" && <span className="text-muted text-sm">{t("c.upcoming")}</span>}
        {byRule}
      </div>
    </div>
  );
}

function TeamLine({ team, score, win, placeholder }: { team?: Team | null; score: number | null; win: boolean; placeholder: string | null }) {
  return (
    <div className="flex items-center gap-2">
      <Crest team={team} size={26} />
      <div className="min-w-0 flex-1">
        <TeamLink team={team} className={`font-display text-xl font-bold ${win ? "text-win" : ""}`} />
        {!team && placeholder && <div className="text-xs text-muted truncate">{placeholder}</div>}
      </div>
      <span dir="ltr" className={`font-display text-xl font-bold tabular-nums ${win ? "text-win" : ""}`}>{score ?? "–"}</span>
    </div>
  );
}
