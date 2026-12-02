import Link from "next/link";
import { Suspense } from "react";
import { BrandMark } from "@/components/ui";
import { NavLinks, NavProgress } from "@/components/public-client";
import { LangSwitch, SeasonSwitch } from "@/components/i18n-client";
import { navData, viewedSeasonId } from "@/lib/view";
import { nm } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";

export default async function PublicLayout({ children }: LayoutProps<"/">) {
  const { t, locale } = await getI18n();
  const [{ seasons, current, competitions }, viewedId] = await Promise.all([navData(), viewedSeasonId()]);
  const viewing = seasons.find((s) => s.id === viewedId) ?? current;
  const comps = competitions.filter((c) => c.seasonId === viewing.id);
  comps.sort((a, b) => a.sort - b.sort || a.id - b.id);
  return (
    <div className="flex min-h-full flex-col">
      {/* Opaque header: content scrolling underneath must not show through it */}
      <header className="sticky top-0 z-30 border-b border-line/40 bg-bg shadow-[0_6px_20px_rgba(0,0,0,0.45)]">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-2.5 sm:gap-4">
          <Link href="/" className="flex items-center gap-2 shrink-0" dir="ltr">
            <BrandMark size={30} />
            <span className="hidden sm:block font-display text-lg font-bold tracking-[0.18em]">XI LIBYAN FANTASY</span>
          </Link>
          <NavLinks
            items={[
              { href: "/gameweeks", label: t("nav.gameweeks") },
              ...comps.map((c) => ({ href: `/c/${c.slug}`, label: nm(locale, c) })),
              { href: "/teams", label: t("nav.teams") },
              { href: "/players", label: t("nav.players") },
              { href: "/mercato", label: t("nav.mercato") },
              { href: "/compare", label: t("nav.compare") },
            ]}
          />
          <SeasonSwitch seasons={seasons.map(({ id, name, isCurrent }) => ({ id, name, isCurrent }))} viewing={viewing.id} />
          <LangSwitch />
        </div>
        <Suspense fallback={null}>
          <NavProgress />
        </Suspense>
      </header>
      {!viewing.isCurrent && (
        <div className="border-b border-amber/30 bg-amber/10 px-4 py-2 text-center text-sm text-amber">
          {t("se.viewing", { name: viewing.name })}
        </div>
      )}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
      <footer className="border-t border-line/30 py-6 text-center text-xs text-muted">
        XI Libyan Fantasy · {t("brand.tagline")} · {t("brand.est")} ·{" "}
        <Link href="/admin" className="hover:text-neon">{t("nav.admin")}</Link>
      </footer>
    </div>
  );
}
