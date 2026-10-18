import Link from "next/link";
import { Empty, Heading, LiveBadge } from "@/components/ui";
import { currentGameweek, fixturesInGameweek, getPublicWorld } from "@/lib/view";
import { lbl, nm } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";

export async function generateMetadata() {
  return { title: (await getI18n()).t("h.gameweeks") };
}

export default async function GameweeksPage() {
  const { t, locale } = await getI18n();
  const w = await getPublicWorld();
  const cur = await currentGameweek(w);
  const gws = Array.from({ length: 38 }, (_, i) => i + 1);

  return (
    <div className="flex flex-col gap-8">
      <Heading title={t("h.gameweeks")} tags={[t("h.seasonOverview")]} />
      {w.rounds.length === 0 && <Empty>{t("gw.noRounds")}</Empty>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {gws.map((gw) => {
          const fx = fixturesInGameweek(w, gw);
          const rounds = w.rounds.filter((r) => r.gameweek === gw);
          const live = fx.some((f) => f.status === "live");
          const done = fx.length > 0 && fx.every((f) => f.status === "final");
          const labels = [...new Set(rounds.map((r) => `${nm(locale, w.compById.get(w.stageById.get(r.stageId)!.competitionId))}: ${lbl(locale, r)}`))];
          const inner = (
            <div className={`card h-full p-3 ${gw === cur ? "border-neon shadow-[0_0_18px_rgba(41,182,255,0.35)]" : ""} ${fx.length === 0 ? "opacity-40" : "hover:border-neon/60"}`}>
              <div className="flex items-center justify-between">
                <span className="font-display text-2xl font-bold">{t("c.gw", { n: String(gw).padStart(2, "0") })}</span>
                {live ? <LiveBadge /> : done ? <span className="text-xs text-green">{t("c.final")}</span> : null}
              </div>
              <div className="mt-1 text-xs text-muted">{fx.length ? t("c.matches", { n: fx.length }) : t("c.noMatches")}</div>
              <div className="mt-1 line-clamp-3 text-[11px] text-muted/80">{labels.join(" · ")}</div>
            </div>
          );
          return fx.length ? <Link key={gw} href={`/gw/${gw}`}>{inner}</Link> : <div key={gw}>{inner}</div>;
        })}
      </div>
    </div>
  );
}
