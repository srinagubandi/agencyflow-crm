"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Globe, Mail, MapPin, Phone } from "lucide-react";
import Timeline from "@/components/Timeline";
import { formatCurrency } from "@/lib/utils";
import { useCrmConfig } from "@/lib/useCrmConfig";
import { CustomFieldValues } from "@/components/CustomFieldInputs";

export default function ClientDetailPage({ params }: { params: { id: string } }) {
  const [client, setClient] = useState<any>(null);
  const [missing, setMissing] = useState(false);
  const { stageLabel } = useCrmConfig();

  useEffect(() => {
    fetch(`/api/clients/${params.id}`).then(async (r) => (r.ok ? setClient(await r.json()) : setMissing(true)));
  }, [params.id]);

  if (missing) return <div className="py-16 text-center text-muted-foreground">Client not found. <Link href="/dashboard/clients" className="text-primary hover:underline">Back to clients</Link></div>;
  if (!client) return <div className="py-16 text-center text-muted-foreground">Loading…</div>;

  const open = client.deals.filter((d: any) => !["WON", "LOST"].includes(d.stage));
  return (
    <div className="space-y-5 max-w-5xl">
      <Link href="/dashboard/clients" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="w-4 h-4" />Clients</Link>
      <div>
        <h1 className="text-2xl font-bold text-foreground">{client.name}</h1>
        <div className="flex flex-wrap gap-4 mt-1 text-sm text-muted-foreground">
          {client.website && <a href={client.website} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 hover:text-primary"><Globe className="w-3.5 h-3.5" />{client.website}</a>}
          {client.phone && <span className="flex items-center gap-1"><Phone className="w-3.5 h-3.5" />{client.phone}</span>}
          {client.address && <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{client.address}</span>}
        </div>
      </div>
      <div className="grid lg:grid-cols-3 gap-5">
        <div className="space-y-5">
          {client.customFields && Object.keys(client.customFields).length > 0 && (
            <div className="bg-card border border-border rounded-xl p-5">
              <h2 className="font-semibold text-foreground mb-2">Details</h2>
              <CustomFieldValues entity="CLIENT" values={client.customFields} />
            </div>
          )}
          <div className="bg-card border border-border rounded-xl p-5">
            <h2 className="font-semibold text-foreground mb-2">Deals <span className="text-muted-foreground font-normal text-sm">({open.length} open)</span></h2>
            {client.deals.length === 0 && <p className="text-sm text-muted-foreground">No deals you can see.</p>}
            <ul className="space-y-2">
              {client.deals.map((d: any) => (
                <li key={d.id} className="flex justify-between gap-2 text-sm">
                  <Link href={`/dashboard/deals/${d.id}`} className="text-primary hover:underline truncate">{d.name}</Link>
                  <span className="text-muted-foreground shrink-0">{stageLabel(d.stage)} · {formatCurrency(d.value)}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="bg-card border border-border rounded-xl p-5">
            <h2 className="font-semibold text-foreground mb-2">Contacts</h2>
            {client.contacts.length === 0 && <p className="text-sm text-muted-foreground">No contacts yet.</p>}
            <ul className="space-y-2">
              {client.contacts.map((c: any) => (
                <li key={c.id} className="text-sm">
                  <p className="text-foreground">{c.name}{c.role && <span className="text-muted-foreground"> · {c.role}</span>}</p>
                  {c.email && <a href={`mailto:${c.email}`} className="text-xs text-muted-foreground flex items-center gap-1 hover:text-primary"><Mail className="w-3 h-3" />{c.email}</a>}
                  {c.phone && <p className="text-xs text-muted-foreground flex items-center gap-1"><Phone className="w-3 h-3" />{c.phone}</p>}
                  <div className="pl-1"><CustomFieldValues entity="CONTACT" values={c.customFields} /></div>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="lg:col-span-2"><Timeline clientId={client.id} /></div>
      </div>
    </div>
  );
}
