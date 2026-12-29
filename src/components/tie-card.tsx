import type { Team, Tie } from "@/db/schema";
import { lbl } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { sourceLabel, tieLegs, tieResult, type World } from "@/lib/world";
import { Crest, LiveBadge, TeamLink } from "./ui";

/** Knockout tie with legs and aggregate. */
export async function TieCard({ w, tie }: { w: World; tie: Tie }) {
  const { t, locale } = await getI18n();
  const legs = tieLegs(w, tie.id);
  const r = tieResult(w, tie.id);
  const a = tie.teamAId ? w.teamById.get(tie.teamAId) : null;
  const b = tie.teamBId ? w.teamById.get(tie.teamBId) : null;
  const hasAgg = legs.some((f) => f.homeScore !== null);
  // Level on aggregate, or both sides lost by rule: the committee decides.
  const level = legs.length > 0 && legs.every((f) => f.status === "final") && !r.decided;
  const byRule = legs.some((f) => f.forfeit);

  return (
    <div className="panel p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="font-display text-sm font-bold uppercase tracking-widest text-neon">{lbl(locale, tie)}</span>
        {r.live ? <LiveBadge /> : level ? <span className="text-xs text-amber">{t("ko.level")}</span> : null}
      </div>
      <div className="flex flex-col gap-2">
        <Side placeholder={sourceLabel(w, tie.sourceA, t, locale)} hasAgg={hasAgg} team={a} agg={r.aggA} won={r.decided && r.winnerId === tie.teamAId && !!a} decided={r.decided} />
        <Side placeholder={sourceLabel(w, tie.sourceB, t, locale)} hasAgg={hasAgg} team={b} agg={r.aggB} won={r.decided && r.winnerId === tie.teamBId && !!b} decided={r.decided} />
      </div>
      {legs.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-line/40 pt-3 text-xs text-muted">
          {legs.map((f) => {
            const round = w.roundById.get(f.roundId);
            const h = f.homeTeamId ? w.teamById.get(f.homeTeamId)?.short : t("c.tbd");
            const aw = f.awayTeamId ? w.teamById.get(f.awayTeamId)?.short : t("c.tbd");
            const leg = legs.length > 1 ? `${t(round?.leg === 2 ? "c.leg2" : "c.leg1")} · ` : "";
            return (
              <span key={f.id} className="rounded-md border border-line/40 px-2 py-1">
                {leg}{t("c.gw", { n: round?.gameweek ?? "" })}:{" "}
                {/* one LTR unit so bidi can't separate a score from its team; in Arabic the home side sits on the right (read first) */}
                <span dir="ltr">
                  {locale === "ar"
                    ? `${aw} ${f.awayScore ?? "–"} : ${f.homeScore ?? "–"} ${h}`
                    : `${h} ${f.homeScore ?? "–"} : ${f.awayScore ?? "–"} ${aw}`}
                </span>
              </span>
            );
          })}
          {tie.winnerOverrideTeamId ? <span className="text-amber">{t("ko.committee")}</span> : byRule && <span className="text-amber">{t("hv.byRule")}</span>}
        </div>
      )}
    </div>
  );
}

function Side({ team, placeholder, agg, won, decided, hasAgg }: {
  team?: Team | null; placeholder: string; agg: number; won: boolean; decided: boolean; hasAgg: boolean;
}) {
  return (
    <div className={`flex items-center gap-3 ${decided && !won ? "opacity-50" : ""}`}>
      <Crest team={team} size={32} />
      <div className="min-w-0 flex-1">
        <TeamLink team={team} className={`font-display text-2xl font-bold ${won ? "text-win" : ""}`} />
        {!team && <div className="truncate text-xs text-muted">{placeholder}</div>}
      </div>
      {hasAgg && <span dir="ltr" className={`font-display text-2xl font-bold tabular-nums ${won ? "text-win" : ""}`}>{agg}</span>}
    </div>
  );
}
