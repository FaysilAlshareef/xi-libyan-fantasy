import Link from "next/link";
import { Crest, Empty, Heading } from "@/components/ui";
import { getPublicWorld } from "@/lib/view";
import { memberActive } from "@/lib/engine";
import { nm } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";

export async function generateMetadata() {
  return { title: (await getI18n()).t("h.teams") };
}

export default async function TeamsPage() {
  const { t, locale } = await getI18n();
  const w = await getPublicWorld();
  const teams = [...w.teams].sort((a, b) => a.short.localeCompare(b.short));
  return (
    <div className="flex flex-col gap-8">
      <Heading title={t("h.teams")} tags={[t("h.clubs", { n: teams.filter((x) => !x.removed).length })]} />
      {teams.length === 0 && <Empty>{t("at.noTeams")}</Empty>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {teams.map((team) => {
          const mem = w.members.filter((m) => m.teamId === team.id && memberActive(m, 99));
          return (
            <Link key={team.id} href={`/teams/${team.id}`} className={`card flex items-center gap-3 p-3 hover:border-neon/60 ${team.removed ? "opacity-50" : ""}`}>
              <Crest team={team} size={40} />
              <div className="min-w-0">
                <div className="font-display text-2xl font-bold leading-none">{team.short}</div>
                <div className="truncate text-xs text-muted">{nm(locale, team)}</div>
                <div className="text-[11px] text-muted/70">{t("c.managersCount", { n: mem.length })}{team.removed ? ` · ${t("c.removed")}` : ""}</div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
