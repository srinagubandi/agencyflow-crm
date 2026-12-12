"use client";
import { FieldDef, useCrmConfig } from "@/lib/useCrmConfig";

const input = "mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring";

/** Form inputs for an entity's custom fields. `values` is keyed by field key. */
export function CustomFieldInputs({ entity, values, onChange }: { entity: FieldDef["entity"]; values: Record<string, any>; onChange: (v: Record<string, any>) => void }) {
  const { customFields } = useCrmConfig();
  const fields = customFields.filter((f) => f.entity === entity);
  if (fields.length === 0) return null;
  const set = (k: string, v: any) => onChange({ ...values, [k]: v });
  return (
    <div className="grid grid-cols-2 gap-3" data-testid="custom-fields">
      {fields.map((f) => {
        const id = `cf-${entity}-${f.key}`;
        const v = values?.[f.key];
        const label = <label htmlFor={id} className="text-xs font-medium text-muted-foreground">{f.label}{f.required ? " *" : ""}</label>;
        if (f.type === "CHECKBOX") {
          return (
            <div key={f.key} className="flex items-center gap-2 pt-5">
              <input id={id} type="checkbox" checked={v === true} onChange={(e) => set(f.key, e.target.checked)} />
              {label}
            </div>
          );
        }
        return (
          <div key={f.key} className={f.type === "TEXT" ? "col-span-2" : ""}>
            {label}
            {f.type === "SELECT" ? (
              <select id={id} required={f.required} className={input} value={v ?? ""} onChange={(e) => set(f.key, e.target.value)}>
                <option value="">—</option>
                {/* Keep a value that was removed from the options so it isn't silently lost. */}
                {v && !f.options.includes(v) && <option value={v}>{v}</option>}
                {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : (
              <input id={id} required={f.required} className={input} type={f.type === "NUMBER" ? "number" : f.type === "DATE" ? "date" : "text"} step={f.type === "NUMBER" ? "any" : undefined}
                value={v ?? ""} onChange={(e) => set(f.key, e.target.value)} />
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Read-only list of an entity's custom field values. */
export function CustomFieldValues({ entity, values }: { entity: FieldDef["entity"]; values: Record<string, any> | null | undefined }) {
  const { customFields } = useCrmConfig();
  const shown = customFields.filter((f) => f.entity === entity && values?.[f.key] !== undefined && values?.[f.key] !== null && values?.[f.key] !== "");
  if (shown.length === 0) return null;
  return (
    <>
      {shown.map((f) => (
        <div key={f.key} className="flex justify-between gap-3 py-1.5 text-sm border-b border-border last:border-0" data-testid="custom-field-value">
          <span className="text-muted-foreground">{f.label}</span>
          <span className="text-foreground text-right">{f.type === "CHECKBOX" ? (values![f.key] ? "Yes" : "No") : String(values![f.key])}</span>
        </div>
      ))}
    </>
  );
}
