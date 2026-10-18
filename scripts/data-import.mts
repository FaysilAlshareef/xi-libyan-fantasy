/** npm run data:import -- --yes — REPLACES league data with data/*.csv (admins are untouched). */
import { existsSync, readFileSync } from "node:fs";
import { BACKUP_TABLES, importAll } from "../src/lib/backup";

if (!process.argv.includes("--yes")) {
  console.error("This replaces all league data in the database with data/*.csv. Re-run with --yes to continue.");
  process.exit(1);
}
const dir = process.env.DATA_DIR ?? "data";
const files: Record<string, string> = {};
for (const t of BACKUP_TABLES) if (existsSync(`${dir}/${t}.csv`)) files[t] = readFileSync(`${dir}/${t}.csv`, "utf8");
console.log(await importAll(files));
process.exit(0);
