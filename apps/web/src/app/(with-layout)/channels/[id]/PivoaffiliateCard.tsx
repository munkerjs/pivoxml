"use client";
// Site > Tasarım > PivoAffiliate: temanın ayar şemasından (sitedeki tema sürümünün KENDİ şeması) çizilen düzenleyici.
// Bölümler sekme; alan türleri text | textarea | color | number | toggle | select | order (ana sayfa bölüm sırası +
// görünürlük). Yalnız değişen alanlar gönderilir; doğrulama temada (geçersiz değer → hiçbir şey yazılmaz).
import React from "react";
import { toast } from "sonner";
import { Loader2, Save, ArrowUp, ArrowDown, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { getPivoaffiliateState, savePivoaffiliateSettings, type PaField, type PaState } from "./pivoaffiliateActions";

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Sıra alanı: işaretli = görünür; oklarla sıra. Değer "a,b,c". */
function OrderField({ field, value, onChange }: { field: PaField; value: string; onChange: (v: string) => void }) {
  const opts = (field.options && !Array.isArray(field.options) ? field.options : {}) as Record<string, string>;
  const on = value.split(",").map((s) => s.trim()).filter((k) => k in opts);
  const keys = [...on, ...Object.keys(opts).filter((k) => !on.includes(k))];
  const emit = (list: string[], visible: string[]) => onChange(list.filter((k) => visible.includes(k)).join(","));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= keys.length) return;
    const next = [...keys];
    [next[i], next[j]] = [next[j], next[i]];
    emit(next, on);
  };
  return (
    <ol className="space-y-1.5">
      {keys.map((k, i) => (
        <li key={k} className={cn("flex items-center gap-2 rounded-md border px-3 py-2 text-sm", !on.includes(k) && "opacity-60")}>
          <Switch checked={on.includes(k)} onCheckedChange={(c) => emit(keys, c ? [...on, k] : on.filter((x) => x !== k))} aria-label={opts[k]} />
          <span className="flex-1">{opts[k]}</span>
          <Button type="button" size="icon" variant="ghost" className="size-7" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Yukarı"><ArrowUp className="size-4" /></Button>
          <Button type="button" size="icon" variant="ghost" className="size-7" disabled={i === keys.length - 1} onClick={() => move(i, 1)} aria-label="Aşağı"><ArrowDown className="size-4" /></Button>
        </li>
      ))}
    </ol>
  );
}

function FieldInput({ field, value, onChange }: { field: PaField; value: unknown; onChange: (v: unknown) => void }) {
  const id = `pa-${field.path.replace(/\./g, "-")}`;
  switch (field.type) {
    case "toggle":
      return <Switch id={id} checked={!!value} onCheckedChange={(c) => onChange(c)} />;
    case "color":
      return (
        <div className="flex items-center gap-2">
          <input id={id} type="color" className="h-9 w-12 cursor-pointer rounded border" value={String(value ?? "#000000")} onChange={(e) => onChange(e.target.value)} />
          <Input className="w-28 font-mono" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />
        </div>
      );
    case "number":
      return <Input id={id} type="number" className="w-28" min={field.min} max={field.max} value={value === undefined || value === null ? "" : String(value)} onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} />;
    case "select": {
      const opts = Array.isArray(field.options) ? field.options : [];
      return (
        <select id={id} className="h-9 rounded-md border bg-background px-2 text-sm" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)}>
          {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      );
    }
    case "order":
      return <OrderField field={field} value={String(value ?? "")} onChange={onChange} />;
    case "textarea":
      return <textarea id={id} rows={3} maxLength={field.max_len} className="w-full rounded-md border bg-background px-3 py-2 text-sm" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
    default:
      return <Input id={id} maxLength={field.max_len} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
  }
}

export function PivoaffiliateCard({ channelId }: { channelId: string }) {
  const [state, setState] = React.useState<PaState | null>(null);
  const [values, setValues] = React.useState<Record<string, unknown>>({});
  const [tab, setTab] = React.useState<string>("");
  const [saving, setSaving] = React.useState(false);

  const load = React.useCallback(async () => {
    setState(null);
    const s = await getPivoaffiliateState(channelId);
    setState(s);
    setValues(s.values);
    setTab((t) => t || s.sections[0]?.key || "");
  }, [channelId]);
  React.useEffect(() => { void load(); }, [load]);

  if (!state) return <div className="flex items-center gap-2 py-8 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</div>;
  if (!state.ok || !state.manageable) {
    return (
      <Card><CardContent className="py-4 text-sm text-muted-foreground">
        {state.error ?? state.reason ?? "PivoAffiliate bu sitede yönetilemiyor (tema etkin değil)."}
      </CardContent></Card>
    );
  }
  const changed = Object.fromEntries(Object.entries(values).filter(([k, v]) => !same(v, state.values[k])));
  const dirty = Object.keys(changed).length > 0;
  const section = state.sections.find((s) => s.key === tab) ?? state.sections[0];

  const save = async () => {
    setSaving(true);
    const r = await savePivoaffiliateSettings(channelId, changed);
    setSaving(false);
    if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi."); return; }
    toast.success(`Kaydedildi (${r.saved?.length ?? 0} alan).`);
    setState({ ...state, values: { ...state.values, ...changed } });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm text-muted-foreground">PivoAffiliate {state.version ? `v${state.version}` : ""} · ayarlar sitede saklanır; tema kendi şemasıyla doğrular.</p>
        <Button variant="outline" size="sm" onClick={() => void load()}><RefreshCw className="size-4" /> Yenile</Button>
      </div>
      <div className="flex flex-wrap gap-1.5" role="tablist">
        {state.sections.map((s) => (
          <button key={s.key} type="button" role="tab" aria-selected={s.key === section?.key} onClick={() => setTab(s.key)}
            className={cn("rounded-full border px-3 py-1 text-sm", s.key === section?.key ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>
            {s.title}
          </button>
        ))}
      </div>
      {section && (
        <Card><CardContent className="space-y-4 py-4">
          {section.fields.map((f) => (
            <div key={f.path} className={cn("grid gap-1.5", f.type === "toggle" && "flex items-center justify-between gap-4")}>
              <Label htmlFor={`pa-${f.path.replace(/\./g, "-")}`} className="text-sm font-medium">
                {f.label}{!same(values[f.path], state.values[f.path]) && <span className="ml-1 text-amber-600">•</span>}
              </Label>
              <FieldInput field={f} value={values[f.path]} onChange={(v) => setValues((p) => ({ ...p, [f.path]: v }))} />
            </div>
          ))}
        </CardContent></Card>
      )}
      <div className="sticky bottom-0 z-10 flex items-center justify-end gap-3 border-t bg-background/95 py-3 backdrop-blur">
        {dirty && <span className="mr-auto text-xs text-amber-700 dark:text-amber-400">{Object.keys(changed).length} alan değişti</span>}
        <Button onClick={save} disabled={!dirty || saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Siteye kaydet</Button>
      </div>
    </div>
  );
}
