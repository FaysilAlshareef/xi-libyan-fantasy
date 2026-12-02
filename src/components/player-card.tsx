import Link from "next/link";
import type { TKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { RATING_KEYS, type PlayerSummary } from "@/lib/players";
import { Crest } from "./ui";

/** 🇱🇾 from "LY". */
export function flagOf(iso: string | null | undefined) {
  if (!iso || !/^[A-Za-z]{2}$/.test(iso)) return null;
  return String.fromCodePoint(...[...iso.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

export const plBadge = (code: number | null | undefined) =>
  code ? `https://resources.premierleague.com/premierleague/badges/50/t${code}.png` : null;

/**
 * The player card: overall rating and six ratings on a shield in the league's style. Its size comes
 * from the font size: `sm` for the grid, `lg` for the player's page.
 */
export async function PlayerCard({ p, size = "sm", link = true }: { p: PlayerSummary; size?: "sm" | "lg"; link?: boolean }) {
  const { t } = await getI18n();
  const r = p.ratings;
  const flag = flagOf(p.profile?.regionIso);
  const club = plBadge(p.profile?.favouriteCode);
  const name = p.playerName || `#${p.fplEntryId}`;
  const left = p.member.toGw !== null;
  const body = (
    <div className="xi-card" data-tier={r.tier}>
      <div className="xi-card-in">
        <div className="relative flex items-start gap-[0.4em] px-[1.3em] pt-[1.6em]">
          <div className="flex w-[3.6em] flex-col items-center gap-[0.25em] leading-none">
            <span className="edge-text font-display text-[3.4em] font-extrabold tabular-nums" dir="ltr">{r.overall}</span>
            <span className="font-display text-[1.05em] font-bold tracking-widest text-text">{p.team?.short ?? "—"}</span>
            <span className="edge-line my-[0.15em] h-px w-[2.6em]" />
            {flag ? <span className="text-[1.5em] leading-none">{flag}</span> : null}
          </div>
          <div className="relative flex flex-1 items-center justify-center pt-[0.4em]">
            <div className="absolute inset-[8%] rounded-full bg-[radial-gradient(circle,var(--sheen),transparent_70%)]" />
            <div className="relative">
              {p.team ? <Crest team={p.team} size={size === "lg" ? 132 : 76} /> : <div className="h-[7.6em] w-[7.6em]" />}
            </div>
            {p.member.isCaptain && !left && (
              <span className="absolute end-0 top-0 rounded-full border border-gold/60 bg-gold/20 px-[0.5em] font-display text-[0.9em] font-bold text-gold" title={t("team.captain")}>C</span>
            )}
          </div>
        </div>

        <div className="relative mt-[0.5em] px-[1em] text-center">
          <div dir="auto" className="chrome truncate text-[1.55em] leading-tight">{name}</div>
          <bdi className="block truncate text-[0.8em] text-muted">{p.entryName}</bdi>
        </div>
        <div className="edge-line mx-[1.6em] my-[0.45em] h-px" />

        <dl className="relative mx-auto grid w-[84%] grid-cols-2 gap-x-[1.1em] gap-y-[0.15em] font-display">
          {RATING_KEYS.map((k) => (
            <div key={k} className="flex items-baseline justify-between gap-[0.4em]" title={size === "lg" ? t(`card.help.${k}` as TKey) : undefined}>
              <dd className="text-[1.3em] font-extrabold tabular-nums">{r[k]}</dd>
              <dt className="truncate text-[0.85em] font-bold tracking-wider text-muted">{t(`card.${k}` as TKey)}</dt>
            </div>
          ))}
        </dl>

        <div className="relative mt-auto mb-[13%] flex items-center justify-center gap-[0.6em] text-[0.8em] text-muted">
          {club && <Crest team={{ id: 0, short: "", logoUrl: club }} size={size === "lg" ? 22 : 14} />}
          <span className="font-display font-bold tracking-widest">{left ? t("pl.left") : t(`card.tier.${r.tier}` as TKey)}</span>
        </div>
      </div>
    </div>
  );
  const fontSize = size === "lg" ? "text-[16px] sm:text-[19px]" : "text-[9px] sm:text-[10.5px]";
  return link ? (
    <Link href={`/players/${p.fplEntryId}`} className={`xi-card-wrap block ${fontSize}`} aria-label={`${name} · ${r.overall}`}>{body}</Link>
  ) : <div className={`xi-card-wrap ${fontSize}`}>{body}</div>;
}
