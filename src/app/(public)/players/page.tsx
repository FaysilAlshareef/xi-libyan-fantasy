import Link from "next/link";
import { Crest, Empty, Heading } from "@/components/ui";
import { nm, type TKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { PLAYER_SORTS, playerSummaries, sortPlayers, type PlayerSort } from "@/lib/players";
import { getPublicWorld } from "@/lib/view";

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
  const sort: PlayerSort = PLAYER_SORTS.includes(sp.sort as PlayerSort) ? (sp.sort as PlayerSort) : "total";
  const w = await getPublicWorld();
  const all = await playerSummaries(w);
  const words = fold(q).split(/\s+/).filter(Boolean);
  const list = sortPlayers(all, sort).filter((p) => {
    if (team && p.team?.id !== team) return false;
    const hay = fold(`${p.playerName} ${p.entryName} ${p.fplEntryId} ${p.team?.short ?? ""} ${p.team?.name ?? ""} ${p.team?.nameAr ?? ""}`);
    return words.every((x) => hay.includes(x));
  });
  const teams = [...new Map(all.filter((p) => p.team).map((p) => [p.team!.id, p.team!])).values()].sort((a, b) => a.short.localeCompare(b.short));
  const href = (s: PlayerSort) => `/players?${new URLSearchParams({ ...(q ? { q } : {}), ...(team ? { team: String(team) } : {}), sort: s })}`;
  const value = (p: (typeof list)[number]) =>
    sort === "avg" ? p.avg.toFixed(1) : sort === "form" ? p.form.toFixed(1) : sort === "best" ? (p.best?.net ?? "–") : sort === "hits" ? p.hits : p.total;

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
      </div>

      {list.length === 0 ? <Empty>{t("pl.none")}</Empty> : (
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((p, i) => (
            <li key={p.fplEntryId}>
              <Link href={`/players/${p.fplEntryId}`} className={`card relative flex items-center gap-3 overflow-hidden p-3 transition hover:border-neon/60 ${p.member.toGw !== null ? "opacity-60" : ""}`}>
                <span className="w-7 shrink-0 text-center font-display text-lg font-bold tabular-nums text-muted">{i + 1}</span>
                <Crest team={p.team} size={40} />
                <div className="min-w-0 flex-1">
                  <div dir="auto" className="truncate font-semibold">{p.playerName || `#${p.fplEntryId}`}</div>
                  <bdi className="block truncate text-xs text-muted">{p.entryName}</bdi>
                  <div className="text-[11px] text-muted/80">{p.team?.short ?? "—"}{p.member.toGw !== null ? ` · ${t("pl.left")}` : ""}</div>
                </div>
                <div className="text-end">
                  <div className="font-display text-3xl font-bold leading-none tabular-nums">{value(p)}</div>
                  <div className="text-[10px] uppercase tracking-widest text-muted">{t(`pl.sort.${sort}` as TKey)}</div>
                </div>
              </Link>
            </li>
          ))}
        </ol>
      )}
      <p className="text-[11px] text-muted">{t("pl.netNote")}</p>
    </div>
  );
}
