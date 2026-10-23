import Link from "next/link";
import { notFound } from "next/navigation";
import { SideSelect, Submit } from "@/components/admin-client";
import { NumSeq } from "@/components/ui";
import { loadWorld, sourceLabel, sourceOptions, tieResult, zonesOf, type World } from "@/lib/world";
import type { Stage } from "@/db/schema";
import { lbl, nm, type Locale, type T } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import {
  addFixture, addGroups, deleteFixture, deleteGroup, deleteRound, deleteTie, generateGroupFixtures, renameGroup,
  saveRound, saveStage, saveTie, saveZones, setGroupTeams, setTieWinner, swapFixture,
} from "../../../actions";

export default async function AdminStage({ params }: PageProps<"/admin/stages/[id]">) {
  const { t, locale } = await getI18n();
  const id = Number((await params).id);
  const w = await loadWorld();
  const stage = w.stageById.get(id);
  if (!stage) notFound();
  const comp = w.compById.get(stage.competitionId)!;
  const back = `/admin/stages/${id}`;

  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/admin/competitions/${comp.id}`} className="text-sm text-muted hover:text-neon">{t("c.prev", { label: nm(locale, comp) })}</Link>
        <h1 className="font-display text-4xl font-bold">{nm(locale, stage)}</h1>
        <span className="rounded bg-neon/15 px-2 py-0.5 text-xs uppercase text-neon">{t(stage.type === "groups" ? "as.groups" : "as.knockout")}</span>
        <Link href={`/c/${comp.slug}?stage=${id}`} className="ms-auto text-sm text-neon hover:underline">{t("ac.public")}</Link>
      </div>

      <form action={saveStage} className="card flex flex-wrap items-end gap-3 p-4">
        <input type="hidden" name="back" value={back} />
        <input type="hidden" name="id" value={id} />
        <label className="min-w-48 flex-1"><span className="label">{t("a.nameEn")}</span><input name="name" defaultValue={stage.name} dir="ltr" className="input" /></label>
        <label className="min-w-48 flex-1"><span className="label">{t("a.nameAr")}</span><input name="nameAr" defaultValue={stage.nameAr ?? ""} dir="rtl" className="input" /></label>
        <label className="w-24"><span className="label">{t("as.order")}</span><input name="sort" type="number" defaultValue={stage.sort} className="input" /></label>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input type="checkbox" name="countChips" defaultChecked={stage.countChips} className="h-4 w-4 accent-[#1e9bff]" />
          {t("as.countChips")}
        </label>
        <Submit>{t("a.save")}</Submit>
      </form>

      {stage.type === "groups"
        ? <GroupsAdmin w={w} stage={stage} back={back} t={t} locale={locale} />
        : <KnockoutAdmin w={w} stage={stage} back={back} t={t} locale={locale} />}
    </div>
  );
}

type P = { w: World; stage: Stage; back: string; t: T; locale: Locale };

/* ------------------------------ group stage ------------------------------ */

function GroupsAdmin({ w, stage, back, t, locale }: P) {
  const groups = w.groups.filter((g) => g.stageId === stage.id);
  const teams = w.teams.filter((x) => !x.removed).sort((a, b) => a.short.localeCompare(b.short));
  const teamGroup = new Map(w.groupTeams.filter((gt) => groups.some((g) => g.id === gt.groupId)).map((gt) => [gt.teamId, gt.groupId]));
  const rounds = w.rounds.filter((r) => r.stageId === stage.id).sort((a, b) => a.number - b.number);
  const zones = zonesOf(stage);

  return (
    <>
      <section className="card flex flex-col gap-4 p-4">
        <h2 className="font-display text-2xl font-bold">{t("as.s1")}</h2>
        <form action={addGroups} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <input type="hidden" name="back" value={back} />
          <input type="hidden" name="stageId" value={stage.id} />
          <label><span className="label">{t("as.addGroups")}</span><input name="names" dir="ltr" className="input" placeholder={groups.length ? "Group C" : "Group A, Group B"} /></label>
          <label><span className="label">{t("as.addGroupsAr")}</span><input name="namesAr" dir="rtl" className="input" placeholder={groups.length ? "المجموعة ج" : "المجموعة أ، المجموعة ب"} /></label>
          <Submit>{t("a.add")}</Submit>
        </form>
        {teams.length === 0 && <p className="text-sm text-amber"><Link className="underline" href="/admin/teams">{t("as.createTeamsFirst")}</Link></p>}
        <div className="grid gap-4 lg:grid-cols-2">
          {groups.map((g) => {
            const inGroup = w.groupTeams.filter((gt) => gt.groupId === g.id).length;
            return (
              <div key={g.id} className="rounded-lg border border-line/30 p-3">
                <div className="mb-2 flex items-center gap-2">
                  <form action={renameGroup} className="flex flex-1 flex-wrap gap-2">
                    <input type="hidden" name="back" value={back} />
                    <input type="hidden" name="id" value={g.id} />
                    <input name="name" defaultValue={g.name} dir="ltr" className="input w-32 flex-1 py-1 font-bold" />
                    <input name="nameAr" defaultValue={g.nameAr ?? ""} dir="rtl" className="input w-32 flex-1 py-1 font-bold" placeholder={t("a.nameAr")} />
                    <Submit className="btn btn-ghost py-1">{t("as.rename")}</Submit>
                  </form>
                  <span className="text-xs text-muted">{t("c.teamsCount", { n: inGroup })}</span>
                  <form action={deleteGroup}>
                    <input type="hidden" name="back" value={back} />
                    <input type="hidden" name="id" value={g.id} />
                    <Submit className="btn btn-danger py-1" confirm={t("as.confirmDeleteGroup", { name: nm(locale, g) })}>✕</Submit>
                  </form>
                </div>
                <form action={setGroupTeams} className="flex flex-col gap-2">
                  <input type="hidden" name="back" value={back} />
                  <input type="hidden" name="groupId" value={g.id} />
                  <div className="grid max-h-64 grid-cols-3 gap-1 overflow-y-auto scrollbar-thin sm:grid-cols-4">
                    {teams.map((team) => {
                      const other = teamGroup.get(team.id);
                      const checked = other === g.id;
                      return (
                        <label key={team.id} className={`flex items-center gap-1.5 rounded px-1.5 py-1 text-sm ${checked ? "bg-neon/15" : other ? "opacity-40" : ""}`} title={nm(locale, team)}>
                          <input type="checkbox" name="teamIds" value={team.id} defaultChecked={checked} className="accent-[#1e9bff]" />
                          {team.short}
                        </label>
                      );
                    })}
                  </div>
                  <Submit className="btn btn-ghost self-start py-1">{t("as.saveTeams")}</Submit>
                </form>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card flex flex-col gap-3 p-4">
        <h2 className="font-display text-2xl font-bold">{t("as.s2")}</h2>
        <p className="text-sm text-muted">{t("as.genHelp")}</p>
        <form action={generateGroupFixtures} className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6 sm:items-end">
          <input type="hidden" name="back" value={back} />
          <input type="hidden" name="stageId" value={stage.id} />
          <label><span className="label">{t("as.legs")}</span>
            <select name="legs" defaultValue="2" className="input"><option value="1">{t("as.single")}</option><option value="2">{t("as.double")}</option></select>
          </label>
          <label><span className="label">{t("as.firstGw")}</span><input name="startGw" type="number" min={1} max={38} defaultValue={1} className="input" /></label>
          <label><span className="label">{t("as.skipGws")}</span><input name="skipGws" dir="ltr" className="input" placeholder="6, 12" /></label>
          <label><span className="label">{t("a.labelEn")}</span><input name="prefix" defaultValue="Round" dir="ltr" className="input" /></label>
          <label><span className="label">{t("a.labelAr")}</span><input name="prefixAr" defaultValue="المرحلة" dir="rtl" className="input" /></label>
          <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="replace" className="accent-[#ff5470]" /> {t("as.replace")}</label>
          <div className="sm:col-span-3 lg:col-span-6"><Submit confirm={t("as.confirmGenerate")}>{t("as.generate")}</Submit></div>
        </form>
      </section>

      <section className="card flex flex-col gap-3 p-4">
        <h2 className="font-display text-2xl font-bold">{t("as.s3")}</h2>
        <p className="text-sm text-muted">{t("as.zonesHelp")}</p>
        <form action={saveZones} className="flex flex-col gap-2">
          <input type="hidden" name="back" value={back} />
          <input type="hidden" name="stageId" value={stage.id} />
          {Array.from({ length: 6 }, (_, i) => zones[i]).map((z, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_5rem_5rem_7rem]">
              <input name={`z${i}_label`} defaultValue={z?.label} placeholder={t("a.labelEn")} dir="ltr" className="input" />
              <input name={`z${i}_labelAr`} defaultValue={z?.labelAr} placeholder={t("a.labelAr")} dir="rtl" className="input" />
              <input name={`z${i}_from`} type="number" defaultValue={z?.from} placeholder={t("as.from")} className="input" />
              <input name={`z${i}_to`} type="number" defaultValue={z?.to} placeholder={t("as.to")} className="input" />
              <select name={`z${i}_color`} defaultValue={z?.color ?? "green"} className="input col-span-2 sm:col-span-1">
                <option value="green">{t("as.green")}</option><option value="blue">{t("as.blue")}</option><option value="amber">{t("as.amber")}</option><option value="red">{t("as.red")}</option>
              </select>
            </div>
          ))}
          <Submit className="btn btn-ghost self-start">{t("as.saveZones")}</Submit>
        </form>
      </section>

      <section className="card flex flex-col gap-3 p-4">
        <h2 className="font-display text-2xl font-bold">{t("as.s4")}</h2>
        <form action={saveRound} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="back" value={back} />
          <input type="hidden" name="stageId" value={stage.id} />
          <label className="w-24"><span className="label">{t("as.roundNo")}</span><input name="number" type="number" defaultValue={rounds.length + 1} className="input" /></label>
          <label className="w-24"><span className="label">{t("c.gw", { n: "" })}</span><input name="gameweek" type="number" min={1} max={38} required className="input" /></label>
          <label className="flex-1"><span className="label">{t("a.labelEn")}</span><input name="label" dir="ltr" className="input" placeholder={`Round ${String(rounds.length + 1).padStart(2, "0")}`} /></label>
          <label className="flex-1"><span className="label">{t("a.labelAr")}</span><input name="labelAr" dir="rtl" className="input" placeholder={`المرحلة ${String(rounds.length + 1).padStart(2, "0")}`} /></label>
          <Submit className="btn btn-ghost">{t("as.addEmptyRound")}</Submit>
        </form>
        {rounds.map((r) => (
          <details key={r.id} className="rounded-lg border border-line/25">
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 px-3 py-2">
              <span className="font-display text-lg font-bold">{lbl(locale, r)}</span>
              <span className="text-sm text-neon">{t("c.gw", { n: r.gameweek })}</span>
              <span className="text-xs text-muted">{t("c.matches", { n: w.fixtures.filter((f) => f.roundId === r.id).length })}</span>
            </summary>
            <div className="flex flex-col gap-3 border-t border-line/20 p-3">
              <div className="flex flex-wrap gap-2">
                <form action={saveRound} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="back" value={back} />
                  <input type="hidden" name="id" value={r.id} />
                  <label className="w-20"><span className="label">{t("c.gw", { n: "" })}</span><input name="gameweek" type="number" defaultValue={r.gameweek} className="input py-1" /></label>
                  <label><span className="label">{t("a.labelEn")}</span><input name="label" defaultValue={r.label} dir="ltr" className="input py-1" /></label>
                  <label><span className="label">{t("a.labelAr")}</span><input name="labelAr" defaultValue={r.labelAr ?? ""} dir="rtl" className="input py-1" /></label>
                  <Submit className="btn btn-ghost py-1">{t("a.save")}</Submit>
                </form>
                <form action={deleteRound} className="ms-auto self-end">
                  <input type="hidden" name="back" value={back} />
                  <input type="hidden" name="id" value={r.id} />
                  <Submit className="btn btn-danger py-1" confirm={t("as.confirmDeleteRound")}>{t("as.deleteRound")}</Submit>
                </form>
              </div>
              {groups.map((g) => {
                const fx = w.fixtures.filter((f) => f.roundId === r.id && f.groupId === g.id);
                const gTeams = w.groupTeams.filter((gt) => gt.groupId === g.id).map((gt) => w.teamById.get(gt.teamId)!).filter(Boolean);
                return (
                  <div key={g.id} className="flex flex-col gap-1">
                    <div className="text-xs font-bold uppercase tracking-widest text-muted">{nm(locale, g)}</div>
                    {fx.map((f) => (
                      <div key={f.id} className="flex items-center gap-2 rounded bg-black/20 px-2 py-1 text-sm">
                        <span className="w-12 font-bold">{w.teamById.get(f.homeTeamId!)?.short}</span>
                        <span className="w-24 text-center tabular-nums" dir="ltr">{locale === "ar" ? `${f.awayScore ?? "–"} : ${f.homeScore ?? "–"}` : `${f.homeScore ?? "–"} : ${f.awayScore ?? "–"}`}</span>
                        <span className="w-12 font-bold">{w.teamById.get(f.awayTeamId!)?.short}</span>
                        <span className="text-xs text-muted">{t(f.status === "final" ? "c.final" : f.status === "live" ? "c.live" : "c.upcoming")}</span>
                        <form action={swapFixture} className="ms-auto"><input type="hidden" name="back" value={back} /><input type="hidden" name="id" value={f.id} /><Submit className="text-xs text-muted hover:text-neon">{t("as.swap")}</Submit></form>
                        <form action={deleteFixture}><input type="hidden" name="back" value={back} /><input type="hidden" name="id" value={f.id} /><Submit className="text-xs text-danger" confirm={t("as.confirmDeleteMatch")}>✕</Submit></form>
                      </div>
                    ))}
                    <form action={addFixture} className="flex items-center gap-2">
                      <input type="hidden" name="back" value={back} />
                      <input type="hidden" name="roundId" value={r.id} />
                      <input type="hidden" name="groupId" value={g.id} />
                      <select name="homeTeamId" className="input w-28 py-1"><option value="">{t("as.homePh")}</option>{gTeams.map((x) => <option key={x.id} value={x.id}>{x.short}</option>)}</select>
                      <span className="text-muted">{t("c.vs")}</span>
                      <select name="awayTeamId" className="input w-28 py-1"><option value="">{t("as.awayPh")}</option>{gTeams.map((x) => <option key={x.id} value={x.id}>{x.short}</option>)}</select>
                      <Submit className="btn btn-ghost py-1">{t("as.addMatch")}</Submit>
                    </form>
                  </div>
                );
              })}
            </div>
          </details>
        ))}
      </section>
    </>
  );
}

/* ------------------------------ knockout ------------------------------ */

function KnockoutAdmin({ w, stage, back, t, locale }: P) {
  const rounds = w.rounds.filter((r) => r.stageId === stage.id).sort((a, b) => (a.leg ?? 0) - (b.leg ?? 0));
  const ties = w.ties.filter((x) => x.stageId === stage.id);
  const teams = w.teams.filter((x) => !x.removed).sort((a, b) => a.short.localeCompare(b.short)).map((x) => ({ id: x.id, short: x.short, name: nm(locale, x) }));
  const sources = sourceOptions(w, t, locale).filter((s) => !s.value.startsWith("tie:") || !ties.some((x) => s.value.startsWith(`tie:${x.id}:`)));
  const sideValue = (team: number | null, source: string | null) => source ?? (team ? `team:${team}` : "");
  const stageName = nm(locale, stage);

  return (
    <>
      <section className="card flex flex-col gap-3 p-4">
        <h2 className="font-display text-2xl font-bold">{t("as.k1")}</h2>
        <p className="text-sm text-muted">{t("as.legsHelp")}</p>
        {rounds.map((r) => (
          <div key={r.id} className="flex flex-wrap items-end gap-2 rounded-lg bg-black/20 p-2">
            <span className="pb-2 text-sm font-bold">{t(r.leg === 2 ? "c.leg2" : "c.leg1")}</span>
            <form action={saveRound} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="back" value={back} />
              <input type="hidden" name="id" value={r.id} />
              <label className="w-20"><span className="label">{t("c.gw", { n: "" })}</span><input name="gameweek" type="number" defaultValue={r.gameweek} className="input py-1" /></label>
              <label><span className="label">{t("a.labelEn")}</span><input name="label" defaultValue={r.label} dir="ltr" className="input py-1" /></label>
              <label><span className="label">{t("a.labelAr")}</span><input name="labelAr" defaultValue={r.labelAr ?? ""} dir="rtl" className="input py-1" /></label>
              <Submit className="btn btn-ghost py-1">{t("a.save")}</Submit>
            </form>
            <form action={deleteRound} className="ms-auto">
              <input type="hidden" name="back" value={back} />
              <input type="hidden" name="id" value={r.id} />
              <Submit className="btn btn-danger py-1" confirm={t("as.confirmDeleteLeg")}>{t("a.delete")}</Submit>
            </form>
          </div>
        ))}
        {rounds.length < 2 && (
          <form action={saveRound} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="back" value={back} />
            <input type="hidden" name="stageId" value={stage.id} />
            <label className="w-24"><span className="label">{t("c.gw", { n: "" })}</span><input name="gameweek" type="number" min={1} max={38} required className="input" /></label>
            <label className="flex-1"><span className="label">{t("a.labelEn")} ({t("a.optional")})</span><input name="label" dir="ltr" className="input" placeholder={rounds.length ? `${stage.name} – Leg 2` : stage.name} /></label>
            <label className="flex-1"><span className="label">{t("a.labelAr")} ({t("a.optional")})</span><input name="labelAr" dir="rtl" className="input" placeholder={rounds.length ? `${stage.nameAr ?? stageName} – الإياب` : (stage.nameAr ?? stageName)} /></label>
            <Submit>{t("as.addLeg", { n: rounds.length + 1 })}</Submit>
          </form>
        )}
      </section>

      <section className="card flex flex-col gap-3 p-4">
        <h2 className="font-display text-2xl font-bold">{t("as.k2")}</h2>
        <p className="text-sm text-muted">{t("as.tiesHelp")}</p>
        <form action={saveTie} className="grid gap-2 rounded-lg border border-line/30 p-3 sm:grid-cols-2 lg:grid-cols-[9rem_9rem_1fr_1fr_auto] sm:items-end">
          <input type="hidden" name="back" value={back} />
          <input type="hidden" name="stageId" value={stage.id} />
          <label><span className="label">{t("a.labelEn")}</span><input name="label" dir="ltr" className="input" placeholder={`Match ${ties.length + 1}`} /></label>
          <label><span className="label">{t("a.labelAr")}</span><input name="labelAr" dir="rtl" className="input" placeholder={`المواجهة ${ties.length + 1}`} /></label>
          <label><span className="label">{t("as.sideA")}</span><SideSelect name="sideA" teams={teams} sources={sources} /></label>
          <label><span className="label">{t("as.sideB")}</span><SideSelect name="sideB" teams={teams} sources={sources} /></label>
          <Submit>{t("as.addTie")}</Submit>
        </form>
        {ties.map((tie) => {
          const r = tieResult(w, tie.id);
          const a = tie.teamAId ? w.teamById.get(tie.teamAId) : null;
          const b = tie.teamBId ? w.teamById.get(tie.teamBId) : null;
          return (
            <div key={tie.id} className="flex flex-col gap-2 rounded-lg bg-black/20 p-3">
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span className="font-display text-lg font-bold">{lbl(locale, tie)}</span>
                <span>{a?.short ?? <i className="text-muted">{sourceLabel(w, tie.sourceA, t, locale)}</i>}</span>
                <NumSeq values={[r.aggA, r.aggB]} sep=":" className="gap-1 text-neon" />
                <span>{b?.short ?? <i className="text-muted">{sourceLabel(w, tie.sourceB, t, locale)}</i>}</span>
                {r.decided && r.winnerId && <span className="text-green">{t("ko.through", { team: w.teamById.get(r.winnerId)?.short ?? "" })}</span>}
              </div>
              <form action={saveTie} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[9rem_9rem_1fr_1fr_auto] sm:items-end">
                <input type="hidden" name="back" value={back} />
                <input type="hidden" name="id" value={tie.id} />
                <input name="label" defaultValue={tie.label} dir="ltr" className="input py-1" />
                <input name="labelAr" defaultValue={tie.labelAr ?? ""} dir="rtl" className="input py-1" placeholder={t("a.labelAr")} />
                <SideSelect name="sideA" teams={teams} sources={sources} defaultValue={sideValue(tie.teamAId, tie.sourceA)} />
                <SideSelect name="sideB" teams={teams} sources={sources} defaultValue={sideValue(tie.teamBId, tie.sourceB)} />
                <Submit className="btn btn-ghost py-1">{t("a.save")}</Submit>
              </form>
              <div className="flex flex-wrap items-end gap-2">
                <form action={setTieWinner} className="flex items-end gap-2">
                  <input type="hidden" name="back" value={back} />
                  <input type="hidden" name="id" value={tie.id} />
                  <label><span className="label">{t("as.decision")}</span>
                    <select name="winnerId" defaultValue={tie.winnerOverrideTeamId ?? ""} className="input py-1">
                      <option value="">{t("as.byScore")}</option>
                      {a && <option value={a.id}>{t("as.wins", { team: a.short })}</option>}
                      {b && <option value={b.id}>{t("as.wins", { team: b.short })}</option>}
                    </select>
                  </label>
                  <Submit className="btn btn-ghost py-1">{t("a.set")}</Submit>
                </form>
                <form action={deleteTie} className="ms-auto">
                  <input type="hidden" name="back" value={back} />
                  <input type="hidden" name="id" value={tie.id} />
                  <Submit className="btn btn-danger py-1" confirm={t("as.confirmDeleteTie")}>{t("as.deleteTie")}</Submit>
                </form>
              </div>
            </div>
          );
        })}
      </section>
    </>
  );
}
