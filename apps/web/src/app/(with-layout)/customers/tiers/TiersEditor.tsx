"use client";
import React from "react";
import { toast } from "sonner";
import { Plus, Save, Trash2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { DEFAULT_TIERS, tierScopeLabel, type CustomerTier, type CustomerTiersConfig } from "@/lib/customers/tiers";
import { saveCustomerTiers, type TierPushResult } from "../actions";

/** Virgül/satır ile girilen liste + öneri (datalist). */
function ListInput({ value, onChange, suggestions, placeholder, id }: { value: string[]; onChange: (v: string[]) => void; suggestions: string[]; placeholder: string; id: string }) {
  const [draft, setDraft] = React.useState("");
  const add = (raw: string) => {
    const parts = raw.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean);
    if (parts.length) onChange([...new Set([...value, ...parts])]);
    setDraft("");
  };
  return (
    <div>
      <div className="mb-1 flex flex-wrap gap-1">
        {value.map((v) => (
          <span key={v} className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 text-xs">
            {v}<button type="button" className="text-muted-foreground hover:text-destructive" onClick={() => onChange(value.filter((x) => x !== v))}>×</button>
          </span>
        ))}
      </div>
      <Input list={id} value={draft} placeholder={placeholder} onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(draft); } }} onBlur={() => draft && add(draft)} />
      <datalist id={id}>{suggestions.slice(0, 3000).map((s) => <option key={s} value={s} />)}</datalist>
    </div>
  );
}

export function TiersEditor({ initial, brands, categories }: { initial: CustomerTiersConfig; brands: string[]; categories: string[] }) {
  const [tiers, setTiers] = React.useState<CustomerTier[]>(initial.tiers.length ? initial.tiers : DEFAULT_TIERS);
  const [saving, setSaving] = React.useState(false);
  const [sites, setSites] = React.useState<TierPushResult[] | null>(null);
  const counts = React.useMemo(() => {
    const m: Record<string, number> = {};
    for (const t of Object.values(initial.assignments)) m[t] = (m[t] ?? 0) + 1;
    return m;
  }, [initial.assignments]);
  const patch = (i: number, p: Partial<CustomerTier>) => setTiers((ts) => ts.map((t, j) => (j === i ? { ...t, ...p } : t)));
  const addTier = () => {
    const used = new Set(tiers.map((t) => t.id));
    let n = tiers.length + 1;
    while (used.has(`t${n}`)) n++;
    setTiers((ts) => [...ts, { id: `t${n}`, name: `Müşteri Tipi ${n}`, percent: 0, all: true, categories: [], brands: [], skus: [] }]);
  };
  const save = async () => {
    setSaving(true);
    try {
      const r = await saveCustomerTiers({ tiers });
      if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi"); return; }
      if (r.config) setTiers(r.config.tiers);
      setSites(r.sites ?? []);
      const bad = (r.sites ?? []).filter((s) => !s.ok).length;
      if (bad) toast.warning(`Kaydedildi; ${bad} siteye gönderilemedi.`); else toast.success("Kaydedildi ve sitelere gönderildi.");
    } catch { toast.error("Kaydedilemedi (bağlantı hatası). Sayfayı yenileyip tekrar deneyin."); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-3">
      {tiers.map((t, i) => (
        <div key={t.id} className="rounded-lg border bg-card p-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[200px] flex-1"><Label className="mb-1 block text-xs">Tip adı</Label>
              <Input value={t.name} onChange={(e) => patch(i, { name: e.target.value })} /></div>
            <div className="w-28"><Label className="mb-1 block text-xs">İndirim (%)</Label>
              <Input type="number" min={0} max={90} step={0.5} value={t.percent} onChange={(e) => patch(i, { percent: Number(e.target.value) })} /></div>
            <div className="flex items-center gap-2 pb-2"><Switch checked={t.all} onCheckedChange={(v) => patch(i, { all: v })} /><span className="text-sm">Tüm ürünlerde</span></div>
            <div className="pb-2 text-xs text-muted-foreground">{counts[t.id] ?? 0} müşteri · {tierScopeLabel(t)}</div>
            <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => setTiers((ts) => ts.filter((_, j) => j !== i))}
              title={counts[t.id] ? "Silinirse bu tipe atanmış müşterilerin ataması kalkar" : "Sil"}><Trash2 className="size-4" /></Button>
          </div>
          {!t.all && (
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              <div><Label className="mb-1 block text-xs">Kategoriler (alt kategoriler dahil)</Label>
                <ListInput id={`cat-${t.id}`} value={t.categories} onChange={(v) => patch(i, { categories: v })} suggestions={categories} placeholder="Kategori adı yazın, Enter" /></div>
              <div><Label className="mb-1 block text-xs">Markalar</Label>
                <ListInput id={`br-${t.id}`} value={t.brands} onChange={(v) => patch(i, { brands: v })} suggestions={brands} placeholder="Marka adı yazın, Enter" /></div>
              <div><Label className="mb-1 block text-xs">Ürünler (SKU)</Label>
                <ListInput id={`sku-${t.id}`} value={t.skus} onChange={(v) => patch(i, { skus: v })} suggestions={[]} placeholder="SKU'ları virgülle yapıştırın" /></div>
            </div>
          )}
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" onClick={addTier}><Plus className="size-4" /> Tip ekle</Button>
        <Button type="button" onClick={save} disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet ve sitelere gönder</Button>
      </div>
      {sites && (
        <div className="rounded-lg border bg-card p-3 text-sm">
          {sites.length === 0 ? <div className="text-muted-foreground">Gönderilecek WooCommerce sitesi yok.</div> : sites.map((s) => (
            <div key={s.site} className={s.ok ? "text-emerald-700" : "text-amber-700"}>{s.site}: {s.note}</div>
          ))}
        </div>
      )}
    </div>
  );
}
