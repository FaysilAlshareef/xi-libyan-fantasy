/** Cheap endpoint for the host's health check and uptime pings; touches no database. */
export function GET() {
  return Response.json({ ok: true });
}
