import { ImportForm } from "@/components/import-form";
import { getI18n } from "@/lib/i18n-server";
import { FIXTURE_COLUMNS, FIXTURE_OPTIONAL_COLUMNS, TEAM_COLUMNS } from "@/lib/importer";
import type { T, TKey } from "@/lib/i18n";

function Columns({ cols, t }: { cols: string[]; t: T }) {
  return (
    <dl className="grid gap-x-4 gap-y-1 rounded bg-black/30 px-3 py-2 text-xs sm:grid-cols-[auto_1fr]">
      {cols.map((c) => (
        <div key={c} className="contents">
          <dt><code dir="ltr" className="text-neon">{c}</code></dt>
          <dd className="text-muted">{t(`imp.col.${c}` as TKey)}</dd>
        </div>
      ))}
    </dl>
  );
}

export default async function ImportPage() {
  const { t } = await getI18n();
  const dl = (kind: string, source: string) => `/admin/import/download?kind=${kind}&source=${source}`;
  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <h1 className="font-display text-4xl font-bold">{t("imp.title")}</h1>
      <div className="card flex flex-col gap-2 p-4 text-sm text-muted">
        <p>{t("imp.intro")}</p>
        <ol className="ms-5 list-decimal space-y-1">
          <li>{t("imp.step1")}</li>
          <li>{t("imp.step2")}</li>
          <li>{t("imp.step3")}</li>
        </ol>
        <p className="text-amber">{t("imp.noResults")}</p>
      </div>

      <section className="card flex flex-col gap-3 p-4">
        <h2 className="font-display text-2xl font-bold">{t("imp.teamsTitle")}</h2>
        <p className="text-sm text-muted">{t("imp.teamsHelp")}</p>
        <Columns cols={TEAM_COLUMNS} t={t} />
        <div className="flex flex-wrap gap-2 text-sm">
          <a className="btn btn-ghost py-1" href={dl("teams", "template")}>⬇ {t("imp.dlTemplate")}</a>
          <a className="btn btn-ghost py-1" href={dl("teams", "current")}>⬇ {t("imp.dlCurrent")}</a>
        </div>
        <ImportForm kind="teams" placeholder={`${TEAM_COLUMNS.join("\t")}\nMID\tMiddlesbrough\tميدلزبرة\t\tprimary-league\tB\t2843791\t358665\t2775488`} />
      </section>

      <section className="card flex flex-col gap-3 p-4">
        <h2 className="font-display text-2xl font-bold">{t("imp.fixturesTitle")}</h2>
        <p className="text-sm text-muted">{t("imp.fixturesHelp")}</p>
        <Columns cols={FIXTURE_COLUMNS} t={t} />
        <p className="text-sm text-muted">{t("imp.optional")}</p>
        <Columns cols={FIXTURE_OPTIONAL_COLUMNS} t={t} />
        <div className="flex flex-wrap gap-2 text-sm">
          <a className="btn btn-ghost py-1" href={dl("fixtures", "template")}>⬇ {t("imp.dlTemplate")}</a>
          <a className="btn btn-ghost py-1" href={dl("fixtures", "current")}>⬇ {t("imp.dlCurrent")}</a>
        </div>
        <ImportForm kind="fixtures" placeholder={`${FIXTURE_COLUMNS.join("\t")}\nprimary-league\t\t6\t6\tB\tWIG\tMID`} />
      </section>
    </div>
  );
}
