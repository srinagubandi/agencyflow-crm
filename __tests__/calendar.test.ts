import { googleCalendarUrl, icsFile } from "@/lib/calendar";

describe("calendar links", () => {
  it("all-day event spans to the next day, across month/year ends", () => {
    const u = new URL(googleCalendarUrl({ title: "Call", allDay: true, date: "2026-12-31" }));
    expect(u.searchParams.get("dates")).toBe("20261231/20270101");
    expect(u.searchParams.get("action")).toBe("TEMPLATE");
  });

  it("timed event uses UTC start and end", () => {
    const u = new URL(googleCalendarUrl({ title: "Meet", start: new Date("2026-12-12T10:00:00Z"), minutes: 30 }));
    expect(u.searchParams.get("dates")).toBe("20261212T100000Z/20261212T103000Z");
  });

  it("keeps only valid guest emails", () => {
    const u = new URL(googleCalendarUrl({ title: "x", allDay: true, date: "2026-01-01", guests: ["a@b.com", "bad", "c d@e.com", "x@y.io,z@w.io", "ok@test.co", "A@B.com", " ok@test.co "] }));
    expect(u.searchParams.get("add")).toBe("a@b.com,ok@test.co");
    const none = new URL(googleCalendarUrl({ title: "x", allDay: true, date: "2026-01-01", guests: ["bad"] }));
    expect(none.searchParams.has("add")).toBe(false);
  });

  it("ics escapes commas, semicolons, backslashes and newlines", () => {
    const ics = icsFile({ uid: "u1", title: "A, B; C\\D", details: "line1\nline2", allDay: true, date: "2026-03-01" }, new Date("2026-01-01T00:00:00Z"));
    expect(ics).toContain("SUMMARY:A\\, B\\; C\\\\D");
    expect(ics).toContain("DESCRIPTION:line1\\nline2");
    expect(ics).toContain("DTSTART;VALUE=DATE:20260301");
    expect(ics).toContain("DTEND;VALUE=DATE:20260302");
    expect(ics).toContain("DTSTAMP:20260101T000000Z");
    expect(ics.endsWith("\r\n")).toBe(true);
  });

  it("ics folds lines to 75 bytes, including multi-byte text", () => {
    const ics = icsFile({ uid: "u2", title: "é".repeat(100) + "x".repeat(100), start: new Date("2026-01-01T09:00:00Z"), minutes: 60 });
    const enc = new TextEncoder();
    for (const line of ics.split("\r\n")) expect(enc.encode(line).length).toBeLessThanOrEqual(75);
    const unfolded = ics.replace(/\r\n /g, "");
    expect(unfolded).toContain("SUMMARY:" + "é".repeat(100) + "x".repeat(100));
    expect(unfolded).toContain("DTEND:20260101T100000Z");
  });
});
