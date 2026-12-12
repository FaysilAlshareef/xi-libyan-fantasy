import Link from "next/link";
import { nm, type TKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { proxied } from "@/lib/img";
import { gameweekLeaders, groupManagersOfWeek, liveInfo, type Leader } from "@/lib/view";
import type { World } from "@/lib/world";
import { LineupShot } from "./lineup-shot";
import { Crest } from "./ui";

/**
 * A league's team of the week: its six best managers of the gameweek across all its groups
 * (each league on its own), laid out on a pitch and ready to save as a picture.
 */
export async function TeamOfWeek({ w, gw, competitionId }: { w: World; gw: number; competitionId: number }) {
  const { t, locale } = await getI18n();
  const comp = w.compById.get(competitionId);
  if (!comp || comp.kind !== "league") return null;
  const stage = w.stages.find((st) => st.competitionId === comp.id && st.type === "groups" && w.rounds.some((r) => r.stageId === st.id && r.gameweek === gw));
  if (!stage) return null;
  const leaders = await gameweekLeaders(w, gw, stage.countChips);
  const best = groupManagersOfWeek(w, gw, leaders.managers, comp.id).flatMap((g) => g.managers).sort((a, b) => b.net - a.net).slice(0, 6);
  if (best.length < 6) return null;
  const { live } = liveInfo(w, gw);
  const rows = [best.slice(0, 1), best.slice(1, 3), best.slice(3, 6)];
  const file = `team-of-the-week-${comp.slug}-gw${gw}.png`;
  return (
    <section className="mx-auto flex w-full max-w-xl flex-col gap-2">
      <LineupShot fileName={file}>
        <div className="flex flex-col gap-2 rounded-xl bg-bg p-2">
          <div className="flex items-end justify-between gap-2 px-1">
            <div>
              <div className="font-display text-2xl font-extrabold uppercase tracking-wide text-gold">{t("totw.title")}</div>
              <div className="text-xs text-muted">{nm(locale, comp)} · {t("c.gw", { n: gw })}{live ? ` · ${t("home.provisional")}` : ""}</div>
            </div>
            <span className="font-display text-xs font-bold tracking-widest text-neon/80">XI LIBYAN FANTASY</span>
          </div>
          <div className="xi-pitch flex flex-col justify-evenly gap-4 px-2 py-5">
            {rows.map((row, i) => (
              <div key={i} className="relative flex justify-evenly">
                {row.map((m) => <Tile key={m.member.id} m={m} rank={best.indexOf(m) + 1} t={t} />)}
              </div>
            ))}
          </div>
        </div>
      </LineupShot>
    </section>
  );
}

function Tile({ m, rank, t }: { m: Leader; rank: number; t: Awaited<ReturnType<typeof getI18n>>["t"] }) {
  const logo = proxied(m.team.logoUrl);
  return (
    <Link href={`/players/${m.member.fplEntryId}`} className="flex w-[30%] max-w-[9rem] min-w-0 flex-col items-center">
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {logo ? <img src={logo} alt="" width={44} height={44} className="h-11 w-11 object-contain drop-shadow-[0_2px_3px_rgba(0,0,0,0.6)]" /> : <Crest team={m.team} size={44} />}
        <span className={`absolute -start-3 -top-1 grid h-5 min-w-5 place-items-center rounded-full px-1 font-display text-xs font-extrabold ring-1 ring-black/40 ${rank === 1 ? "bg-gold text-black" : "bg-white/90 text-black"}`}>{rank}</span>
        {m.chip && <span className="absolute -end-3 -top-1 rounded-full bg-neon px-1 text-[9px] font-extrabold text-black">{t(`chipShort.${m.chip}` as TKey)}</span>}
      </div>
      <div dir="auto" className="mt-1 w-full truncate rounded-t-md bg-white px-1 text-center text-[11px] font-bold leading-5 text-[#0a1a36] shadow-[0_3px_8px_rgba(0,0,0,0.45)]">{m.member.playerName || `#${m.member.fplEntryId}`}</div>
      <div className={`flex w-full items-center justify-between rounded-b-md px-1.5 font-display text-black shadow-[0_3px_8px_rgba(0,0,0,0.45)] ${rank === 1 ? "bg-win" : "bg-neon"}`}>
        <span className="text-[11px] font-bold">{m.team.short}</span>
        <span className="text-base font-extrabold tabular-nums">{m.net}</span>
      </div>
    </Link>
  );
}
