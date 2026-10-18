import { client } from "@/db";
import { BACKUP_TABLES } from "@/lib/backup";
import { getI18n } from "@/lib/i18n-server";

export default async function BackupPage() {
  const { t } = await getI18n();
  const counts = await Promise.all(BACKUP_TABLES.map(async (tb) => {
    try {
      return Number((await client.execute(`select count(*) n from ${tb}`)).rows[0].n);
    } catch {
      return 0;
    }
  }));
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <h1 className="font-display text-4xl font-bold">{t("bk.title")}</h1>
      <p className="text-sm text-muted">{t("bk.help")}</p>
      <div className="card divide-y divide-line/20">
        {BACKUP_TABLES.map((tb, i) => (
          <div key={tb} className="flex items-center gap-3 px-4 py-2 text-sm">
            <code dir="ltr" className="text-neon">{tb}.csv</code>
            <span className="text-muted">{t("bk.rows", { n: counts[i] })}</span>
            <a href={`/admin/backup/download?table=${tb}`} className="btn btn-ghost ms-auto py-1">⬇ {t("bk.download")}</a>
          </div>
        ))}
      </div>
      <div className="card p-4 text-sm text-muted">
        <p className="mb-2 font-semibold text-text">{t("bk.repoTitle")}</p>
        <pre dir="ltr" className="overflow-x-auto rounded bg-black/30 p-3 text-xs text-neon">{"npm run data:export      # database → data/*.csv\nnpm run data:import -- --yes   # data/*.csv → database (replaces league data)"}</pre>
        <p className="mt-2">{t("bk.repoHelp")}</p>
      </div>
    </div>
  );
}
