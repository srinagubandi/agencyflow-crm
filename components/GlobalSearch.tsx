"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Search, Loader2 } from "lucide-react";

type Hit = { key: string; group: string; title: string; sub?: string; href: string };

export default function GlobalSearch() {
  const router = useRouter();
  const { data: session } = useSession();
  const role = (session?.user as any)?.role ?? "";
  const staff = role === "ADMIN" || role === "SALES_REP";
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  // "/" focuses search from anywhere outside a text field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) && !t.isContentEditable) { e.preventDefault(); input.current?.focus(); }
    };
    const onClick = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onClick);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("mousedown", onClick); };
  }, []);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setHits([]); setLoading(false); return; }
    setLoading(true);
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctl.signal });
        if (!r.ok) throw new Error();
        const d = await r.json();
        const list: Hit[] = [
          ...d.deals.map((x: any) => ({ key: "d" + x.id, group: "Deals", title: x.name, sub: `${x.client?.name ?? ""} · ${x.stage.toLowerCase()}`, href: staff ? `/dashboard/deals/${x.id}` : "/dashboard/deals" })),
          ...d.clients.map((x: any) => ({ key: "c" + x.id, group: "Clients", title: x.name, sub: x.website ?? "", href: staff ? `/dashboard/clients/${x.id}` : "/dashboard/deals" })),
          ...d.contacts.map((x: any) => ({ key: "p" + x.id, group: "Contacts", title: x.name, sub: [x.email, x.client?.name].filter(Boolean).join(" · "), href: `/dashboard/clients/${x.client.id}` })),
          ...d.leads.map((x: any) => ({ key: "l" + x.id, group: "Leads", title: x.companyName, sub: x.status.toLowerCase(), href: "/dashboard/leads" })),
          ...d.partners.map((x: any) => ({ key: "r" + x.id, group: "Partners", title: x.name, href: "/dashboard/partners" })),
        ];
        setHits(list); setActive(0); setOpen(true);
      } catch { /* aborted or failed: keep previous results */ }
      setLoading(false);
    }, 200);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q, staff]);

  const go = (h: Hit) => { setOpen(false); setQ(""); router.push(h.href); };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, hits.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter" && hits[active]) { e.preventDefault(); go(hits[active]); }
    else if (e.key === "Escape") { setOpen(false); input.current?.blur(); }
  };

  let lastGroup = "";
  return (
    <div ref={box} className="relative w-full max-w-md">
      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
      <input
        ref={input} value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => hits.length && setOpen(true)} onKeyDown={onKeyDown}
        placeholder="Search…  ( / )" aria-label="Search"
        className="w-full pl-8 pr-8 h-9 border border-input rounded-lg text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring"
      />
      {loading && <Loader2 className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-muted-foreground" />}
      {open && q.trim().length >= 2 && !loading && (
        <div className="absolute z-50 mt-1 w-full bg-card border border-border rounded-lg shadow-lg max-h-96 overflow-y-auto" role="listbox" data-testid="search-results">
          {hits.length === 0 && <p className="p-3 text-sm text-muted-foreground">No matches</p>}
          {hits.map((h, i) => {
            const header = h.group !== lastGroup ? (lastGroup = h.group) : null;
            return (
              <div key={h.key}>
                {header && <p className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{header}</p>}
                <button
                  role="option" aria-selected={i === active} onMouseEnter={() => setActive(i)} onClick={() => go(h)}
                  className={`w-full text-left px-3 py-1.5 text-sm ${i === active ? "bg-accent" : ""}`}
                >
                  <span className="text-foreground">{h.title}</span>
                  {h.sub && <span className="block text-xs text-muted-foreground truncate">{h.sub}</span>}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
