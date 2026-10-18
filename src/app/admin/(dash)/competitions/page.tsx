import Link from "next/link";
import { db, schema } from "@/db";
import { Submit } from "@/components/admin-client";
import { nm, type TKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { eq } from "drizzle-orm";
import { currentSeason } from "@/lib/season";
import { saveCompetition } from "../../actions";

export default async function AdminCompetitions() {
  const { t, locale } = await getI18n();
  const season = await currentSeason();
  const [comps, stages] = await Promise.all([db.select().from(schema.competitions).where(eq(schema.competitions.seasonId, season.id)), db.select().from(schema.stages)]);
  comps.sort((a, b) => a.sort - b.sort || a.id - b.id);
  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <h1 className="font-display text-4xl font-bold">{t("ac.title")}</h1>
      <p className="text-sm text-muted">{t("ac.help")}</p>

      <div className="grid gap-3 sm:grid-cols-2">
        {comps.map((c) => (
          <Link key={c.id} href={`/admin/competitions/${c.id}`} className="card p-4 hover:border-neon/60">
            <div className="text-xs uppercase tracking-widest text-neon">{t(`kind.${c.kind}` as TKey)} · {season.name}</div>
            <div className="font-display text-2xl font-bold">{nm(locale, c)}</div>
            <div className="mt-1 text-sm text-muted">
              {stages.filter((s) => s.competitionId === c.id).sort((a, b) => a.sort - b.sort).map((s) => nm(locale, s)).join(locale === "ar" ? " ← " : " → ") || t("home.noStages")}
            </div>
          </Link>
        ))}
      </div>

      <form action={saveCompetition} className="card grid gap-3 p-4 sm:grid-cols-2">
        <h2 className="font-display text-xl font-bold sm:col-span-2">{t("ac.new")}</h2>
        <input type="hidden" name="back" value="/admin/competitions" />
        <label><span className="label">{t("a.nameEn")}</span><input name="name" required dir="ltr" className="input" placeholder="Primary League" /></label>
        <label><span className="label">{t("a.nameAr")}</span><input name="nameAr" dir="rtl" className="input" placeholder="الدوري الرئيسي" /></label>
        <label><span className="label">{t("ac.type")}</span>
          <select name="kind" className="input">
            <option value="league">{t("kind.league")}</option>
            <option value="cup">{t("kind.cup")}</option>
            <option value="super_cup">{t("kind.super_cup")}</option>
          </select>
        </label>
        <div><span className="label">{t("ac.season")}</span><div className="input opacity-70" dir="ltr">{season.name}</div></div>
        <label><span className="label">{t("ac.order")}</span><input name="sort" type="number" defaultValue={comps.length} className="input" /></label>
        <label><span className="label">{t("ac.win")}</span><input name="winPoints" type="number" defaultValue={3} className="input" /></label>
        <label><span className="label">{t("ac.drawPts")}</span><input name="drawPoints" type="number" defaultValue={1} className="input" /></label>
        <div className="sm:col-span-2"><Submit>{t("ac.create")}</Submit></div>
      </form>
    </div>
  );
}
