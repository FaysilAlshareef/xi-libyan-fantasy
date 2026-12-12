import Link from "next/link";
import { Crest, Empty, Heading } from "@/components/ui";
import { TransferList } from "@/components/transfers";
import { fmtDate, nm } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { shortTeams, SQUAD_SIZE } from "@/lib/mercato";
import { getPublicWorld, nextDeadline } from "@/lib/view";

export async function generateMetadata() {
  return { title: (await getI18n()).t("mk.title") };
}

export default async function MercatoPage() {
  const { t, locale } = await getI18n();
  const w = await getPublicWorld();
  const open = w.season.isCurrent ? w.windows.find((x) => x.isOpen) : undefined;
  const next = w.season.isCurrent ? await nextDeadline() : null;
  const short = next && open ? shortTeams(w.members, w.teams, next.gw) : [];
  const groups = [
    ...w.windows.map((win) => ({ key: String(win.id), title: nm(locale, win), range: t("mk.gwRange", { from: win.fromGw, to: win.toGw }), list: w.transfers.filter((x) => x.windowId === win.id) })),
    { key: "other", title: t("mk.otherMoves"), range: "", list: w.transfers.filter((x) => !x.windowId || !w.windows.some((win) => win.id === x.windowId)) },
  ].filter((g) => g.list.length > 0);

  return (
    <div className="flex flex-col gap-8">
      <Heading title={t("mk.title")} tags={[open ? t("mk.openTag", { name: nm(locale, open) }) : t("mk.closed"), t("mk.moves", { n: w.transfers.length })]} gold={!!open} />

      {open && (
        <section className="panel flex flex-col gap-3 p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-full bg-green/20 px-3 py-0.5 text-sm font-bold text-green">{t("mk.open")}</span>
            <span className="font-display text-2xl font-bold">{nm(locale, open)}</span>
            <span className="text-muted">{t("mk.gwRange", { from: open.fromGw, to: open.toGw })}</span>
          </div>
          <ul className="flex flex-wrap gap-2 text-sm">
            {open.fullSquad && <li className="tag text-sm">{t("mk.rule.fullSquad", { n: SQUAD_SIZE })}</li>}
            {open.maxSignings !== null && <li className="tag text-sm">{t("mk.rule.max", { n: open.maxSignings })}</li>}
            {open.cupTied && <li className="tag text-sm">{t("mk.rule.cupTied")}</li>}
            <li className="tag text-sm">{t("mk.rule.gw1")}</li>
            <li className="tag text-sm">{t("mk.rule.chips")}</li>
          </ul>
          <ul className="list-disc space-y-1 ps-5 text-sm text-muted">
            <li>{t("mk.gw1Note")}</li>
            <li>{t("mk.chipsNote")}</li>
          </ul>
          {next && <p className="text-sm text-muted">{t("mk.nextDeadline", { n: next.gw, at: fmtDate(locale, next.at, { dateStyle: "medium", timeStyle: "short" }) })}</p>}
          <p className="text-xs text-muted">{t("mk.historyNote")}</p>
        </section>
      )}

      {short.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-2xl font-bold uppercase tracking-wide">{t("mk.short.publicTitle")}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {short.map((s) => {
              const team = w.teamById.get(s.teamId)!;
              return (
                <Link key={s.teamId} href={`/teams/${team.id}`} className="card flex items-center gap-3 border-amber/40 p-3 hover:border-amber">
                  <Crest team={team} size={32} />
                  <div>
                    <div className="font-display text-xl font-bold">{team.short}</div>
                    <div className="text-xs text-amber">{t("mk.short.count", { n: s.count, of: SQUAD_SIZE })}</div>
                  </div>
                </Link>
              );
            })}
          </div>
          <p className="text-xs text-muted">{t("mk.short.publicHelp", { n: next?.gw ?? "" })}</p>
        </section>
      )}

      {groups.length === 0 ? <Empty>{t("mk.none")}</Empty> : groups.map((g) => (
        <section key={g.key} className="flex flex-col gap-3">
          <h2 className="font-display text-2xl font-bold uppercase tracking-wide">
            {g.title} {g.range && <span className="text-base font-normal normal-case text-muted">· {g.range}</span>}
          </h2>
          <TransferList w={w} transfers={g.list} />
        </section>
      ))}
    </div>
  );
}
