import { sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { Submit } from "@/components/admin-client";
import { requireOwner } from "@/lib/auth";
import { getI18n } from "@/lib/i18n-server";
import { allSeasons } from "@/lib/season";
import { setCurrentSeason, startSeason } from "../../actions";

const BACK = "/admin/seasons";

export default async function SeasonsPage() {
  await requireOwner();
  const { t } = await getI18n();
  const seasons = await allSeasons();
  const counts = await db
    .select({ seasonId: schema.competitions.seasonId, n: sql<number>`count(*)` })
    .from(schema.competitions)
    .groupBy(schema.competitions.seasonId);
  const managers = await db
    .select({ seasonId: schema.members.seasonId, n: sql<number>`count(*)` })
    .from(schema.members)
    .groupBy(schema.members.seasonId);
  const next = (() => {
    const cur = seasons.find((s) => s.isCurrent)?.name.match(/^(\d{4})/)?.[1];
    return cur ? `${Number(cur) + 1}/${String(Number(cur) + 2).slice(2)}` : "";
  })();

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <h1 className="font-display text-4xl font-bold">{t("se.title")}</h1>
      <p className="text-sm text-muted">{t("se.help")}</p>

      <div className="card divide-y divide-line/20">
        {seasons.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center gap-3 p-4">
            <span className="font-display text-2xl font-bold" dir="ltr">{s.name}</span>
            {s.isCurrent ? (
              <span className="rounded bg-green/20 px-2 py-0.5 text-xs text-green">{t("se.current")}</span>
            ) : (
              <span className="rounded bg-white/10 px-2 py-0.5 text-xs text-muted">{t("se.archived")}</span>
            )}
            <span className="text-xs text-muted">
              {t("se.stats", { c: counts.find((x) => x.seasonId === s.id)?.n ?? 0, m: managers.find((x) => x.seasonId === s.id)?.n ?? 0 })}
            </span>
            {!s.isCurrent && (
              <form action={setCurrentSeason} className="ms-auto">
                <input type="hidden" name="back" value={BACK} />
                <input type="hidden" name="id" value={s.id} />
                <Submit className="btn btn-ghost py-1" confirm={t("se.confirmCurrent", { name: s.name })}>{t("se.makeCurrent")}</Submit>
              </form>
            )}
          </div>
        ))}
      </div>

      <form action={startSeason} className="card flex flex-col gap-3 p-4">
        <h2 className="font-display text-2xl font-bold">{t("se.new")}</h2>
        <input type="hidden" name="back" value={BACK} />
        <label><span className="label">{t("se.name")}</span><input name="name" required dir="ltr" defaultValue={next} className="input max-w-48" /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="copyStructure" defaultChecked className="accent-[#1e9bff]" /> {t("se.copyStructure")}</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="copyPlacements" defaultChecked className="accent-[#1e9bff]" /> {t("se.copyPlacements")}</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="copyManagers" defaultChecked className="accent-[#1e9bff]" /> {t("se.copyManagers")}</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="makeCurrent" className="accent-[#ff5470]" /> {t("se.makeCurrentNow")}</label>
        <p className="text-xs text-muted">{t("se.note")}</p>
        <Submit className="btn self-start" confirm={t("se.confirmCreate")}>{t("se.create")}</Submit>
      </form>
    </div>
  );
}
