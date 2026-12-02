import Link from "next/link";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth";
import { getI18n } from "@/lib/i18n-server";
import { BrandMark } from "@/components/ui";
import { Flash } from "@/components/admin-client";
import { LangSwitch } from "@/components/i18n-client";
import { logout } from "../actions";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const me = await requireAdmin();
  const { t } = await getI18n();
  const nav = [
    { href: "/admin", label: t("a.nav.overview") },
    { href: "/admin/teams", label: t("a.nav.teams") },
    { href: "/admin/mercato", label: t("a.nav.mercato") },
    { href: "/admin/import", label: t("a.nav.import") },
    { href: "/admin/competitions", label: t("a.nav.competitions") },
    { href: "/admin/penalties", label: t("a.nav.penalties") },
    { href: "/admin/activity", label: t("a.nav.activity") },
    { href: "/admin/backup", label: t("a.nav.backup") },
    ...(me.role === "owner" ? [{ href: "/admin/seasons", label: t("a.nav.seasons") }, { href: "/admin/admins", label: t("a.nav.admins") }] : []),
  ];
  const role = t(me.role === "owner" ? "a.role.owner" : "a.role.admin");
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="border-b border-line/30 bg-black/30 md:sticky md:top-0 md:flex md:h-screen md:w-60 md:shrink-0 md:flex-col md:border-b-0 md:border-e">
        <div className="flex items-center gap-2 px-4 py-4">
          <BrandMark size={26} />
          <span className="font-display text-lg font-bold tracking-widest">{t("a.title")}</span>
          <LangSwitch className="ms-auto" />
        </div>
        <nav className="flex flex-wrap gap-1 px-2 pb-3 md:flex-col md:flex-nowrap">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="whitespace-nowrap rounded-md px-3 py-2 text-sm text-muted hover:bg-white/5 hover:text-text">
              {n.label}
            </Link>
          ))}
          <Link href="/" className="whitespace-nowrap rounded-md px-3 py-2 text-sm text-muted hover:bg-white/5 hover:text-text">{t("a.nav.viewSite")}</Link>
        </nav>
        <div className="mt-auto hidden border-t border-line/20 p-3 md:block">
          <Link href="/admin/account" className="block rounded-md px-2 py-1.5 hover:bg-white/5">
            <div className="truncate text-sm font-semibold">{me.displayName}</div>
            <div className="truncate text-xs text-muted"><span dir="ltr">@{me.username}</span> · {role}</div>
          </Link>
          <form action={logout}>
            <button className="mt-1 w-full rounded-md px-2 py-1.5 text-start text-sm text-muted hover:bg-white/5 hover:text-danger">{t("a.signOut")}</button>
          </form>
        </div>
        <div className="flex items-center gap-3 px-4 pb-3 text-xs text-muted md:hidden">
          <Link href="/admin/account" className="hover:text-text" dir="ltr">@{me.username}</Link>
          <form action={logout}><button className="hover:text-danger">{t("a.signOut")}</button></form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 md:px-8">{children}</main>
      <Suspense><Flash /></Suspense>
    </div>
  );
}
