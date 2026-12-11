"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

export default function NotificationBell() {
  const [data, setData] = useState<{ items: any[]; unread: number }>({ items: [], unread: 0 });
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    fetch("/api/notifications").then((r) => (r.ok ? r.json() : null)).then((d) => d && setData(d)).catch(() => {});
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const markAll = async () => {
    await fetch("/api/notifications", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ all: true }) });
    load();
  };
  const markOne = (id: string) =>
    fetch("/api/notifications", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [id] }) }).then(load);

  return (
    <div className="relative" ref={ref}>
      <button aria-label={`Notifications${data.unread ? ` (${data.unread} unread)` : ""}`} onClick={() => setOpen((o) => !o)} className="relative p-2 rounded-lg hover:bg-accent">
        <Bell className="w-4 h-4 text-muted-foreground" />
        {data.unread > 0 && <span data-testid="unread-count" className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-destructive text-white text-[10px] font-bold flex items-center justify-center">{data.unread > 9 ? "9+" : data.unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-80 max-w-[90vw] bg-card border border-border rounded-xl shadow-xl z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-border">
            <span className="text-sm font-semibold">Notifications</span>
            {data.unread > 0 && <button onClick={markAll} className="text-xs text-primary hover:underline">Mark all read</button>}
          </div>
          <div className="max-h-96 overflow-y-auto divide-y divide-border">
            {data.items.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">You're all caught up</p>}
            {data.items.map((n) => {
              const body = (
                <div className={`px-4 py-3 text-sm ${n.readAt ? "" : "bg-primary/5"}`}>
                  <p className={n.readAt ? "text-muted-foreground" : "font-medium text-foreground"}>{n.title}</p>
                  {n.body && <p className="text-xs text-muted-foreground mt-0.5">{n.body}</p>}
                  <p className="text-[10px] text-muted-foreground mt-1">{formatDistanceToNow(new Date(n.createdAt), { addSuffix: true })}</p>
                </div>
              );
              return n.link
                ? <Link key={n.id} href={n.link} onClick={() => { setOpen(false); if (!n.readAt) markOne(n.id); }} className="block hover:bg-accent">{body}</Link>
                : <div key={n.id} onClick={() => !n.readAt && markOne(n.id)}>{body}</div>;
            })}
          </div>
        </div>
      )}
    </div>
  );
}
