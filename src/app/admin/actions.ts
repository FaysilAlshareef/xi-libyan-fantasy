"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import type { Zone } from "@/db/schema";
import {
  audit, checkSetupKey, createSession, currentAdmin, destroySession, hasAnyAdmin, hashPassword, normalizeUsername,
  requireAdmin, requireOwner, validatePassword, validateUsername, verifyPassword,
} from "@/lib/auth";
import { dataChanged } from "@/lib/cache";
import { recomputeAll } from "@/lib/engine";
import { getBootstrap, getEntry } from "@/lib/fpl";
import { lbl, nm, type Locale, type T, type TKey } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { dailySync, syncFinal, syncLive } from "@/lib/sync";
import { roundRobin } from "@/lib/schedule";
import { createSeason, currentSeason } from "@/lib/season";
import { importFixtures, importTeams, type ImportReport } from "@/lib/importer";
import { cancelTransfer as undoTransfer, makeTransfers, type TransferInput } from "@/lib/mercato";

/* ------------------------------- helpers ------------------------------- */

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const num = (fd: FormData, k: string) => {
  const v = str(fd, k);
  return v === "" ? null : Number(v);
};
const bool = (fd: FormData, k: string) => fd.get(k) === "on" || fd.get(k) === "true";
const opt = (fd: FormData, k: string) => str(fd, k) || null;

/** After a change: drop cached league data and re-render every page. */
function refreshSite() {
  dataChanged();
  revalidatePath("/", "layout");
}

function done(fd: FormData, msg?: string, error = false): never {
  refreshSite();
  const back = str(fd, "back") || "/admin";
  const sep = back.includes("?") ? "&" : "?";
  redirect(msg ? `${back}${sep}${error ? "error" : "msg"}=${encodeURIComponent(msg)}` : back);
}

type Ctx = { t: T; loc: Locale };

/**
 * Runs an admin mutation: auth check, optional score recompute, activity log entry, flash message.
 * `fn` returns a summary (in the admin's language) that is shown and stored in the activity log.
 * The log stores the action as a dictionary key so it displays in each reader's language.
 */
async function guarded(fd: FormData, action: TKey, fn: (c: Ctx) => Promise<string | void>, recompute = true): Promise<never> {
  const admin = await requireAdmin();
  const { t, locale } = await getI18n();
  let msg: string | void;
  try {
    msg = await fn({ t, loc: locale });
    if (recompute) await recomputeAll();
    await audit(admin, action, msg || "");
  } catch (e) {
    done(fd, (e as Error).message, true);
  }
  done(fd, msg || undefined);
}

/* Lookups so log entries name things instead of ids. */
async function teamLabel(id: number | null) {
  if (!id) return "—";
  const [t] = await db.select().from(schema.teams).where(eq(schema.teams.id, id));
  return t ? t.short : `#${id}`;
}
async function memberLabel(id: number) {
  const [m] = await db.select().from(schema.members).where(eq(schema.members.id, id));
  return m ? `${m.playerName || `FPL #${m.fplEntryId}`} (${await teamLabel(m.teamId)})` : `#${id}`;
}
async function stageLabel(id: number, loc: Locale) {
  const [st] = await db.select().from(schema.stages).where(eq(schema.stages.id, id));
  if (!st) return `#${id}`;
  const [c] = await db.select().from(schema.competitions).where(eq(schema.competitions.id, st.competitionId));
  return `${nm(loc, c)} · ${nm(loc, st)}`;
}
async function roundLabel(id: number, c: Ctx) {
  const [r] = await db.select().from(schema.rounds).where(eq(schema.rounds.id, id));
  return r ? `${await stageLabel(r.stageId, c.loc)} · ${lbl(c.loc, r)} (${c.t("c.gw", { n: r.gameweek })})` : `#${id}`;
}
async function fixtureLabel(id: number, c: Ctx) {
  const [f] = await db.select().from(schema.fixtures).where(eq(schema.fixtures.id, id));
  return f ? `${await teamLabel(f.homeTeamId)} v ${await teamLabel(f.awayTeamId)} · ${await roundLabel(f.roundId, c)}` : `#${id}`;
}
async function tieLabel(id: number, loc: Locale) {
  const [t] = await db.select().from(schema.ties).where(eq(schema.ties.id, id));
  return t ? `${await stageLabel(t.stageId, loc)} · ${lbl(loc, t)}` : `#${id}`;
}

const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `c-${Date.now()}`;

/* -------------------------------- auth -------------------------------- */

export async function login(fd: FormData) {
  const username = normalizeUsername(str(fd, "username"));
  const [admin] = await db.select().from(schema.admins).where(eq(schema.admins.username, username));
  if (!admin || !admin.active || !verifyPassword(str(fd, "password"), admin.passwordHash)) {
    await new Promise((r) => setTimeout(r, 600)); // slow down guessing
    redirect("/admin/login?error=1");
  }
  await db.update(schema.admins).set({ lastLoginAt: new Date() }).where(eq(schema.admins.id, admin.id));
  await createSession(admin);
  await audit(admin, "act.signIn");
  redirect("/admin");
}

/** First run only: create the main admin, protected by the ADMIN_PASSWORD setup key. */
export async function setupOwner(fd: FormData) {
  if (await hasAnyAdmin()) redirect("/admin/login");
  if (!checkSetupKey(str(fd, "setupKey"))) redirect("/admin/login?setupError=key");
  const { t } = await getI18n();
  const username = normalizeUsername(str(fd, "username"));
  const password = str(fd, "password");
  try {
    validateUsername(username, t);
    validatePassword(password, t);
  } catch (e) {
    redirect(`/admin/login?setupError=${encodeURIComponent((e as Error).message)}`);
  }
  const [admin] = await db.insert(schema.admins).values({
    username, displayName: str(fd, "displayName") || username, passwordHash: hashPassword(password), role: "owner", lastLoginAt: new Date(),
  }).returning();
  await createSession(admin);
  await audit(admin, "act.createOwner", `@${username}`);
  redirect(`/admin?msg=${encodeURIComponent(t("m.welcomeOwner"))}`);
}

export async function logout() {
  const admin = await currentAdmin();
  if (admin) await audit(admin, "act.signOut");
  await destroySession();
  redirect("/");
}

/* ------------------------------- admins ------------------------------- */

async function ownersLeft(excludingId: number) {
  const owners = await db.select().from(schema.admins).where(and(eq(schema.admins.role, "owner"), eq(schema.admins.active, true)));
  return owners.filter((o) => o.id !== excludingId).length;
}

/** Owner-only mutation with the same flash + log behaviour as `guarded`. */
async function ownerOnly(fd: FormData, action: TKey, fn: (me: Awaited<ReturnType<typeof requireOwner>>, t: T) => Promise<string>): Promise<never> {
  const me = await requireOwner();
  const { t } = await getI18n();
  let msg = "";
  try {
    msg = await fn(me, t);
    await audit(me, action, msg);
  } catch (e) {
    done(fd, (e as Error).message, true);
  }
  done(fd, msg);
}

const roleName = (t: T, role: string) => t(role === "owner" ? "a.role.owner" : "a.role.admin");

export async function createAdmin(fd: FormData) {
  return ownerOnly(fd, "act.addAdmin", async (_me, t) => {
    const username = normalizeUsername(str(fd, "username"));
    validateUsername(username, t);
    const password = str(fd, "password");
    validatePassword(password, t);
    const [exists] = await db.select().from(schema.admins).where(eq(schema.admins.username, username));
    if (exists) throw new Error(t("m.adminExists", { u: username }));
    const role = str(fd, "role") === "owner" ? "owner" : "admin";
    await db.insert(schema.admins).values({ username, displayName: str(fd, "displayName") || username, passwordHash: hashPassword(password), role });
    return t("m.adminAdded", { role: roleName(t, role), u: username });
  });
}

export async function updateAdmin(fd: FormData) {
  return ownerOnly(fd, "act.updateAdmin", async (me, t) => {
    const id = num(fd, "id")!;
    const role = str(fd, "role") === "owner" ? "owner" : "admin";
    const [a] = await db.select().from(schema.admins).where(eq(schema.admins.id, id));
    if (!a) throw new Error(t("m.adminNotFound"));
    if (a.role === "owner" && role !== "owner" && (await ownersLeft(id)) === 0) throw new Error(t("m.needOwner"));
    if (id === me.id && role !== "owner") throw new Error(t("m.cantDemoteSelf"));
    await db.update(schema.admins).set({ displayName: str(fd, "displayName") || a.displayName, role }).where(eq(schema.admins.id, id));
    return t("m.adminUpdated", { u: a.username, role: roleName(t, role) });
  });
}

export async function resetAdminPassword(fd: FormData) {
  return ownerOnly(fd, "act.resetPassword", async (_me, t) => {
    const id = num(fd, "id")!;
    const password = str(fd, "password");
    validatePassword(password, t);
    const [a] = await db.select().from(schema.admins).where(eq(schema.admins.id, id));
    if (!a) throw new Error(t("m.adminNotFound"));
    await db.update(schema.admins)
      .set({ passwordHash: hashPassword(password), sessionVersion: a.sessionVersion + 1 })
      .where(eq(schema.admins.id, id));
    return t("m.passwordReset", { u: a.username });
  });
}

export async function setAdminActive(fd: FormData) {
  return ownerOnly(fd, "act.toggleAdmin", async (me, t) => {
    const id = num(fd, "id")!;
    const active = bool(fd, "active");
    if (id === me.id) throw new Error(t("m.cantDisableSelf"));
    const [a] = await db.select().from(schema.admins).where(eq(schema.admins.id, id));
    if (!a) throw new Error(t("m.adminNotFound"));
    if (!active && a.role === "owner" && (await ownersLeft(id)) === 0) throw new Error(t("m.needOwner"));
    await db.update(schema.admins).set({ active, sessionVersion: a.sessionVersion + 1 }).where(eq(schema.admins.id, id));
    return t(active ? "m.adminEnabled" : "m.adminDisabled", { u: a.username });
  });
}

export async function deleteAdmin(fd: FormData) {
  return ownerOnly(fd, "act.removeAdmin", async (me, t) => {
    const id = num(fd, "id")!;
    if (id === me.id) throw new Error(t("m.cantRemoveSelf"));
    const [a] = await db.select().from(schema.admins).where(eq(schema.admins.id, id));
    if (!a) throw new Error(t("m.adminNotFound"));
    if (a.role === "owner" && (await ownersLeft(id)) === 0) throw new Error(t("m.needOwner"));
    await db.delete(schema.admins).where(eq(schema.admins.id, id));
    return t("m.adminRemoved", { u: a.username });
  });
}

export async function changeOwnPassword(fd: FormData) {
  const me = await requireAdmin();
  const { t } = await getI18n();
  try {
    if (!verifyPassword(str(fd, "current"), me.passwordHash)) throw new Error(t("m.wrongCurrent"));
    const next = str(fd, "password");
    validatePassword(next, t);
    if (next !== str(fd, "confirm")) throw new Error(t("m.passwordsDiffer"));
    const [updated] = await db.update(schema.admins)
      .set({ passwordHash: hashPassword(next), sessionVersion: me.sessionVersion + 1 })
      .where(eq(schema.admins.id, me.id))
      .returning();
    await createSession(updated); // stay signed in here, sign out other devices
    await audit(me, "act.changePassword");
  } catch (e) {
    done(fd, (e as Error).message, true);
  }
  done(fd, t("m.passwordChanged"));
}

export async function updateOwnProfile(fd: FormData) {
  const me = await requireAdmin();
  const { t } = await getI18n();
  const displayName = str(fd, "displayName");
  if (displayName) {
    await db.update(schema.admins).set({ displayName }).where(eq(schema.admins.id, me.id));
    await audit(me, "act.updateProfile", t("m.displayName", { name: displayName }));
  }
  done(fd, t("m.profileSaved"));
}

/* -------------------------------- sync -------------------------------- */

export async function syncAll(fd: FormData) {
  return guarded(fd, "act.fullSync", () => dailySync(), false);
}

export async function resyncGameweek(fd: FormData) {
  return guarded(fd, "act.resync", async ({ t }) => {
    const gw = num(fd, "gameweek");
    if (!gw) throw new Error(t("m.pickGw"));
    const ev = (await getBootstrap(0)).events.find((e) => e.id === gw);
    if (!ev) throw new Error(t("m.gwNotFound", { n: gw }));
    if (ev.finished) return syncFinal([gw]);
    if (new Date(ev.deadline_time) < new Date()) return syncLive(gw);
    throw new Error(t("m.gwNotStarted", { n: gw }));
  }, false);
}

export async function recompute(fd: FormData) {
  return guarded(fd, "act.recalc", async ({ t }) => {
    const r = await recomputeAll();
    return t("m.recomputed", { f: r.fixtures, t: r.ties });
  }, false);
}

/* ------------------------------- teams -------------------------------- */

export async function saveTeam(fd: FormData) {
  return guarded(fd, "act.saveTeam", async ({ t }) => {
    const id = num(fd, "id");
    const values = {
      name: str(fd, "name"),
      nameAr: opt(fd, "nameAr"),
      short: str(fd, "short").toUpperCase().slice(0, 4),
      logoUrl: opt(fd, "logoUrl"),
    };
    if (!values.name || !values.short) throw new Error(t("m.nameShortRequired"));
    if (id) await db.update(schema.teams).set(values).where(eq(schema.teams.id, id));
    else await db.insert(schema.teams).values(values);
    return t(id ? "m.teamUpdated" : "m.teamCreated", { short: values.short, name: values.nameAr ? `${values.name} / ${values.nameAr}` : values.name });
  });
}

export async function setTeamRemoved(fd: FormData) {
  return guarded(fd, "act.removeTeam", async ({ t }) => {
    const removed = bool(fd, "removed");
    const label = await teamLabel(num(fd, "id"));
    const reason = str(fd, "reason");
    await db.update(schema.teams)
      .set({ removed, removedReason: removed ? reason || null : null })
      .where(eq(schema.teams.id, num(fd, "id")!));
    return removed ? t("m.teamRemoved", { team: label, reason: reason ? ` — ${reason}` : "" }) : t("m.teamRestored", { team: label });
  });
}

export async function deleteTeam(fd: FormData) {
  return guarded(fd, "act.deleteTeam", async ({ t }) => {
    const label = await teamLabel(num(fd, "id"));
    await db.delete(schema.teams).where(eq(schema.teams.id, num(fd, "id")!));
    return t("m.teamDeleted", { team: label });
  });
}

export async function addMember(fd: FormData) {
  return guarded(fd, "act.addMember", async ({ t }) => {
    const teamId = num(fd, "teamId")!;
    const raw = str(fd, "fplEntryId");
    // Accept a plain ID or any FPL URL containing /entry/<id>/
    const entryId = Number(raw.match(/entry\/(\d+)/)?.[1] ?? raw);
    if (!Number.isInteger(entryId) || entryId <= 0) throw new Error(t("m.invalidFplId"));
    let playerName = "", entryName = "";
    try {
      const e = await getEntry(entryId);
      playerName = `${e.player_first_name} ${e.player_last_name}`.trim();
      entryName = e.name;
    } catch (e) {
      if ((e as { status?: number }).status === 404) throw new Error(t("m.fplNotFound", { id: entryId }));
    }
    const seasonId = (await currentSeason()).id;
    const existing = await db.select().from(schema.members).where(and(eq(schema.members.teamId, teamId), eq(schema.members.seasonId, seasonId)));
    if (existing.some((m) => m.fplEntryId === entryId && m.toGw === null)) throw new Error(t("m.alreadyInTeam"));
    await db.insert(schema.members).values({
      seasonId, teamId, fplEntryId: entryId, playerName, entryName, fromGw: num(fd, "fromGw") ?? 1,
      sort: existing.length, isCaptain: existing.length === 0,
    });
    // Pull this manager's history right away so scores appear.
    await syncFinal(undefined, [entryId]).catch(() => {});
    return t("m.memberAdded", { name: playerName || entryId, id: entryId, team: await teamLabel(teamId) });
  });
}

export async function setCaptain(fd: FormData) {
  return guarded(fd, "act.setCaptain", async ({ t }) => {
    const id = num(fd, "id")!;
    const [m] = await db.select().from(schema.members).where(eq(schema.members.id, id));
    await db.update(schema.members).set({ isCaptain: false }).where(eq(schema.members.teamId, m.teamId));
    await db.update(schema.members).set({ isCaptain: true }).where(eq(schema.members.id, id));
    return t("m.captainSet", { name: m.playerName || m.fplEntryId, team: await teamLabel(m.teamId) });
  }, false);
}

export async function endMember(fd: FormData) {
  return guarded(fd, "act.memberPeriod", async ({ t }) => {
    const toGw = num(fd, "toGw");
    const label = await memberLabel(num(fd, "id")!);
    await db.update(schema.members).set({ toGw }).where(eq(schema.members.id, num(fd, "id")!));
    return toGw ? t("m.memberStops", { name: label, n: toGw }) : t("m.memberReactivated", { name: label });
  });
}

export async function deleteMember(fd: FormData) {
  return guarded(fd, "act.deleteMember", async ({ t }) => {
    const label = await memberLabel(num(fd, "id")!);
    await db.delete(schema.members).where(eq(schema.members.id, num(fd, "id")!));
    return t("m.memberDeleted", { name: label });
  });
}

export async function refreshMemberNames(fd: FormData) {
  return guarded(fd, "act.refreshNames", async ({ t }) => {
    const all = await db.select().from(schema.members).where(eq(schema.members.seasonId, (await currentSeason()).id));
    let n = 0;
    for (const m of all) {
      try {
        const e = await getEntry(m.fplEntryId);
        await db.update(schema.members)
          .set({ playerName: `${e.player_first_name} ${e.player_last_name}`.trim(), entryName: e.name })
          .where(eq(schema.members.id, m.id));
        n++;
      } catch { /* keep old names */ }
    }
    return t("m.namesRefreshed", { n });
  }, false);
}

/* ------------------------------- mercato ------------------------------- */

export async function saveWindow(fd: FormData) {
  return guarded(fd, "act.saveWindow", async ({ t }) => {
    const id = num(fd, "id");
    const fromGw = num(fd, "fromGw"), toGw = num(fd, "toGw");
    const name = str(fd, "name");
    if (!name) throw new Error(t("m.nameRequired"));
    if (!fromGw || !toGw || fromGw < 1 || toGw > 38 || toGw < fromGw) throw new Error(t("mk.err.badRange"));
    const values = {
      name, nameAr: opt(fd, "nameAr"), fromGw, toGw,
      maxSignings: bool(fd, "limitSignings") ? Math.max(0, num(fd, "maxSignings") ?? 0) : null,
      fullSquad: bool(fd, "fullSquad"), cupTied: false,
    };
    if (id) await db.update(schema.transferWindows).set(values).where(eq(schema.transferWindows.id, id));
    else await db.insert(schema.transferWindows).values({ ...values, seasonId: (await currentSeason()).id });
    return t("mk.log.windowSaved", { name, from: fromGw, to: toGw });
  }, false);
}

export async function setWindowOpen(fd: FormData) {
  return guarded(fd, "act.windowOpen", async ({ t }) => {
    const id = num(fd, "id")!;
    const open = bool(fd, "open");
    const [win] = await db.select().from(schema.transferWindows).where(eq(schema.transferWindows.id, id));
    if (!win) throw new Error(t("mk.err.noWindow"));
    // One window at a time.
    if (open) await db.update(schema.transferWindows).set({ isOpen: false }).where(eq(schema.transferWindows.seasonId, win.seasonId));
    await db.update(schema.transferWindows).set({ isOpen: open }).where(eq(schema.transferWindows.id, id));
    return t(open ? "mk.log.opened" : "mk.log.closed", { name: win.name });
  }, false);
}

export async function deleteWindow(fd: FormData) {
  return guarded(fd, "act.deleteWindow", async ({ t }) => {
    const id = num(fd, "id")!;
    const [win] = await db.select().from(schema.transferWindows).where(eq(schema.transferWindows.id, id));
    if (!win) throw new Error(t("mk.err.noWindow"));
    const used = await db.select({ id: schema.transfers.id }).from(schema.transfers).where(eq(schema.transfers.windowId, id)).limit(1);
    if (used.length) throw new Error(t("mk.err.windowUsed"));
    await db.delete(schema.transferWindows).where(eq(schema.transferWindows.id, id));
    return t("mk.log.windowDeleted", { name: win.name });
  }, false);
}

/** One transfer form: move, sign from outside the league, release, or swap two managers. */
export async function makeTransfer(fd: FormData) {
  return guarded(fd, "act.transfer", async ({ t }) => {
    const admin = await requireAdmin();
    const kind = str(fd, "kind");
    const gameweek = num(fd, "gameweek");
    if (!gameweek) throw new Error(t("mk.err.gwRequired"));
    let ops: TransferInput[];
    if (kind === "sign") {
      const raw = str(fd, "fplEntryId");
      const fplEntryId = Number(raw.match(/entry\/(\d+)/)?.[1] ?? raw);
      if (!Number.isInteger(fplEntryId) || fplEntryId <= 0) throw new Error(t("m.invalidFplId"));
      ops = [{ kind: "sign", fplEntryId, toTeamId: num(fd, "toTeamId")! }];
    } else if (kind === "move") {
      ops = [{ kind: "move", memberId: num(fd, "memberId")!, toTeamId: num(fd, "toTeamId")! }];
    } else if (kind === "release") {
      ops = [{ kind: "release", memberId: num(fd, "memberId")! }];
    } else if (kind === "swap") {
      const [a, b] = await db.select().from(schema.members).where(inArray(schema.members.id, [num(fd, "memberId")!, num(fd, "memberB")!]));
      if (!a || !b) throw new Error(t("mk.err.noMember"));
      if (a.teamId === b.teamId) throw new Error(t("mk.err.sameTeam"));
      ops = [{ kind: "move", memberId: a.id, toTeamId: b.teamId }, { kind: "move", memberId: b.id, toTeamId: a.teamId }];
    } else throw new Error(t("mk.err.badKind"));
    if (ops.some((o) => ("memberId" in o && !o.memberId) || ("toTeamId" in o && !o.toTeamId))) throw new Error(t("mk.err.incomplete"));
    const lines = await makeTransfers(ops, {
      t, seasonId: (await currentSeason()).id, adminName: `${admin.displayName} (@${admin.username})`, gameweek, note: opt(fd, "note"),
    });
    return lines.join(" · ");
  });
}

export async function cancelTransfer(fd: FormData) {
  return guarded(fd, "act.cancelTransfer", async ({ t }) => undoTransfer(num(fd, "id")!, t));
}

/* ---------------------------- competitions ---------------------------- */

export async function saveCompetition(fd: FormData) {
  const admin = await requireAdmin();
  const { t } = await getI18n();
  const id = num(fd, "id");
  const values = {
    name: str(fd, "name"),
    nameAr: opt(fd, "nameAr"),
    kind: (str(fd, "kind") || "league") as "league" | "cup" | "super_cup",
    winPoints: num(fd, "winPoints") ?? 3,
    drawPoints: num(fd, "drawPoints") ?? 1,
    sort: num(fd, "sort") ?? 0,
  };
  if (!values.name) done(fd, t("m.nameRequired"), true);
  let newId = id;
  try {
    if (id) await db.update(schema.competitions).set(values).where(eq(schema.competitions.id, id));
    else {
      const [row] = await db.insert(schema.competitions).values({ ...values, seasonId: (await currentSeason()).id, slug: slugify(`${values.name}`) }).returning();
      newId = row.id;
    }
    await recomputeAll();
    await audit(admin, "act.saveComp", t("m.compSaved", {
      action: t(id ? "m.compUpdated" : "m.compCreated"), name: values.nameAr ?? values.name,
      kind: t(`kind.${values.kind}`), season: (await currentSeason()).name, w: values.winPoints, d: values.drawPoints,
    }));
  } catch (e) {
    done(fd, (e as Error).message, true);
  }
  refreshSite();
  redirect(`/admin/competitions/${newId}?msg=${encodeURIComponent(t(id ? "m.compSavedFlash" : "m.compCreatedFlash"))}`);
}

export async function deleteCompetition(fd: FormData) {
  const admin = await requireAdmin();
  const { t, locale } = await getI18n();
  const [c] = await db.select().from(schema.competitions).where(eq(schema.competitions.id, num(fd, "id")!));
  await db.delete(schema.competitions).where(eq(schema.competitions.id, num(fd, "id")!));
  await audit(admin, "act.deleteComp", t("m.compDeleted", { name: nm(locale, c) }));
  refreshSite();
  redirect(`/admin/competitions?msg=${encodeURIComponent(t("m.compDeleted", { name: nm(locale, c) }))}`);
}

/* ------------------------------- stages ------------------------------- */

export async function saveStage(fd: FormData) {
  return guarded(fd, "act.saveStage", async ({ t, loc }) => {
    const id = num(fd, "id");
    const type = (str(fd, "type") || "groups") as "groups" | "knockout";
    const name = str(fd, "name");
    const nameAr = opt(fd, "nameAr");
    if (!name) throw new Error(t("m.stageRequired"));
    if (id) {
      await db.update(schema.stages)
        .set({ name, nameAr, countChips: bool(fd, "countChips"), sort: num(fd, "sort") ?? 0 })
        .where(eq(schema.stages.id, id));
      return t("m.stageSaved", { stage: await stageLabel(id, loc), chips: t(bool(fd, "countChips") ? "m.chipsCounted" : "m.chipsIgnored") });
    }
    const competitionId = num(fd, "competitionId")!;
    const existing = await db.select().from(schema.stages).where(eq(schema.stages.competitionId, competitionId));
    // Chips count in group stages by default and not in knockouts.
    await db.insert(schema.stages).values({
      competitionId, name, nameAr, type, countChips: type === "groups", sort: existing.length,
    });
    const [comp] = await db.select().from(schema.competitions).where(eq(schema.competitions.id, competitionId));
    return t("m.stageAdded", { name: loc === "ar" && nameAr ? nameAr : name, comp: nm(loc, comp) });
  });
}

export async function saveZones(fd: FormData) {
  return guarded(fd, "act.saveZones", async ({ t, loc }) => {
    const zones: Zone[] = [];
    for (let i = 0; i < 6; i++) {
      const label = str(fd, `z${i}_label`);
      const from = num(fd, `z${i}_from`), to = num(fd, `z${i}_to`);
      if (!label || !from || !to) continue;
      zones.push({ label, labelAr: str(fd, `z${i}_labelAr`) || undefined, from, to, color: (str(fd, `z${i}_color`) || "green") as Zone["color"] });
    }
    const stageId = num(fd, "stageId")!;
    await db.update(schema.stages).set({ zonesJson: JSON.stringify(zones) }).where(eq(schema.stages.id, stageId));
    return t("m.zonesSaved", {
      stage: await stageLabel(stageId, loc),
      zones: zones.map((z) => `${z.from}–${z.to} ${loc === "ar" && z.labelAr ? z.labelAr : z.label}`).join("، ") || t("m.none"),
    });
  }, false);
}

export async function deleteStage(fd: FormData) {
  return guarded(fd, "act.deleteStage", async ({ t, loc }) => {
    const label = await stageLabel(num(fd, "id")!, loc);
    await db.delete(schema.stages).where(eq(schema.stages.id, num(fd, "id")!));
    return t("m.stageDeleted", { stage: label });
  });
}

/* ------------------------------- groups ------------------------------- */

const splitList = (v: string) => v.split(/[,،]/).map((s) => s.trim()).filter(Boolean);

export async function addGroups(fd: FormData) {
  return guarded(fd, "act.addGroups", async ({ t, loc }) => {
    const stageId = num(fd, "stageId")!;
    const names = splitList(str(fd, "names"));
    const namesAr = splitList(str(fd, "namesAr"));
    if (!names.length) throw new Error(t("m.groupNamesRequired"));
    const existing = await db.select().from(schema.stageGroups).where(eq(schema.stageGroups.stageId, stageId));
    await db.insert(schema.stageGroups).values(names.map((name, i) => ({ stageId, name, nameAr: namesAr[i] ?? null, sort: existing.length + i })));
    return t("m.groupsAdded", { names: (loc === "ar" && namesAr.length ? namesAr : names).join("، "), stage: await stageLabel(stageId, loc) });
  });
}

export async function renameGroup(fd: FormData) {
  return guarded(fd, "act.renameGroup", async ({ t, loc }) => {
    const name = str(fd, "name"), nameAr = opt(fd, "nameAr");
    await db.update(schema.stageGroups).set({ name, nameAr }).where(eq(schema.stageGroups.id, num(fd, "id")!));
    return t("m.groupRenamed", { name: loc === "ar" && nameAr ? nameAr : name });
  }, false);
}

export async function deleteGroup(fd: FormData) {
  return guarded(fd, "act.deleteGroup", async ({ t, loc }) => {
    const [g] = await db.select().from(schema.stageGroups).where(eq(schema.stageGroups.id, num(fd, "id")!));
    await db.delete(schema.stageGroups).where(eq(schema.stageGroups.id, num(fd, "id")!));
    return t("m.groupDeleted", { group: nm(loc, g), stage: g ? await stageLabel(g.stageId, loc) : "" });
  });
}

export async function setGroupTeams(fd: FormData) {
  return guarded(fd, "act.groupTeams", async ({ t, loc }) => {
    const groupId = num(fd, "groupId")!;
    const teamIds = fd.getAll("teamIds").map(Number).filter(Boolean);
    await db.delete(schema.groupTeams).where(eq(schema.groupTeams.groupId, groupId));
    if (teamIds.length) await db.insert(schema.groupTeams).values(teamIds.map((teamId) => ({ groupId, teamId })));
    const [g] = await db.select().from(schema.stageGroups).where(eq(schema.stageGroups.id, groupId));
    const shorts = await Promise.all(teamIds.map((x) => teamLabel(x)));
    return t("m.groupTeams", { group: nm(loc, g), teams: shorts.join(", ") || t("m.noTeams") });
  });
}

export async function generateGroupFixtures(fd: FormData) {
  return guarded(fd, "act.generate", async ({ t, loc }) => {
    const stageId = num(fd, "stageId")!;
    const legs = num(fd, "legs") ?? 2;
    const startGw = num(fd, "startGw") ?? 1;
    const skip = new Set(splitList(str(fd, "skipGws")).map(Number).filter(Boolean));
    const prefix = str(fd, "prefix") || "Round";
    const prefixAr = str(fd, "prefixAr") || "المرحلة";
    const groups = await db.select().from(schema.stageGroups).where(eq(schema.stageGroups.stageId, stageId));
    if (!groups.length) throw new Error(t("m.addGroupsFirst"));
    const gt = await db.select().from(schema.groupTeams).where(inArray(schema.groupTeams.groupId, groups.map((g) => g.id)));

    if (bool(fd, "replace")) await db.delete(schema.rounds).where(eq(schema.rounds.stageId, stageId));
    const existingRounds = await db.select().from(schema.rounds).where(eq(schema.rounds.stageId, stageId));
    const roundByNum = new Map(existingRounds.map((r) => [r.number, r]));

    const schedules = groups.map((g) => ({ g, rounds: roundRobin(gt.filter((x) => x.groupId === g.id).map((x) => x.teamId), legs) }));
    const total = Math.max(0, ...schedules.map((s) => s.rounds.length));
    if (!total) throw new Error(t("m.assignTeamsFirst"));

    let gw = startGw;
    let created = 0;
    for (let r = 1; r <= total; r++) {
      while (skip.has(gw)) gw++;
      let round = roundByNum.get(r);
      if (!round) {
        const n = String(r).padStart(2, "0");
        [round] = await db.insert(schema.rounds)
          .values({ stageId, number: r, gameweek: gw, label: `${prefix} ${n}`, labelAr: `${prefixAr} ${n}` })
          .returning();
      }
      gw++;
      const values = schedules.flatMap(({ g, rounds }) =>
        (rounds[r - 1] ?? []).map(([h, a], i) => ({ roundId: round!.id, groupId: g.id, homeTeamId: h, awayTeamId: a, sort: i })),
      );
      if (values.length) await db.insert(schema.fixtures).values(values);
      created += values.length;
    }
    return t("m.generated", {
      r: total, m: created, stage: await stageLabel(stageId, loc), legs, gw: startGw,
      skip: skip.size ? t("m.skipping", { list: [...skip].join(", ") }) : "",
    });
  });
}

/* --------------------------- rounds & fixtures --------------------------- */

export async function saveRound(fd: FormData) {
  return guarded(fd, "act.saveRound", async (c) => {
    const { t } = c;
    const id = num(fd, "id");
    const gameweek = num(fd, "gameweek");
    if (!gameweek || gameweek < 1 || gameweek > 38) throw new Error(t("m.gwRange"));
    if (id) {
      await db.update(schema.rounds).set({ gameweek, label: str(fd, "label"), labelAr: opt(fd, "labelAr") }).where(eq(schema.rounds.id, id));
      return t("m.roundSaved", { round: await roundLabel(id, c) });
    }
    const stageId = num(fd, "stageId")!;
    const [stage] = await db.select().from(schema.stages).where(eq(schema.stages.id, stageId));
    const existing = await db.select().from(schema.rounds).where(eq(schema.rounds.stageId, stageId));
    const number = num(fd, "number") ?? existing.length + 1;
    const leg = stage.type === "knockout" ? existing.length + 1 : null;
    const n = String(number).padStart(2, "0");
    const defLabel = stage.type === "knockout" ? (leg && leg > 1 ? `${stage.name} – Leg ${leg}` : stage.name) : `Round ${n}`;
    const defLabelAr = stage.type === "knockout"
      ? (leg && leg > 1 ? `${stage.nameAr ?? stage.name} – الإياب` : (stage.nameAr ?? stage.name))
      : `المرحلة ${n}`;
    const [round] = await db.insert(schema.rounds).values({
      stageId, number, gameweek, leg, label: str(fd, "label") || defLabel, labelAr: opt(fd, "labelAr") ?? defLabelAr,
    }).returning();
    if (stage.type === "knockout") {
      // Every existing tie gets a fixture in the new leg.
      const ties = await db.select().from(schema.ties).where(eq(schema.ties.stageId, stageId));
      if (ties.length) {
        await db.insert(schema.fixtures).values(ties.map((x, i) => ({
          roundId: round.id, tieId: x.id, sort: i,
          homeTeamId: leg === 2 ? x.teamBId : x.teamAId,
          awayTeamId: leg === 2 ? x.teamAId : x.teamBId,
        })));
      }
    }
    return t("m.roundAdded", { round: await roundLabel(round.id, c) });
  });
}

export async function deleteRound(fd: FormData) {
  return guarded(fd, "act.deleteRound", async (c) => {
    const label = await roundLabel(num(fd, "id")!, c);
    await db.delete(schema.rounds).where(eq(schema.rounds.id, num(fd, "id")!));
    return c.t("m.roundDeleted", { round: label });
  });
}

export async function addFixture(fd: FormData) {
  return guarded(fd, "act.addMatch", async (c) => {
    const home = num(fd, "homeTeamId"), away = num(fd, "awayTeamId");
    if (!home || !away || home === away) throw new Error(c.t("m.twoTeams"));
    const [f] = await db.insert(schema.fixtures).values({
      roundId: num(fd, "roundId")!, groupId: num(fd, "groupId"), homeTeamId: home, awayTeamId: away, sort: 99,
    }).returning();
    return c.t("m.matchAdded", { match: await fixtureLabel(f.id, c) });
  });
}

export async function swapFixture(fd: FormData) {
  return guarded(fd, "act.swapMatch", async (c) => {
    const [f] = await db.select().from(schema.fixtures).where(eq(schema.fixtures.id, num(fd, "id")!));
    await db.update(schema.fixtures).set({ homeTeamId: f.awayTeamId, awayTeamId: f.homeTeamId }).where(eq(schema.fixtures.id, f.id));
    return c.t("m.matchSwapped", { match: await fixtureLabel(f.id, c) });
  });
}

export async function deleteFixture(fd: FormData) {
  return guarded(fd, "act.deleteMatch", async (c) => {
    const label = await fixtureLabel(num(fd, "id")!, c);
    await db.delete(schema.fixtures).where(eq(schema.fixtures.id, num(fd, "id")!));
    return c.t("m.matchDeleted", { match: label });
  });
}

/* ------------------------------- knockout ------------------------------- */

function side(fd: FormData, k: "A" | "B") {
  const v = str(fd, `side${k}`);
  if (v.startsWith("team:")) return { team: Number(v.slice(5)), source: null };
  if (v) return { team: null, source: v };
  return { team: null, source: null };
}

export async function saveTie(fd: FormData) {
  return guarded(fd, "act.saveTie", async ({ t, loc }) => {
    const id = num(fd, "id");
    const a = side(fd, "A"), b = side(fd, "B");
    const values = { label: str(fd, "label"), labelAr: opt(fd, "labelAr"), teamAId: a.team, teamBId: b.team, sourceA: a.source, sourceB: b.source };
    const sideText = async (s: { team: number | null; source: string | null }) => (s.team ? teamLabel(s.team) : s.source ?? t("c.tbd"));
    if (id) {
      await db.update(schema.ties).set(values).where(eq(schema.ties.id, id));
      const legs = await db.select().from(schema.fixtures).where(eq(schema.fixtures.tieId, id));
      const rounds = await db.select().from(schema.rounds).where(inArray(schema.rounds.id, legs.map((l) => l.roundId).concat(-1)));
      for (const f of legs) {
        const leg2 = rounds.find((r) => r.id === f.roundId)?.leg === 2;
        await db.update(schema.fixtures)
          .set({ homeTeamId: leg2 ? b.team : a.team, awayTeamId: leg2 ? a.team : b.team })
          .where(eq(schema.fixtures.id, f.id));
      }
      return t("m.tieSaved", { tie: await tieLabel(id, loc), a: await sideText(a), b: await sideText(b) });
    }
    const stageId = num(fd, "stageId")!;
    const existing = await db.select().from(schema.ties).where(eq(schema.ties.stageId, stageId));
    const [tie] = await db.insert(schema.ties)
      .values({ ...values, stageId, label: values.label || `Match ${existing.length + 1}`, labelAr: values.labelAr ?? `المواجهة ${existing.length + 1}`, sort: existing.length })
      .returning();
    const rounds = await db.select().from(schema.rounds).where(eq(schema.rounds.stageId, stageId));
    if (rounds.length) {
      await db.insert(schema.fixtures).values(rounds.map((r) => ({
        roundId: r.id, tieId: tie.id, sort: existing.length,
        homeTeamId: r.leg === 2 ? b.team : a.team,
        awayTeamId: r.leg === 2 ? a.team : b.team,
      })));
    }
    return t("m.tieAdded", { tie: await tieLabel(tie.id, loc) });
  });
}

export async function setTieWinner(fd: FormData) {
  return guarded(fd, "act.tieDecision", async ({ t, loc }) => {
    const winner = num(fd, "winnerId");
    await db.update(schema.ties).set({ winnerOverrideTeamId: winner || null }).where(eq(schema.ties.id, num(fd, "id")!));
    const label = await tieLabel(num(fd, "id")!, loc);
    return winner ? t("m.tieWinner", { tie: label, team: await teamLabel(winner) }) : t("m.tieWinnerCleared", { tie: label });
  });
}

export async function deleteTie(fd: FormData) {
  return guarded(fd, "act.deleteTie", async ({ t, loc }) => {
    const label = await tieLabel(num(fd, "id")!, loc);
    await db.delete(schema.ties).where(eq(schema.ties.id, num(fd, "id")!));
    return t("m.tieDeleted", { tie: label });
  });
}

/* ------------------------------ penalties ------------------------------ */

export async function addPenalty(fd: FormData) {
  return guarded(fd, "act.addPenalty", async ({ t, loc }) => {
    const kind = str(fd, "kind") as "score" | "table";
    const points = num(fd, "points");
    if (!points || points <= 0) throw new Error(t("m.positivePoints"));
    const reason = str(fd, "reason");
    if (!reason) throw new Error(t("m.reasonRequired"));
    const gameweek = num(fd, "gameweek");
    const stageId = num(fd, "stageId");
    if (kind === "score" && !gameweek) throw new Error(t("m.scoreNeedsGw"));
    if (kind === "table" && !stageId) throw new Error(t("m.tableNeedsStage"));
    let competitionId = num(fd, "competitionId");
    if (kind === "table" && stageId) {
      const [st] = await db.select().from(schema.stages).where(eq(schema.stages.id, stageId));
      competitionId = st.competitionId;
    }
    await db.insert(schema.penalties).values({
      seasonId: (await currentSeason()).id,
      teamId: num(fd, "teamId")!, memberId: num(fd, "memberId"), kind, points, reason,
      gameweek: kind === "score" ? gameweek : null, stageId: kind === "table" ? stageId : null, competitionId,
    });
    const team = await teamLabel(num(fd, "teamId"));
    return kind === "score"
      ? t("m.penaltyScore", { n: points, gw: gameweek!, team, reason })
      : t("m.penaltyTable", { n: points, stage: await stageLabel(stageId!, loc), team, reason });
  });
}

export async function deletePenalty(fd: FormData) {
  return guarded(fd, "act.removePenalty", async ({ t }) => {
    const [p] = await db.select().from(schema.penalties).where(eq(schema.penalties.id, num(fd, "id")!));
    await db.delete(schema.penalties).where(eq(schema.penalties.id, num(fd, "id")!));
    return p ? t("m.penaltyRemoved", { n: p.points, team: await teamLabel(p.teamId), reason: p.reason }) : "";
  });
}

/** Cancel (or restore) an automatic transfer-hit violation; scores and tables are recalculated after. */
export async function setViolationWaived(fd: FormData) {
  const waived = bool(fd, "waived");
  return guarded(fd, waived ? "act.waiveViolation" : "act.restoreViolation", async ({ t }) => {
    const [v] = await db.update(schema.hitViolations).set({ waived }).where(eq(schema.hitViolations.id, num(fd, "id")!)).returning();
    return v ? t("hv.over", { team: await teamLabel(v.teamId), hits: v.hits, limit: v.limit }) + ` · ${t("c.gw", { n: v.gameweek })}` : "";
  });
}

/** Confirm (or undo) removing a team after its third offence. */
export async function setExpulsion(fd: FormData) {
  const confirmed = bool(fd, "confirmed");
  return guarded(fd, confirmed ? "act.confirmExpel" : "act.undoExpel", async ({ t }) => {
    const [v] = await db.update(schema.hitViolations).set({ confirmed }).where(eq(schema.hitViolations.id, num(fd, "id")!)).returning();
    return v ? `${await teamLabel(v.teamId)} · ${t("c.gw", { n: v.gameweek })}` : "";
  });
}

export async function clearSyncLog(fd: FormData) {
  return guarded(fd, "act.clearSyncLog", async ({ t }) => {
    await db.delete(schema.syncLog).where(and(eq(schema.syncLog.ok, true)));
    return t("m.syncLogCleared");
  }, false);
}

/* -------------------------------- import -------------------------------- */

export type ImportState = { report: ImportReport | null; text: string; kind: "teams" | "fixtures"; nonce: number };

/** Preview or apply a CSV / pasted-spreadsheet import. Used with useActionState. */
export async function runImport(prev: ImportState, fd: FormData): Promise<ImportState> {
  const admin = await requireAdmin();
  const { t, locale } = await getI18n();
  const kind = str(fd, "kind") === "fixtures" ? "fixtures" : "teams";
  const apply = str(fd, "mode") === "apply";
  const file = fd.get("file");
  let text = String(fd.get("text") ?? "");
  if (file instanceof File && file.size > 0) text = await file.text();
  if (!text.trim()) {
    return { report: { applied: false, lines: [{ level: "error", text: t("imp.empty") }], summary: "" }, text, kind, nonce: prev.nonce + 1 };
  }
  try {
    const report = kind === "teams"
      ? await importTeams(text, apply, t, locale)
      : await importFixtures(text, apply, bool(fd, "replace"), t, locale);
    if (report.applied) {
      if (report.newEntries?.length) await syncFinal(undefined, report.newEntries).catch(() => {});
      await recomputeAll();
      await audit(admin, kind === "teams" ? "act.importTeams" : "act.importFixtures", report.summary);
      refreshSite();
    }
    return { report, text, kind, nonce: prev.nonce + 1 };
  } catch (e) {
    return { report: { applied: false, lines: [{ level: "error", text: (e as Error).message }], summary: "" }, text, kind, nonce: prev.nonce + 1 };
  }
}

/* -------------------------------- seasons -------------------------------- */

/**
 * Start a new season. Optionally copies the competition structure (stages, groups, zones,
 * group placements, knockout legs and ties with their qualifier rules) and the current managers.
 * Group-stage rounds/fixtures are not copied — each season gets its own schedule.
 */
export async function startSeason(fd: FormData) {
  return ownerOnly(fd, "act.startSeason", async (_me, t) => {
    const name = str(fd, "name");
    if (!name) throw new Error(t("m.nameRequired"));
    const [dupe] = await db.select().from(schema.seasons).where(eq(schema.seasons.name, name));
    if (dupe) throw new Error(t("se.exists", { name }));
    await createSeason(name, {
      copyStructure: bool(fd, "copyStructure"), copyPlacements: bool(fd, "copyPlacements"),
      copyManagers: bool(fd, "copyManagers"), makeCurrent: bool(fd, "makeCurrent"),
    });
    return t("se.created", { name });
  });
}

export async function setCurrentSeason(fd: FormData) {
  return ownerOnly(fd, "act.setSeason", async (_me, t) => {
    const id = num(fd, "id")!;
    const [s] = await db.select().from(schema.seasons).where(eq(schema.seasons.id, id));
    if (!s) throw new Error(t("se.notFound"));
    await db.update(schema.seasons).set({ isCurrent: false });
    await db.update(schema.seasons).set({ isCurrent: true }).where(eq(schema.seasons.id, id));
    return t("se.nowCurrent", { name: s.name });
  });
}
