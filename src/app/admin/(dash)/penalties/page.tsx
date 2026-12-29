import { Submit } from "@/components/admin-client";
import { activeViolation, loadWorld } from "@/lib/world";
import { nm } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { violationEffect } from "@/components/violations";
import type { HitViolation, Penalty } from "@/db/schema";
import { addPenalty, deletePenalty, setExpulsion, setViolationWaived } from "../../actions";

const BACK = "/admin/penalties";

export default async function AdminPenalties() {
  const { t, locale } = await getI18n();
  const w = await loadWorld();
  const teams = [...w.teams].sort((a, b) => a.short.localeCompare(b.short));
  const groupStages = w.stages.filter((s) => s.type === "groups");
  // One table: the admins' deductions and the automatic ones for transfer hits, newest first.
  const list: ({ auto: HitViolation; at: Date } | { auto?: undefined; p: Penalty; at: Date })[] = [
    ...w.violations.map((v) => ({ auto: v, at: v.createdAt })),
    ...w.penalties.map((x) => ({ p: x, at: x.createdAt })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <h1 className="font-display text-4xl font-bold">{t("ap.title")}</h1>
      <p className="text-sm text-muted">{t("ap.help")}</p>
      <p className="text-sm text-muted">{t("hv.help")}</p>

      <form action={addPenalty} className="card grid gap-3 p-4 sm:grid-cols-3">
        <input type="hidden" name="back" value={BACK} />
        <label><span className="label">{t("ap.team")}</span>
          <select name="teamId" required className="input">
            {teams.map((x) => <option key={x.id} value={x.id}>{x.short} — {nm(locale, x)}</option>)}
          </select>
        </label>
        <label><span className="label">{t("ap.manager")}</span>
          <select name="memberId" className="input">
            <option value="">—</option>
            {w.members.map((m) => <option key={m.id} value={m.id}>{w.teamById.get(m.teamId)?.short} · {m.playerName || m.fplEntryId}</option>)}
          </select>
        </label>
        <label><span className="label">{t("ap.type")}</span>
          <select name="kind" className="input">
            <option value="score">{t("ap.typeScore")}</option>
            <option value="table">{t("ap.typeTable")}</option>
          </select>
        </label>
        <label><span className="label">{t("ap.points")}</span><input name="points" type="number" min={1} required className="input" /></label>
        <label><span className="label">{t("ap.gw")}</span><input name="gameweek" type="number" min={1} max={38} className="input" /></label>
        <label><span className="label">{t("ap.comp")}</span>
          <select name="competitionId" className="input">
            <option value="">{t("ap.allComps")}</option>
            {w.competitions.map((c) => <option key={c.id} value={c.id}>{nm(locale, c)}</option>)}
          </select>
        </label>
        <label><span className="label">{t("ap.stage")}</span>
          <select name="stageId" className="input">
            <option value="">—</option>
            {groupStages.map((s) => <option key={s.id} value={s.id}>{nm(locale, w.compById.get(s.competitionId))} · {nm(locale, s)}</option>)}
          </select>
        </label>
        <label className="sm:col-span-2"><span className="label">{t("ap.reason")}</span><input name="reason" required className="input" placeholder={t("ap.reasonPh")} /></label>
        <div className="sm:col-span-3"><Submit>{t("ap.add")}</Submit></div>
      </form>

      <div className="card divide-y divide-line/20">
        {list.length === 0 && <p className="p-4 text-sm text-muted">{t("ap.none")}</p>}
        {list.map((x) => {
          if (x.auto) {
            const v = x.auto;
            const manualToo = v.effect === "table" && activeViolation(v)
              && w.penalties.some((y) => y.kind === "table" && y.teamId === v.teamId && y.stageId === v.stageId);
            return (
              <div key={`auto-${v.id}`} className="flex flex-wrap items-center gap-3 p-3 text-sm">
                <span className="font-display text-lg font-bold">{w.teamById.get(v.teamId)?.short}</span>
                <span className="rounded bg-neon/15 px-1.5 text-xs text-neon">{t("hv.auto")}</span>
                {!v.waived && (
                  <span className="text-danger">
                    {v.effect === "table" ? `−${v.points} ${t("ap.tablePts")}` : t(v.effect === "match" ? "hv.shortMatch" : v.effect === "out" ? "hv.shortOut" : "hv.shortExpel")}
                  </span>
                )}
                <span className="text-muted">{t("c.gw", { n: v.gameweek })} · {nm(locale, w.compById.get(v.competitionId))} · {nm(locale, w.stageById.get(v.stageId)!)}</span>
                <span className="ms-auto flex flex-wrap gap-2">
                  {v.effect === "expel" && !v.waived && (
                    <form action={setExpulsion}>
                      <input type="hidden" name="back" value={BACK} />
                      <input type="hidden" name="id" value={v.id} />
                      <input type="hidden" name="confirmed" value={v.confirmed ? "false" : "true"} />
                      <Submit className={v.confirmed ? "btn btn-ghost py-1" : "btn btn-danger py-1"} confirm={v.confirmed ? undefined : t("hv.confirmExpel")}>{t(v.confirmed ? "hv.undoExpel" : "hv.expel")}</Submit>
                    </form>
                  )}
                  <form action={setViolationWaived}>
                    <input type="hidden" name="back" value={BACK} />
                    <input type="hidden" name="id" value={v.id} />
                    <input type="hidden" name="waived" value={v.waived ? "false" : "true"} />
                    <Submit className="btn btn-ghost py-1" confirm={v.waived ? undefined : t("hv.confirmWaive")}>{t(v.waived ? "hv.restore" : "hv.waive")}</Submit>
                  </form>
                </span>
                <span className="w-full text-xs text-muted">
                  {t("hv.reason", { hits: v.hits, limit: v.limit })} · {violationEffect(w, v, t, locale)}
                  {manualToo && <span className="block text-danger">{t("hv.manualToo")}</span>}
                </span>
              </div>
            );
          }
          const p = x.p;
          const st = p.stageId ? w.stageById.get(p.stageId) : null;
          const m = p.memberId ? w.members.find((x) => x.id === p.memberId) : null;
          return (
            <div key={p.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
              <span className="font-display text-lg font-bold">{w.teamById.get(p.teamId)?.short}</span>
              <span className="rounded bg-white/10 px-1.5 text-xs text-muted">{t("hv.manual")}</span>
              <span className="text-danger">−{p.points} {t(p.kind === "score" ? "ap.pts" : "ap.tablePts")}</span>
              <span className="text-muted">
                {p.kind === "score"
                  ? `${t("c.gw", { n: p.gameweek ?? "" })} · ${p.competitionId ? nm(locale, w.compById.get(p.competitionId)) : t("ap.allCompsShort")}`
                  : st ? `${nm(locale, w.compById.get(st.competitionId))} · ${nm(locale, st)}` : ""}
              </span>
              {m && <span className="text-muted">({m.playerName || m.fplEntryId})</span>}
              <span className="italic">{p.reason}</span>
              <form action={deletePenalty} className="ms-auto">
                <input type="hidden" name="back" value={BACK} />
                <input type="hidden" name="id" value={p.id} />
                <Submit className="btn btn-danger py-1" confirm={t("ap.confirmRemove")}>{t("ap.remove")}</Submit>
              </form>
            </div>
          );
        })}
      </div>
    </div>
  );
}
