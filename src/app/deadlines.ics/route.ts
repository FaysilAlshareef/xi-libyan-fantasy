import { getBootstrap } from "@/lib/fpl";

/** Every FPL deadline still to come as a calendar (subscribe or import), each with reminders 24 h and 2 h before. */
export async function GET() {
  const boot = await getBootstrap();
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const now = new Date();
  const events = boot.events.filter((e) => new Date(e.deadline_time) > now).map((e) => {
    const at = new Date(e.deadline_time);
    const end = new Date(at.getTime() + 15 * 60_000);
    return [
      "BEGIN:VEVENT",
      `UID:fpl-deadline-${e.id}@xi-libyan-fantasy`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART:${stamp(at)}`,
      `DTEND:${stamp(end)}`,
      `SUMMARY:FPL GW${e.id} deadline · XI Libyan Fantasy`,
      "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:FPL GW${e.id} deadline in 24 hours`, "TRIGGER:-PT24H", "END:VALARM",
      "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:FPL GW${e.id} deadline in 2 hours`, "TRIGGER:-PT2H", "END:VALARM",
      "END:VEVENT",
    ].join("\r\n");
  });
  const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//XI Libyan Fantasy//Deadlines//EN", "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:FPL deadlines · XI Libyan Fantasy", ...events, "END:VCALENDAR"].join("\r\n");
  return new Response(body, {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="fpl-deadlines.ics"', "Cache-Control": "public, max-age=3600" },
  });
}
