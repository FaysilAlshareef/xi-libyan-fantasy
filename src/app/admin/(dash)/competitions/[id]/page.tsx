import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { Submit } from "@/components/admin-client";
import { nm } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { deleteCompetition, deleteStage, saveCompetition, saveStage } from "../../../actions";

export default async function AdminCompetition({ params }: PageProps<"/admin/competitions/[id]">) {
  const { t, locale } = await getI18n();
  const id = Number((await params).id);
  const [comp] = await db.select().from(schema.competitions).where(eq(schema.competitions.id, id));
  if (!comp) notFound();
  const [season] = await db.select().from(schema.seasons).where(eq(schema.seasons.id, comp.seasonId));
  const stages = (await db.select().from(schema.stages).where(eq(schema.stages.competitionId, id))).sort((a, b) => a.sort - b.sort || a.id - b.id);
  const back = `/admin/competitions/${id}`;

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/admin/competitions" className="text-sm text-muted hover:text-neon">{t("ac.back")}</Link>
        <h1 className="font-display text-4xl font-bold">{nm(locale, comp)}</h1>
        <Link href={`/c/${comp.slug}`} className="ms-auto text-sm text-neon hover:underline">{t("ac.public")}</Link>
      </div>

      <section className="card flex flex-col gap-3 p-4">
        <h2 className="font-display text-2xl font-bold">{t("ac.stages")}</h2>
        {stages.length === 0 && <p className="text-sm text-muted">{t("ac.noStagesYet")}</p>}
        {stages.map((s, i) => (
          <div key={s.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-black/20 p-3">
            <span className="font-display text-xl text-muted">{i + 1}</span>
            <Link href={`/admin/stages/${s.id}`} className="font-display text-xl font-bold hover:text-neon">{nm(locale, s)}</Link>
            <span className="rounded bg-neon/15 px-2 py-0.5 text-xs uppercase text-neon">{t(s.type === "groups" ? "ac.typeGroups" : "ac.typeKo")}</span>
            <span className={`text-xs ${s.countChips ? "text-green" : "text-amber"}`}>{t(s.countChips ? "ac.chipsCount" : "ac.chipsIgnored")}</span>
            <Link href={`/admin/stages/${s.id}`} className="btn btn-ghost ms-auto py-1">{t("ac.manage")}</Link>
            <form action={deleteStage}>
              <input type="hidden" name="back" value={back} />
              <input type="hidden" name="id" value={s.id} />
              <Submit className="btn btn-danger py-1" confirm={t("ac.confirmDeleteStage", { name: nm(locale, s) })}>{t("a.delete")}</Submit>
            </form>
          </div>
        ))}
        <form action={saveStage} className="grid gap-2 border-t border-line/20 pt-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_14rem_auto] sm:items-end">
          <input type="hidden" name="back" value={back} />
          <input type="hidden" name="competitionId" value={id} />
          <label><span className="label">{t("ac.newStage")}</span><input name="name" required dir="ltr" className="input" placeholder="Round of 16" /></label>
          <label><span className="label">{t("ac.newStageAr")}</span><input name="nameAr" dir="rtl" className="input" placeholder="دور الـ16" /></label>
          <label><span className="label">{t("ac.type")}</span>
            <select name="type" className="input">
              <option value="groups">{t("ac.optGroups")}</option>
              <option value="knockout">{t("ac.optKo")}</option>
            </select>
          </label>
          <Submit>{t("ac.addStage")}</Submit>
        </form>
        <p className="text-xs text-muted">{t("ac.chipsHelp")}</p>
      </section>

      <form action={saveCompetition} className="card grid gap-3 p-4 sm:grid-cols-3">
        <h2 className="font-display text-2xl font-bold sm:col-span-3">{t("ac.settings")}</h2>
        <input type="hidden" name="back" value={back} />
        <input type="hidden" name="id" value={id} />
        <label><span className="label">{t("a.nameEn")}</span><input name="name" defaultValue={comp.name} dir="ltr" className="input" /></label>
        <label><span className="label">{t("a.nameAr")}</span><input name="nameAr" defaultValue={comp.nameAr ?? ""} dir="rtl" className="input" /></label>
        <label><span className="label">{t("ac.type")}</span>
          <select name="kind" defaultValue={comp.kind} className="input">
            <option value="league">{t("kind.league")}</option><option value="cup">{t("kind.cup")}</option><option value="super_cup">{t("kind.super_cup")}</option>
          </select>
        </label>
        <div><span className="label">{t("ac.season")}</span><div className="input opacity-70" dir="ltr">{season?.name}</div></div>
        <label><span className="label">{t("ac.win")}</span><input name="winPoints" type="number" defaultValue={comp.winPoints} className="input" /></label>
        <label><span className="label">{t("ac.drawPts")}</span><input name="drawPoints" type="number" defaultValue={comp.drawPoints} className="input" /></label>
        <label><span className="label">{t("ac.order")}</span><input name="sort" type="number" defaultValue={comp.sort} className="input" /></label>
        <div className="flex gap-2 sm:col-span-3">
          <Submit>{t("ac.saveSettings")}</Submit>
        </div>
      </form>

      <form action={deleteCompetition}>
        <input type="hidden" name="id" value={id} />
        <Submit className="btn btn-danger" confirm={t("ac.confirmDelete", { name: nm(locale, comp) })}>{t("ac.deleteComp")}</Submit>
      </form>
    </div>
  );
}
