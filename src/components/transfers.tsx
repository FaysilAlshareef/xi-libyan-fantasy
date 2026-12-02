import Link from "next/link";
import type { Transfer } from "@/db/schema";
import { getI18n } from "@/lib/i18n-server";
import { transferKind } from "@/lib/mercato";
import type { World } from "@/lib/world";
import { Crest } from "./ui";

/** Transfers, newest first: who moved, from where to where, from which gameweek. */
export async function TransferList({ w, transfers, teamId }: { w: World; transfers: Transfer[]; teamId?: number }) {
  const { t } = await getI18n();
  return (
    <ul className="card divide-y divide-line/20">
      {transfers.map((x) => {
        const kind = transferKind(x);
        const from = x.fromTeamId ? w.teamById.get(x.fromTeamId) : null;
        const to = x.toTeamId ? w.teamById.get(x.toTeamId) : null;
        // On a team page, mark whether it was a signing in or a departure.
        const dir = teamId === undefined ? null : x.toTeamId === teamId ? "in" : "out";
        return (
          <li key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
            <span className="w-14 shrink-0 text-muted">{t("c.gw", { n: x.gameweek })}</span>
            {dir ? (
              <span className={`w-10 shrink-0 rounded px-1.5 text-center text-xs font-bold ${dir === "in" ? "bg-green/20 text-green" : "bg-danger/20 text-danger"}`}>{t(`mk.${dir}`)}</span>
            ) : (
              <span className="shrink-0 rounded bg-white/10 px-1.5 text-xs">{t(`mk.kind.${kind}`)}</span>
            )}
            <div className="min-w-0 flex-1">
              <Link href={`/players/${x.fplEntryId}`} dir="auto" className="block truncate font-semibold hover:text-neon">{x.playerName || `#${x.fplEntryId}`}</Link>
              {x.entryName && <bdi className="block truncate text-[11px] text-muted">{x.entryName}</bdi>}
            </div>
            <span className="flex items-center gap-1.5">
              {from ? <Link href={`/teams/${from.id}`} className="flex items-center gap-1 hover:text-neon"><Crest team={from} size={20} />{from.short}</Link>
                : <span className="text-muted">{t("mk.outside")}</span>}
              <span aria-hidden className="inline-block text-muted rtl:-scale-x-100">→</span>
              {to ? <Link href={`/teams/${to.id}`} className="flex items-center gap-1 hover:text-neon"><Crest team={to} size={20} />{to.short}</Link>
                : <span className="text-muted">{t("mk.outside")}</span>}
            </span>
            {x.cupTied && <span className="rounded bg-amber/20 px-1.5 text-[10px] text-amber" title={t("mk.cupTiedHelp")}>{t("mk.cupTied")}</span>}
          </li>
        );
      })}
    </ul>
  );
}
