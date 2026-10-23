import { sqliteTable, text, integer, primaryKey, index, uniqueIndex } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

const createdAt = () =>
  integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`);

/* ------------------------------------------------------------------ */
/* Seasons                                                             */
/* ------------------------------------------------------------------ */

/** One FPL season (e.g. 2026/27). Exactly one is current; older ones are archived read-only. */
export const seasons = sqliteTable("seasons", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
  isCurrent: integer("is_current", { mode: "boolean" }).notNull().default(false),
  createdAt: createdAt(),
});

/* ------------------------------------------------------------------ */
/* Clubs (shared by every season) and managers (per season)            */
/* ------------------------------------------------------------------ */

export const teams = sqliteTable("teams", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  nameAr: text("name_ar"),
  short: text("short").notNull(),
  logoUrl: text("logo_url"),
  /** Removed teams drop out of standings and their matches are void. */
  removed: integer("removed", { mode: "boolean" }).notNull().default(false),
  removedReason: text("removed_reason"),
  createdAt: createdAt(),
});

/** An FPL manager playing for a team in one season. Counts for gameweeks in [fromGw, toGw). */
export const members = sqliteTable(
  "members",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    seasonId: integer("season_id").notNull().default(1).references(() => seasons.id, { onDelete: "cascade" }),
    teamId: integer("team_id").notNull().references(() => teams.id, { onDelete: "cascade" }),
    fplEntryId: integer("fpl_entry_id").notNull(),
    playerName: text("player_name").notNull().default(""),
    entryName: text("entry_name").notNull().default(""),
    fromGw: integer("from_gw").notNull().default(1),
    /** First gameweek the member no longer counts (null = active). */
    toGw: integer("to_gw"),
    isCaptain: integer("is_captain", { mode: "boolean" }).notNull().default(false),
    sort: integer("sort").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("members_team_idx").on(t.teamId), index("members_entry_idx").on(t.fplEntryId), index("members_season_idx").on(t.seasonId)],
);

/* ------------------------------------------------------------------ */
/* Competitions -> stages -> groups / rounds / ties -> fixtures        */
/* ------------------------------------------------------------------ */

/** A league, cup or super cup within a season. The slug is unique per season. */
export const competitions = sqliteTable(
  "competitions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    seasonId: integer("season_id").notNull().default(1).references(() => seasons.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    nameAr: text("name_ar"),
    slug: text("slug").notNull(),
    kind: text("kind", { enum: ["league", "cup", "super_cup"] }).notNull().default("league"),
    winPoints: integer("win_points").notNull().default(3),
    drawPoints: integer("draw_points").notNull().default(1),
    sort: integer("sort").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("competitions_season_slug_uq").on(t.seasonId, t.slug)],
);

export type Zone = { from: number; to: number; label: string; labelAr?: string; color: "green" | "blue" | "amber" | "red" };

export const stages = sqliteTable(
  "stages",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    competitionId: integer("competition_id").notNull().references(() => competitions.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    nameAr: text("name_ar"),
    type: text("type", { enum: ["groups", "knockout"] }).notNull(),
    sort: integer("sort").notNull().default(0),
    /** Count Bench Boost and Triple Captain. Default on for groups, off for knockouts. */
    countChips: integer("count_chips", { mode: "boolean" }).notNull().default(true),
    /** Table zones for group stages, e.g. qualification / play-out / relegation. */
    zonesJson: text("zones_json").notNull().default("[]"),
  },
  (t) => [index("stages_comp_idx").on(t.competitionId)],
);

export const stageGroups = sqliteTable("stage_groups", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  stageId: integer("stage_id").notNull().references(() => stages.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  nameAr: text("name_ar"),
  sort: integer("sort").notNull().default(0),
});

export const groupTeams = sqliteTable(
  "group_teams",
  {
    groupId: integer("group_id").notNull().references(() => stageGroups.id, { onDelete: "cascade" }),
    teamId: integer("team_id").notNull().references(() => teams.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.teamId] })],
);

/** One gameweek inside a stage: "Round 06" or "Round of 16 – Leg 1". */
export const rounds = sqliteTable(
  "rounds",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    stageId: integer("stage_id").notNull().references(() => stages.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    gameweek: integer("gameweek").notNull(),
    label: text("label").notNull(),
    labelAr: text("label_ar"),
    /** Knockout leg this round plays (1 or 2); null for group rounds. */
    leg: integer("leg"),
  },
  (t) => [index("rounds_stage_idx").on(t.stageId), index("rounds_gw_idx").on(t.gameweek)],
);

/**
 * A knockout pairing. Each side is either a fixed team or a "source" resolved later:
 *   group:<groupId>:<position>        e.g. Group A 12th
 *   tie:<tieId>:winner|loser
 *   champion:<stageId>                winner of a single-group stage (league table 1st)
 */
export const ties = sqliteTable("ties", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  stageId: integer("stage_id").notNull().references(() => stages.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  labelAr: text("label_ar"),
  sort: integer("sort").notNull().default(0),
  teamAId: integer("team_a_id").references(() => teams.id, { onDelete: "set null" }),
  teamBId: integer("team_b_id").references(() => teams.id, { onDelete: "set null" }),
  sourceA: text("source_a"),
  sourceB: text("source_b"),
  /** Admin decision when a tie ends level on aggregate. */
  winnerOverrideTeamId: integer("winner_override_team_id").references(() => teams.id, { onDelete: "set null" }),
});

export const fixtures = sqliteTable(
  "fixtures",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    roundId: integer("round_id").notNull().references(() => rounds.id, { onDelete: "cascade" }),
    groupId: integer("group_id").references(() => stageGroups.id, { onDelete: "cascade" }),
    tieId: integer("tie_id").references(() => ties.id, { onDelete: "cascade" }),
    homeTeamId: integer("home_team_id").references(() => teams.id, { onDelete: "cascade" }),
    awayTeamId: integer("away_team_id").references(() => teams.id, { onDelete: "cascade" }),
    homeScore: integer("home_score"),
    awayScore: integer("away_score"),
    status: text("status", { enum: ["scheduled", "live", "final"] }).notNull().default("scheduled"),
    sort: integer("sort").notNull().default(0),
    updatedAt: integer("updated_at", { mode: "timestamp" }),
  },
  (t) => [index("fixtures_round_idx").on(t.roundId), index("fixtures_tie_idx").on(t.tieId)],
);

/**
 * Rule-breaking deductions.
 *   kind=score: subtract from the team's fantasy score in `gameweek`
 *               (competitionId null = every competition that week).
 *   kind=table: subtract league points in `stageId`'s table.
 */
export const penalties = sqliteTable("penalties", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  seasonId: integer("season_id").notNull().default(1).references(() => seasons.id, { onDelete: "cascade" }),
  teamId: integer("team_id").notNull().references(() => teams.id, { onDelete: "cascade" }),
  memberId: integer("member_id").references(() => members.id, { onDelete: "set null" }),
  competitionId: integer("competition_id").references(() => competitions.id, { onDelete: "cascade" }),
  stageId: integer("stage_id").references(() => stages.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["score", "table"] }).notNull(),
  gameweek: integer("gameweek"),
  points: integer("points").notNull(),
  reason: text("reason").notNull(),
  createdAt: createdAt(),
});

/* ------------------------------------------------------------------ */
/* Admin accounts + activity log                                       */
/* ------------------------------------------------------------------ */

/** Dashboard users. "owner" = main admin: can add/remove admins. */
export const admins = sqliteTable("admins", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  username: text("username").notNull().unique(),
  displayName: text("display_name").notNull(),
  /** scrypt$<salt>$<hash> */
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ["owner", "admin"] }).notNull().default("admin"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  /** Bumped on password change / deactivation to sign out existing sessions. */
  sessionVersion: integer("session_version").notNull().default(1),
  lastLoginAt: integer("last_login_at", { mode: "timestamp" }),
  createdAt: createdAt(),
});

/** Who changed what. adminName is a snapshot so entries survive admin removal. */
export const auditLog = sqliteTable(
  "audit_log",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    at: createdAt(),
    adminId: integer("admin_id").references(() => admins.id, { onDelete: "set null" }),
    adminName: text("admin_name").notNull(),
    action: text("action").notNull(),
    detail: text("detail").notNull().default(""),
  },
  (t) => [index("audit_at_idx").on(t.at), index("audit_admin_idx").on(t.adminId)],
);

/* ------------------------------------------------------------------ */
/* FPL cache                                                           */
/* ------------------------------------------------------------------ */

/** Points per manager per gameweek (gross, before transfer cost). */
export const entryGameweeks = sqliteTable(
  "entry_gameweeks",
  {
    seasonId: integer("season_id").notNull().default(1),
    fplEntryId: integer("fpl_entry_id").notNull(),
    gameweek: integer("gameweek").notNull(),
    points: integer("points").notNull(),
    /** Points with Bench Boost / Triple Captain stripped (set only when one was played). */
    noChipPoints: integer("no_chip_points"),
    transferCost: integer("transfer_cost").notNull().default(0),
    chip: text("chip"),
    isFinal: integer("is_final", { mode: "boolean" }).notNull().default(false),
    syncedAt: integer("synced_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.seasonId, t.fplEntryId, t.gameweek] })],
);

/** Picks lock at the deadline, so they are fetched once per gameweek. */
export const entryPicks = sqliteTable(
  "entry_picks",
  {
    seasonId: integer("season_id").notNull().default(1),
    fplEntryId: integer("fpl_entry_id").notNull(),
    gameweek: integer("gameweek").notNull(),
    picksJson: text("picks_json").notNull(),
    chip: text("chip"),
    transferCost: integer("transfer_cost").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.seasonId, t.fplEntryId, t.gameweek] })],
);

export const gameweekState = sqliteTable(
  "gameweek_state",
  {
    seasonId: integer("season_id").notNull().default(1),
    gameweek: integer("gameweek").notNull(),
    liveSyncedAt: integer("live_synced_at", { mode: "timestamp" }),
    /** Every PL match of the gameweek is over (bonus confirmed): no longer live, waiting for FPL's data check. */
    endedAt: integer("ended_at", { mode: "timestamp" }),
    finalSyncedAt: integer("final_synced_at", { mode: "timestamp" }),
  },
  (t) => [primaryKey({ columns: [t.seasonId, t.gameweek] })],
);

export const syncLog = sqliteTable("sync_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  at: createdAt(),
  kind: text("kind").notNull(),
  ok: integer("ok", { mode: "boolean" }).notNull(),
  message: text("message").notNull(),
});

export type Season = typeof seasons.$inferSelect;
export type Team = typeof teams.$inferSelect;
export type Member = typeof members.$inferSelect;
export type Competition = typeof competitions.$inferSelect;
export type Stage = typeof stages.$inferSelect;
export type StageGroup = typeof stageGroups.$inferSelect;
export type Round = typeof rounds.$inferSelect;
export type Tie = typeof ties.$inferSelect;
export type Fixture = typeof fixtures.$inferSelect;
export type Penalty = typeof penalties.$inferSelect;
export type Admin = typeof admins.$inferSelect;
export type AuditEntry = typeof auditLog.$inferSelect;
