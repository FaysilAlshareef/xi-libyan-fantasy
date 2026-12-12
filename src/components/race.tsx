import Link from "next/link";
import type { Zone } from "@/db/schema";
import { nm, type Locale, type T } from "@/lib/i18n";
import { groupRace, zoneFate } from "@/lib/race";
import type { World } from "@/lib/world";
import { Crest } from "./ui";

const zoneBg: Record<Zone["color"], string> = { green: "var(--green)", blue: "var(--neon)", amber: "var(--amber)", red: "var(--danger)" };
const zoneLabel = (locale: Locale, z: Zone) => (locale === "ar" && z.labelAr ? z.labelAr : z.label);

/** "What if" for each group of a stage: where every team can still finish and what it needs. */
export function RaceView({ w, stageId, t, locale }: { w: World; stageId: number; t: T; locale: Locale }) {
  const groups = w.groups.filter((g) => g.stageId === stageId);
  return (
    <div className="flex flex-col gap-8">
      <p className="mx-auto max-w-2xl text-center text-sm text-muted">{t("race.intro")}</p>
      {groups.map((g) => {
        const { rows, zones } = groupRace(w, g.id);
        if (!rows.length) return null;
        const n = rows.length;
        const top = zones.find((z) => z.from === 1);
        return (
          <section key={g.id} className="flex flex-col gap-3">
            <h2 className="font-display text-2xl font-bold uppercase tracking-wide">{nm(locale, g)}</h2>
            {zones.length > 0 && (
              <div className="flex flex-wrap gap-3 text-xs text-muted">
                {zones.map((z) => <span key={z.label} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: zoneBg[z.color] }} />{zoneLabel(locale, z)} ({z.from === z.to ? z.from : `${z.from}–${z.to}`})</span>)}
              </div>
            )}
            <div className="card overflow-x-auto">
              <table className="w-full min-w-[34rem] text-sm">
                <thead>
                  <tr className="text-xs uppercase tracking-wider text-muted">
                    <th className="px-2 py-2 text-center">#</th>
                    <th className="px-2 py-2 text-start">{t("race.team")}</th>
                    <th className="px-2 py-2 text-center">{t("race.pts")}</th>
                    <th className="px-2 py-2 text-center">{t("race.left")}</th>
                    <th className="px-2 py-2 text-center">{t("race.max")}</th>
                    <th className="px-2 py-2 text-start">{t("race.range")}</th>
                    <th className="px-2 py-2 text-start">{t("race.status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const team = w.teamById.get(r.teamId);
                    const fates = zones.map((z) => ({ z, fate: zoneFate(r, z) }));
                    return (
                      <tr key={r.teamId} className="border-t border-line/15">
                        <td className="px-2 py-2 text-center font-display font-bold text-muted">{r.pos}</td>
                        <td className="px-2 py-2">
                          <Link href={`/teams/${r.teamId}`} className="flex items-center gap-2 hover:text-neon"><Crest team={team} size={22} /><span className="font-display text-lg font-bold">{team?.short}</span></Link>
                        </td>
                        <td className="px-2 py-2 text-center font-display text-lg font-bold tabular-nums">{r.points}</td>
                        <td className="px-2 py-2 text-center tabular-nums text-muted">{r.left}</td>
                        <td className="px-2 py-2 text-center tabular-nums">{r.max}</td>
                        <td className="px-2 py-2">
                          <div className="flex h-3 w-36 overflow-hidden rounded-sm bg-white/5" dir="ltr" title={t("race.rangeHelp", { best: r.best, worst: r.worst })}>
                            {Array.from({ length: n }, (_, i) => {
                              const pos = i + 1;
                              const zone = zones.find((z) => pos >= z.from && pos <= z.to);
                              const inRange = pos >= r.best && pos <= r.worst;
                              return <span key={i} className="h-full flex-1 border-e border-black/30" style={{ background: inRange ? (zone ? zoneBg[zone.color] : "var(--neon)") : "transparent", opacity: inRange ? 0.9 : 1 }} />;
                            })}
                          </div>
                          <div className="mt-0.5 text-[10px] text-muted">{r.best === r.worst ? t("race.exact", { n: r.best }) : t("race.between", { best: r.best, worst: r.worst })}</div>
                        </td>
                        <td className="px-2 py-2">
                          <div className="flex flex-wrap gap-1">
                            {fates.filter((x) => x.fate === "in").map(({ z }) => (
                              <span key={z.label} className="rounded-full px-2 py-0.5 text-[11px] font-bold text-black" style={{ background: zoneBg[z.color] }}>✓ {zoneLabel(locale, z)}</span>
                            ))}
                            {top && zoneFate(r, top) === "out" && <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-muted">✗ {zoneLabel(locale, top)}</span>}
                            {top && zoneFate(r, top) === "open" && (
                              <span className="text-[11px] text-muted">{r.clinch !== null ? t("race.needs", { n: r.clinch, zone: zoneLabel(locale, top) }) : t("race.needsHelp", { zone: zoneLabel(locale, top) })}</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
      <p className="text-center text-[11px] text-muted">{t("race.note")}</p>
    </div>
  );
}

