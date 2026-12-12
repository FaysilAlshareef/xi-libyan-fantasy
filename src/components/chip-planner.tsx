import Link from "next/link";
import type { Member } from "@/db/schema";
import { chipPeriod, chipPlanner, PLANNER_CHIPS, type ChipState } from "@/lib/chips";
import type { TKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import type { World } from "@/lib/world";

type Row = { fplEntryId: number; gameweek: number; chip: string | null; points: number; noChipPoints: number | null };

/** Which chips each of the team's managers still has this half, and which his place already spent. */
export async function ChipPlanner({ w, members, rows, gw }: { w: World; members: Member[]; rows: Row[]; gw: number }) {
  const { t } = await getI18n();
  const [from, to] = chipPeriod(gw);
  const name = (id: number) => w.members.find((m) => m.fplEntryId === id)?.playerName || `#${id}`;
  const cell = (s: ChipState) =>
    s.state === "free" ? <span className="rounded-full bg-green/20 px-2 py-0.5 text-xs font-bold text-green">✓ {t("cp.free")}</span>
      : s.state === "used" ? <span className="text-xs text-muted line-through decoration-muted/60">{t("c.gw", { n: s.gw! })}</span>
      : <span className="rounded-full bg-amber/15 px-2 py-0.5 text-[11px] text-amber" title={t("cp.blockedHelp", { name: name(s.by!), n: s.gw! })}>{t("cp.blocked", { name: name(s.by!) })}</span>;
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-2xl font-bold uppercase tracking-wide">{t("cp.title")}</h2>
        <span className="text-xs text-muted">{t("cp.period", { from, to })}</span>
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs uppercase tracking-wider text-muted">
              <th className="px-3 py-2 text-start">{t("team.managers")}</th>
              {PLANNER_CHIPS.map((c) => <th key={c} className="px-2 py-2 text-center" title={t(`chip.${c}` as TKey)}>{t(`chipShort.${c}` as TKey)}</th>)}
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.id} className="border-t border-line/15">
                <td className="px-3 py-2"><Link href={`/players/${m.fplEntryId}`} dir="auto" className="font-semibold hover:text-neon">{m.playerName || `#${m.fplEntryId}`}</Link></td>
                {chipPlanner(w, rows, m.id, gw).map((s) => <td key={s.chip} className="px-2 py-2 text-center">{cell(s)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-muted">{t("cp.note")}</p>
    </section>
  );
}
