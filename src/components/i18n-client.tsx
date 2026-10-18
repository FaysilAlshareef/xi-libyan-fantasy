"use client";

import { createContext, useContext, useMemo } from "react";
import { useRouter } from "next/navigation";
import { LOCALE_COOKIE, makeT, type Locale, type T } from "@/lib/i18n";

const Ctx = createContext<{ locale: Locale; t: T }>({ locale: "ar", t: makeT("ar") });

export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  const value = useMemo(() => ({ locale, t: makeT(locale) }), [locale]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useI18n = () => useContext(Ctx);

/** EN / ع toggle: stores the choice for a year and re-renders the page. */
export function LangSwitch({ className = "" }: { className?: string }) {
  const { locale, t } = useI18n();
  const router = useRouter();
  return (
    <button
      type="button"
      title={t("lang.switchTitle")}
      aria-label={t("lang.switchTitle")}
      onClick={() => {
        document.cookie = `${LOCALE_COOKIE}=${locale === "ar" ? "en" : "ar"}; path=/; max-age=31536000; samesite=lax`;
        router.refresh();
      }}
      className={`grid h-8 min-w-8 shrink-0 place-items-center rounded-md border border-line/50 px-2 text-sm font-bold text-muted transition hover:border-neon hover:text-neon ${className}`}
    >
      {t("lang.switch")}
    </button>
  );
}

/** Season picker for browsing archived seasons (only shown when there is more than one). */
export function SeasonSwitch({ seasons, viewing }: { seasons: { id: number; name: string; isCurrent: boolean }[]; viewing: number }) {
  const { t } = useI18n();
  const router = useRouter();
  if (seasons.length < 2) return null;
  return (
    <select
      aria-label={t("se.pick")}
      value={viewing}
      onChange={(e) => {
        const s = seasons.find((x) => x.id === Number(e.target.value));
        document.cookie = s?.isCurrent ? "season=; path=/; max-age=0" : `season=${e.target.value}; path=/; max-age=31536000; samesite=lax`;
        router.refresh();
      }}
      className="h-8 shrink-0 rounded-md border border-line/50 bg-transparent px-1 text-xs text-muted"
      dir="ltr"
    >
      {seasons.map((s) => <option key={s.id} value={s.id} className="bg-panel-solid">{s.name}</option>)}
    </select>
  );
}
