import Link from "next/link";
import type { Team } from "@/db/schema";
import type { T, TKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { shotImg } from "@/lib/img";
import { isWaiting, type DiffRow, type LineupPlayer, type ManagerLineup } from "@/lib/lineups";
import { LineupShot } from "./lineup-shot";
import { BrandMark, Crest, NumSeq } from "./ui";

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
const signColor = (n: number) => (n > 0 ? "text-win" : n < 0 ? "text-danger" : "text-muted");

/**
 * Players that separate the two sides (teams, or two managers with `labels`), one list per side, biggest
 * impact first. A player on minus points counts against the side that has more of him.
 */
export async function PlayerDiff({ home, away, rows, shared, labels }: { home: Team; away: Team; rows: DiffRow[]; shared: DiffRow[]; labels?: [string, string] }) {
  const { t } = await getI18n();
  const [homeLabel, awayLabel] = labels ?? [home.short, away.short];
  const sides = [
    { key: "home", sign: 1, team: home, label: homeLabel, list: rows.filter((r) => r.diff > 0), own: (r: DiffRow) => r.home, other: (r: DiffRow) => r.away },
    { key: "away", sign: -1, team: away, label: awayLabel, list: rows.filter((r) => r.diff < 0), own: (r: DiffRow) => r.away, other: (r: DiffRow) => r.home },
  ];
  const net = rows.reduce((s, r) => s + r.impact, 0);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-2">
        {sides.map(({ key, sign, team, label, list, own, other }) => {
          const sum = list.reduce((s, r) => s + sign * r.impact, 0);
          return (
            <div key={key} className="card overflow-hidden">
              <div className="flex items-center gap-3 border-b border-line/20 bg-white/[0.03] px-4 py-2.5">
                <Crest team={team} size={26} />
                <bdi className="min-w-0 truncate font-display text-lg font-bold">{t("lu.edge", { team: label })}</bdi>
                <bdi dir="ltr" className={`ms-auto font-display text-2xl font-bold tabular-nums ${sum < 0 ? "text-danger" : "text-win"}`}>{signed(sum)}</bdi>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_3.2rem_2.6rem_3.2rem] gap-1 px-4 pt-2 text-[10px] font-bold uppercase tracking-wider text-neon/80">
                <span>{t("lu.player")}</span>
                <span className="text-center" title={t("lu.countHelp")}>{t("lu.count")}</span>
                <span className="text-center">{t("lu.pts")}</span>
                <span className="text-center">{t("lu.impact")}</span>
              </div>
              {list.length === 0 ? <p className="px-4 py-3 text-sm text-muted">{t("lu.noDiff")}</p> : (
                <ul className="divide-y divide-line/10 px-4 pb-2">
                  {list.map((r) => (
                    <li key={r.element} className="grid grid-cols-[minmax(0,1fr)_3.2rem_2.6rem_3.2rem] items-center gap-1 py-1.5">
                      <span className="min-w-0 truncate text-sm">
                        <bdi className="font-semibold">{r.name}</bdi> <span className="text-[11px] text-muted">{r.club} · {t(`pos.${r.type}` as TKey)}</span>
                      </span>
                      <span className="text-center text-sm"><NumSeq values={[own(r), <span key="o" className="text-muted">{other(r)}</span>]} /></span>
                      <bdi dir="ltr" className={`text-center text-sm tabular-nums ${r.waiting ? "text-muted" : "font-semibold"}`} title={r.waiting ? t("lu.notPlayedYet") : undefined}>{r.waiting ? "–" : r.points}</bdi>
                      <bdi dir="ltr" className={`text-center font-display text-lg font-bold tabular-nums ${signColor(sign * r.impact)}`}>{r.waiting ? "–" : signed(sign * r.impact)}</bdi>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-center text-sm">
        {t("lu.net")}:{" "}
        <bdi className="font-display text-lg font-bold">{net === 0 ? t("c.draw") : `${net > 0 ? homeLabel : awayLabel} `}</bdi>
        {net !== 0 && <bdi dir="ltr" className="font-display text-lg font-bold tabular-nums text-win">{signed(Math.abs(net))}</bdi>}
        <span className="block text-[11px] text-muted">{t("lu.netHelp")}</span>
      </p>
      {shared.length > 0 && (
        <div className="flex flex-col items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-widest text-muted">{t("lu.shared")}</span>
          <div className="flex flex-wrap justify-center gap-1.5">
            {shared.map((r) => (
              <span key={r.element} className="rounded-full border border-line/30 px-2 py-0.5 text-xs text-muted">
                <bdi>{r.name}</bdi> <NumSeq values={[r.home, r.away]} />
              </span>
            ))}
          </div>
        </div>
      )}
      <p className="text-center text-[11px] text-muted">{t("lu.countHelp")}</p>
    </div>
  );
}

/** On the pitch: the XI after auto-subs (all 15 count with Bench Boost, but the bench stays the bench). */
const onPitch = (p: LineupPlayer) => (p.pick.position <= 11 && !p.subOut) || p.subIn;

/** FPL's shirt for a club (the goalkeeper's own kit when `keeper`). */
const shirt = (code: number | null, keeper: boolean) =>
  code ? shotImg(`https://fantasy.premierleague.com/dist/img/shirts/standard/shirt_${code}${keeper ? "_1" : ""}-110.webp`) : null;

/**
 * One manager's line-up as a share card in our colours: brand header, manager and points, the XI in
 * shirts on a pitch after auto-subs, then the bench. The row above opens and closes it; the card
 * saves as an image.
 */
export async function LineupCard({ lineup, team, gw, open = false }: { lineup: ManagerLineup; team: Team; gw: number; open?: boolean }) {
  const { t } = await getI18n();
  const total = lineup.players.reduce((s, p) => s + p.points * p.mult, 0);
  const armband = lineup.players.find((p) => p.armband);
  const xi = lineup.players.filter(onPitch);
  const bench = lineup.players.filter((p) => !onPitch(p)).sort((a, b) => a.pick.position - b.pick.position);
  const rows = [1, 2, 3, 4].map((type) => xi.filter((p) => (type === 4 ? p.pick.element_type >= 4 : p.pick.element_type === type))
    .sort((a, b) => a.pick.position - b.pick.position));
  const left = xi.filter((p) => p.mult > 0 && !p.done).length;
  const name = lineup.member.playerName || `#${lineup.member.fplEntryId}`;
  const logo = shotImg(team.logoUrl);
  const file = `${team.short}-${name}-gw${gw}.png`.replace(/[^\p{L}\p{N}.-]+/gu, "_");
  return (
    <details className="group overflow-hidden rounded-2xl border border-line/30 bg-panel" open={open}>
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-2.5 transition hover:bg-white/[0.04]">
        <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden className="shrink-0 text-neon/70 transition group-open:rotate-90 rtl:-scale-x-100">
          <path d="M8 4l8 8-8 8" fill="none" stroke="currentColor" strokeWidth="3" />
        </svg>
        <div className="min-w-0 flex-1">
          <div dir="auto" className="truncate font-semibold">{name}</div>
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
            {armband && <span>{t("lu.captainShort")}: <bdi className="text-text">{armband.name}</bdi></span>}
            {left > 0 && <span className="text-neon/90">{left} {t("live.left")}</span>}
            {lineup.member.fplEntryId > 0 && <Link href={`/players/${lineup.member.fplEntryId}`} className="text-neon/80 hover:text-neon">{t("pl.card")}</Link>}
          </div>
        </div>
        <span dir="ltr" className="font-display text-2xl font-bold tabular-nums group-open:hidden">{total}</span>
      </summary>
      <div className="px-2 pb-3">
        <LineupShot fileName={file}>
          <div className="xi-share relative overflow-hidden rounded-2xl" dir="ltr">
            {/* brand bar */}
            <div className="relative flex items-center justify-between px-3 pt-3">
              <div className="flex items-center gap-1.5">
                <BrandMark size={22} />
                <span className="font-display text-sm font-extrabold uppercase leading-none tracking-[0.18em]">Libyan<br /><span className="text-neon">Fantasy</span></span>
              </div>
              <span className="xi-share-tag font-display text-sm font-extrabold uppercase tracking-wider">{t("c.gw", { n: gw })}</span>
            </div>
            {/* manager band */}
            <div className="relative mx-3 mt-2.5 flex items-stretch overflow-hidden rounded-xl bg-black/35 ring-1 ring-white/10">
              <div className="flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {logo ? <img {...logo} alt="" width={36} height={36} className="h-9 w-9 shrink-0 object-contain" /> : <Crest team={team} size={36} />}
                <div className="min-w-0 leading-tight">
                  <div dir="auto" className="truncate font-display text-xl font-extrabold uppercase tracking-wide">{name}</div>
                  <div dir="auto" className="truncate text-[11px] text-muted"><bdi>{lineup.member.entryName}</bdi> · {team.short}</div>
                  {lineup.chip && <span className="mt-0.5 inline-block rounded bg-gold px-1.5 text-[10px] font-extrabold uppercase text-black">{t(`chip.${lineup.chip}` as TKey)}</span>}
                </div>
              </div>
              <div className="xi-share-points flex min-w-[5.2rem] flex-col items-center justify-center px-3">
                <span className="text-[9px] font-extrabold uppercase tracking-[0.2em]">{t("lu.pts")}</span>
                <span dir="ltr" className="font-display text-4xl font-black leading-none tabular-nums">{total}</span>
              </div>
            </div>
            {/* pitch */}
            <div className="xi-share-pitch relative mx-3 mt-3 overflow-hidden rounded-xl">
              <svg aria-hidden className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                <g fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="1.5" vectorEffect="non-scaling-stroke">
                  <path d="M10 3 L90 3 L98 97 L2 97 Z" vectorEffect="non-scaling-stroke" />
                  <path d="M6.2 50 L93.8 50" vectorEffect="non-scaling-stroke" />
                  <ellipse cx="50" cy="50" rx="13" ry="9" vectorEffect="non-scaling-stroke" />
                  <path d="M30 3 L31 17 L69 17 L70 3" vectorEffect="non-scaling-stroke" />
                  <path d="M40 3 L40.4 8 L59.6 8 L60 3" vectorEffect="non-scaling-stroke" />
                  <path d="M27 97 L28.5 81 L71.5 81 L73 97" vectorEffect="non-scaling-stroke" />
                  <path d="M39 97 L39.6 90 L60.4 90 L61 97" vectorEffect="non-scaling-stroke" />
                </g>
                <circle cx="50" cy="50" r="0.9" fill="rgba(255,255,255,0.5)" />
              </svg>
              <div className="relative flex flex-col justify-between gap-2 px-1 py-4">
                {rows.map((row, i) => (
                  <div key={i} className="flex justify-evenly">
                    {row.map((p) => <Token key={p.pick.element} p={p} t={t} />)}
                  </div>
                ))}
              </div>
            </div>
            {/* bench */}
            <div className="relative mx-3 mt-2 rounded-xl bg-black/35 px-1 pb-2 pt-1 ring-1 ring-white/10">
              <div className="px-2 pb-1 text-[10px] font-extrabold uppercase tracking-[0.2em] text-muted">
                {t("lu.bench")}{lineup.chip === "bboost" && <span className="ms-2 text-gold">{t("chip.bboost")}</span>}
              </div>
              <div className="flex justify-evenly">
                {bench.map((p) => <Token key={p.pick.element} p={p} t={t} bench />)}
              </div>
            </div>
            {/* legend + footer */}
            <div className="relative flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 pb-2.5 pt-2 text-[10px] text-muted" dir="auto">
              <span className="flex flex-wrap gap-x-3 gap-y-0.5 whitespace-nowrap">
                <span><Badge className="bg-gold text-black">{t("lu.c")}</Badge> {t("lu.legendC")}</span>
                <span><Badge className="bg-white text-black">{t("lu.v")}</Badge> {t("lu.legendV")}</span>
                <span><Badge className="bg-green text-black">▲</Badge> {t("lu.legendIn")}</span>
                <span><Badge className="bg-danger text-white">▼</Badge> {t("lu.legendOut")}</span>
              </span>
              <span dir="ltr" className="font-display font-bold tracking-wider text-neon/80">xi-libyan-fantasy.onrender.com</span>
            </div>
          </div>
        </LineupShot>
      </div>
    </details>
  );
}

function Badge({ className, children, title }: { className: string; children: React.ReactNode; title?: string }) {
  return <span title={title} className={`inline-grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[10px] font-extrabold leading-none shadow-[0_1px_3px_rgba(0,0,0,0.5)] ring-1 ring-black/30 ${className}`}>{children}</span>;
}

/** Points plate colour: a haul in gold, points in our neon, played for 0 in grey; a player who hasn't played stays quiet. */
function plate(pts: number, played: boolean, benched: boolean) {
  if (!played) return "bg-[#0b1a33] text-muted";
  if (benched) return "bg-[#24324a] text-text";
  if (pts >= 10) return "bg-gold text-black";
  if (pts > 0) return "bg-neon text-[#04101f]";
  if (pts < 0) return "bg-danger text-white";
  return "bg-[#8fa0b8] text-[#04101f]";
}

/** A player on the pitch or the bench, like FPL's: club shirt, armband / sub badges, name, points. */
function Token({ p, t, bench = false }: { p: LineupPlayer; t: T; bench?: boolean }) {
  const waiting = isWaiting(p);
  const played = p.minutes > 0 || p.points !== 0;
  const pts = p.mult > 1 ? p.points * p.mult : p.points;
  const kit = shirt(p.teamCode, p.pick.element_type === 1);
  return (
    <div className="flex w-[19%] max-w-[5.6rem] min-w-0 flex-col items-center">
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {kit ? <img {...kit} alt={p.club} width={56} height={56} className={`h-11 w-11 object-contain drop-shadow-[0_3px_4px_rgba(0,0,0,0.5)] sm:h-14 sm:w-14 ${waiting ? "opacity-75" : ""}`} />
          : <span className="grid h-11 w-11 place-items-center rounded-full bg-white/10 text-[10px] font-bold sm:h-14 sm:w-14">{p.club}</span>}
        {/* C and V always show; gold marks whoever has the armband (the vice-captain if the captain didn't play). */}
        {(p.pick.is_captain || p.pick.is_vice_captain) && (
          <span className="absolute -start-1.5 top-0">
            <Badge className={p.armband ? "bg-gold text-black" : p.pick.is_captain ? "bg-[#8fa0b8] text-black" : "bg-white text-black"}
              title={p.armband ? t("lu.captain") : p.pick.is_captain ? t("lu.legendC") : t("lu.legendV")}>
              {p.pick.is_captain ? t("lu.c") : t("lu.v")}{p.mult === 3 ? "×3" : ""}
            </Badge>
          </span>
        )}
        {p.subIn && <span className="absolute -end-1.5 top-0"><Badge className="bg-green text-black" title={t("lu.subIn")}>▲</Badge></span>}
        {p.subOut && <span className="absolute -end-1.5 top-0"><Badge className="bg-danger text-white" title={t("lu.subOut")}>▼</Badge></span>}
      </div>
      <div className="-mt-0.5 w-full overflow-hidden rounded shadow-[0_3px_8px_rgba(0,0,0,0.45)]">
        <div className="truncate bg-[#f4f7fc] px-0.5 text-center text-[10px] font-bold leading-[17px] text-[#0a1a36] sm:text-[11px]">
          <bdi>{p.name}</bdi>
        </div>
        <div className={`text-center font-display text-[13px] font-extrabold leading-[17px] tabular-nums ${plate(pts, played, bench && p.mult === 0)}`}
          title={waiting ? t("lu.notPlayedYet") : played ? undefined : t("lu.didNotPlay")}>
          {waiting ? "–" : pts}
        </div>
      </div>
    </div>
  );
}
