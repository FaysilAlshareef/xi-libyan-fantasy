import { Submit } from "@/components/admin-client";
import { requireAdmin } from "@/lib/auth";
import { getI18n } from "@/lib/i18n-server";
import { changeOwnPassword, updateOwnProfile } from "../../actions";

const BACK = "/admin/account";

export default async function AccountPage() {
  const me = await requireAdmin();
  const { t } = await getI18n();
  return (
    <div className="flex max-w-xl flex-col gap-6">
      <h1 className="font-display text-4xl font-bold">{t("acc.title")}</h1>
      <div className="card p-4 text-sm">
        {t("acc.signedInAs")} <b dir="ltr">@{me.username}</b> · {t(me.role === "owner" ? "a.role.owner" : "a.role.admin")}
      </div>

      <form action={updateOwnProfile} className="card flex flex-col gap-3 p-4">
        <h2 className="font-display text-2xl font-bold">{t("acc.profile")}</h2>
        <input type="hidden" name="back" value={BACK} />
        <label><span className="label">{t("aa.displayName")}</span><input name="displayName" defaultValue={me.displayName} required className="input" /></label>
        <Submit className="btn btn-ghost self-start">{t("a.save")}</Submit>
      </form>

      <form action={changeOwnPassword} className="card flex flex-col gap-3 p-4">
        <h2 className="font-display text-2xl font-bold">{t("acc.changePassword")}</h2>
        <input type="hidden" name="back" value={BACK} />
        <label><span className="label">{t("acc.current")}</span><input name="current" type="password" required className="input" autoComplete="current-password" /></label>
        <label><span className="label">{t("acc.new")}</span><input name="password" type="password" required minLength={8} className="input" autoComplete="new-password" /></label>
        <label><span className="label">{t("acc.repeat")}</span><input name="confirm" type="password" required minLength={8} className="input" autoComplete="new-password" /></label>
        <Submit className="btn self-start">{t("acc.changePassword")}</Submit>
      </form>
    </div>
  );
}
