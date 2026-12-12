import Link from "next/link";
import { GameweekMatches, MatchMini } from "@/components/home-matches";
import { LiveRefresh } from "@/components/public-client";
import { Empty, Heading } from "@/components/ui";
import type { Member } from "@/db/schema";
import { getI18n } from "@/lib/i18n-server";
import { lineupsFor } from "@/lib/lineups";
import { currentGameweek, favoriteTeamId, fixturesInGameweek, getPublicWorld, liveInfo, scheduledGameweeks } from "@/lib/view";
import { fixtureSide } from "@/lib/world";

export async function generateMetadata() {
  return { title: (await getI18n()).t("live.title") };
}

/**
 * Live centre: every match of the gameweek with the score and how many players each side still has
 * to play (XI after auto-subs whose club hasn't finished its matches), and the tightest games.
 */
export default async function LivePage() {
  const { t } = await getI18n();
  const w = await getPublicWorld();
  const fplGw = await currentGameweek(w);
  const gws = scheduledGameweeks(w);
  const gw = fplGw && gws.includes(fplGw) ? fplGw : gws.filter((g) => !fplGw || g <= fplGw).at(-1);
  if (!gw) return <div className="flex flex-col gap-8"><Heading title={t("live.title")} /><Empty>{t("gw.noMatches")}</Empty></div>;

  const fx = fixturesInGameweek(w, gw).filter((f) => f.homeTeamId && f.awayTeamId);
  const info = liveInfo(w, gw);
  const fav = await favoriteTeamId(w);
  const sides = new Map<string, Member[]>();
  const everyone = new Map<number, Member>();
  for (const f of fx) {
    for (const id of [f.homeTeamId!, f.awayTeamId!]) {
      const side = fixtureSide(w, f, id);
      sides.set(`${f.id}:${id}`, side);
      for (const m of side) everyone.set(m.fplEntryId, m);
    }
  }
  const started = fx.some((f) => f.status !== "scheduled");
  const lineups = started ? await lineupsFor(w, [...everyone.values()], gw, { stripChips: false, live: info.live }) : null;
  const toPlay = new Map((lineups ?? []).map((l) => [l.member.fplEntryId, l.players.filter((p) => p.mult > 0 && !p.done).length]));
  const left = lineups ? new Map(fx.map((f) => {
    const count = (id: number) => (sides.get(`${f.id}:${id}`) ?? []).reduce((s, m) => s + (toPlay.get(m.fplEntryId) ?? 0), 0);
    return [f.id, { home: count(f.homeTeamId!), away: count(f.awayTeamId!) }];
  })) : undefined;

  const counts = { live: fx.filter((f) => f.status === "live").length, final: fx.filter((f) => f.status === "final").length };
  const totalLeft = left ? [...left.values()].reduce((s, x) => s + x.home + x.away, 0) : null;
  const tight = fx.filter((f) => f.status === "live" && f.homeScore !== null && f.awayScore !== null)
    .sort((a, b) => Math.abs(a.homeScore! - a.awayScore!) - Math.abs(b.homeScore! - b.awayScore!))
    .slice(0, 4);

  return (
    <div className="flex flex-col gap-8">
      <Heading title={t("live.title")} tags={[t("c.gwLong", { n: String(gw).padStart(2, "0") })]} />
      <LiveRefresh {...info} />
      <section className="grid grid-cols-3 gap-3">
        {[[t("live.liveNow"), counts.live], [t("live.finished"), `${counts.final}/${fx.length}`], [t("live.playersLeft"), totalLeft ?? "–"]].map(([k, v]) => (
          <div key={String(k)} className="card p-3 text-center">
            <div className="label">{k}</div>
            <div className="font-display text-3xl font-bold tabular-nums">{v}</div>
          </div>
        ))}
      </section>
      {tight.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-2xl font-bold uppercase tracking-wide">{t("live.tight")}</h2>
          <div className="grid gap-2 md:grid-cols-2">
            {tight.map((f) => <div key={f.id} className="card p-2"><MatchMini w={w} f={f} t={t} fav={fav} big left={left?.get(f.id)} /></div>)}
          </div>
        </section>
      )}
      <GameweekMatches w={w} gw={gw} fav={fav} left={left} />
      <p className="text-center text-[11px] text-muted">{t("live.leftHelp")} <Link href={`/gw/${gw}`} className="text-neon hover:underline">{t("c.allResults")}</Link></p>
    </div>
  );
}
