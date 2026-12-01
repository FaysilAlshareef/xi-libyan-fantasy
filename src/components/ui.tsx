import Link from "next/link";
import { Fragment } from "react";
import type { Team } from "@/db/schema";
import { getI18n } from "@/lib/i18n-server";

/** XI mark: bold X + glowing arch doorway with a figure. */
export function BrandMark({ size = 40, gold = false }: { size?: number; gold?: boolean }) {
  const glow = gold ? "#e8b64c" : "#29b6ff";
  return (
    <svg width={size * 1.25} height={size} viewBox="0 0 50 40" aria-hidden direction="ltr" style={{ direction: "ltr" }}>
      <defs>
        <linearGradient id={`xg${gold ? "g" : "b"}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.5" stopColor="#9aa7b8" />
          <stop offset="1" stopColor="#eef2f7" />
        </linearGradient>
      </defs>
      <text x="0" y="36" fontFamily="var(--font-barlow)" fontWeight="800" fontSize="40" fill={`url(#xg${gold ? "g" : "b"})`}>X</text>
      <path d="M30 38 V12 a7 7 0 0 1 14 0 V38" fill={gold ? "rgba(232,182,76,0.2)" : "rgba(41,182,255,0.2)"} stroke={glow} strokeWidth="2" style={{ filter: `drop-shadow(0 0 4px ${glow})` }} />
      <path d="M37 26 a1.6 1.6 0 1 1 0.01 0 M35.6 28 h2.8 l0.6 6 h-1 l-0.5 4 h-1 l-0.5 -4 h-1 z" fill="#03101f" />
    </svg>
  );
}

export function Heading({ title, tags = [], gold = false }: { title: string; tags?: string[]; gold?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <div className="flex items-center gap-3 sm:gap-5">
        <Star gold={gold} />
        <h1 className="chrome text-4xl sm:text-6xl leading-none">{title}</h1>
        <Star gold={gold} />
      </div>
      {tags.length > 0 && (
        <div className="flex flex-wrap justify-center gap-3">
          {tags.map((t) => (
            <span key={t} className={`tag text-sm sm:text-lg ${gold ? "tag-gold" : ""}`}>{t}</span>
          ))}
        </div>
      )}
    </div>
  );
}

function Star({ gold }: { gold?: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden className="shrink-0">
      <path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7L12 17.3 5.8 20.9l1.6-7L2 9.2l7.1-.6z" fill="none" stroke={gold ? "#e8b64c" : "#29b6ff"} strokeWidth="1.6" />
    </svg>
  );
}

/**
 * Smallest Premier League badge that stays sharp on 2x screens. Only 50 and 100 px exist for
 * every club: the 70 px size is missing (403) for several lower-league clubs, e.g. Plymouth.
 */
function badgeAt(url: string, size: number) {
  const m = url.match(/^(https:\/\/resources\.premierleague\.com\/premierleague\/badges\/)\d+(\/t\d+\.png)$/);
  if (!m) return url;
  const px = size * 2 <= 50 ? 50 : 100;
  return `${m[1]}${px}${m[2]}`;
}

const crestColors = ["#1e9bff", "#e8b64c", "#3ee08f", "#ff5470", "#a86bff", "#ff8a3d", "#2dd4bf", "#f472b6"];

export function Crest({ team, size = 40 }: { team?: Pick<Team, "short" | "logoUrl" | "id"> | null; size?: number }) {
  if (!team) {
    return <div style={{ width: size, height: size }} className="rounded-full border border-dashed border-line grid place-items-center text-muted text-xs shrink-0">?</div>;
  }
  if (team.logoUrl) {
    // Lazy so React doesn't preload every badge on the page ahead of the page's own files.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={badgeAt(team.logoUrl, size)} alt="" width={size} height={size} loading="lazy" decoding="async" style={{ width: size, height: size }} className="object-contain shrink-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]" />;
  }
  const c = crestColors[team.id % crestColors.length];
  return (
    <div
      style={{ width: size, height: size, background: `radial-gradient(circle at 30% 25%, ${c}, #0a1a36 75%)`, borderColor: c, fontSize: size * 0.32 }}
      className="rounded-full border-2 grid place-items-center font-display font-extrabold text-white shrink-0 shadow-[0_0_10px_rgba(0,0,0,0.5)]"
    >
      {team.short.slice(0, 3)}
    </div>
  );
}

export async function TeamLink({ team, className = "" }: { team?: Team | null; className?: string }) {
  if (!team) return <span className={`text-muted ${className}`}>{(await getI18n()).t("c.tbd")}</span>;
  return (
    <Link href={`/teams/${team.id}`} className={`hover:text-neon transition-colors ${team.removed ? "line-through opacity-60" : ""} ${className}`}>
      {team.short}
    </Link>
  );
}

export { LiveBadge, WinnerPill } from "./badges";

/**
 * Numbers that belong to sides or labels laid out in the page's direction (A–B, W–D–L): the first value sits
 * on the start side, so in Arabic it is on the right, next to the first side and under the first label.
 * A flex row instead of text, so bidi can't reorder the digits.
 */
export function NumSeq({ values, sep = "–", className = "" }: { values: React.ReactNode[]; sep?: string; className?: string }) {
  return (
    <span className={`inline-flex items-baseline gap-[0.15em] whitespace-nowrap tabular-nums ${className}`}>
      {values.map((v, i) => (
        <Fragment key={i}>
          {i > 0 && <span aria-hidden>{sep}</span>}
          <span>{v}</span>
        </Fragment>
      ))}
    </span>
  );
}

export function Pad2(n: number) {
  return String(n).padStart(2, "0");
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="card p-8 text-center text-muted">{children}</div>;
}

export function CornerDots() {
  return (
    <>
      <div className="dots pointer-events-none absolute start-4 top-4 h-10 w-16 opacity-60" />
      <div className="dots pointer-events-none absolute end-4 top-4 h-10 w-16 opacity-60" />
    </>
  );
}

/** Translated 404 body, shared by the root and public not-found pages. */
export async function NotFoundView() {
  const { t } = await getI18n();
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-20 text-center">
      <span className="chrome font-display text-7xl" dir="ltr">404</span>
      <h1 className="font-display text-3xl font-bold">{t("nf.title")}</h1>
      <p className="text-muted">{t("nf.body")}</p>
      <Link href="/" className="tag text-base">{t("nf.home")}</Link>
    </div>
  );
}
