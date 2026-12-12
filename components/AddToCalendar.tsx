"use client";
import { useEffect, useRef, useState } from "react";
import { CalendarPlus } from "lucide-react";
import { CalEvent, downloadIcs, googleCalendarUrl } from "@/lib/calendar";

/** "Add to calendar" menu: Google Calendar (opens a prefilled event) or an .ics file for Outlook/Apple. */
export default function AddToCalendar({ event, uid, label = "Add to calendar", className = "" }: { event: CalEvent; uid: string; label?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, []);
  return (
    <div ref={ref} className={`relative inline-block ${className}`}>
      <button type="button" onClick={() => setOpen((o) => !o)} className="text-xs text-primary hover:underline flex items-center gap-1" aria-haspopup="menu">
        <CalendarPlus className="w-3.5 h-3.5" />{label}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-1 w-48 bg-card border border-border rounded-lg shadow-lg py-1 text-sm">
          <a role="menuitem" href={googleCalendarUrl(event)} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)} className="block px-3 py-1.5 hover:bg-accent">Google Calendar</a>
          <button role="menuitem" type="button" onClick={() => { downloadIcs({ ...event, uid }, `${event.title}.ics`); setOpen(false); }} className="block w-full text-left px-3 py-1.5 hover:bg-accent">Outlook / Apple (.ics)</button>
        </div>
      )}
    </div>
  );
}
