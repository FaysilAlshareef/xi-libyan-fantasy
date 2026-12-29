/**
 * Full data snapshot as CSV — one file per table, exact ids, so a restore is identical.
 * NULL is written as \N; everything else is the raw stored value (numbers, unix timestamps, text).
 * Admin accounts are never exported (password hashes stay out of files / git).
 * FPL caches that can be re-fetched during the season (entry_picks, sync_log) are skipped, but
 * entry_gameweeks IS kept: once a season ends FPL no longer serves per-gameweek history.
 */
import { client } from "@/db";
import { parseTable, toCsv } from "./csv";

/** Insert order (parents first). Restore deletes in reverse. */
export const BACKUP_TABLES = [
  "seasons", "teams", "members", "competitions", "stages", "stage_groups", "group_teams",
  "rounds", "ties", "fixtures", "penalties", "entry_gameweeks", "gameweek_state", "audit_log",
  "transfer_windows", "transfers", "hit_violations", "fixture_lineups", "fpl_profiles",
] as const;

const NULL = "\\N";

async function tableExists(name: string) {
  const r = await client.execute({ sql: "select name from sqlite_master where type='table' and name=?", args: [name] });
  return r.rows.length > 0;
}

export async function exportTable(name: string): Promise<string> {
  const cols = (await client.execute(`pragma table_info(${name})`)).rows.map((r) => String(r.name));
  const rows = (await client.execute(`select * from ${name} order by rowid`)).rows;
  return toCsv(cols, rows.map((r) => cols.map((c) => (r[c] === null || r[c] === undefined ? NULL : String(r[c])))));
}

export async function exportAll(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const t of BACKUP_TABLES) if (await tableExists(t)) out[t] = await exportTable(t);
  return out;
}

/** Replace the listed tables with the CSV contents. Runs in one transaction; all or nothing. */
export async function importAll(files: Record<string, string>): Promise<Record<string, number>> {
  const present = BACKUP_TABLES.filter((t) => files[t] !== undefined);
  const counts: Record<string, number> = {};
  // Admin accounts are not part of a backup: audit rows keep the name but lose the link if the admin is missing here.
  const adminIds = new Set((await client.execute("select id from admins")).rows.map((r) => String(r.id)));
  const tx = await client.transaction("write");
  try {
    for (const t of [...present].reverse()) await tx.execute(`delete from ${t}`);
    for (const t of present) {
      const { headers, rows } = parseTable(files[t]);
      const live = (await tx.execute(`pragma table_info(${t})`)).rows.map((r) => String(r.name));
      const cols = headers.filter((h) => live.includes(h));
      const sql = `insert into ${t} (${cols.map((c) => `"${c}"`).join(",")}) values (${cols.map(() => "?").join(",")})`;
      for (const r of rows) {
        await tx.execute({
          sql,
          args: cols.map((c) => {
            const v = r.cells[c] === NULL ? null : r.cells[c];
            return t === "audit_log" && c === "admin_id" && v !== null && !adminIds.has(v) ? null : v;
          }),
        });
      }
      counts[t] = rows.length;
    }
    await tx.commit();
  } catch (e) {
    await tx.rollback();
    throw e;
  }
  return counts;
}
