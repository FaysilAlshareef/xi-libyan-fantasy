import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { currentSeason } from "@/lib/season";
import { Submit } from "@/components/admin-client";
import { Crest } from "@/components/ui";
import { nm } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { sortMembers } from "@/lib/view";
import { addMember, deleteMember, deleteTeam, endMember, refreshMemberNames, saveTeam, setCaptain, setTeamRemoved } from "../../actions";

const BACK = "/admin/teams";

export default async function AdminTeams({ searchParams }: PageProps<"/admin/teams">) {
  const { t, locale } = await getI18n();
  const { q } = await searchParams;
  const [teams, members] = await Promise.all([db.select().from(schema.teams), db.select().from(schema.members).where(eq(schema.members.seasonId, (await currentSeason()).id))]);
  const query = typeof q === "string" ? q.toLowerCase() : "";
  const list = teams
    .filter((x) => !query || x.name.toLowerCase().includes(query) || (x.nameAr ?? "").includes(query) || x.short.toLowerCase().includes(query) ||
      members.some((m) => m.teamId === x.id && (`${m.fplEntryId}`.includes(query) || m.playerName.toLowerCase().includes(query))))
    .sort((a, b) => Number(a.removed) - Number(b.removed) || a.short.localeCompare(b.short));

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-display text-4xl font-bold">{t("at.title")}</h1>
        <form action={refreshMemberNames}>
          <input type="hidden" name="back" value={BACK} />
          <Submit className="btn btn-ghost" pendingText={t("at.refreshing")}>{t("at.refreshNames")}</Submit>
        </form>
      </div>
      <p className="text-sm text-muted">{t("at.help")}</p>

      <form action={saveTeam} className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_6rem_1fr_auto] sm:items-end">
        <input type="hidden" name="back" value={BACK} />
        <label><span className="label">{t("a.nameEn")}</span><input name="name" required dir="ltr" className="input" placeholder="Middlesbrough" /></label>
        <label><span className="label">{t("a.nameAr")}</span><input name="nameAr" dir="rtl" className="input" placeholder="ميدلزبرة" /></label>
        <label><span className="label">{t("at.short")}</span><input name="short" required maxLength={4} dir="ltr" className="input uppercase" placeholder="MID" /></label>
        <label><span className="label">{t("at.logo")}</span><input name="logoUrl" type="url" dir="ltr" className="input" placeholder="https://…/crest.png" /></label>
        <Submit>{t("at.addTeam")}</Submit>
      </form>

      <form className="flex gap-2">
        <input name="q" defaultValue={query} className="input max-w-xs" placeholder={t("at.searchPh")} />
        <button className="btn btn-ghost">{t("a.search")}</button>
      </form>

      <div className="flex flex-col gap-3">
        {list.map((team) => {
          const mem = sortMembers(members.filter((m) => m.teamId === team.id));
          const active = mem.filter((m) => !m.toGw).length;
          return (
            <details key={team.id} className={`card group ${team.removed ? "opacity-60" : ""}`}>
              <summary className="flex cursor-pointer list-none items-center gap-3 p-3">
                <Crest team={team} size={34} />
                <span className="font-display text-2xl font-bold">{team.short}</span>
                <span className="truncate text-muted">{nm(locale, team)}</span>
                {team.removed && <span className="rounded bg-danger/20 px-2 text-xs text-danger">{t("c.removed")}</span>}
                <span className={`ms-auto text-xs ${active === 3 ? "text-muted" : "text-amber"}`}>{t("at.activeManagers", { n: active })}</span>
              </summary>
              <div className="flex flex-col gap-4 border-t border-line/20 p-4">
                <div className="flex flex-col gap-2">
                  {mem.map((m) => (
                    <div key={m.id} className={`flex flex-wrap items-center gap-3 rounded-lg bg-black/20 px-3 py-2 text-sm ${m.toGw ? "opacity-60" : ""}`}>
                      <a className="font-mono text-neon hover:underline" dir="ltr" href={`https://fantasy.premierleague.com/entry/${m.fplEntryId}/history`} target="_blank" rel="noreferrer">#{m.fplEntryId}</a>
                      <span className="font-semibold">{m.playerName || "—"}</span>
                      {m.isCaptain ? (
                        <span className="rounded bg-gold/20 px-1.5 text-[10px] font-bold text-gold">{t("at.captain")}</span>
                      ) : (
                        <form action={setCaptain}>
                          <input type="hidden" name="back" value={BACK} />
                          <input type="hidden" name="id" value={m.id} />
                          <Submit className="rounded border border-gold/30 px-1.5 text-[10px] text-gold/80 hover:border-gold">{t("at.makeCaptain")}</Submit>
                        </form>
                      )}
                      <span className="text-muted">{m.entryName}</span>
                      <span className="text-xs text-muted">{t("c.gw", { n: m.fromGw })}{m.toGw ? `–${m.toGw - 1}` : "+"}</span>
                      <form action={endMember} className="ms-auto flex items-center gap-2">
                        <input type="hidden" name="back" value={BACK} />
                        <input type="hidden" name="id" value={m.id} />
                        <input name="toGw" type="number" min={1} max={39} defaultValue={m.toGw ?? ""} placeholder={t("at.stopGw")} className="input w-24 py-1" title={t("at.stopGwTip")} />
                        <Submit className="btn btn-ghost py-1">{m.toGw ? t("at.update") : t("at.removeFromGw")}</Submit>
                      </form>
                      <form action={deleteMember}>
                        <input type="hidden" name="back" value={BACK} />
                        <input type="hidden" name="id" value={m.id} />
                        <Submit className="btn btn-danger py-1" confirm={t("at.confirmDeleteMember")}>{t("a.delete")}</Submit>
                      </form>
                    </div>
                  ))}
                </div>

                <form action={addMember} className="grid gap-2 sm:grid-cols-[1fr_7rem_auto] sm:items-end">
                  <input type="hidden" name="back" value={BACK} />
                  <input type="hidden" name="teamId" value={team.id} />
                  <label><span className="label">{t("at.addManager")}</span><input name="fplEntryId" required dir="ltr" className="input" placeholder="2775488" /></label>
                  <label><span className="label">{t("at.fromGw")}</span><input name="fromGw" type="number" min={1} max={38} defaultValue={1} className="input" /></label>
                  <Submit pendingText={t("at.checkingFpl")}>{t("at.addManagerBtn")}</Submit>
                </form>

                <form action={saveTeam} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_6rem_1fr_auto] sm:items-end">
                  <input type="hidden" name="back" value={BACK} />
                  <input type="hidden" name="id" value={team.id} />
                  <label><span className="label">{t("a.nameEn")}</span><input name="name" defaultValue={team.name} dir="ltr" className="input" /></label>
                  <label><span className="label">{t("a.nameAr")}</span><input name="nameAr" defaultValue={team.nameAr ?? ""} dir="rtl" className="input" /></label>
                  <label><span className="label">{t("at.short")}</span><input name="short" defaultValue={team.short} maxLength={4} dir="ltr" className="input" /></label>
                  <label><span className="label">{t("at.logo")}</span><input name="logoUrl" defaultValue={team.logoUrl ?? ""} dir="ltr" className="input" /></label>
                  <Submit className="btn btn-ghost">{t("a.save")}</Submit>
                </form>

                <div className="flex flex-wrap items-end gap-2">
                  <form action={setTeamRemoved} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="back" value={BACK} />
                    <input type="hidden" name="id" value={team.id} />
                    <input type="hidden" name="removed" value={team.removed ? "false" : "true"} />
                    {!team.removed && <input name="reason" className="input w-64" placeholder={t("at.reasonPh")} />}
                    <Submit className={team.removed ? "btn btn-ghost" : "btn btn-danger"} confirm={team.removed ? undefined : t("at.confirmRemoveTeam")}>
                      {team.removed ? t("at.restoreTeam") : t("at.removeTeam")}
                    </Submit>
                  </form>
                  <form action={deleteTeam} className="ms-auto">
                    <input type="hidden" name="back" value={BACK} />
                    <input type="hidden" name="id" value={team.id} />
                    <Submit className="btn btn-danger" confirm={t("at.confirmDeleteTeam")}>{t("at.deletePermanently")}</Submit>
                  </form>
                </div>
              </div>
            </details>
          );
        })}
        {list.length === 0 && <p className="text-muted">{t("at.noTeams")}</p>}
      </div>
    </div>
  );
}
