import Link from "next/link";
import { Heading } from "@/components/ui";
import { fmtNum, type TKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { RANK_EXAMPLES, RATING_KEYS, RATING_WEIGHTS, rankScore, type RatingKey } from "@/lib/players";

export async function generateMetadata() {
  return { title: (await getI18n()).t("rt.title") };
}

/** For the global rank and for CON, DIS and BEN, a smaller number is the better one. */
const LOWER_IS_BETTER: RatingKey[] = ["rnk", "con", "dis", "ben"];
/** Shown in the overall's order: biggest share first. */
const BY_WEIGHT = [...RATING_KEYS].sort((a, b) => RATING_WEIGHTS[b] - RATING_WEIGHTS[a]);
const TIERS = [
  { tier: "icon", color: "#e8b64c", second: "#29b6ff" },
  { tier: "gold", color: "#e8b64c", second: "#8a5f17" },
  { tier: "silver", color: "#d3dbe6", second: "#5d6b7e" },
  { tier: "bronze", color: "#d08a4f", second: "#6b3b17" },
] as const;

export default async function RatingsPage() {
  const { t, locale } = await getI18n();
  const h2 = "font-display text-2xl font-bold uppercase tracking-wide";
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-8">
      <Heading title={t("rt.title")} />
      <p className="text-center text-muted">{t("rt.intro")}</p>

      <section className="grid gap-3 sm:grid-cols-2">
        {BY_WEIGHT.map((k) => (
          <article key={k} className="card flex flex-col gap-2 p-4">
            <div className="flex items-baseline gap-3">
              <span className="font-display text-3xl font-extrabold text-neon">{t(`card.${k}` as TKey)}</span>
              {/* Arabic card labels are already the full word. */}
              {locale === "en" && <span className="font-display text-lg font-bold">{t(`rt.${k}.name` as TKey)}</span>}
              <span className="ms-auto rounded-full border border-line/40 px-2 py-0.5 text-xs text-muted">{t("rt.weight", { n: Math.round(RATING_WEIGHTS[k] * 100) })}</span>
            </div>
            <dl className="grid gap-1.5 text-sm">
              <div><dt className="label">{t("rt.measures")}</dt><dd>{t(`rt.${k}.what` as TKey)}</dd></div>
              <div><dt className="label">{t("rt.uses")}</dt><dd>{t(`rt.${k}.uses` as TKey)}</dd></div>
              <div className="flex items-baseline gap-2">
                <dt className="label">{t("rt.better")}</dt>
                <dd className={LOWER_IS_BETTER.includes(k) ? "text-amber" : "text-green"}>{t(LOWER_IS_BETTER.includes(k) ? "rt.lower" : "rt.higher")}</dd>
              </div>
            </dl>
          </article>
        ))}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className={h2}>{t("rt.howTitle")}</h2>
        <p>{t("rt.how")}</p>
        <p className="panel p-3 text-sm"><bdi>{t("rt.howEx")}</bdi></p>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className={h2}>{t("rt.rankTitle")}</h2>
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs uppercase tracking-wider text-muted">
                <th className="px-3 py-2 text-start">{t("rt.rankCol")}</th>
                <th className="px-3 py-2 text-end">{t("rt.rnkCol")}</th>
              </tr>
            </thead>
            <tbody>
              {RANK_EXAMPLES.map((r) => (
                <tr key={r} className="border-t border-line/15">
                  <td className="px-3 py-2 tabular-nums" dir="ltr">{fmtNum(locale, r)}</td>
                  <td className="px-3 py-2 text-end font-display text-lg font-bold tabular-nums">{rankScore(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-muted">{t("rt.rankNote")}</p>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className={h2}>{t("rt.overallTitle")}</h2>
        <p className="panel p-3 font-display text-lg font-bold">{t("rt.overall")}</p>
        <div className="flex h-8 overflow-hidden rounded-md text-xs font-bold">
          {BY_WEIGHT.map((k, i) => (
            <div key={k} className="flex items-center justify-center text-black" style={{ width: `${RATING_WEIGHTS[k] * 100}%`, background: `color-mix(in oklab, var(--color-neon) ${100 - i * 12}%, var(--color-gold))` }}>
              {t(`card.${k}` as TKey)} {Math.round(RATING_WEIGHTS[k] * 100)}%
            </div>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className={h2}>{t("rt.tiersTitle")}</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {TIERS.map((x) => (
            <div key={x.tier} className="card flex items-center gap-3 p-3">
              <span aria-hidden className="h-10 w-8 shrink-0 rounded-sm" style={{ background: `linear-gradient(160deg, ${x.color}, ${x.second})` }} />
              <div>
                <div className="font-display font-bold tracking-widest">{t(`card.tier.${x.tier}` as TKey)}</div>
                <div className="text-sm text-muted">{t(`rt.tier.${x.tier}` as TKey)}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className={h2}>{t("rt.casesTitle")}</h2>
        <ul className="list-disc space-y-1 ps-5 text-sm">
          <li>{t("rt.case.rnk")}</li>
          <li>{t("rt.case.ben")}</li>
          <li>{t("rt.case.none")}</li>
        </ul>
        <p className="text-sm text-muted">{t("rt.updates")} {t("pl.netNote")}</p>
      </section>

      <Link href="/players" className="self-center text-neon hover:underline"><span aria-hidden className="inline-block rtl:-scale-x-100">←</span> {t("pl.title")}</Link>
    </div>
  );
}
