import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Season } from "@/db/schema";

export const SEASON_COOKIE = "season";

/** The season currently being played (falls back to the newest one). */
export async function currentSeason(): Promise<Season> {
  const [cur] = await db.select().from(schema.seasons).where(eq(schema.seasons.isCurrent, true)).limit(1);
  if (cur) return cur;
  const [latest] = await db.select().from(schema.seasons).orderBy(desc(schema.seasons.id)).limit(1);
  if (latest) return latest;
  // First run: create the season FPL is playing now.
  const y = new Date().getUTCFullYear(), m = new Date().getUTCMonth();
  const start = m >= 6 ? y : y - 1;
  const [created] = await db.insert(schema.seasons).values({ name: `${start}/${String(start + 1).slice(2)}`, isCurrent: true }).returning();
  return created;
}

export async function allSeasons(): Promise<Season[]> {
  return db.select().from(schema.seasons).orderBy(desc(schema.seasons.id));
}

/**
 * Start a new season. Optionally copies the competition structure (stages, groups, zones,
 * group placements, knockout legs and ties with their qualifier rules) and the current managers.
 * Group-stage rounds/fixtures are not copied — each season gets its own schedule.
 */
export async function createSeason(
  name: string,
  opts: { copyStructure: boolean; copyPlacements: boolean; copyManagers: boolean; makeCurrent: boolean },
): Promise<Season> {
  const from = await currentSeason();
  const [season] = await db.insert(schema.seasons).values({ name, isCurrent: false }).returning();

  if (opts.copyStructure) {
    const comps = await db.select().from(schema.competitions).where(eq(schema.competitions.seasonId, from.id));
    const stageMap = new Map<number, number>(), groupMap = new Map<number, number>(), tieMap = new Map<number, number>();
    const newTies: { id: number; sourceA: string | null; sourceB: string | null }[] = [];
    for (const c of comps) {
      const [nc] = await db.insert(schema.competitions).values({
        seasonId: season.id, name: c.name, nameAr: c.nameAr, slug: c.slug, kind: c.kind, winPoints: c.winPoints, drawPoints: c.drawPoints, sort: c.sort,
      }).returning();
      for (const s of await db.select().from(schema.stages).where(eq(schema.stages.competitionId, c.id))) {
        const [ns] = await db.insert(schema.stages).values({
          competitionId: nc.id, name: s.name, nameAr: s.nameAr, type: s.type, sort: s.sort, countChips: s.countChips, zonesJson: s.zonesJson,
        }).returning();
        stageMap.set(s.id, ns.id);
        for (const g of await db.select().from(schema.stageGroups).where(eq(schema.stageGroups.stageId, s.id))) {
          const [ng] = await db.insert(schema.stageGroups).values({ stageId: ns.id, name: g.name, nameAr: g.nameAr, sort: g.sort }).returning();
          groupMap.set(g.id, ng.id);
          if (opts.copyPlacements) {
            const gts = await db.select().from(schema.groupTeams).where(eq(schema.groupTeams.groupId, g.id));
            if (gts.length) await db.insert(schema.groupTeams).values(gts.map((x) => ({ groupId: ng.id, teamId: x.teamId })));
          }
        }
        if (s.type === "knockout") {
          const legs = await db.select().from(schema.rounds).where(eq(schema.rounds.stageId, s.id));
          const newLegs = legs.length
            ? await db.insert(schema.rounds).values(legs.map((r) => ({ stageId: ns.id, number: r.number, gameweek: r.gameweek, label: r.label, labelAr: r.labelAr, leg: r.leg }))).returning()
            : [];
          for (const tie of await db.select().from(schema.ties).where(eq(schema.ties.stageId, s.id))) {
            const [nt] = await db.insert(schema.ties).values({ stageId: ns.id, label: tie.label, labelAr: tie.labelAr, sort: tie.sort, sourceA: tie.sourceA, sourceB: tie.sourceB }).returning();
            tieMap.set(tie.id, nt.id);
            newTies.push(nt);
            if (newLegs.length) await db.insert(schema.fixtures).values(newLegs.map((r) => ({ roundId: r.id, tieId: nt.id, sort: tie.sort })));
          }
        }
      }
    }
    // Point qualifier rules at the new season's groups / ties / stages.
    const remap = (src: string | null) => {
      if (!src) return src;
      const [kind, a, b] = src.split(":");
      if (kind === "group") return groupMap.has(Number(a)) ? `group:${groupMap.get(Number(a))}:${b}` : null;
      if (kind === "tie") return tieMap.has(Number(a)) ? `tie:${tieMap.get(Number(a))}:${b}` : null;
      if (kind === "champion") return stageMap.has(Number(a)) ? `champion:${stageMap.get(Number(a))}` : null;
      return src;
    };
    for (const nt of newTies) {
      await db.update(schema.ties).set({ sourceA: remap(nt.sourceA), sourceB: remap(nt.sourceB) }).where(eq(schema.ties.id, nt.id));
    }
  }

  if (opts.copyManagers) {
    const ms = (await db.select().from(schema.members).where(eq(schema.members.seasonId, from.id))).filter((m) => m.toGw === null);
    if (ms.length) {
      await db.insert(schema.members).values(ms.map((m) => ({
        seasonId: season.id, teamId: m.teamId, fplEntryId: m.fplEntryId, playerName: m.playerName, entryName: m.entryName,
        isCaptain: m.isCaptain, sort: m.sort, fromGw: 1,
      })));
    }
  }

  if (opts.makeCurrent) {
    await db.update(schema.seasons).set({ isCurrent: false });
    await db.update(schema.seasons).set({ isCurrent: true }).where(eq(schema.seasons.id, season.id));
  }
  return season;
}
