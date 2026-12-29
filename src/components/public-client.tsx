"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { fmtDate } from "@/lib/i18n";
import { FAV_COOKIE } from "@/lib/prefs";
import { useI18n } from "./i18n-client";

type NavItem = { href: string; label: string };

const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

/**
 * Main navigation. Desktop/tablet: inline links. Phones: a "☰ <current section>" button that opens
 * the full list — a sideways-scrolling strip gave no hint that more sections existed.
 */
export function NavLinks({ items }: { items: NavItem[] }) {
  const path = usePathname();
  const { t } = useI18n();
  return (
    <>
      <nav className="no-scrollbar hidden min-w-0 flex-1 items-center gap-0.5 overflow-x-auto text-sm lg:flex" aria-label={t("nav.main")}>
        {items.map((n) => {
          const active = isActive(path, n.href);
          return (
            <Link
              key={n.href}
              href={n.href}
              aria-current={active ? "page" : undefined}
              className={`relative whitespace-nowrap rounded-md px-2 pb-2 pt-1.5 transition-colors xl:px-2.5 ${active ? "text-neon" : "text-muted hover:bg-white/5 hover:text-text"}`}
            >
              {n.label}
              {active && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded bg-neon shadow-[0_0_8px_var(--neon)]" />}
            </Link>
          );
        })}
      </nav>
      <MobileMenu items={items} />
    </>
  );
}

function MobileMenu({ items }: { items: NavItem[] }) {
  const path = usePathname();
  const { t } = useI18n();
  // Open state is tied to the page it was opened on, so navigating closes it without an effect.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === path;
  const current = items.find((n) => isActive(path, n.href));

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenOn(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="flex min-w-0 flex-1 justify-end lg:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="mobile-menu"
        onClick={() => setOpenOn(open ? null : path)}
        className={`flex min-w-0 items-center gap-2 rounded-md border px-3 py-1.5 text-sm transition ${open ? "border-neon text-neon" : "border-line/50 text-text"}`}
      >
        <span className="truncate">{current?.label ?? t("nav.menu")}</span>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden className="shrink-0">
          {open ? (
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          ) : (
            <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          )}
        </svg>
        <span className="sr-only">{t("nav.menu")}</span>
      </button>
      {open && (
        <>
          {/* dims the page; sits under the header's own content (negative z inside the header's stacking context) */}
          <button type="button" aria-label={t("nav.close")} className="fixed inset-0 -z-10 cursor-default bg-black/60" onClick={() => setOpenOn(null)} />
          <nav id="mobile-menu" aria-label={t("nav.main")} className="absolute inset-x-0 top-full border-b border-line/40 bg-bg px-4 pb-4 pt-2 shadow-[0_12px_30px_rgba(0,0,0,0.6)]">
            <ul className="flex flex-col">
              {items.map((n) => {
                const active = isActive(path, n.href);
                return (
                  <li key={n.href}>
                    <Link
                      href={n.href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setOpenOn(null)}
                      className={`flex items-center justify-between border-b border-line/15 px-2 py-3.5 text-base ${active ? "text-neon" : "text-text"}`}
                    >
                      {n.label}
                      {active && <span className="h-2 w-2 rounded-full bg-neon shadow-[0_0_8px_var(--neon)]" />}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </>
      )}
    </div>
  );
}

/** While a gameweek is live: re-render the page every minute and show when scores were last pulled. */
export function LiveRefresh({ live, syncedAt }: { live: boolean; syncedAt: string | null }) {
  const router = useRouter();
  const { t, locale } = useI18n();

  // Ask the server every 30 seconds whether new scores landed (a tiny request) and re-render only
  // then, or every 5 minutes for the players' live points. Re-rendering every open page on a timer
  // used to keep the small server busy for the whole gameweek.
  useEffect(() => {
    if (!live) return;
    let version: number | null = null;
    let last = Date.now();
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const { v } = (await (await fetch("/api/live-version", { cache: "no-store" })).json()) as { v: number };
        const changed = version !== null && v !== version;
        version = v;
        if (changed || Date.now() - last > 5 * 60_000) {
          last = Date.now();
          router.refresh();
        }
      } catch { /* offline: try again on the next tick */ }
    };
    void tick();
    const id = setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, [live, router]);

  if (!live) return null;
  return (
    <div className="flex items-center justify-center gap-2 text-xs text-muted">
      <span className="live-dot" />
      <span>
        {t("c.liveScores")}
        {/* Fixed Libya time zone so server and browser render identical text. */}
        {syncedAt ? ` · ${t("c.updatedAt", { time: fmtDate(locale, new Date(syncedAt), { hour: "2-digit", minute: "2-digit" }) })}` : ""} · {t("c.autoRefresh")}
      </span>
      <button onClick={() => router.refresh()} className="rounded border border-line/40 px-2 py-0.5 hover:border-neon hover:text-neon">
        {t("c.refresh")}
      </button>
    </div>
  );
}

/**
 * Thin progress bar under the header while a link navigation is in flight. Pages render on the server,
 * so this is the feedback for a click; the old page stays in place (no skeleton swap, no jump to the top).
 */
export function NavProgress() {
  const path = usePathname();
  const search = useSearchParams().toString();
  const { t } = useI18n();
  const here = `${path}?${search}`;
  // Pending is tied to the URL it started from, so arriving anywhere else ends it without an effect.
  const [from, setFrom] = useState<string | null>(null);
  const pending = from === here;

  useEffect(() => {
    // Capture phase: <Link> calls preventDefault() in its own handler, so listen before it runs.
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search)) return;
      setFrom(`${location.pathname}?${location.search.slice(1)}`);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  // Safety net: never spin forever (e.g. a navigation that was cancelled).
  useEffect(() => {
    if (!pending) return;
    const id = setTimeout(() => setFrom(null), 15_000);
    return () => clearTimeout(id);
  }, [pending]);

  return (
    <div role="progressbar" aria-label={t("c.loading")} aria-hidden={!pending} className={`pointer-events-none absolute inset-x-0 bottom-0 h-0.5 overflow-hidden transition-opacity duration-200 ${pending ? "opacity-100" : "opacity-0"}`}>
      {pending && <div className="nav-progress h-full w-1/3 bg-neon shadow-[0_0_8px_var(--neon)]" />}
    </div>
  );
}

/** Horizontal strip of chips (rounds) that keeps the selected one centred, without moving the page vertically. */
export function ChipStrip({ active, className = "", children }: { active: string | number | undefined; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = ref.current;
    const chip = strip?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!strip || !chip) return;
    const s = strip.getBoundingClientRect();
    const c = chip.getBoundingClientRect();
    strip.scrollBy({ left: c.left + c.width / 2 - (s.left + s.width / 2), behavior: "smooth" });
  }, [active]);
  return <div ref={ref} className={className}>{children}</div>;
}

function setFavorite(teamId: number | null) {
  document.cookie = teamId
    ? `${FAV_COOKIE}=${teamId}; path=/; max-age=31536000; samesite=lax`
    : `${FAV_COOKIE}=; path=/; max-age=0; samesite=lax`;
}

/** ★ Follow / Following toggle for a team. */
export function FavoriteButton({ teamId, active, className = "" }: { teamId: number; active: boolean; className?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <button
      type="button"
      aria-pressed={active}
      title={t(active ? "fav.unfollowHelp" : "fav.followHelp")}
      onClick={() => { setFavorite(active ? null : teamId); router.refresh(); }}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-bold transition ${active ? "border-gold/60 bg-gold/15 text-gold" : "border-line/50 text-muted hover:border-gold hover:text-gold"} ${className}`}
    >
      <span aria-hidden>{active ? "★" : "☆"}</span>
      {t(active ? "fav.following" : "fav.follow")}
    </button>
  );
}

/** Team picker for visitors who haven't chosen a favourite yet. */
export function FavoritePicker({ teams }: { teams: { id: number; label: string }[] }) {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <select
      aria-label={t("fav.pick")}
      defaultValue=""
      onChange={(e) => { const id = Number(e.target.value); if (id) { setFavorite(id); router.refresh(); } }}
      className="input w-auto max-w-full"
    >
      <option value="" disabled>{t("fav.pick")}</option>
      {teams.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
    </select>
  );
}
