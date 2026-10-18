"use client";

import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useI18n } from "./i18n-client";

export function Submit({ children, className = "btn", confirm: confirmText, pendingText }: {
  children: React.ReactNode; className?: string; confirm?: string; pendingText?: string;
}) {
  const { pending } = useFormStatus();
  const { t } = useI18n();
  return (
    <button
      type="submit"
      className={className}
      disabled={pending}
      onClick={(e) => {
        if (confirmText && !window.confirm(confirmText)) e.preventDefault();
      }}
    >
      {pending ? pendingText ?? t("a.working") : children}
    </button>
  );
}

/** Shows ?msg= / ?error= from server actions, then clears it from the URL. */
export function Flash() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const { t } = useI18n();
  const rawError = sp.get("error");
  const error = rawError === "owner" ? t("m.ownerOnly") : rawError;
  const text = error ?? sp.get("msg");
  const [dismissed, setDismissed] = useState<string | null>(null);
  if (!text && dismissed) setDismissed(null);

  useEffect(() => {
    if (!text) return;
    const t = setTimeout(() => {
      setDismissed(text);
      const next = new URLSearchParams(window.location.search);
      next.delete("msg");
      next.delete("error");
      router.replace(`${path}${next.size ? `?${next}` : ""}`, { scroll: false });
    }, 5000);
    return () => clearTimeout(t);
  }, [text, router, path]);

  if (!text || dismissed === text) return null;
  return (
    <div role="status" className={`fixed bottom-4 end-4 z-50 max-w-sm rounded-lg border px-4 py-3 text-sm shadow-xl ${error ? "border-danger/60 bg-[#2a0a14] text-danger" : "border-green/50 bg-[#062016] text-green"}`}>
      {text}
    </div>
  );
}

/** Side picker for a knockout slot: a fixed team or a qualifier source. */
export function SideSelect({ name, teams, sources, defaultValue }: {
  name: string; teams: { id: number; short: string; name: string }[]; sources: { value: string; label: string }[]; defaultValue?: string;
}) {
  const { t } = useI18n();
  return (
    <select name={name} defaultValue={defaultValue ?? ""} className="input">
      <option value="">{t("as.tbdOpt")}</option>
      <optgroup label={t("as.optTeam")}>
        {teams.map((t) => <option key={t.id} value={`team:${t.id}`}>{t.short} — {t.name}</option>)}
      </optgroup>
      <optgroup label={t("as.optQualifier")}>
        {sources.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
      </optgroup>
    </select>
  );
}
