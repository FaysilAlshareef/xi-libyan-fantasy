"use client";

import { useEffect, useState } from "react";
import { useI18n } from "./i18n-client";

type InstallPrompt = Event & { prompt: () => Promise<void> };

/** Registers the service worker and offers "Install app" where the browser allows it (a hint on iPhone). */
export function InstallApp() {
  const { t } = useI18n();
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [mode, setMode] = useState<"none" | "ios" | "installed">("none");

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e as InstallPrompt); };
    addEventListener("beforeinstallprompt", onPrompt);
    queueMicrotask(() => setMode(standalone ? "installed" : ios ? "ios" : "none"));
    return () => removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (mode === "installed") return null;
  if (prompt) {
    return (
      <button type="button" onClick={async () => { await prompt.prompt().catch(() => {}); setPrompt(null); }}
        className="inline-flex items-center gap-1.5 rounded-full border border-neon/50 px-3 py-1 text-sm font-bold text-neon hover:bg-neon/10">
        <span aria-hidden>⤓</span>{t("pwa.install")}
      </button>
    );
  }
  if (mode === "ios") return <p className="text-xs text-muted">{t("pwa.ios")}</p>;
  return null;
}
