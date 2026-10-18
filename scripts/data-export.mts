/** npm run data:export — writes data/<table>.csv (commit them to keep a versioned backup). */
import { mkdirSync, writeFileSync } from "node:fs";
import { exportAll } from "../src/lib/backup";

const files = await exportAll();
const dir = process.env.DATA_DIR ?? "data";
mkdirSync(dir, { recursive: true });
for (const [t, csv] of Object.entries(files)) {
  writeFileSync(`${dir}/${t}.csv`, csv);
  console.log(`${dir}/${t}.csv  ${csv.split("\r\n").length - 2} rows`);
}
process.exit(0);
