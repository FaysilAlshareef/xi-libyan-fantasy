import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { TransferWindow } from "@/db/schema";
import { Submit } from "@/components/admin-client";
import { SearchSelect, type SearchOption } from "@/components/search-select";
import { Crest } from "@/components/ui";
import { nm, type T } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { nextOpenGameweek, shortTeams, SQUAD_SIZE, transferKind } from "@/lib/mercato";
import { currentSeason } from "@/lib/season";
import { cancelTransfer, deleteWindow, makeTransfer, saveWindow, setWindowOpen } from "../../actions";

const BACK = "/admin/mercato";

export default async function AdminMercato() {
  const { t, locale } = await getI18n();
  const season = await currentSeason();
  const [teams, members, windows, transfers, next] = await Promise.all([
    db.select().from(schema.teams),
    db.select().from(schema.members).where(eq(schema.members.seasonId, season.id)),
    db.select().from(schema.transferWindows).where(eq(schema.transferWindows.seasonId, season.id)).orderBy(desc(schema.transferWindows.fromGw)),
    db.select().from(schema.transfers).where(eq(schema.transfers.seasonId, season.id)).orderBy(desc(schema.transfers.id)),
    nextOpenGameweek().catch(() => null),
  ]);
  const teamById = new Map(teams.map((x) => [x.id, x]));
  const open = windows.find((w) => w.isOpen);
  const playing = new Set(members.map((m) => m.teamId));
  const short = next ? shortTeams(members, teams, next) : [];
  const defaultGw = next && open ? Math.min(open.toGw, Math.max(next, open.fromGw)) : (next ?? 1);

  const memberOptions: SearchOption[] = members
    .filter((m) => m.toGw === null)
    .map((m) => ({ value: String(m.id), label: `${m.playerName || `#${m.fplEntryId}`} · ${teamById.get(m.teamId)?.short ?? "?"}`, keywords: `${m.entryName} ${m.fplEntryId}` }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const teamOptions: SearchOption[] = teams
    .filter((x) => !x.removed && playing.has(x.id))
    .map((x) => ({ value: String(x.id), label: `${x.short} · ${nm(locale, x)}`, keywords: `${x.name} ${x.nameAr ?? ""}` }))
    .sort((a, b) => a.label.localeCompare(b.label));
  // A transfer can be undone until its gameweek starts, if it is the manager's latest.
  const latestByEntry = new Map<number, number>();
  for (const x of transfers) if (!latestByEntry.has(x.fplEntryId)) latestByEntry.set(x.fplEntryId, x.id);

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <h1 className="font-display text-4xl font-bold">{t("mk.admin.title")}</h1>
      <p className="text-sm text-muted">{t("mk.admin.help", { n: SQUAD_SIZE })}</p>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="card p-4">
          <div className="label">{t("mk.admin.window")}</div>
          {open ? (
            <div className="font-display text-xl font-bold text-green">{nm(locale, open)} · {t("mk.gwRange", { from: open.fromGw, to: open.toGw })}</div>
          ) : <div className="font-display text-xl font-bold text-muted">{t("mk.closed")}</div>}
        </div>
        <div className="card p-4">
          <div className="label">{t("mk.admin.nextGw")}</div>
          <div className="font-display text-xl font-bold">{next ? t("c.gw", { n: next }) : "—"}</div>
          <div className="text-xs text-muted">{t("mk.admin.nextGwHelp")}</div>
        </div>
      </div>

      {short.length > 0 && (
        <div className="card border-amber/50 p-4">
          <div className="font-semibold text-amber">{t("mk.short.title", { n: next ?? "" })}</div>
          <ul className="mt-2 flex flex-wrap gap-2 text-sm">
            {short.map((s) => (
              <li key={s.teamId} className="flex items-center gap-2 rounded bg-black/20 px-2 py-1">
                <Crest team={teamById.get(s.teamId)} size={20} />
                {teamById.get(s.teamId)?.short} · {t("mk.short.count", { n: s.count, of: SQUAD_SIZE })}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">{t("mk.short.help")}</p>
        </div>
      )}

      {open ? (
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-2xl font-bold">{t("mk.admin.newTransfer")}</h2>
          <div className="grid gap-3 lg:grid-cols-2">
            <TransferCard title={t("mk.kind.move")} help={t("mk.admin.moveHelp")} kind="move" gw={defaultGw} min={next ?? 1} t={t}>
              <SearchSelect name="memberId" label={t("mk.f.manager")} options={memberOptions} placeholder={t("mk.f.pickManager")} />
              <SearchSelect name="toTeamId" label={t("mk.f.toTeam")} options={teamOptions} placeholder={t("mk.f.pickTeam")} />
            </TransferCard>
            <TransferCard title={t("mk.kind.sign")} help={t("mk.admin.signHelp")} kind="sign" gw={defaultGw} min={next ?? 1} t={t}>
              <label><span className="label">{t("mk.f.fplId")}</span><input name="fplEntryId" required dir="ltr" className="input" placeholder="2775488" /></label>
              <SearchSelect name="toTeamId" label={t("mk.f.toTeam")} options={teamOptions} placeholder={t("mk.f.pickTeam")} />
            </TransferCard>
            <TransferCard title={t("mk.kind.swap")} help={t("mk.admin.swapHelp")} kind="swap" gw={defaultGw} min={next ?? 1} t={t}>
              <SearchSelect name="memberId" label={t("mk.f.manager")} options={memberOptions} placeholder={t("mk.f.pickManager")} />
              <SearchSelect name="memberB" label={t("mk.f.otherManager")} options={memberOptions} placeholder={t("mk.f.pickManager")} />
            </TransferCard>
            <TransferCard title={t("mk.kind.release")} help={t("mk.admin.releaseHelp")} kind="release" gw={defaultGw} min={next ?? 1} t={t} danger>
              <SearchSelect name="memberId" label={t("mk.f.manager")} options={memberOptions} placeholder={t("mk.f.pickManager")} />
            </TransferCard>
          </div>
        </section>
      ) : <div className="card p-4 text-sm text-muted">{t("mk.admin.openFirst")}</div>}

      <section className="flex flex-col gap-3">
        <h2 className="font-display text-2xl font-bold">{t("mk.admin.windows")}</h2>
        <WindowForm t={t} />
        {windows.map((w) => (
          <details key={w.id} className="card">
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 p-3">
              <span className="font-display text-xl font-bold">{nm(locale, w)}</span>
              <span className="text-sm text-muted">{t("mk.gwRange", { from: w.fromGw, to: w.toGw })}</span>
              <span className={`rounded px-2 text-xs ${w.isOpen ? "bg-green/20 text-green" : "bg-white/10 text-muted"}`}>{w.isOpen ? t("mk.open") : t("mk.closed")}</span>
              <span className="text-xs text-muted">{rules(w, t).join(" · ")}</span>
              <form action={setWindowOpen} className="ms-auto">
                <input type="hidden" name="back" value={BACK} />
                <input type="hidden" name="id" value={w.id} />
                <input type="hidden" name="open" value={w.isOpen ? "false" : "true"} />
                <Submit className={w.isOpen ? "btn btn-danger py-1" : "btn py-1"}>{w.isOpen ? t("mk.admin.close") : t("mk.admin.open")}</Submit>
              </form>
            </summary>
            <div className="flex flex-col gap-3 border-t border-line/20 p-4">
              <WindowForm t={t} w={w} />
              <form action={deleteWindow}>
                <input type="hidden" name="back" value={BACK} />
                <input type="hidden" name="id" value={w.id} />
                <Submit className="btn btn-danger py-1" confirm={t("mk.admin.confirmDeleteWindow")}>{t("a.delete")}</Submit>
              </form>
            </div>
          </details>
        ))}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-display text-2xl font-bold">{t("mk.history")}</h2>
        {transfers.length === 0 ? <div className="card p-4 text-sm text-muted">{t("mk.none")}</div> : (
          <div className="card divide-y divide-line/20">
            {transfers.map((x) => {
              const kind = transferKind(x);
              const canCancel = next !== null && x.gameweek >= next && latestByEntry.get(x.fplEntryId) === x.id;
              return (
                <div key={x.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                  <span className="w-14 text-muted">{t("c.gw", { n: x.gameweek })}</span>
                  <span className="rounded bg-white/10 px-1.5 text-xs">{t(`mk.kind.${kind}`)}</span>
                  <span className="font-semibold">{x.playerName || `#${x.fplEntryId}`}</span>
                  <span className="flex items-center gap-1 text-muted">
                    {x.fromTeamId ? teamById.get(x.fromTeamId)?.short : t("mk.outside")} → {x.toTeamId ? teamById.get(x.toTeamId)?.short : t("mk.outside")}
                  </span>
                  {x.cupTied && <span className="rounded bg-amber/20 px-1.5 text-[10px] text-amber">{t("mk.cupTied")}</span>}
                  {x.note && <span className="text-xs text-muted">“{x.note}”</span>}
                  <span className="ms-auto text-xs text-muted">{x.adminName}</span>
                  {canCancel && (
                    <form action={cancelTransfer}>
                      <input type="hidden" name="back" value={BACK} />
                      <input type="hidden" name="id" value={x.id} />
                      <Submit className="btn btn-ghost py-1" confirm={t("mk.admin.confirmCancel")}>{t("mk.admin.cancel")}</Submit>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

function rules(w: TransferWindow, t: T) {
  return [
    w.fullSquad ? t("mk.rule.fullSquad", { n: SQUAD_SIZE }) : null,
    w.maxSignings !== null ? t("mk.rule.max", { n: w.maxSignings }) : null,
    w.cupTied ? t("mk.rule.cupTied") : null,
    // Always on, whatever the window says.
    t("mk.rule.gw1"),
    t("mk.rule.chips"),
  ].filter((x): x is string => !!x);
}

function TransferCard({ title, help, kind, gw, min, t, danger, children }: {
  title: string; help: string; kind: string; gw: number; min: number; t: T; danger?: boolean; children: React.ReactNode;
}) {
  return (
    <form action={makeTransfer} className="card flex flex-col gap-3 p-4">
      <input type="hidden" name="back" value={BACK} />
      <input type="hidden" name="kind" value={kind} />
      <div>
        <div className="font-display text-lg font-bold">{title}</div>
        <div className="text-xs text-muted">{help}</div>
      </div>
      {children}
      <div className="grid grid-cols-[7rem_1fr] gap-2">
        <label><span className="label">{t("mk.f.fromGw")}</span><input name="gameweek" type="number" min={min} max={38} defaultValue={gw} required className="input" /></label>
        <label><span className="label">{t("mk.f.note")}</span><input name="note" className="input" placeholder={t("mk.f.notePh")} /></label>
      </div>
      <Submit className={danger ? "btn btn-danger" : "btn"} confirm={t("mk.admin.confirm")} pendingText={t("at.checkingFpl")}>{title}</Submit>
    </form>
  );
}

function WindowForm({ t, w }: { t: T; w?: TransferWindow }) {
  return (
    <form action={saveWindow} className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4 sm:items-end">
      <input type="hidden" name="back" value={BACK} />
      {w && <input type="hidden" name="id" value={w.id} />}
      <label><span className="label">{t("a.nameEn")}</span><input name="name" required defaultValue={w?.name} dir="ltr" className="input" placeholder="January window" /></label>
      <label><span className="label">{t("a.nameAr")}</span><input name="nameAr" defaultValue={w?.nameAr ?? ""} dir="rtl" className="input" placeholder="ميركاتو يناير" /></label>
      <label><span className="label">{t("mk.f.fromGw")}</span><input name="fromGw" type="number" min={1} max={38} required defaultValue={w?.fromGw} className="input" /></label>
      <label><span className="label">{t("mk.f.toGw")}</span><input name="toGw" type="number" min={1} max={38} required defaultValue={w?.toGw} className="input" /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="fullSquad" defaultChecked={w?.fullSquad ?? true} />{t("mk.rule.fullSquad", { n: SQUAD_SIZE })}</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="cupTied" defaultChecked={w?.cupTied ?? true} />{t("mk.rule.cupTied")}</label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="limitSignings" defaultChecked={w ? w.maxSignings !== null : true} />
        {t("mk.f.maxSignings")}
        <input name="maxSignings" type="number" min={0} max={9} defaultValue={w?.maxSignings ?? 2} className="input w-16 py-1" />
      </label>
      <Submit className={w ? "btn btn-ghost" : "btn"}>{w ? t("a.save") : t("mk.admin.addWindow")}</Submit>
    </form>
  );
}
