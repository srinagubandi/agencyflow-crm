/**
 * Calendar links that need no Google or Microsoft setup: a Google Calendar
 * "create event" URL and an .ics file (Outlook, Apple Calendar, anything else).
 */
export type CalEvent = { title: string; details?: string; location?: string; guests?: string[] } & (
  | { allDay: true; date: string } // YYYY-MM-DD
  | { allDay?: false; start: Date; minutes: number }
);

const ymd = (d: string) => d.replace(/-/g, "");
const nextDay = (d: string) => { const t = new Date(d + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };
const utc = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const span = (e: CalEvent) => (e.allDay ? [ymd(e.date), ymd(nextDay(e.date))] : [utc(e.start), utc(new Date(e.start.getTime() + e.minutes * 60_000))]);

export function googleCalendarUrl(e: CalEvent) {
  const [a, b] = span(e);
  const q = new URLSearchParams({ action: "TEMPLATE", text: e.title.slice(0, 200), dates: `${a}/${b}` });
  if (e.details) q.set("details", e.details.slice(0, 1500));
  if (e.location) q.set("location", e.location);
  const seen = new Set<string>();
  const guests = (e.guests ?? []).map((g) => g.trim()).filter((g) => /^[^\s@,]+@[^\s@,]+$/.test(g) && !seen.has(g.toLowerCase()) && !!seen.add(g.toLowerCase()));
  if (guests.length) q.set("add", guests.join(","));
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

// RFC 5545 text escaping and 75-octet line folding.
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const bytes = (s: string) => new TextEncoder().encode(s).length;
const fold = (line: string) => {
  const out: string[] = [];
  let rest = line;
  while (bytes(rest) > 75) {
    let n = 75;
    while (bytes(rest.slice(0, n)) > 75) n--;
    out.push(rest.slice(0, n));
    rest = " " + rest.slice(n);
  }
  out.push(rest);
  return out.join("\r\n");
};

export function icsFile(e: CalEvent & { uid: string }, now = new Date()) {
  const [a, b] = span(e);
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//CRM//Calendar//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT",
    `UID:${e.uid}`, `DTSTAMP:${utc(now)}`,
    e.allDay ? `DTSTART;VALUE=DATE:${a}` : `DTSTART:${a}`,
    e.allDay ? `DTEND;VALUE=DATE:${b}` : `DTEND:${b}`,
    `SUMMARY:${esc(e.title)}`,
    ...(e.details ? [`DESCRIPTION:${esc(e.details)}`] : []),
    ...(e.location ? [`LOCATION:${esc(e.location)}`] : []),
    "END:VEVENT", "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** Browser-only: downloads an .ics file. */
export function downloadIcs(e: CalEvent & { uid: string }, filename: string) {
  const blob = new Blob([icsFile(e)], { type: "text/calendar;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename.replace(/[^a-z0-9.-]+/gi, "-");
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
