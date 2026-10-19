import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Competition, Stage, StageGroup } from "@/db/schema";
import { getEntry, mapLimit } from "./fpl";
import { lbl, nm, type Locale, type T } from "./i18n";
import { parseTable } from "./csv";
import { currentSeason } from "./season";
import { loadWorld, type World } from "./world";

export type ReportLine = { level: "ok" | "warn" | "error"; text: string };
export type ImportReport = { applied: boolean; lines: ReportLine[]; summary: string; newEntries?: number[] };

export const TEAM_COLUMNS = ["code", "name_en", "name_ar", "logo_url", "competition", "group", "captain_fpl", "manager2_fpl", "manager3_fpl"];
export const FIXTURE_COLUMNS = ["competition", "stage", "round", "gameweek", "group", "home", "away"];
/** Only read for knockout rows, and only needed when the file creates the competition or stage. */
export const FIXTURE_OPTIONAL_COLUMNS = ["kind", "competition_ar", "stage_ar"];
const KINDS = { league: "league", cup: "cup", super_cup: "super_cup", "super cup": "super_cup", supercup: "super_cup" } as const;

const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

/** "2775488", "https://fantasy.premierleague.com/en/entry/2775488/history" -> 2775488 */
export function parseFplId(v: string): number | null {
  if (!v.trim()) return null;
  const id = Number(v.match(/entry\/(\d+)/)?.[1] ?? v.trim());
  return Number.isInteger(id) && id > 0 ? id : NaN;
}

function findCompetition(w: World, v: string): Competition | undefined {
  const k = norm(v);
  return w.competitions.find((c) => norm(c.slug) === k || norm(c.name) === k || norm(c.nameAr) === k);
}

function findGroupStage(w: World, comp: Competition, stageName: string): Stage | undefined {
  const stages = w.stages.filter((s) => s.competitionId === comp.id && s.type === "groups");
  if (!stageName) return stages[0];
  const k = norm(stageName);
  return stages.find((s) => norm(s.name) === k || norm(s.nameAr) === k);
}

/** Matches "Group A", "A", "المجموعة أ", "أ". */
function findGroup(w: World, stage: Stage, v: string): StageGroup | undefined {
  const k = norm(v);
  const groups = w.groups.filter((g) => g.stageId === stage.id);
  return groups.find((g) => norm(g.name) === k || norm(g.nameAr) === k)
    ?? groups.find((g) => norm(g.name).endsWith(` ${k}`) || norm(g.nameAr).endsWith(` ${k}`));
}

function missingColumns(headers: string[], required: string[]) {
  return required.filter((c) => !headers.includes(c));
}

/* ------------------------------------------------------------------ */
/* Teams + managers + group placement                                  */
/* ------------------------------------------------------------------ */

type TeamPlan = {
  line: number;
  code: string;
  name: string;
  nameAr: string | null;
  logoUrl: string | null;
  existingId: number | null;
  group: StageGroup | null;
  stage: Stage | null;
  managers: number[]; // first = captain
};

export async function importTeams(text: string, apply: boolean, t: T, locale: Locale): Promise<ImportReport> {
  const w = await loadWorld();
  const table = parseTable(text);
  const lines: ReportLine[] = [];
  const missing = missingColumns(table.headers, ["code"]);
  if (missing.length || !table.rows.length) {
    return { applied: false, lines: [{ level: "error", text: t("imp.missingCols", { cols: missing.join(", ") || "code" }) }], summary: "" };
  }

  const byCode = new Map(w.teams.map((x) => [x.short.toUpperCase(), x]));
  const managerTeam = new Map(w.members.filter((m) => m.toGw === null).map((m) => [m.fplEntryId, m.teamId]));
  const seenCodes = new Set<string>();
  const seenManagers = new Map<number, string>();
  const plans: TeamPlan[] = [];
  let errors = 0;

  for (const { line, cells } of table.rows) {
    const err = (k: Parameters<T>[0], vars: Record<string, string | number> = {}) => {
      lines.push({ level: "error", text: t("imp.row", { line }) + " " + t(k, vars) });
      errors++;
    };
    const code = cells.code?.toUpperCase();
    if (!/^[A-Z0-9]{2,4}$/.test(code ?? "")) { err("imp.badCode", { v: cells.code ?? "" }); continue; }
    if (seenCodes.has(code)) { err("imp.dupCode", { code }); continue; }
    seenCodes.add(code);
    const existing = byCode.get(code);
    const name = cells.name_en || existing?.name || "";
    if (!name) { err("imp.nameNeeded", { code }); continue; }

    let stage: Stage | null = null, group: StageGroup | null = null;
    if (cells.competition || cells.group) {
      const comp = findCompetition(w, cells.competition ?? "");
      if (!comp) { err("imp.unknownComp", { v: cells.competition ?? "" }); continue; }
      stage = findGroupStage(w, comp, "") ?? null;
      if (!stage) { err("imp.noGroupStage", { comp: nm(locale, comp) }); continue; }
      group = findGroup(w, stage, cells.group ?? "") ?? null;
      if (!group) { err("imp.unknownGroup", { v: cells.group ?? "", comp: nm(locale, comp) }); continue; }
    }

    const managers: number[] = [];
    let bad = false;
    for (const col of ["captain_fpl", "manager2_fpl", "manager3_fpl"]) {
      const id = parseFplId(cells[col] ?? "");
      if (id === null) continue;
      if (Number.isNaN(id)) { err("imp.badFpl", { v: cells[col] }); bad = true; continue; }
      if (seenManagers.has(id)) { err("imp.dupManager", { id, code: seenManagers.get(id)! }); bad = true; continue; }
      seenManagers.set(id, code);
      const other = managerTeam.get(id);
      if (other && other !== existing?.id) {
        lines.push({ level: "warn", text: t("imp.row", { line }) + " " + t("imp.managerElsewhere", { id, team: w.teamById.get(other)?.short ?? "?" }) });
      }
      managers.push(id);
    }
    if (bad) continue;

    plans.push({
      line, code, name, nameAr: cells.name_ar || existing?.nameAr || null, logoUrl: cells.logo_url || existing?.logoUrl || null,
      existingId: existing?.id ?? null, stage, group, managers,
    });
    const where = group && stage ? ` → ${nm(locale, w.compById.get(stage.competitionId))} · ${nm(locale, group)}` : "";
    const newManagers = managers.filter((id) => !w.members.some((m) => m.teamId === existing?.id && m.fplEntryId === id && m.toGw === null)).length;
    lines.push({
      level: "ok",
      text: t("imp.row", { line }) + " " + t(existing ? "imp.teamUpdate" : "imp.teamNew", { code, name: locale === "ar" && cells.name_ar ? cells.name_ar : name })
        + where + (managers.length ? ` · ${t("imp.managersPlan", { n: managers.length, added: newManagers })}` : ""),
    });
    if (managers.length && managers.length !== 3) {
      lines.push({ level: "warn", text: t("imp.row", { line }) + " " + t("imp.notThree", { code, n: managers.length }) });
    }
  }

  const summary = t("imp.teamsSummary", { teams: plans.length, created: plans.filter((p) => !p.existingId).length, errors });
  if (!apply || errors) return { applied: false, lines, summary };

  // ---- apply ----
  const newEntries: number[] = [];
  for (const p of plans) {
    let teamId = p.existingId;
    if (teamId) {
      await db.update(schema.teams).set({ name: p.name, nameAr: p.nameAr, logoUrl: p.logoUrl }).where(eq(schema.teams.id, teamId));
    } else {
      const [row] = await db.insert(schema.teams).values({ name: p.name, nameAr: p.nameAr, short: p.code, logoUrl: p.logoUrl }).returning();
      teamId = row.id;
    }
    if (p.managers.length) {
      const current = await db.select().from(schema.members).where(and(eq(schema.members.teamId, teamId), eq(schema.members.seasonId, w.season.id)));
      for (const [i, id] of p.managers.entries()) {
        const m = current.find((x) => x.fplEntryId === id && x.toGw === null);
        if (m) {
          await db.update(schema.members).set({ isCaptain: i === 0, sort: i }).where(eq(schema.members.id, m.id));
        } else {
          await db.insert(schema.members).values({ seasonId: w.season.id, teamId, fplEntryId: id, isCaptain: i === 0, sort: i });
          newEntries.push(id);
        }
      }
      // Anyone else stays (removing managers is an explicit admin action), but loses the captaincy.
      for (const m of current.filter((x) => !p.managers.includes(x.fplEntryId))) {
        if (m.isCaptain) await db.update(schema.members).set({ isCaptain: false }).where(eq(schema.members.id, m.id));
      }
    }
    if (p.stage && p.group) {
      const stageGroupIds = w.groups.filter((g) => g.stageId === p.stage!.id).map((g) => g.id);
      await db.delete(schema.groupTeams).where(and(eq(schema.groupTeams.teamId, teamId), inArray(schema.groupTeams.groupId, stageGroupIds)));
      await db.insert(schema.groupTeams).values({ groupId: p.group.id, teamId });
    }
  }

  // Names for new managers straight from FPL.
  let named = 0;
  await mapLimit(newEntries, 6, async (id) => {
    try {
      const e = await getEntry(id);
      await db.update(schema.members)
        .set({ playerName: `${e.player_first_name} ${e.player_last_name}`.trim(), entryName: e.name })
        .where(eq(schema.members.fplEntryId, id));
      named++;
    } catch {
      lines.push({ level: "warn", text: t("imp.fplLookupFailed", { id }) });
    }
  });
  lines.push({ level: "ok", text: t("imp.namesFetched", { n: named, total: newEntries.length }) });
  return { applied: true, lines, summary: summary + " · " + t("imp.newManagers", { n: newEntries.length }), newEntries };
}

/* ------------------------------------------------------------------ */
/* Group-stage fixtures by round                                       */
/* ------------------------------------------------------------------ */

type FixturePlan = { line: number; stage: Stage; group: StageGroup; round: number; gameweek: number; home: number; away: number };

export async function importFixtures(text: string, apply: boolean, replace: boolean, t: T, locale: Locale): Promise<ImportReport> {
  const w = await loadWorld();
  const table = parseTable(text);
  const lines: ReportLine[] = [];
  const missing = missingColumns(table.headers, ["competition", "round", "gameweek", "group", "home", "away"]);
  if (missing.length || !table.rows.length) {
    return { applied: false, lines: [{ level: "error", text: t("imp.missingCols", { cols: missing.join(", ") || "competition, round, gameweek, group, home, away" }) }], summary: "" };
  }
  const byCode = new Map(w.teams.map((x) => [x.short.toUpperCase(), x]));
  const plans: FixturePlan[] = [];
  const pairKey = (s: number, r: number, a: number, b: number) => `${s}:${r}:${Math.min(a, b)}-${Math.max(a, b)}`;
  const seenPairs = new Set<string>();
  const busy = new Map<string, number>(); // stage:round:team -> line
  const roundGw = new Map<string, number>();
  const koPlans: KoPlan[] = [];
  const koBusy = new Map<string, number>(); // comp|stage|leg|team -> line
  let errors = 0, skipped = 0;

  for (const { line, cells } of table.rows) {
    const err = (k: Parameters<T>[0], vars: Record<string, string | number> = {}) => {
      lines.push({ level: "error", text: t("imp.row", { line }) + " " + t(k, vars) });
      errors++;
    };
    // An empty group means a knockout match (cup rounds, super cup, play-offs).
    if (!(cells.group ?? "").trim()) {
      const kp = planKnockoutRow(w, line, cells, koPlans, koBusy, err, lines, t, locale);
      if (kp === "skip") skipped++;
      else if (kp) koPlans.push(kp);
      continue;
    }
    const comp = findCompetition(w, cells.competition);
    if (!comp) { err("imp.unknownComp", { v: cells.competition }); continue; }
    const stage = findGroupStage(w, comp, cells.stage ?? "");
    if (!stage) { err("imp.noGroupStage", { comp: nm(locale, comp) }); continue; }
    const group = findGroup(w, stage, cells.group);
    if (!group) { err("imp.unknownGroup", { v: cells.group, comp: nm(locale, comp) }); continue; }
    const round = Number(cells.round), gameweek = Number(cells.gameweek);
    if (!Number.isInteger(round) || round < 1) { err("imp.badRound", { v: cells.round }); continue; }
    if (!Number.isInteger(gameweek) || gameweek < 1 || gameweek > 38) { err("imp.badGw", { v: cells.gameweek }); continue; }
    const rk = `${stage.id}:${round}`;
    if (roundGw.has(rk) && roundGw.get(rk) !== gameweek) { err("imp.roundGwConflict", { round, a: roundGw.get(rk)!, b: gameweek }); continue; }
    roundGw.set(rk, gameweek);
    const home = byCode.get(cells.home.toUpperCase()), away = byCode.get(cells.away.toUpperCase());
    if (!home) { err("imp.unknownTeam", { code: cells.home }); continue; }
    if (!away) { err("imp.unknownTeam", { code: cells.away }); continue; }
    if (home.id === away.id) { err("imp.sameTeam", { code: home.short }); continue; }
    const key = pairKey(stage.id, round, home.id, away.id);
    if (seenPairs.has(key)) { err("imp.dupMatch", { home: home.short, away: away.short, round }); continue; }
    seenPairs.add(key);
    for (const team of [home, away]) {
      const bk = `${rk}:${team.id}`;
      if (busy.has(bk)) { err("imp.twiceInRound", { code: team.short, round, other: busy.get(bk)! }); }
      busy.set(bk, line);
    }
    const inGroup = (id: number) => w.groupTeams.some((gt) => gt.groupId === group.id && gt.teamId === id);
    for (const team of [home, away]) {
      if (!inGroup(team.id)) lines.push({ level: "warn", text: t("imp.row", { line }) + " " + t("imp.notInGroup", { code: team.short, group: nm(locale, group) }) });
    }
    const existingRound = w.rounds.find((r) => r.stageId === stage.id && r.number === round);
    if (existingRound && existingRound.gameweek !== gameweek) {
      lines.push({ level: "warn", text: t("imp.row", { line }) + " " + t("imp.gwChange", { round, a: existingRound.gameweek, b: gameweek }) });
    }
    const exists = !replace && existingRound && w.fixtures.some((f) => f.roundId === existingRound.id &&
      ((f.homeTeamId === home.id && f.awayTeamId === away.id) || (f.homeTeamId === away.id && f.awayTeamId === home.id)));
    if (exists) { skipped++; lines.push({ level: "warn", text: t("imp.row", { line }) + " " + t("imp.exists", { home: home.short, away: away.short, round }) }); continue; }
    plans.push({ line, stage, group, round, gameweek, home: home.id, away: away.id });
  }

  const rounds = new Set(plans.map((p) => `${p.stage.id}:${p.round}`)).size
    + new Set(koPlans.map((p) => `${p.compKey}|${p.stageKey}|${p.leg}`)).size;
  const summary = t("imp.fixturesSummary", { m: plans.length + koPlans.length, r: rounds, skipped, errors });
  if (!apply || errors) return { applied: false, lines, summary };
  await applyKnockout(w, koPlans);

  // ---- apply ----
  const roundIds = new Map<string, number>();
  for (const r of w.rounds) roundIds.set(`${r.stageId}:${r.number}`, r.id);
  const cleared = new Set<string>();
  const sortInRound = new Map<string, number>();
  for (const p of plans) {
    const rk = `${p.stage.id}:${p.round}`;
    let roundId = roundIds.get(rk);
    const n = String(p.round).padStart(2, "0");
    if (!roundId) {
      const [row] = await db.insert(schema.rounds)
        .values({ stageId: p.stage.id, number: p.round, gameweek: p.gameweek, label: `Round ${n}`, labelAr: `المرحلة ${n}` })
        .returning();
      roundId = row.id;
      roundIds.set(rk, roundId);
    } else {
      await db.update(schema.rounds).set({ gameweek: p.gameweek }).where(eq(schema.rounds.id, roundId));
    }
    const ck = `${roundId}:${p.group.id}`;
    if (replace && !cleared.has(ck)) {
      await db.delete(schema.fixtures).where(and(eq(schema.fixtures.roundId, roundId), eq(schema.fixtures.groupId, p.group.id)));
      cleared.add(ck);
    }
    const sort = sortInRound.get(ck) ?? 0;
    sortInRound.set(ck, sort + 1);
    await db.insert(schema.fixtures).values({ roundId, groupId: p.group.id, homeTeamId: p.home, awayTeamId: p.away, sort });
  }
  return { applied: true, lines, summary };
}

/* ------------------------------------------------------------------ */
/* Knockout matches (empty group): competition → stage → leg → tie     */
/* ------------------------------------------------------------------ */

type KoPlan = {
  line: number;
  compKey: string;
  comp: Competition | null;
  newComp: { name: string; nameAr: string | null; kind: Competition["kind"] } | null;
  stageKey: string;
  stage: Stage | null;
  stageName: string;
  stageAr: string | null;
  leg: 1 | 2;
  gameweek: number;
  home: number;
  away: number;
};

function planKnockoutRow(
  w: World, line: number, cells: Record<string, string>, planned: KoPlan[], busy: Map<string, number>,
  err: (k: Parameters<T>[0], vars?: Record<string, string | number>) => void, lines: ReportLine[], t: T, locale: Locale,
): KoPlan | "skip" | null {
  const compName = (cells.competition ?? "").trim();
  const compKey = norm(compName);
  const comp = findCompetition(w, compName) ?? null;
  let newComp: KoPlan["newComp"] = null;
  if (!comp) {
    const earlier = planned.find((p) => p.compKey === compKey && p.newComp);
    const kind = KINDS[norm(cells.kind) as keyof typeof KINDS];
    if (earlier) newComp = earlier.newComp;
    else if (kind) {
      newComp = { name: compName, nameAr: (cells.competition_ar ?? "").trim() || null, kind };
      lines.push({ level: "ok", text: t("imp.row", { line }) + " " + t("imp.compNew", { name: newComp.nameAr ?? compName, kind: t(`kind.${kind}`) }) });
    } else { err("imp.unknownCompKo", { v: compName }); return null; }
  }
  const stageName = (cells.stage ?? "").trim();
  if (!stageName) { err("imp.stageNeeded"); return null; }
  const stageKey = norm(stageName);
  const stage = comp
    ? w.stages.find((s) => s.competitionId === comp!.id && (norm(s.name) === stageKey || norm(s.nameAr) === stageKey)) ?? null
    : null;
  if (stage && stage.type !== "knockout") { err("imp.notKnockout", { stage: nm(locale, stage) }); return null; }
  const stageAr = (cells.stage_ar ?? "").trim() || null;
  if (!stage && !planned.some((p) => p.compKey === compKey && p.stageKey === stageKey)) {
    lines.push({ level: "ok", text: t("imp.row", { line }) + " " + t("imp.stageNew", { stage: stageAr ?? stageName, comp: comp ? nm(locale, comp) : (newComp?.nameAr ?? compName) }) });
  }
  const leg = Number(cells.round || "1");
  if (leg !== 1 && leg !== 2) { err("imp.badLeg", { v: cells.round }); return null; }
  const gameweek = Number(cells.gameweek);
  if (!Number.isInteger(gameweek) || gameweek < 1 || gameweek > 38) { err("imp.badGw", { v: cells.gameweek }); return null; }
  const byCode = (c: string) => w.teams.find((x) => x.short.toUpperCase() === (c ?? "").trim().toUpperCase());
  const home = byCode(cells.home), away = byCode(cells.away);
  if (!home) { err("imp.unknownTeam", { code: cells.home }); return null; }
  if (!away) { err("imp.unknownTeam", { code: cells.away }); return null; }
  if (home.id === away.id) { err("imp.sameTeam", { code: home.short }); return null; }
  for (const team of [home, away]) {
    const bk = `${compKey}|${stageKey}|${leg}|${team.id}`;
    if (busy.has(bk)) { err("imp.twiceInRound", { code: team.short, round: stageName, other: busy.get(bk)! }); return null; }
    busy.set(bk, line);
  }
  if (stage) {
    const round = w.rounds.find((r) => r.stageId === stage.id && (r.leg ?? 1) === leg);
    if (round && round.gameweek !== gameweek) {
      lines.push({ level: "warn", text: t("imp.row", { line }) + " " + t("imp.gwChange", { round: lbl(locale, round), a: round.gameweek, b: gameweek }) });
    }
    const tie = w.ties.find((x) => x.stageId === stage.id && sameSides(x.teamAId, x.teamBId, home.id, away.id));
    if (round && tie && w.fixtures.some((f) => f.roundId === round.id && f.tieId === tie.id)) {
      lines.push({ level: "warn", text: t("imp.row", { line }) + " " + t("imp.exists", { home: home.short, away: away.short, round: lbl(locale, round) }) });
      return "skip";
    }
  }
  return { line, compKey, comp, newComp, stageKey, stage, stageName, stageAr, leg, gameweek, home: home.id, away: away.id };
}

const sameSides = (a: number | null, b: number | null, x: number, y: number) => (a === x && b === y) || (a === y && b === x);

const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `c-${Date.now()}`;

async function applyKnockout(w: World, plans: KoPlan[]) {
  if (!plans.length) return;
  const seasonId = (await currentSeason()).id;
  const compIds = new Map<string, number>();
  const stageIds = new Map<string, number>();
  const roundIds = new Map<string, number>();
  let compSort = Math.max(0, ...w.competitions.map((c) => c.sort));

  for (const p of plans) {
    let compId = p.comp?.id ?? compIds.get(p.compKey);
    if (!compId) {
      const [row] = await db.insert(schema.competitions)
        .values({ seasonId, name: p.newComp!.name, nameAr: p.newComp!.nameAr, kind: p.newComp!.kind, slug: slugify(p.newComp!.name), sort: ++compSort })
        .returning();
      compId = row.id;
      compIds.set(p.compKey, compId);
    }
    const sk = `${compId}|${p.stageKey}`;
    let stageId = p.stage?.id ?? stageIds.get(sk);
    if (!stageId) {
      const existing = await db.select().from(schema.stages).where(eq(schema.stages.competitionId, compId));
      // Chips don't count in knockouts by default (same as a stage added in the admin).
      const [row] = await db.insert(schema.stages)
        .values({ competitionId: compId, name: p.stageName, nameAr: p.stageAr, type: "knockout", countChips: false, sort: existing.length })
        .returning();
      stageId = row.id;
      stageIds.set(sk, stageId);
    }
    const rk = `${stageId}:${p.leg}`;
    let roundId = roundIds.get(rk);
    if (!roundId) {
      const [existing] = await db.select().from(schema.rounds).where(and(eq(schema.rounds.stageId, stageId), eq(schema.rounds.leg, p.leg)));
      if (existing) {
        roundId = existing.id;
        await db.update(schema.rounds).set({ gameweek: p.gameweek }).where(eq(schema.rounds.id, roundId));
      } else {
        const [stage] = await db.select().from(schema.stages).where(eq(schema.stages.id, stageId));
        const [row] = await db.insert(schema.rounds).values({
          stageId, number: p.leg, gameweek: p.gameweek, leg: p.leg,
          label: p.leg === 2 ? `${stage.name} – Leg 2` : stage.name,
          labelAr: p.leg === 2 ? `${stage.nameAr ?? stage.name} – الإياب` : (stage.nameAr ?? stage.name),
        }).returning();
        roundId = row.id;
      }
      roundIds.set(rk, roundId);
    }
    const ties = await db.select().from(schema.ties).where(eq(schema.ties.stageId, stageId));
    let tie = ties.find((x) => sameSides(x.teamAId, x.teamBId, p.home, p.away));
    if (!tie) {
      const n = ties.length + 1;
      [tie] = await db.insert(schema.ties)
        .values({ stageId, label: `Match ${n}`, labelAr: `المواجهة ${n}`, sort: ties.length, teamAId: p.home, teamBId: p.away })
        .returning();
    }
    const [dupe] = await db.select().from(schema.fixtures).where(and(eq(schema.fixtures.roundId, roundId), eq(schema.fixtures.tieId, tie.id)));
    if (!dupe) {
      await db.insert(schema.fixtures).values({ roundId, tieId: tie.id, homeTeamId: p.home, awayTeamId: p.away, sort: tie.sort });
    }
  }
}
