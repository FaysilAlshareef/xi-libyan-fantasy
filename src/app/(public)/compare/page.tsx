import Link from "next/link";
import type { Member, Team } from "@/db/schema";
import { CompareChart } from "@/components/compare-chart";
import { SIDE_COLORS } from "@/components/side-colors";
import { PlayerDiff } from "@/components/lineups";
import { MatchTable } from "@/components/match-table";
import { SearchSelect } from "@/components/search-select";
import { Crest, Empty, Heading, NumSeq } from "@/components/ui";
import { headToHead, managerStats, record, seasonEntries, teamStats, weeksWon, type SideStats } from "@/lib/compare";
import { memberActive } from "@/lib/engine";
import { nm, type T, type TKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { lineupsFor, playerDiff } from "@/lib/lineups";
import { getPublicWorld, liveInfo, sortMembers } from "@/lib/view";
import type { World } from "@/lib/world";

export async function generateMetadata() {
  return { title: (await getI18n()).t("cmp.title") };
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

type Side = { key: string; label: string; sub: string; team: Team; stats: SideStats; members: Member[]; href?: string };

export default async function ComparePage({ searchParams }: PageProps<"/compare">) {
  const sp = await searchParams;
  const { t, locale } = await getI18n();
  const w = await getPublicWorld();
  const mode = one(sp.type) === "managers" ? "managers" : "teams";
  const a = Number(one(sp.a)), b = Number(one(sp.b));

  const teams = [...w.teams].filter((x) => w.members.some((m) => m.teamId === x.id)).sort((x, y) => x.short.localeCompare(y.short));
  const memberById = new Map(w.members.map((m) => [m.id, m]));
  let sides: [Side, Side] | null = null;
  if (a && b && a !== b) {
    const entries = await seasonEntries(w);
    if (mode === "teams") {
      const ta = w.teamById.get(a), tb = w.teamById.get(b);
      if (ta && tb) {
        sides = [ta, tb].map((team) => ({
          key: `t${team.id}`, label: team.short, sub: nm(locale, team), team, href: `/teams/${team.id}`,
          stats: teamStats(w, entries, team.id), members: w.members.filter((m) => m.teamId === team.id),
        })) as [Side, Side];
      }
    } else {
      const ma = memberById.get(a), mb = memberById.get(b);
      if (ma && mb) {
        sides = [ma, mb].map((m) => ({
          key: `m${m.id}`, label: m.playerName || `#${m.fplEntryId}`, sub: `${m.entryName} · ${w.teamById.get(m.teamId)?.short ?? ""}`,
          team: w.teamById.get(m.teamId)!, href: `/teams/${m.teamId}`, stats: managerStats(entries, m), members: [m],
        })) as [Side, Side];
      }
    }
  }

  const href = (q: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v !== undefined) p.set(k, String(v));
    return `/compare?${p}`;
  };

  return (
    <div className="flex flex-col gap-8">
      <Heading title={t("cmp.title")} />

      <nav aria-label={t("cv.views")} className="mx-auto flex w-full max-w-sm rounded-xl border border-line/40 bg-black/20 p-1">
        {(["teams", "managers"] as const).map((m) => (
          <Link key={m} href={href({ type: m === "managers" ? "managers" : undefined })} aria-current={m === mode ? "page" : undefined}
            className={`flex-1 rounded-lg px-3 py-1.5 text-center text-sm font-semibold transition ${m === mode ? "bg-neon/15 text-neon shadow-[inset_0_0_0_1px_var(--neon)]" : "text-muted hover:text-text"}`}>
            {t(`cmp.${m}`)}
          </Link>
        ))}
      </nav>

      <form method="get" action="/compare" className="card relative z-10 grid items-end gap-3 p-4 sm:grid-cols-[1fr_1fr_auto]">
        {mode === "managers" && <input type="hidden" name="type" value="managers" />}
        {([["a", a, 0], ["b", b, 1]] as const).map(([name, value, i]) => (
          <div key={name} className="flex flex-col gap-1">
            <span className="label">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ background: SIDE_COLORS[i] }} />
                {t(i === 0 ? "cmp.first" : "cmp.second")}
              </span>
            </span>
            <SearchSelect key={`${mode}-${name}-${value}`} name={name} label={t(i === 0 ? "cmp.first" : "cmp.second")} defaultValue={value ? String(value) : undefined}
              placeholder={t(mode === "teams" ? "cmp.pickTeam" : "cmp.pickManager")}
              options={mode === "teams"
                ? teams.map((x) => ({ value: String(x.id), label: `${x.short} · ${nm(locale, x)}`, keywords: `${x.name} ${x.nameAr ?? ""}` }))
                : teams.flatMap((x) => sortMembers(w.members.filter((m) => m.teamId === x.id)).map((m) => ({
                  value: String(m.id), label: `${m.playerName || `#${m.fplEntryId}`} (${m.entryName})`, group: x.short,
                  keywords: `${x.name} ${x.nameAr ?? ""} ${m.fplEntryId}`,
                })))} />
          </div>
        ))}
        <div className="flex gap-2">
          <button className="btn flex-1">{t("cmp.go")}</button>
          {sides && (
            <Link href={href({ type: mode === "managers" ? "managers" : undefined, a: b, b: a })} className="btn btn-ghost" title={t("cmp.swap")} aria-label={t("cmp.swap")}>⇄</Link>
          )}
        </div>
      </form>

      {!sides ? (
        <Empty>{a && a === b ? t("cmp.same") : t(mode === "teams" ? "cmp.introTeams" : "cmp.introManagers")}</Empty>
      ) : (
        <Comparison w={w} sides={sides} mode={mode} t={t} />
      )}
    </div>
  );
}

async function Comparison({ w, sides, mode, t }: { w: World; sides: [Side, Side]; mode: "teams" | "managers"; t: T }) {
  const [A, B] = sides;
  const ww = weeksWon(A.stats.weeks, B.stats.weeks);
  const h2h = mode === "teams" ? headToHead(w, A.team.id, B.team.id) : [];
  const recA = mode === "teams" ? record(w.fixtures.filter((f) => f.homeTeamId === A.team.id || f.awayTeamId === A.team.id), A.team.id) : null;
  const recB = mode === "teams" ? record(w.fixtures.filter((f) => f.homeTeamId === B.team.id || f.awayTeamId === B.team.id), B.team.id) : null;
  const h2hRec = mode === "teams" ? record(h2h, A.team.id) : null;

  // Squad difference in the latest gameweek both sides have points for.
  const common = A.stats.weeks.map((x) => x.gw).filter((gw) => B.stats.weeks.some((y) => y.gw === gw));
  const gw = common.at(-1);
  const lineups = gw ? await lineupsFor(w, [...A.members, ...B.members].filter((m) => memberActive(m, gw)), gw, { stripChips: false, live: liveInfo(w, gw).live }) : null;
  const diff = lineups ? playerDiff(lineups.filter((l) => A.members.includes(l.member)), lineups.filter((l) => B.members.includes(l.member))) : null;

  const fmtWeek = (x: SideStats["best"]) => (x ? <>{x.value} <span className="text-[11px] text-muted">{t("c.gw", { n: x.gw })}</span></> : "–");
  // [label, A, B, which is better: 1 = higher, -1 = lower, 0 = no highlight, numbers to compare]
  const rows: [string, React.ReactNode, React.ReactNode, number, number, number][] = [
    [t("cmp.total"), A.stats.total, B.stats.total, 1, A.stats.total, B.stats.total],
    [t("cmp.avg"), A.stats.avg.toFixed(1), B.stats.avg.toFixed(1), 1, A.stats.avg, B.stats.avg],
    [t("cmp.best"), fmtWeek(A.stats.best), fmtWeek(B.stats.best), 1, A.stats.best?.value ?? 0, B.stats.best?.value ?? 0],
    [t("cmp.worst"), fmtWeek(A.stats.worst), fmtWeek(B.stats.worst), 1, A.stats.worst?.value ?? 0, B.stats.worst?.value ?? 0],
    [t("cmp.hits"), <bdi key="a" dir="ltr">{A.stats.hits ? `−${A.stats.hits}` : 0}</bdi>, <bdi key="b" dir="ltr">{B.stats.hits ? `−${B.stats.hits}` : 0}</bdi>, -1, A.stats.hits, B.stats.hits],
    [t("cmp.chips"), <Chips key="a" chips={A.stats.chips} t={t} />, <Chips key="b" chips={B.stats.chips} t={t} />, 0, 0, 0],
    ...(recA && recB ? [
      [t("cmp.record"), <WDL key="a" r={recA} />, <WDL key="b" r={recB} />, 1, recA.won * 3 + recA.drawn, recB.won * 3 + recB.drawn] as [string, React.ReactNode, React.ReactNode, number, number, number],
      [t("cmp.perMatch"), recA.played ? (recA.gf / recA.played).toFixed(1) : "–", recB.played ? (recB.gf / recB.played).toFixed(1) : "–", 1, recA.played ? recA.gf / recA.played : 0, recB.played ? recB.gf / recB.played : 0] as [string, React.ReactNode, React.ReactNode, number, number, number],
    ] : []),
  ];

  return (
    <>
      <section className="panel grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-4 py-6 sm:px-10">
        {sides.map((s, i) => (
          <Link key={s.key} href={s.href ?? "#"} className={`flex flex-col items-center gap-2 text-center hover:text-neon ${i === 1 ? "order-3" : ""}`}>
            <Crest team={s.team} size={64} />
            <bdi className="max-w-full truncate font-display text-xl font-bold sm:text-3xl">{s.label}</bdi>
            <span className="max-w-full truncate text-xs text-muted">{s.sub}</span>
            <span className="h-1 w-10 rounded-full" style={{ background: SIDE_COLORS[i] }} />
          </Link>
        ))}
        <div className="order-2 flex flex-col items-center gap-1">
          <NumSeq values={[ww.aWins, ww.bWins]} className="font-display text-4xl font-bold sm:text-5xl" />
          <div className="text-center text-[11px] leading-tight text-muted">
            {t("cmp.weeksWon")}
            {ww.level > 0 && <div>{t("cmp.weeksLevel", { n: ww.level })}</div>}
          </div>
          {h2hRec && h2hRec.played > 0 && (
            <div className="mt-2 flex flex-col items-center text-center text-[11px] leading-tight text-muted">
              <span>{t("cmp.h2h", { a: A.label })}</span>
              <WDL r={h2hRec} className="text-sm font-bold text-text" />
            </div>
          )}
        </div>
      </section>

      <section className="card overflow-hidden">
        <ul className="divide-y divide-line/15">
          {rows.map(([label, va, vb, better, na, nb]) => {
            const aWins = better !== 0 && na !== nb && (better > 0 ? na > nb : na < nb);
            const bWins = better !== 0 && na !== nb && !aWins;
            return (
              <li key={label} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 py-2.5">
                <span className={`text-center font-display text-xl font-bold tabular-nums ${aWins ? "text-win" : ""}`}>{va}</span>
                <span className="w-28 text-center text-[11px] font-bold uppercase tracking-wider text-muted sm:w-40">{label}</span>
                <span className={`text-center font-display text-xl font-bold tabular-nums ${bWins ? "text-win" : ""}`}>{vb}</span>
              </li>
            );
          })}
        </ul>
      </section>

      <CompareChart title={t("cmp.chartTitle")} a={{ label: A.label, weeks: A.stats.weeks }} b={{ label: B.label, weeks: B.stats.weeks }} />

      <details className="card group overflow-hidden">
        <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold hover:bg-white/[0.03]">{t("cmp.weekByWeek")}</summary>
        <div className="grid grid-cols-4 gap-1 border-t border-line/20 px-4 py-2 text-center text-[11px] font-bold uppercase tracking-wider text-neon/80">
          <span>{t("cmp.gw")}</span><bdi className="truncate">{A.label}</bdi><bdi className="truncate">{B.label}</bdi><span>±</span>
        </div>
        <ul className="divide-y divide-line/10 px-4 pb-2">
          {common.map((g) => {
            const va = A.stats.weeks.find((x) => x.gw === g)!.value, vb = B.stats.weeks.find((x) => x.gw === g)!.value;
            return (
              <li key={g} className="grid grid-cols-4 gap-1 py-1 text-center text-sm tabular-nums">
                <span className="text-muted">{g}</span>
                <span className={va > vb ? "font-bold text-win" : ""}>{va}</span>
                <span className={vb > va ? "font-bold text-win" : ""}>{vb}</span>
                <bdi dir="ltr" className="text-muted">{va - vb > 0 ? `+${va - vb}` : va - vb}</bdi>
              </li>
            );
          })}
        </ul>
      </details>

      {h2h.length > 0 && (
        <section className="flex flex-col gap-3">
          <Heading title={t("cmp.h2hTitle")} />
          <MatchTable w={w} fixtures={h2h} showRound />
        </section>
      )}

      {diff && gw && (
        <section className="flex flex-col gap-4">
          <Heading title={t("cmp.squadDiff", { n: gw })} />
          <PlayerDiff home={A.team} away={B.team} rows={diff.rows} shared={diff.shared} labels={[A.label, B.label]} />
        </section>
      )}
    </>
  );
}

/** Won–drawn–lost in the page's reading order, matching the "W–D–L" / "ف–ت–خ" labels. */
function WDL({ r, className = "" }: { r: { won: number; drawn: number; lost: number }; className?: string }) {
  return <NumSeq className={className} values={[<span key="w" className="text-green">{r.won}</span>, r.drawn, <span key="l" className="text-danger">{r.lost}</span>]} />;
}

function Chips({ chips, t }: { chips: { gw: number; chip: string }[]; t: T }) {
  if (!chips.length) return <span className="text-sm text-muted">–</span>;
  return (
    <span className="flex flex-wrap justify-center gap-1 font-sans text-[11px] font-normal">
      {chips.map((c, i) => (
        <span key={i} className="rounded bg-neon/15 px-1 text-neon">{t(`chipShort.${c.chip}` as TKey)} {t("c.gw", { n: c.gw })}</span>
      ))}
    </span>
  );
}
