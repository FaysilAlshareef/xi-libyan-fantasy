import Link from "next/link";
import type { Fixture, Member, Team } from "@/db/schema";
import { ChipPlanner } from "@/components/chip-planner";
import { MatchMini } from "@/components/home-matches";
import { LineupCard } from "@/components/lineups";
import { SearchSelect } from "@/components/search-select";
import { Crest, Empty, Heading } from "@/components/ui";
import { chipPeriod, chipPlanner } from "@/lib/chips";
import { hitLimit } from "@/lib/hits";
import { nm, type Locale, type T, type TKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { matchResult } from "@/lib/standings";
import { HORIZON, nextMatches, planners, planningGameweeks, suggestionsFor, type SquadGap, type Suggestions } from "@/lib/suggest";
import { total, type Projection } from "@/lib/suggest-core";
import { favoriteTeamId, getPublicWorld, seasonEntryRows, sortMembers } from "@/lib/view";
import { memberActive } from "@/lib/engine";
import type { World } from "@/lib/world";

export async function generateMetadata() {
  return { title: (await getI18n()).t("sg.title") };
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const FPL = "https://fantasy.premierleague.com";
const href = (m: number, f?: number) => `/suggestions?m=${m}${f ? `&f=${f}` : ""}`;
const nameOf = (m: Member) => m.playerName || `#${m.fplEntryId}`;
const pts = (n: number) => n.toFixed(1);
const money = (tenths: number) => `£${(tenths / 10).toFixed(1)}m`;

export default async function SuggestionsPage({ searchParams }: PageProps<"/suggestions">) {
  const sp = await searchParams;
  const { t, locale } = await getI18n();
  const w = await getPublicWorld();
  const plan = w.season.isCurrent ? await planningGameweeks() : null;
  if (!plan) {
    return (
      <div className="flex flex-col gap-8">
        <Heading title={t("sg.title")} />
        <Empty>{t(w.season.isCurrent ? "sg.noGameweek" : "sg.oldSeason")}</Empty>
      </div>
    );
  }
  const members = planners(w, plan.next);
  const member = members.find((m) => m.id === Number(one(sp.m)));
  const teams = w.teams.filter((x) => members.some((m) => m.teamId === x.id)).sort((a, b) => a.short.localeCompare(b.short));
  const fav = await favoriteTeamId(w);
  // One tap to the likely managers: the chosen one's team, the two teams of a match (?f=), a team (?t=), or the visitor's own.
  const wanted = w.fixtures.find((f) => f.id === Number(one(sp.f)));
  const quick = (member ? [member.teamId] : wanted ? [wanted.homeTeamId, wanted.awayTeamId] : [Number(one(sp.t)) || fav])
    .map((id) => ({ team: teams.find((x) => x.id === id), list: sortMembers(members.filter((m) => m.teamId === id)) }));

  const matches = member ? nextMatches(w, member.teamId, plan.next) : [];
  const match = matches.find((x) => x.f.id === Number(one(sp.f))) ?? matches[0];

  return (
    <div className="flex flex-col gap-8">
      <Heading title={t("sg.title")} tags={match ? [t("c.gwLong", { n: String(match.gw).padStart(2, "0") })] : []} />

      <div className="flex flex-col gap-3">
        <form method="get" action="/suggestions" className="card relative z-10 grid items-end gap-3 p-4 sm:grid-cols-[1fr_auto]">
          <div className="flex flex-col gap-1">
            <span className="label">{t("sg.manager")}</span>
            <SearchSelect key={member?.id ?? 0} name="m" label={t("sg.manager")} defaultValue={member ? String(member.id) : undefined} placeholder={t("cmp.pickManager")}
              options={teams.flatMap((x) => sortMembers(members.filter((m) => m.teamId === x.id)).map((m) => ({
                value: String(m.id), label: `${nameOf(m)} (${m.entryName})`, group: x.short, keywords: `${x.name} ${x.nameAr ?? ""} ${m.fplEntryId}`,
              })))} />
          </div>
          <button className="btn">{t("sg.go")}</button>
        </form>
        {quick.map(({ team, list }) => team && (
          <nav key={team.id} aria-label={team.short} className="flex flex-wrap items-center justify-center gap-2">
            <Crest team={team} size={24} />
            {list.map((m) => (
              <Link key={m.id} href={href(m.id, match?.f.id ?? wanted?.id)} aria-current={m.id === member?.id ? "page" : undefined}
                className={`rounded-full border px-3 py-1 text-sm transition ${m.id === member?.id ? "border-neon bg-neon/15 text-neon" : "border-line/40 text-muted hover:text-text"}`}>
                <bdi>{nameOf(m)}</bdi>
              </Link>
            ))}
          </nav>
        ))}
      </div>

      {!member ? <Empty>{t("sg.intro")}</Empty>
        : !match ? <Empty>{t("sg.noMatch", { team: w.teamById.get(member.teamId)?.short ?? "" })}</Empty>
        : <Plan w={w} member={member} matches={matches} match={match} last={plan.last} t={t} locale={locale} />}
    </div>
  );
}

async function Plan({ w, member, matches, match, last, t, locale }: {
  w: World; member: Member; matches: { f: Fixture; gw: number }[]; match: { f: Fixture; gw: number }; last: number; t: T; locale: Locale;
}) {
  const { f, gw } = match;
  const team = w.teamById.get(member.teamId)!;
  const opponent = w.teamById.get(f.homeTeamId === team.id ? f.awayTeamId! : f.homeTeamId!)!;
  const round = w.roundById.get(f.roundId)!;
  const stage = w.stageById.get(round.stageId)!;
  const comp = w.compById.get(stage.competitionId)!;
  const [s, rows] = await Promise.all([suggestionsFor(w, member, opponent.id, gw, last), seasonEntryRows(w.season.id)]);
  const compOf = (x: Fixture) => w.compById.get(w.stageById.get(w.roundById.get(x.roundId)!.stageId)!.competitionId)!;
  const [, lastChipGw] = chipPeriod(gw);
  const freeChips = chipPlanner(w, rows, member.id, gw).filter((c) => c.state === "free");

  return (
    <>
      <section className="panel flex flex-col items-center gap-4 p-5 text-center sm:p-7">
        {matches.length > 1 && (
          <nav aria-label={t("sg.whichMatch")} className="flex flex-wrap justify-center gap-2">
            {matches.map((x) => (
              <Link key={x.f.id} href={href(member.id, x.f.id)} aria-current={x.f.id === f.id ? "page" : undefined}
                className={`rounded-lg px-3 py-1 text-sm font-semibold ${x.f.id === f.id ? "bg-neon/15 text-neon shadow-[inset_0_0_0_1px_var(--neon)]" : "text-muted hover:text-text"}`}>
                {nm(locale, compOf(x.f))}
              </Link>
            ))}
          </nav>
        )}
        <div className="grid w-full max-w-md grid-cols-[1fr_auto_1fr] items-center gap-3">
          <Side team={team} locale={locale} />
          <Link href={`/match/${f.id}`} className="font-display text-2xl font-bold text-muted hover:text-neon">{t("c.vs")}</Link>
          <Side team={opponent} locale={locale} />
        </div>
        <div className="text-sm text-muted">{nm(locale, comp)} · {t("c.gw", { n: gw })}</div>
        <ul className="flex flex-col gap-1 text-xs text-muted">
          <li>{t("sg.hitLimit", { n: hitLimit(comp, stage, round) })}</li>
          {!stage.countChips && <li className="text-amber">{t("sg.chipsOff")}</li>}
        </ul>
      </section>

      {!s ? <Empty>{t("sg.noSquad")}</Empty> : (
        <>
          <Section title={t("sg.captains")} note={t("sg.captainsHelp")}>
            <CaptainList s={s} t={t} />
          </Section>

          <Section title={t("sg.transfers")} note={t("sg.transfersHelp", { from: gw, to: Math.min(38, gw + HORIZON - 1) })}>
            <div className="flex flex-wrap justify-center gap-2 text-sm">
              {s.free !== null && <Fact label={t("sg.free")} value={String(s.free)} />}
              {s.bank !== null && <Fact label={t("sg.bank")} value={money(s.bank)} />}
              <Fact label={t("cp.title")} value={freeChips.length ? freeChips.map((c) => t(`chipShort.${c.chip}` as TKey)).join(" · ") : "–"} />
            </div>
            {freeChips.length > 0 && lastChipGw - gw <= 2 && (
              <p className="text-center text-sm text-amber">{t("sg.chipsExpire", { chips: freeChips.map((c) => t(`chip.${c.chip}` as TKey)).join(locale === "ar" ? "، " : ", "), n: lastChipGw })}</p>
            )}
            <TransferIdeas s={s} t={t} />
            <a href={`${FPL}/transfers`} target="_blank" rel="noopener noreferrer" className="btn self-center">{t("sg.openFpl")} ↗</a>
          </Section>

          <Section title={t("sg.squad")} note={s.beforeFreeHit ? t("sg.beforeFreeHit") : t("sg.squadFrom", { n: s.squadGw })}>
            <SquadTable s={s} t={t} />
            <a href={`${FPL}/my-team`} target="_blank" rel="noopener noreferrer" className="self-center text-sm text-neon hover:underline">{t("sg.openTeam")} ↗</a>
          </Section>

          <Section title={t("sg.opponent", { team: opponent.short })}>
            <OpponentForm w={w} opponent={opponent} t={t} locale={locale} />
            <OpponentCaptains s={s} t={t} />
            <div className="flex flex-col gap-2">
              <h3 className="text-center font-display text-xl font-bold">{t("sg.lastLineups", { n: s.squadGw })}</h3>
              <div className="grid items-start gap-3 md:grid-cols-3">
                {s.opponents.map((o) => o.lineup && <LineupCard key={o.member.id} lineup={o.lineup} team={opponent} gw={s.squadGw} />)}
              </div>
              {s.opponents.every((o) => !o.lineup) && <p className="text-center text-sm text-muted">{t("sg.noLineups")}</p>}
            </div>
            <ChipPlanner w={w} members={sortMembers(w.members.filter((m) => m.teamId === opponent.id && memberActive(m, gw)))} rows={rows} gw={gw} />
          </Section>

          {s.known > 0 && (
            <Section title={t("sg.difference")} note={t("sg.differenceHelp")}>
              <div className="grid gap-4 md:grid-cols-2">
                <GapList team={opponent} title={t("sg.threats", { team: opponent.short })} list={s.threats} own={(g) => g.theirs} other={(g) => g.mine} t={t} />
                <GapList team={team} title={t("sg.edges", { team: team.short })} list={s.edges} own={(g) => g.mine} other={(g) => g.theirs} t={t} />
              </div>
              {s.shared.length > 0 && (
                <div className="flex flex-col items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-widest text-muted">{t("lu.shared")}</span>
                  <div className="flex flex-wrap justify-center gap-1.5">
                    {s.shared.map((g) => <span key={g.p.id} className="rounded-full border border-line/30 px-2 py-0.5 text-xs text-muted"><bdi>{g.p.name}</bdi> ×{g.mine}</span>)}
                  </div>
                </div>
              )}
            </Section>
          )}

          <div className="card p-4 text-center text-xs leading-relaxed text-muted">
            <p>{t("sg.howEstimate")}</p>
            <p>{t("sg.hidden", { n: s.squadGw })}</p>
          </div>
        </>
      )}
    </>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <div className="text-center">
        <h2 className="font-display text-3xl font-bold">{title}</h2>
        {note && <p className="mx-auto max-w-2xl text-xs text-muted">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function Side({ team, locale }: { team: Team; locale: Locale }) {
  return (
    <Link href={`/teams/${team.id}`} className="flex flex-col items-center gap-1.5 hover:text-neon">
      <Crest team={team} size={60} />
      <span className="font-display text-2xl font-bold leading-none">{team.short}</span>
      <span className="text-xs text-muted">{nm(locale, team)}</span>
    </Link>
  );
}

const Fact = ({ label, value }: { label: string; value: string }) => (
  <span className="card flex items-baseline gap-2 px-3 py-1.5"><span className="text-xs text-muted">{label}</span><bdi className="font-display text-lg font-bold tabular-nums">{value}</bdi></span>
);

/** Next match(es) of a player, e.g. "ARS (H)"; or that his club doesn't play. */
function Games({ p, t }: { p: Projection; t: T }) {
  if (!p.games.length) return <span className="text-danger">{t("sg.blank")}</span>;
  return <>{p.games.map((g, i) => <span key={i} className={g.difficulty <= 2 ? "text-green" : g.difficulty >= 4 ? "text-amber" : ""}>{i > 0 && " + "}<bdi>{g.opponent}</bdi> ({t(g.home ? "sg.home" : "sg.away")})</span>)}</>;
}

/** FPL's own injury note stays in English, as FPL writes it. */
function Doubt({ p, t }: { p: Projection; t: T }) {
  if (p.available >= 1) return null;
  return (
    <span className={`rounded px-1.5 text-[10px] font-bold ${p.available > 0 ? "bg-amber/20 text-amber" : "bg-danger/20 text-danger"}`} title={p.news}>
      {p.available > 0 ? t("sg.chance", { n: Math.round(p.available * 100) }) : t("sg.out")}
    </span>
  );
}

function PlayerName({ p, t }: { p: Projection; t: T }) {
  return (
    <span className="min-w-0">
      <span className="flex flex-wrap items-center gap-1.5"><bdi className="truncate font-semibold">{p.name}</bdi><Doubt p={p} t={t} /></span>
      <span className="block text-[11px] text-muted">{p.clubShort} · {t(`pos.${p.type}` as TKey)} · <Games p={p} t={t} /></span>
    </span>
  );
}

function CaptainList({ s, t }: { s: Suggestions; t: T }) {
  return (
    <ol className="card mx-auto w-full max-w-2xl divide-y divide-line/15">
      {s.captains.map(({ p, owners, captains }, i) => (
        <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
          <span className={`w-5 text-center font-display text-xl font-bold ${i === 0 ? "text-gold" : "text-muted"}`}>{i + 1}</span>
          <span className="min-w-0 flex-1">
            <PlayerName p={p} t={t} />
            {s.known > 0 && (
              <span className={`block text-[11px] ${captains ? "text-neon" : owners ? "text-muted" : "text-gold"}`}>
                {captains ? t("sg.capSame", { n: captains, all: s.known }) : owners ? t("sg.capOwned", { n: owners, all: s.known }) : t("sg.capUnique")}
              </span>
            )}
          </span>
          <Estimate value={p.weeks[0]} t={t} />
        </li>
      ))}
      {s.captains.length === 0 && <li className="p-4 text-center text-sm text-muted">{t("sg.noCaptain")}</li>}
    </ol>
  );
}

const Estimate = ({ value, t }: { value: number; t: T }) => (
  <span className="text-center leading-none" title={t("sg.estimate")}>
    <span dir="ltr" className="block font-display text-2xl font-bold tabular-nums">{pts(value)}</span>
    <span className="text-[10px] text-muted">{t("sg.estShort")}</span>
  </span>
);

function TransferIdeas({ s, t }: { s: Suggestions; t: T }) {
  if (!s.transfers.length) return <Empty>{t("sg.noTransfers")}</Empty>;
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {s.transfers.map((x) => (
        <li key={x.in.id} className="card flex flex-col gap-2 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className={`rounded px-1.5 text-[11px] font-bold ${x.kind === "best" ? "bg-green/20 text-green" : x.kind === "cover" ? "bg-neon/15 text-neon" : "bg-gold/20 text-gold"}`}>{t(`sg.kind.${x.kind}` as TKey)}</span>
            <span className="text-sm"><bdi dir="ltr" className="font-display text-xl font-bold text-win">+{pts(x.gain)}</bdi> <span className="text-[11px] text-muted">{t("sg.gain")}</span></span>
          </div>
          {([["sg.sell", x.out, "text-danger"], ["sg.buy", x.in, "text-green"]] as const).map(([key, p, color]) => (
            <div key={key} className="grid grid-cols-[2.6rem_minmax(0,1fr)_auto] items-center gap-2 text-sm">
              <span className={`text-xs font-bold ${color}`}>{t(key)}</span>
              <PlayerName p={p} t={t} />
              <span className="text-end text-xs text-muted"><bdi dir="ltr" className="block tabular-nums">{money(p.price)}</bdi><bdi dir="ltr" className="tabular-nums">{pts(total(p))}</bdi> {t("sg.estShort")}</span>
            </div>
          ))}
          <p className="text-[11px] text-muted">
            {s.known > 0 && (s.owners(x.in.id) ? t("sg.ownedBy", { n: s.owners(x.in.id), all: s.known }) : t("sg.ownedByNone"))}
            {s.free === 0 && <span className={x.gain > 4 ? "text-amber" : "text-danger"}> {t(x.gain > 4 ? "sg.hitWorth" : "sg.hitNotWorth")}</span>}
          </p>
        </li>
      ))}
    </ul>
  );
}

function SquadTable({ s, t }: { s: Suggestions; t: T }) {
  const order = (a: Projection, b: Projection) => a.type - b.type || b.weeks[0] - a.weeks[0];
  const parts = [["sg.start", s.squad.filter((p) => s.xi.has(p.id))], ["lu.bench", s.squad.filter((p) => !s.xi.has(p.id))]] as const;
  return (
    <div className="grid items-start gap-3 md:grid-cols-2">
      {parts.map(([key, list]) => (
        <div key={key} className="card overflow-hidden">
          <h3 className="border-b border-line/20 bg-white/[0.03] px-4 py-2 font-display text-lg font-bold">{t(key)}</h3>
          <ul className="divide-y divide-line/10 px-4">
            {[...list].sort(order).map((p) => (
              <li key={p.id} className="flex items-center gap-2 py-1.5 text-sm">
                <span className="min-w-0 flex-1"><PlayerName p={p} t={t} />{p.available < 1 && p.news && <span dir="ltr" className="block text-[11px] text-amber/90"><bdi>{p.news}</bdi></span>}</span>
                <bdi dir="ltr" className="font-display text-lg font-bold tabular-nums">{pts(p.weeks[0])}</bdi>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function OpponentForm({ w, opponent, t, locale }: { w: World; opponent: Team; t: T; locale: Locale }) {
  const played = w.fixtures
    .filter((f) => (f.homeTeamId === opponent.id || f.awayTeamId === opponent.id) && f.status !== "scheduled")
    .map((f) => ({ f, round: w.roundById.get(f.roundId)! }))
    .sort((a, b) => b.round.gameweek - a.round.gameweek || a.f.id - b.f.id);
  if (!played.length) return null;
  const latest = played.filter((x) => x.round.gameweek === played[0].round.gameweek);
  const form = played.filter((x) => x.f.status === "final").slice(0, 5).reverse();
  const tone = { W: "bg-green/20 text-green", D: "bg-white/10 text-muted", L: "bg-danger/20 text-danger" };
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-3">
      {form.length > 0 && (
        <div className="flex items-center justify-center gap-1.5">
          <span className="text-xs text-muted">{t("sg.form")}</span>
          {form.map(({ f, round }) => {
            const r = matchResult(f, opponent.id);
            return r && <Link key={f.id} href={`/match/${f.id}`} title={t("c.gw", { n: round.gameweek })} className={`grid h-6 min-w-6 place-items-center rounded px-1 text-xs font-bold ${tone[r]}`}>{t(`form.${r}`)}</Link>;
          })}
        </div>
      )}
      {latest.map(({ f, round }) => (
        <div key={f.id} className="card p-2">
          <div className="px-2 pb-1 text-[11px] uppercase tracking-wider text-muted">{t("sg.lastMatch")} · {nm(locale, w.compById.get(w.stageById.get(round.stageId)!.competitionId))} · {t("c.gw", { n: round.gameweek })}</div>
          <MatchMini w={w} f={f} t={t} fav={null} big />
        </div>
      ))}
    </div>
  );
}

function OpponentCaptains({ s, t }: { s: Suggestions; t: T }) {
  const gws = s.opponents[0]?.captains.map((c) => c.gw) ?? [];
  if (!gws.length) return null;
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-muted">
            <th className="px-3 py-2 text-start">{t("sg.theirCaptains")}</th>
            {gws.map((g) => <th key={g} className="px-2 py-2 text-center">{t("c.gw", { n: g })}</th>)}
          </tr>
        </thead>
        <tbody>
          {s.opponents.map((o) => (
            <tr key={o.member.id} className="border-t border-line/15">
              <td className="px-3 py-2"><Link href={`/players/${o.member.fplEntryId}`} dir="auto" className="font-semibold hover:text-neon">{nameOf(o.member)}</Link></td>
              {o.captains.map((c) => (
                <td key={c.gw} className="px-2 py-2 text-center">
                  <bdi>{c.name ?? "–"}</bdi>
                  {c.chip && <span className="ms-1 rounded bg-neon/15 px-1 text-[10px] text-neon" title={t(`chip.${c.chip}` as TKey)}>{t(`chipShort.${c.chip}` as TKey)}</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function GapList({ team, title, list, own, other, t }: { team: Team; title: string; list: SquadGap[]; own: (g: SquadGap) => number; other: (g: SquadGap) => number; t: T }) {
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center gap-3 border-b border-line/20 bg-white/[0.03] px-4 py-2.5"><Crest team={team} size={26} /><span className="font-display text-lg font-bold">{title}</span></div>
      <ul className="divide-y divide-line/10 px-4">
        {list.map((g) => (
          <li key={g.p.id} className="flex items-center gap-3 py-1.5 text-sm">
            <span className="min-w-0 flex-1"><PlayerName p={g.p} t={t} /></span>
            <span className="text-xs text-muted">{t("sg.versus", { a: own(g), b: other(g) })}</span>
            <bdi dir="ltr" className="w-9 text-end font-display text-lg font-bold tabular-nums">{pts(g.p.weeks[0])}</bdi>
          </li>
        ))}
        {list.length === 0 && <li className="py-3 text-sm text-muted">{t("lu.noDiff")}</li>}
      </ul>
    </div>
  );
}
