import Link from "next/link";
import { db, schema } from "@/db";
import { Submit } from "@/components/admin-client";
import { requireOwner } from "@/lib/auth";
import { fmtDate } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { createAdmin, deleteAdmin, resetAdminPassword, setAdminActive, updateAdmin } from "../../actions";

const BACK = "/admin/admins";

export default async function AdminsPage() {
  const me = await requireOwner();
  const { t, locale } = await getI18n();
  const fmt = (d: Date | null) => (d ? fmtDate(locale, d, { dateStyle: "medium", timeStyle: "short" }) : t("aa.never"));
  const admins = (await db.select().from(schema.admins)).sort(
    (a, b) => Number(b.role === "owner") - Number(a.role === "owner") || a.username.localeCompare(b.username),
  );

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <h1 className="font-display text-4xl font-bold">{t("aa.title")}</h1>
      <p className="text-sm text-muted">
        {t("aa.help")} <Link href="/admin/activity" className="text-neon hover:underline">{t("a.nav.activity")} ↗</Link>
      </p>

      <div className="flex flex-col gap-3">
        {admins.map((a) => (
          <details key={a.id} className={`card ${a.active ? "" : "opacity-60"}`}>
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-full bg-neon/15 font-display text-lg font-bold text-neon">
                {a.displayName.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="font-semibold">{a.displayName} {a.id === me.id && <span className="text-xs text-muted">{t("aa.you")}</span>}</div>
                <div className="text-xs text-muted"><span dir="ltr">@{a.username}</span> · {t("aa.lastSignIn", { at: fmt(a.lastLoginAt) })}</div>
              </div>
              <div className="ms-auto flex items-center gap-2">
                {!a.active && <span className="rounded bg-danger/20 px-2 py-0.5 text-xs text-danger">{t("aa.disabled")}</span>}
                <span className={`rounded px-2 py-0.5 text-xs ${a.role === "owner" ? "bg-gold/20 text-gold" : "bg-neon/15 text-neon"}`}>
                  {t(a.role === "owner" ? "a.role.owner" : "a.role.admin")}
                </span>
              </div>
            </summary>
            <div className="grid gap-4 border-t border-line/20 p-4 md:grid-cols-2">
              <form action={updateAdmin} className="flex flex-col gap-2">
                <input type="hidden" name="back" value={BACK} />
                <input type="hidden" name="id" value={a.id} />
                <label><span className="label">{t("aa.displayName")}</span><input name="displayName" defaultValue={a.displayName} className="input" /></label>
                <label><span className="label">{t("aa.role")}</span>
                  <select name="role" defaultValue={a.role} className="input">
                    <option value="admin">{t("a.role.admin")}</option>
                    <option value="owner">{t("a.role.owner")}</option>
                  </select>
                </label>
                <Submit className="btn btn-ghost self-start">{t("a.save")}</Submit>
              </form>
              <form action={resetAdminPassword} className="flex flex-col gap-2">
                <input type="hidden" name="back" value={BACK} />
                <input type="hidden" name="id" value={a.id} />
                <label><span className="label">{t("aa.newPassword")}</span><input name="password" type="password" minLength={8} required className="input" autoComplete="new-password" /></label>
                <p className="text-xs text-muted">{t("aa.signsOut")}</p>
                <Submit className="btn btn-ghost self-start" confirm={t("aa.confirmReset", { u: a.username })}>{t("aa.resetPassword")}</Submit>
              </form>
              {a.id !== me.id && (
                <div className="flex flex-wrap gap-2 md:col-span-2">
                  <form action={setAdminActive}>
                    <input type="hidden" name="back" value={BACK} />
                    <input type="hidden" name="id" value={a.id} />
                    <input type="hidden" name="active" value={a.active ? "false" : "true"} />
                    <Submit className={a.active ? "btn btn-danger" : "btn btn-ghost"}>{t(a.active ? "aa.disable" : "aa.enable")}</Submit>
                  </form>
                  <form action={deleteAdmin} className="ms-auto">
                    <input type="hidden" name="back" value={BACK} />
                    <input type="hidden" name="id" value={a.id} />
                    <Submit className="btn btn-danger" confirm={t("aa.confirmRemove", { u: a.username })}>{t("aa.removeAdmin")}</Submit>
                  </form>
                </div>
              )}
            </div>
          </details>
        ))}
      </div>

      <form action={createAdmin} className="card grid gap-3 p-4 sm:grid-cols-2">
        <h2 className="font-display text-2xl font-bold sm:col-span-2">{t("aa.add")}</h2>
        <input type="hidden" name="back" value={BACK} />
        <label><span className="label">{t("aa.displayName")}</span><input name="displayName" required className="input" /></label>
        <label><span className="label">{t("aa.username")}</span><input name="username" required dir="ltr" pattern="[A-Za-z0-9._\-]{3,32}" className="input" placeholder="taha" autoComplete="off" /></label>
        <label><span className="label">{t("aa.tempPassword")}</span><input name="password" type="password" required minLength={8} className="input" autoComplete="new-password" /></label>
        <label><span className="label">{t("aa.role")}</span>
          <select name="role" className="input">
            <option value="admin">{t("a.role.admin")}</option>
            <option value="owner">{t("a.role.owner")}</option>
          </select>
        </label>
        <p className="text-xs text-muted sm:col-span-2">{t("aa.shareHelp")}</p>
        <div className="sm:col-span-2"><Submit>{t("aa.add")}</Submit></div>
      </form>
    </div>
  );
}
