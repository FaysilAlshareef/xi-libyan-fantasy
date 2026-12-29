import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { currentSeason } from "@/lib/season";
import { db, schema } from "@/db";
import { Submit } from "@/components/admin-client";
import { getBootstrap } from "@/lib/fpl";
import { fmtDate } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { shortTeams, SQUAD_SIZE } from "@/lib/mercato";
import { recompute, resyncGameweek, syncAll } from "../actions";

export default async function AdminHome() {
  const { t, locale } = await getI18n();
  const when = (d: Date) => fmtDate(locale, d, { dateStyle: "medium", timeStyle: "short" });
  const [teams, members, comps, logs, states, stages, groupTeams, fixtures, groups] = await Promise.all([
    db.select().from(schema.teams),
    db.select().from(schema.members).where(eq(schema.members.seasonId, (await currentSeason()).id)),
    db.select().from(schema.competitions),
    db.select().from(schema.syncLog).orderBy(desc(schema.syncLog.id)).limit(25),
    db.select().from(schema.gameweekState),
    db.select().from(schema.stages),
    db.select().from(schema.groupTeams),
    db.select({ id: schema.fixtures.id, groupId: schema.fixtures.groupId }).from(schema.fixtures),
    db.select().from(schema.stageGroups),
  ]);
  const expelPending = (await db.select().from(schema.hitViolations).where(eq(schema.hitViolations.effect, "expel"))).filter((v) => !v.waived && !v.confirmed);
  const activeTeams = teams.filter((x) => !x.removed);
  const short = activeTeams.filter((x) => members.filter((m) => m.teamId === x.id && !m.toGw).length !== 3);
  const groupStageIds = new Set(stages.filter((s) => s.type === "groups").map((s) => s.id));
  const groupIds = new Set(groups.filter((g) => groupStageIds.has(g.stageId)).map((g) => g.id));
  const steps = [
    { done: activeTeams.length > 0, title: t("ov.step.teams"), detail: t("ov.d.teams", { n: activeTeams.length }), href: "/admin/teams" },
    { done: activeTeams.length > 0 && short.length === 0, title: t("ov.step.members"), detail: short.length ? t("ov.d.check", { list: short.map((x) => x.short).join(", ") }) : t("ov.d.allComplete"), href: "/admin/teams" },
    { done: comps.length > 0 && stages.length > 0, title: t("ov.step.comps"), detail: t("ov.d.comps", { c: comps.length, s: stages.length }), href: "/admin/competitions" },
    { done: groupTeams.some((gt) => groupIds.has(gt.groupId)), title: t("ov.step.groups"), detail: t("ov.d.placements", { n: groupTeams.filter((gt) => groupIds.has(gt.groupId)).length }), href: "/admin/competitions" },
    { done: fixtures.some((f) => f.groupId !== null), title: t("ov.step.fixtures"), detail: t("ov.d.groupMatches", { n: fixtures.filter((f) => f.groupId !== null).length }), href: "/admin/competitions" },
  ];
  let events: Awaited<ReturnType<typeof getBootstrap>>["events"] = [];
  let fplError = "";
  try {
    events = (await getBootstrap()).events;
  } catch (e) {
    fplError = (e as Error).message;
  }
  const cur = events.find((e) => e.is_current);
  const next = events.find((e) => e.is_next);
  // After a transfer out, a team needs a signing before the next deadline or it plays short.
  const shortNext = next ? shortTeams(members, teams, next.id) : [];
  const stateOf = (gw: number) => states.find((s) => s.gameweek === gw);

  return (
    <div className="flex max-w-5xl flex-col gap-8">
      <h1 className="font-display text-4xl font-bold">{t("ov.title")}</h1>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[[t("ov.teams"), activeTeams.length], [t("ov.managers"), members.filter((m) => !m.toGw).length], [t("ov.competitions"), comps.length], [t("ov.currentGw"), cur?.id ?? "–"]].map(([k, v]) => (
          <div key={k} className="card p-4">
            <div className="label">{k}</div>
            <div className="font-display text-4xl font-bold">{v}</div>
          </div>
        ))}
      </div>

      {shortNext.length > 0 && next && (
        <Link href="/admin/mercato" className="card border-amber/50 p-4 hover:border-amber">
          <div className="font-semibold text-amber">{t("mk.short.title", { n: next.id })}</div>
          <div className="text-sm text-muted">
            {shortNext.map((s) => `${teams.find((x) => x.id === s.teamId)?.short} (${s.count}/${SQUAD_SIZE})`).join(" · ")}
          </div>
        </Link>
      )}

      {expelPending.length > 0 && (
        <Link href="/admin/penalties" className="card border-danger/60 p-4 hover:border-danger">
          <div className="font-semibold text-danger">{t("hv.expelAlert")}</div>
          <div className="text-sm text-muted">{expelPending.map((v) => `${teams.find((x) => x.id === v.teamId)?.short} (${t("c.gw", { n: v.gameweek })})`).join(" · ")}</div>
        </Link>
      )}

      {steps.some((x) => !x.done) && (
        <section className="card p-5">
          <h2 className="mb-3 font-display text-2xl font-bold">{t("ov.setup")}</h2>
          <ol className="flex flex-col gap-2">
            {steps.map((x, i) => (
              <li key={x.title}>
                <Link href={x.href} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-white/5">
                  <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${x.done ? "bg-green/80 text-black" : "border border-line/50 text-muted"}`}>{x.done ? "✓" : i + 1}</span>
                  <span className={x.done ? "text-muted line-through" : "font-semibold"}>{x.title}</span>
                  <span className="ms-auto truncate text-xs text-muted">{x.detail}</span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="card flex flex-col gap-4 p-5">
        <h2 className="font-display text-2xl font-bold">{t("ov.sync")}</h2>
        {fplError && <p className="text-sm text-danger">{t("ov.fplDown", { err: fplError })}</p>}
        <p className="text-sm text-muted">{t("ov.syncHelp")}</p>
        <div className="flex flex-wrap items-end gap-3">
          <form action={syncAll}>
            <input type="hidden" name="back" value="/admin" />
            <Submit pendingText={t("ov.syncing")}>{t("ov.fullSync")}</Submit>
          </form>
          <form action={resyncGameweek} className="flex items-end gap-2">
            <input type="hidden" name="back" value="/admin" />
            <label>
              <span className="label">{t("ov.resyncGw")}</span>
              <select name="gameweek" defaultValue={cur?.id} className="input w-32">
                {Array.from({ length: 38 }, (_, i) => i + 1).map((g) => <option key={g} value={g}>{t("c.gw", { n: g })}</option>)}
              </select>
            </label>
            <Submit className="btn btn-ghost" pendingText={t("ov.syncing")}>{t("ov.resync")}</Submit>
          </form>
          <form action={recompute}>
            <input type="hidden" name="back" value="/admin" />
            <Submit className="btn btn-ghost">{t("ov.recalc")}</Submit>
          </form>
        </div>

        {events.length > 0 && (
          <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-[repeat(13,minmax(0,1fr))]">
            {events.map((e) => {
              const s = stateOf(e.id);
              const color = s?.finalSyncedAt ? "border-green/60 text-green" : s?.endedAt ? "border-neon/60 text-neon" : s?.liveSyncedAt ? "border-danger/60 text-danger" : e.finished ? "border-amber/60 text-amber" : "border-line/30 text-muted";
              return (
                <div key={e.id} className={`rounded border px-1 py-1 text-center text-xs ${color} ${e.is_current ? "ring-1 ring-neon" : ""}`}
                  title={s?.finalSyncedAt ? t("ov.tip.final", { at: when(s.finalSyncedAt) }) : s?.endedAt ? t("ov.tip.ended", { at: when(s.endedAt) }) : s?.liveSyncedAt ? t("ov.tip.live", { at: when(s.liveSyncedAt) }) : e.finished ? t("ov.tip.unsynced") : t("ov.tip.upcoming")}>
                  {e.id}
                </div>
              );
            })}
          </div>
        )}
        <div className="flex flex-wrap gap-4 text-xs text-muted">
          <span><span className="text-green">■</span> {t("ov.legend.final")}</span>
          <span><span className="text-neon">■</span> {t("ov.legend.ended")}</span>
          <span><span className="text-danger">■</span> {t("ov.legend.live")}</span>
          <span><span className="text-amber">■</span> {t("ov.legend.unsynced")}</span>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="mb-3 font-display text-2xl font-bold">{t("ov.syncLog")}</h2>
        {logs.length === 0 ? <p className="text-sm text-muted">{t("ov.nothing")}</p> : (
          <ul className="flex flex-col gap-1 font-mono text-xs" dir="ltr">
            {logs.map((l) => (
              <li key={l.id} className={l.ok ? "text-muted" : "text-danger"}>
                {when(l.at)} · {l.kind} · {l.message}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
