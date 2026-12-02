import Link from "next/link";
import type { Locale, T, TKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import type { Leader } from "@/lib/view";
import { Crest, TeamLink } from "./ui";

/** Competition ranking: equal scores share a place (1, 1, 3). */
export function ranks(values: number[]): number[] {
  const out: number[] = [];
  values.forEach((v, i) => out.push(i > 0 && values[i - 1] === v ? out[i - 1] : i + 1));
  return out;
}

/**
 * Names keep their own direction (dir="auto") so Latin names truncate at their end inside the Arabic layout;
 * this aligns them to the page's start side whichever script they are written in.
 */
export function nameAlign(name: string, locale: Locale) {
  return /[\u0590-\u08ff]/.test(name) === (locale === "ar") ? "text-start" : "text-end";
}

export function ManagerLine({ m, rank, highlight, t, locale }: { m: Leader; rank: number | null; highlight: string; t: T; locale: Locale }) {
  return (
    <li className="flex list-none items-center gap-2 py-1.5">
      {rank !== null && <span className={`w-6 shrink-0 text-center font-display text-lg font-bold tabular-nums ${highlight}`}>{rank}</span>}
      <Crest team={m.team} size={22} />
      <div className="min-w-0 flex-1">
        <Link href={`/players/${m.member.fplEntryId}`} dir="auto" className={`block truncate text-sm font-semibold hover:text-neon ${nameAlign(m.member.playerName, locale)}`}>{m.member.playerName}</Link>
        <div className="truncate text-[11px] text-muted"><TeamLink team={m.team} /> · <bdi>{m.member.entryName}</bdi></div>
      </div>
      {m.hit > 0 && <bdi dir="ltr" className="text-[10px] text-danger">−{m.hit}</bdi>}
      {m.chip && <span className="rounded bg-neon/15 px-1 text-[10px] text-neon">{t(`chipShort.${m.chip}` as TKey)}</span>}
      <span className={`font-display text-xl font-bold tabular-nums ${highlight === "text-danger" ? "text-danger" : ""}`}>{m.net}</span>
    </li>
  );
}

/**
 * One group's managers in a gameweek, best first. With `limit` it shows the top few plus the lowest
 * (the home page cards) and links to the full ranking; without it, every manager of the group.
 */
export async function GroupManagersCard({ title, managers, limit, moreHref }: { title: string; managers: Leader[]; limit?: number; moreHref?: string }) {
  const { t, locale } = await getI18n();
  const places = ranks(managers.map((m) => m.net));
  const shown = limit ? managers.slice(0, limit) : managers;
  const worst = limit && managers.length > limit ? managers.at(-1) : undefined;
  const last = managers.length - 1;
  return (
    <div className="card flex flex-col p-3">
      <div className="mb-2 truncate text-[11px] font-bold uppercase tracking-widest text-neon">{title}</div>
      <ol className="flex flex-col divide-y divide-line/15">
        {shown.map((m, i) => {
          const isWorst = !limit && i === last && last > 2;
          return (
            <ManagerLine key={m.member.id} m={m} rank={places[i]} t={t} locale={locale}
              highlight={isWorst ? "text-danger" : places[i] === 1 ? "text-gold" : places[i] <= 3 ? "text-text" : "text-muted"} />
          );
        })}
      </ol>
      {worst && (
        <div className="mt-2 border-t border-danger/30 pt-2">
          <div className="mb-1 text-[10px] font-bold uppercase tracking-widest text-danger">{t("home.worst")}</div>
          <ManagerLine m={worst} rank={null} highlight="text-danger" t={t} locale={locale} />
        </div>
      )}
      {moreHref && (
        <Link href={moreHref} className="mt-2 border-t border-line/15 pt-2 text-center text-xs text-neon hover:underline">
          {t("c.next", { label: t("wk.fullRanking", { n: managers.length }) })}
        </Link>
      )}
    </div>
  );
}
