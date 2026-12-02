import Link from "next/link";
import { PlayerCard } from "@/components/player-card";
import { Empty, Heading } from "@/components/ui";
import { fmtNum, nm, type TKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { PLAYER_SORTS, playerSummaries, sortPlayers, type PlayerSort } from "@/lib/players";
import { getPublicWorld } from "@/lib/view";

const PAGE_SIZE = 24;

export async function generateMetadata() {
  return { title: (await getI18n()).t("pl.title") };
}

/** Same folding as the admin search: case, Arabic letter variants and diacritics. */
function fold(s: string) {
  return s.toLowerCase().normalize("NFKD").replace(/[ً-ٰٟ̀-ͯ]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");
}

export default async function PlayersPage({ searchParams }: PageProps<"/players">) {
  const { t, locale } = await getI18n();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const team = typeof sp.team === "string" ? Number(sp.team) : 0;
  const sort: PlayerSort = PLAYER_SORTS.includes(sp.sort as PlayerSort) ? (sp.sort as PlayerSort) : "rating";
  const w = await getPublicWorld();
  const all = await playerSummaries(w);
  const words = fold(q).split(/\s+/).filter(Boolean);
  const list = sortPlayers(all, sort).filter((p) => {
    if (team && p.team?.id !== team) return false;
    const hay = fold(`${p.playerName} ${p.entryName} ${p.fplEntryId} ${p.team?.short ?? ""} ${p.team?.name ?? ""} ${p.team?.nameAr ?? ""}`);
    return words.every((x) => hay.includes(x));
  });
  const teams = [...new Map(all.filter((p) => p.team).map((p) => [p.team!.id, p.team!])).values()].sort((a, b) => a.short.localeCompare(b.short));
  const href = (s: PlayerSort, page = 1) =>
    `/players?${new URLSearchParams({ ...(q ? { q } : {}), ...(team ? { team: String(team) } : {}), sort: s, ...(page > 1 ? { page: String(page) } : {}) })}`;
  // A page of cards at a time: all of them at once is a 1.6 MB page.
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number(sp.page) || 1));
  const shown = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const value = (p: (typeof list)[number]) =>
    sort === "rating" ? p.ratings.overall : sort === "avg" ? p.avg.toFixed(1) : sort === "form" ? p.form.toFixed(1)
      : sort === "rank" ? (p.profile?.overallRank ? fmtNum(locale, p.profile.overallRank) : "–") : sort === "hits" ? p.hits : p.total;

  return (
    <div className="flex flex-col gap-6">
      <Heading title={t("pl.title")} tags={[t("pl.count", { n: all.length }), w.season.name]} />

      <form className="flex flex-wrap items-end gap-2">
        <input name="q" defaultValue={q} className="input max-w-xs flex-1" placeholder={t("pl.searchPh")} />
        <select name="team" defaultValue={team || ""} className="input w-auto">
          <option value="">{t("pl.allTeams")}</option>
          {teams.map((x) => <option key={x.id} value={x.id}>{x.short} · {nm(locale, x)}</option>)}
        </select>
        <input type="hidden" name="sort" value={sort} />
        <button className="btn">{t("a.search")}</button>
      </form>

      <div className="flex flex-wrap gap-2 text-sm">
        <span className="text-muted">{t("pl.sortBy")}</span>
        {PLAYER_SORTS.map((s) => (
          <Link key={s} href={href(s)} aria-current={s === sort ? "true" : undefined}
            className={`rounded-full border px-3 py-0.5 ${s === sort ? "border-neon text-neon" : "border-line/40 text-muted hover:text-text"}`}>
            {t(`pl.sort.${s}` as TKey)}
          </Link>
        ))}
        <Link href="/players/ratings" className="ms-auto text-neon hover:underline">ⓘ {t("rt.link")}</Link>
      </div>

      {list.length === 0 ? <Empty>{t("pl.none")}</Empty> : (
        <ol className="grid grid-cols-2 justify-items-center gap-x-3 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {shown.map((p, j) => { const i = (page - 1) * PAGE_SIZE + j; return (
            <li key={p.fplEntryId} className={`flex flex-col items-center gap-1.5 ${p.member.toGw !== null ? "opacity-60" : ""}`}>
              <PlayerCard p={p} />
              <div className="flex items-baseline gap-2 text-sm">
                <span className="font-display font-bold text-muted">#{i + 1}</span>
                <span className="font-display text-lg font-bold tabular-nums">{value(p)}</span>
                <span className="text-[10px] uppercase tracking-widest text-muted">{t(`pl.sort.${sort}` as TKey)}</span>
              </div>
            </li>
          ); })}
        </ol>
      )}
      {pages > 1 && (
        <nav className="flex flex-wrap items-center justify-center gap-2" aria-label={t("pl.pages")}>
          {Array.from({ length: pages }, (_, k) => k + 1).map((n) => (
            <Link key={n} href={href(sort, n)} aria-current={n === page ? "page" : undefined}
              className={`min-w-9 rounded-md border px-3 py-1 text-center font-display font-bold ${n === page ? "border-neon text-neon" : "border-line/40 text-muted hover:text-text"}`}>
              {n}
            </Link>
          ))}
        </nav>
      )}
      <p className="text-sm text-muted">
        <Link href="/players/ratings" className="font-semibold text-neon hover:underline">{t("rt.link")}</Link> {t("pl.netNote")}
      </p>
    </div>
  );
}
