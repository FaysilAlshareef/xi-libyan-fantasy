import type { Fixture, HitViolation } from "@/db/schema";
import { nm, type Locale, type T } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { expulsions, fixtureViolations, type World } from "@/lib/world";

/** What a violation means for the team, e.g. "Offence 1: 9 league points off. The match result stands." */
export function violationEffect(w: World, v: HitViolation, t: T, locale: Locale): string {
  if (v.waived) return t("hv.waived");
  if (v.effect === "table") return t("hv.table", { n: v.number ?? 1, pts: v.points });
  if (v.effect === "match") return t("hv.match");
  if (v.effect === "out") return t("hv.out", { comp: nm(locale, w.compById.get(v.competitionId)) });
  return t(v.confirmed ? "hv.expelled" : "hv.expelPending", { n: v.number ?? 3 });
}

/** Public notes about teams over the transfer-hit limit. */
export async function ViolationNotes({ w, violations }: { w: World; violations: HitViolation[] }) {
  const { t, locale } = await getI18n();
  if (!violations.length) return null;
  return (
    <ul className="mx-auto flex w-full max-w-2xl flex-col gap-2">
      {violations.map((v) => (
        <li key={`${v.teamId}:${v.gameweek}:${v.competitionId}`} className="rounded-xl border border-amber/40 bg-amber/[0.07] px-4 py-2.5 text-center text-sm">
          <div className="font-semibold text-amber">
            {t("hv.over", { team: w.teamById.get(v.teamId)?.short ?? "", hits: v.hits, limit: v.limit })}
          </div>
          <div className="text-xs text-muted">{nm(locale, w.compById.get(v.competitionId))} · {t("c.gw", { n: v.gameweek })} · {violationEffect(w, v, t, locale)}</div>
        </li>
      ))}
    </ul>
  );
}

/** Under a match in a results list: which team went over the hit limit and what it costs, or that it was removed before. */
export function MatchRuleNotes({ w, f, t, locale }: { w: World; f: Fixture; t: T; locale: Locale }) {
  const short = (id: number) => w.teamById.get(id)?.short ?? "";
  const over = fixtureViolations(w, f);
  const gw = w.roundById.get(f.roundId)!.gameweek;
  const gone = f.forfeit && f.status !== "scheduled"
    ? [...expulsions(w.violations)].filter(([id, from]) => (id === f.homeTeamId || id === f.awayTeamId) && from < gw).map(([id]) => id)
    : [];
  if (!over.length && !gone.length) return null;
  return (
    <div className="px-2 pb-1 pt-0.5 text-center text-[11px] leading-snug text-amber">
      {over.map((v) => (
        <p key={v.teamId}>{t("hv.over", { team: short(v.teamId), hits: v.hits, limit: v.limit })}. {violationEffect(w, v, t, locale)}</p>
      ))}
      {gone.map((id) => <p key={`gone-${id}`}>{t("hv.goneLoses", { team: short(id) })}</p>)}
    </div>
  );
}
