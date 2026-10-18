import Link from "next/link";
import { and, count, desc, eq, like, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { fmtDate, type TKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";

const PAGE = 50;

export default async function ActivityPage({ searchParams }: PageProps<"/admin/activity">) {
  const sp = await searchParams;
  const { t, locale } = await getI18n();
  // Actions are stored as dictionary keys; older free-text entries show as-is.
  const actionText = (a: string) => (a.startsWith("act.") ? t(a as TKey) : a);
  const adminId = Number(sp.admin) || null;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const page = Math.max(1, Number(sp.page) || 1);

  const where: SQL[] = [];
  if (adminId) where.push(eq(schema.auditLog.adminId, adminId));
  if (q) where.push(like(schema.auditLog.detail, `%${q}%`));
  const cond = where.length ? and(...where) : undefined;

  const [rows, [{ total }], admins] = await Promise.all([
    db.select().from(schema.auditLog).where(cond).orderBy(desc(schema.auditLog.id)).limit(PAGE).offset((page - 1) * PAGE),
    db.select({ total: count() }).from(schema.auditLog).where(cond),
    db.select().from(schema.admins),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const href = (p: number) => `/admin/activity?${new URLSearchParams({ ...(adminId ? { admin: String(adminId) } : {}), ...(q ? { q } : {}), page: String(p) })}`;

  // Group by day for readability
  const days = new Map<string, typeof rows>();
  for (const r of rows) {
    const day = fmtDate(locale, r.at, { weekday: "long", day: "numeric", month: "long" });
    days.set(day, [...(days.get(day) ?? []), r]);
  }

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <h1 className="font-display text-4xl font-bold">{t("log.title")}</h1>
      <p className="text-sm text-muted">{t("log.help")}</p>

      <form className="flex flex-wrap items-end gap-2">
        <label><span className="label">{t("log.admin")}</span>
          <select name="admin" defaultValue={adminId ?? ""} className="input w-48">
            <option value="">{t("log.everyone")}</option>
            {admins.map((a) => <option key={a.id} value={a.id}>{a.displayName} (@{a.username})</option>)}
          </select>
        </label>
        <label className="min-w-48 flex-1"><span className="label">{t("log.search")}</span><input name="q" defaultValue={q} className="input" placeholder={t("log.searchPh")} /></label>
        <button className="btn btn-ghost">{t("log.filter")}</button>
        {(adminId || q) && <Link href="/admin/activity" className="pb-2 text-sm text-muted hover:text-text">{t("log.clear")}</Link>}
      </form>

      {rows.length === 0 && <div className="card p-6 text-center text-muted">{t("log.empty")}</div>}
      {[...days.entries()].map(([day, items]) => (
        <section key={day} className="flex flex-col gap-2">
          <h2 className="text-xs font-bold uppercase tracking-widest text-muted">{day}</h2>
          <ol className="card divide-y divide-line/15">
            {items.map((r) => (
              <li key={r.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-baseline sm:gap-4">
                <time className="w-28 shrink-0 text-xs tabular-nums text-muted">{fmtDate(locale, r.at, { hour: "2-digit", minute: "2-digit" })}</time>
                <span className="w-44 shrink-0 truncate text-sm font-semibold" title={r.adminName}>{r.adminName.replace(/ \(@.*\)$/, "")}</span>
                <span className="shrink-0 self-start rounded bg-neon/10 px-2 py-0.5 text-xs text-neon sm:self-auto">{actionText(r.action)}</span>
                <span className="min-w-0 break-words text-sm text-muted">{r.detail}</span>
              </li>
            ))}
          </ol>
        </section>
      ))}

      {pages > 1 && (
        <nav className="flex items-center justify-center gap-3 text-sm">
          {page > 1 ? <Link href={href(page - 1)} className="text-neon hover:underline">{t("log.newer")}</Link> : <span />}
          <span className="text-muted">{t("log.page", { p: page, n: pages })}</span>
          {page < pages ? <Link href={href(page + 1)} className="text-neon hover:underline">{t("log.older")}</Link> : <span />}
        </nav>
      )}
    </div>
  );
}
