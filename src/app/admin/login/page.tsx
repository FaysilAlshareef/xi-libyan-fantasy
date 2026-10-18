import { redirect } from "next/navigation";
import { BrandMark } from "@/components/ui";
import { Submit } from "@/components/admin-client";
import { LangSwitch } from "@/components/i18n-client";
import { currentAdmin, hasAnyAdmin } from "@/lib/auth";
import { getI18n } from "@/lib/i18n-server";
import { login, setupOwner } from "../actions";

export async function generateMetadata() {
  return { title: (await getI18n()).t("login.signIn") };
}

export default async function LoginPage({ searchParams }: PageProps<"/admin/login">) {
  if (await currentAdmin()) redirect("/admin");
  const { t } = await getI18n();
  const { error, setupError } = await searchParams;
  const firstRun = !(await hasAnyAdmin());

  return (
    <div className="grid min-h-screen place-items-center px-4 py-10">
      <div className="panel relative flex w-full max-w-sm flex-col gap-5 p-8">
        <LangSwitch className="absolute end-4 top-4" />
        <div className="flex flex-col items-center gap-2 text-center">
          <BrandMark size={48} />
          <h1 className="chrome text-3xl">{firstRun ? t("login.welcome") : t("login.title")}</h1>
          {firstRun && <p className="text-sm text-muted">{t("login.firstRun")}</p>}
        </div>

        {firstRun ? (
          <form action={setupOwner} className="flex flex-col gap-3">
            <label><span className="label">{t("login.setupKey")}</span><input name="setupKey" type="password" required className="input" autoComplete="off" /></label>
            <label><span className="label">{t("login.yourName")}</span><input name="displayName" required className="input" /></label>
            <label><span className="label">{t("login.username")}</span><input name="username" required dir="ltr" className="input" autoComplete="username" /></label>
            <label><span className="label">{t("login.password8")}</span><input name="password" type="password" required minLength={8} className="input" autoComplete="new-password" /></label>
            {setupError && <p className="text-sm text-danger">{setupError === "key" ? t("login.wrongKey") : String(setupError)}</p>}
            <Submit pendingText={t("login.creating")}>{t("login.create")}</Submit>
          </form>
        ) : (
          <form action={login} className="flex flex-col gap-3">
            <label><span className="label">{t("login.username")}</span><input name="username" required autoFocus dir="ltr" className="input" autoComplete="username" /></label>
            <label><span className="label">{t("login.password")}</span><input name="password" type="password" required className="input" autoComplete="current-password" /></label>
            {error && <p className="text-sm text-danger">{t("login.error")}</p>}
            <Submit pendingText={t("login.signingIn")}>{t("login.signIn")}</Submit>
          </form>
        )}
      </div>
    </div>
  );
}
