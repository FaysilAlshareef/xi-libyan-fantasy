import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Member, Transfer, TransferWindow } from "@/db/schema";
import { getBootstrap, getEntry } from "./fpl";
import type { T } from "./i18n";
import { syncFinal } from "./sync";

/** Managers per team. */
export const SQUAD_SIZE = 3;
/** A signing from outside must have an FPL team that started in the season's first gameweek. */
export const FIRST_GW = 1;

export const activeAt = (m: Pick<Member, "fromGw" | "toGw">, gw: number) => m.fromGw <= gw && (m.toGw === null || gw < m.toGw);

export type TransferKind = "sign" | "move" | "release";
export const transferKind = (x: Pick<Transfer, "fromTeamId" | "toTeamId">): TransferKind =>
  !x.fromTeamId ? "sign" : !x.toTeamId ? "release" : "move";

/**
 * The first gameweek whose deadline hasn't passed. Transfers can only start there or later,
 * so a match that has kicked off (or finished) never changes.
 */
export async function nextOpenGameweek(): Promise<number | null> {
  const boot = await getBootstrap(60_000);
  return boot.events.find((e) => e.is_next)?.id ?? null;
}

/** Teams playing this season whose squad at `gw` is below the fixed size. */
export function shortTeams(members: Member[], teams: { id: number; removed: boolean }[], gw: number) {
  const playing = new Set(members.map((m) => m.teamId));
  return teams
    .filter((t) => playing.has(t.id) && !t.removed)
    .map((t) => ({ teamId: t.id, count: members.filter((m) => m.teamId === t.id && activeAt(m, gw)).length }))
    .filter((x) => x.count < SQUAD_SIZE);
}

export type TransferInput =
  | { kind: "move"; memberId: number; toTeamId: number }
  | { kind: "sign"; fplEntryId: number; toTeamId: number }
  | { kind: "release"; memberId: number };

type Ctx = { t: T; seasonId: number; adminName: string; gameweek: number; note: string | null };

async function loadWindow(seasonId: number): Promise<TransferWindow | undefined> {
  const rows = await db.select().from(schema.transferWindows)
    .where(and(eq(schema.transferWindows.seasonId, seasonId), eq(schema.transferWindows.isOpen, true)))
    .orderBy(desc(schema.transferWindows.id));
  return rows[0];
}

/**
 * Check a set of transfers that take effect together (one, or the two halves of a swap) and
 * write them: the old membership ends before `gameweek`, a new one starts there, and each
 * move is kept in the transfers history. Returns a summary for the activity log.
 */
export async function makeTransfers(ops: TransferInput[], c: Ctx): Promise<string[]> {
  const { t, seasonId, gameweek: gw } = c;
  const win = await loadWindow(seasonId);
  if (!win) throw new Error(t("mk.err.noWindow"));
  if (gw < win.fromGw || gw > win.toGw) throw new Error(t("mk.err.outsideWindow", { from: win.fromGw, to: win.toGw }));
  const next = await nextOpenGameweek().catch(() => null);
  if (next === null) throw new Error(t("mk.err.noDeadline"));
  if (gw < next) throw new Error(t("mk.err.locked", { n: next }));

  const members = await db.select().from(schema.members).where(eq(schema.members.seasonId, seasonId));
  const teams = await db.select().from(schema.teams);
  const teamById = new Map(teams.map((x) => [x.id, x]));
  const windowTransfers = await db.select().from(schema.transfers).where(eq(schema.transfers.windowId, win.id));

  // Work on a copy so a swap is checked as a whole.
  const after = members.map((m) => ({ ...m }));
  type Plan = { out?: Member; inTeam?: number; entry: { id: number; playerName: string; entryName: string } };
  const plans: Plan[] = [];

  for (const op of ops) {
    if (op.kind === "sign") {
      let e: Awaited<ReturnType<typeof getEntry>>;
      try {
        e = await getEntry(op.fplEntryId);
      } catch (err) {
        if ((err as { status?: number }).status === 404) throw new Error(t("m.fplNotFound", { id: op.fplEntryId }));
        throw new Error(t("mk.err.fplDown"));
      }
      const playerName = `${e.player_first_name} ${e.player_last_name}`.trim();
      const entryName = e.name;
      // Only a manager who has played since the first gameweek, not a team made mid-season.
      if (e.started_event !== FIRST_GW) {
        throw new Error(t("mk.err.lateStart", { name: playerName || op.fplEntryId, n: e.started_event ?? "?" }));
      }
      plans.push({ inTeam: op.toTeamId, entry: { id: op.fplEntryId, playerName, entryName } });
    } else {
      const m = members.find((x) => x.id === op.memberId);
      if (!m) throw new Error(t("mk.err.noMember"));
      if (!activeAt(m, gw) || m.toGw !== null) throw new Error(t("mk.err.notActive", { name: m.playerName || m.fplEntryId, n: gw }));
      if (m.fromGw >= gw) throw new Error(t("mk.err.justJoined", { name: m.playerName || m.fplEntryId }));
      if (op.kind === "move" && op.toTeamId === m.teamId) throw new Error(t("mk.err.sameTeam"));
      plans.push({ out: m, inTeam: op.kind === "move" ? op.toTeamId : undefined, entry: { id: m.fplEntryId, playerName: m.playerName, entryName: m.entryName } });
    }
  }

  for (const p of plans) {
    if (p.out) after.find((x) => x.id === p.out!.id)!.toGw = gw;
    if (p.inTeam) {
      const team = teamById.get(p.inTeam);
      if (!team || team.removed) throw new Error(t("mk.err.badTeam"));
      after.push({ ...p.out!, id: -1, teamId: p.inTeam, fplEntryId: p.entry.id, fromGw: gw, toGw: null, isCaptain: false });
    }
  }

  // A manager can't count for two teams in the same gameweek.
  for (const p of plans) {
    const clash = after.filter((m) => m.fplEntryId === p.entry.id && (m.toGw === null || m.toGw > gw));
    if (clash.length > 1) {
      const other = clash.find((m) => m.id !== -1) ?? clash[0];
      throw new Error(t("mk.err.alreadyPlays", { name: p.entry.playerName || p.entry.id, team: teamById.get(other.teamId)?.short ?? "?" }));
    }
  }

  // Rules switched on for this window.
  for (const teamId of new Set(plans.map((p) => p.inTeam).filter((x): x is number => !!x))) {
    if (win.fullSquad) {
      const size = after.filter((m) => m.teamId === teamId && activeAt(m, gw)).length;
      if (size > SQUAD_SIZE) throw new Error(t("mk.err.squadFull", { team: teamById.get(teamId)!.short, n: SQUAD_SIZE }));
    }
    if (win.maxSignings !== null) {
      const used = windowTransfers.filter((x) => x.toTeamId === teamId).length + plans.filter((p) => p.inTeam === teamId).length;
      if (used > win.maxSignings) throw new Error(t("mk.err.maxSignings", { team: teamById.get(teamId)!.short, n: win.maxSignings }));
    }
  }

  // Write.
  const lines: string[] = [];
  const newEntries: number[] = [];
  const batchId = crypto.randomUUID();
  // Departures first, so the armband passes on before anyone arrives.
  for (const p of plans) {
    if (!p.out) continue;
    await db.update(schema.members).set({ toGw: gw, isCaptain: false }).where(eq(schema.members.id, p.out.id));
    after.find((m) => m.id === p.out!.id)!.isCaptain = false;
    if (!p.out.isCaptain) continue;
    const heir = after.filter((m) => m.teamId === p.out!.teamId && m.id > 0 && activeAt(m, gw)).sort((a, b) => a.sort - b.sort)[0];
    if (heir) {
      heir.isCaptain = true;
      await db.update(schema.members).set({ isCaptain: true }).where(eq(schema.members.id, heir.id));
    }
  }
  const toMemberIds = new Map<Plan, number>();
  for (const p of plans) {
    if (!p.inTeam) continue;
    const squad = after.filter((m) => m.teamId === p.inTeam && m.id > 0 && activeAt(m, gw));
    const captain = !squad.some((m) => m.isCaptain);
    const [row] = await db.insert(schema.members).values({
      seasonId, teamId: p.inTeam, fplEntryId: p.entry.id, playerName: p.entry.playerName, entryName: p.entry.entryName,
      fromGw: gw, sort: Math.max(-1, ...squad.map((m) => m.sort)) + 1, isCaptain: captain,
    }).returning({ id: schema.members.id });
    const placeholder = after.find((m) => m.id === -1 && m.teamId === p.inTeam && m.fplEntryId === p.entry.id);
    if (placeholder) Object.assign(placeholder, { id: row.id, isCaptain: captain });
    toMemberIds.set(p, row.id);
    if (!p.out) newEntries.push(p.entry.id);
  }
  for (const p of plans) {
    await db.insert(schema.transfers).values({
      seasonId, windowId: win.id, fplEntryId: p.entry.id, playerName: p.entry.playerName, entryName: p.entry.entryName,
      fromTeamId: p.out?.teamId ?? null, toTeamId: p.inTeam ?? null, fromMemberId: p.out?.id ?? null, toMemberId: toMemberIds.get(p) ?? null,
      gameweek: gw, cupTied: win.cupTied && !!p.inTeam, batchId, wasCaptain: !!p.out?.isCaptain, note: c.note, adminName: c.adminName,
    });
    const from = p.out ? teamById.get(p.out.teamId)?.short : null;
    const to = p.inTeam ? teamById.get(p.inTeam)?.short : null;
    const name = p.entry.playerName || `FPL #${p.entry.id}`;
    lines.push(from && to ? t("mk.log.move", { name, from, to, n: gw })
      : to ? t("mk.log.sign", { name, to, n: gw })
      : t("mk.log.release", { name, from: from ?? "?", n: gw }));
  }
  // Signings from outside the league need their FPL history so scores appear.
  if (newEntries.length) await syncFinal(undefined, newEntries).catch(() => {});
  return lines;
}

/**
 * Undo a transfer (with the rest of its batch, e.g. the other half of a swap) while its gameweek
 * hasn't started and nothing happened to those managers since.
 */
export async function cancelTransfer(id: number, t: T): Promise<string> {
  const [x] = await db.select().from(schema.transfers).where(eq(schema.transfers.id, id));
  if (!x) throw new Error(t("mk.err.noTransfer"));
  const batch = x.batchId
    ? await db.select().from(schema.transfers).where(eq(schema.transfers.batchId, x.batchId))
    : [x];
  const next = await nextOpenGameweek().catch(() => null);
  if (next === null || x.gameweek < next) throw new Error(t("mk.err.cancelLocked"));
  for (const b of batch) {
    const [latest] = await db.select().from(schema.transfers)
      .where(and(eq(schema.transfers.seasonId, b.seasonId), eq(schema.transfers.fplEntryId, b.fplEntryId)))
      .orderBy(desc(schema.transfers.id)).limit(1);
    if (latest.id !== b.id) throw new Error(t("mk.err.cancelNotLatest"));
  }

  // New memberships go first, so a swap never has both managers in one team.
  for (const b of batch) if (b.toMemberId) await db.delete(schema.members).where(eq(schema.members.id, b.toMemberId));
  for (const b of batch) {
    if (!b.fromMemberId) continue;
    await db.update(schema.members).set({ toGw: null }).where(eq(schema.members.id, b.fromMemberId));
    if (b.wasCaptain && b.fromTeamId) {
      await db.update(schema.members).set({ isCaptain: false })
        .where(and(eq(schema.members.teamId, b.fromTeamId), eq(schema.members.seasonId, b.seasonId)));
      await db.update(schema.members).set({ isCaptain: true }).where(eq(schema.members.id, b.fromMemberId));
    }
  }
  for (const b of batch) await db.delete(schema.transfers).where(eq(schema.transfers.id, b.id));
  return batch.map((b) => t("mk.log.cancel", { name: b.playerName || `FPL #${b.fplEntryId}`, n: b.gameweek })).join(" · ");
}
