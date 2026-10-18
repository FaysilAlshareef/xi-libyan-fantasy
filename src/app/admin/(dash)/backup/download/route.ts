import { currentAdmin } from "@/lib/auth";
import { BACKUP_TABLES, exportTable } from "@/lib/backup";

/** One table of the full backup as CSV: ?table=fixtures */
export async function GET(req: Request) {
  if (!(await currentAdmin())) return new Response("Unauthorized", { status: 401 });
  const table = new URL(req.url).searchParams.get("table") ?? "";
  if (!(BACKUP_TABLES as readonly string[]).includes(table)) return new Response("Unknown table", { status: 400 });
  const date = new Date().toISOString().slice(0, 10);
  return new Response(await exportTable(table), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${table}-${date}.csv"` },
  });
}
