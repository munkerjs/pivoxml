"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Plus, Trash2, HelpCircle, ChevronDown } from "lucide-react";
import type { RepricingRuleRow, BrandCategoryFacets } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { getRules, saveRule, removeRule, fixOrphanReprices, getScopeFacets } from "./actions";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm";

function effectLabel(type: string, value: string): string {
  if (type === "close_on_removal") return "kaldırılırsa kapat";
  if (type === "percent_below") return `rakip %${value} altı`;
  if (type === "percent_above") return `rakip %${value} üstü`;
  if (type === "fixed_above") return `rakip +${value}₺`;
  return `rakip −${value}₺`;
}

export function Rules() {
  const [rows, setRows] = React.useState<RepricingRuleRow[] | null>(null);
  const [edit, setEdit] = React.useState<RepricingRuleRow | null | "new">(null);
  const [fixing, setFixing] = React.useState(false);
  const load = React.useCallback(async () => setRows(await getRules()), []);
  React.useEffect(() => { load(); }, [load]);
  const runFixOrphans = async () => {
    setFixing(true);
    const r = await fixOrphanReprices();
    setFixing(false);
    if (r.ok) toast.success(r.reverted ? `${r.reverted} üründe takılı fiyat temizlendi, baz fiyata dönüldü ve sitelere gönderildi.` : "Takılı (yetim) fiyat bulunamadı.");
    else toast.error("İşlem başarısız");
  };
  if (rows === null) return <div className="flex justify-center py-8"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Repricing Kuralları</h3>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" disabled={fixing} onClick={runFixOrphans} title="Kuralı silinmiş ürünlerde takılı kalan repriced fiyatları temizler; baz fiyata döner ve sitelere gönderir.">{fixing ? <Loader2 className="size-4 animate-spin" /> : null} Yetim Fiyatları Temizle</Button>
          <Button size="sm" variant="outline" onClick={() => setEdit("new")}><Plus className="size-4" /> Kural</Button>
        </div>
      </div>
      <Handbook />
      {rows.length === 0 ? <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">Kural yok.</p> : (
        <div className="divide-y rounded-lg border">
          {rows.map((r) => (
            <div key={r.id} className="flex items-center justify-between p-3 text-sm">
              <div><span className="font-medium">{r.name}</span> <span className="text-muted-foreground">— {r.scope === "all" ? "tüm ürünler" : r.scope === "product" ? "ürün bazlı" : `${r.scope === "brand" ? "marka" : "kategori"}: ${r.scopeValue}`} · {effectLabel(r.effectType, r.effectValue)}{r.effectType !== "close_on_removal" && ` · min marj %${r.minMarginPct}`}</span></div>
              <div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => setEdit(r)}>Düzenle</Button><Button size="sm" variant="ghost" onClick={async () => { const res = await removeRule(r.id); if (res.reverted) toast.success(`Kural silindi — ${res.reverted} ürün baz fiyata döndü.`); load(); }}><Trash2 className="size-4" /></Button></div>
            </div>
          ))}
        </div>
      )}
      <Modal open={edit !== null} onClose={() => setEdit(null)} title="Repricing Kuralı" className="max-w-lg">
        {edit !== null && <RuleForm row={edit === "new" ? null : edit} onDone={() => { setEdit(null); load(); }} />}
      </Modal>
    </div>
  );
}

/** Repricing kurallarının nasıl çalıştığını anlatan açılır kılavuz. */
function Handbook() {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="rounded-lg border bg-muted/20">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 p-3 text-left text-sm font-medium">
        <HelpCircle className="size-4 text-primary" /> Repricing nasıl çalışır? <ChevronDown className={`ml-auto size-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="space-y-2 border-t p-3 text-sm text-muted-foreground">
          <p>Rakip sitelerden çekilen fiyatlara göre <strong>satış fiyatınızı otomatik ayarlar</strong>. Her çekimde bir ürünün <strong>en düşük rakip fiyatı</strong> bulunur ve eşleşen kural uygulanır.</p>
          <ul className="ml-4 list-disc space-y-1">
            <li><strong>Kapsam:</strong> Tüm ürünler, ya da belirli bir <strong>Marka</strong>/<strong>Kategori</strong>. Marka/Kategori seçtiğinizde değeri sistemdeki ürünlerden öneri olarak gelir.</li>
            <li><strong>Aksiyon — Rakibin % altı:</strong> Hedef = rakip × (1 − %/100). Ör. rakip 100₺, %5 → 95₺.</li>
            <li><strong>Aksiyon — Rakip − ₺:</strong> Hedef = rakip − sabit tutar. Ör. rakip 100₺, −8 → 92₺.</li>
            <li><strong>Min. Marj %:</strong> Güvenlik tabanı. Fiyat, net maliyet × (1 + marj/100) değerinin <strong>altına inmez</strong> (zararına satışı engeller).</li>
            <li><strong>Rakip sizden pahalıysa</strong> fiyatınıza dokunulmaz (yükseltmez).</li>
          </ul>
          <p className="text-xs">Örnek: net maliyet 80₺, min marj %10 → taban 88₺. Rakip 100₺, kural &quot;%5 altı&quot; → hedef 95₺ (tabandan yüksek, uygulanır). Rakip 90₺ olsaydı hedef 85,5₺ &lt; 88₺ taban → fiyat 88₺&apos;de kalır.</p>
        </div>
      )}
    </div>
  );
}

function RuleForm({ row, onDone }: { row: RepricingRuleRow | null; onDone: () => void }) {
  const [f, setF] = React.useState({
    name: row?.name ?? "", scope: row?.scope ?? "all", scopeValue: row?.scopeValue ?? "",
    effectType: row?.effectType ?? "percent_below", effectValue: row?.effectValue ?? "5", minMarginPct: row?.minMarginPct ?? "10", isActive: row?.isActive ?? true,
  });
  const [facets, setFacets] = React.useState<BrandCategoryFacets>({ brands: [], categories: [] });
  React.useEffect(() => { getScopeFacets().then(setFacets); }, []);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));
  const submit = async () => {
    if (!f.name.trim()) { toast.error("Ad gerekli"); return; }
    const r = await saveRule(row?.id ?? null, { name: f.name.trim(), scope: f.scope as "all", scopeValue: f.scope === "all" ? null : f.scopeValue, effectType: f.effectType as "percent_below", effectValue: f.effectValue, minMarginPct: f.minMarginPct, isActive: f.isActive });
    if (r.ok) { toast.success("Kaydedildi"); onDone(); } else toast.error("Kaydedilemedi");
  };
  return (
    <div className="space-y-3">
      <div className="space-y-1.5"><Label>Ad *</Label><Input value={f.name} onChange={(e) => set("name", e.target.value)} /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5"><Label>Kapsam</Label>
          {f.scope === "product" ? (
            // Ürün bazlı kural (Karşılaştırma'dan "Kural Oluştur" ile). scopeValue = ürün id'si — kullanıcıya UUID gösterme.
            <select className={sel} value="product" disabled><option value="product">Ürün bazlı (tek ürün)</option></select>
          ) : (
            <select className={sel} value={f.scope} onChange={(e) => set("scope", e.target.value as "all")}><option value="all">Tüm ürünler</option><option value="brand">Marka</option><option value="category">Kategori</option></select>
          )}
        </div>
        {(f.scope === "brand" || f.scope === "category") && (
          <div className="space-y-1.5">
            <Label>{f.scope === "brand" ? "Marka" : "Kategori"} (sistemden seç)</Label>
            <Input list="scope-values" value={f.scopeValue} onChange={(e) => set("scopeValue", e.target.value)} placeholder={f.scope === "brand" ? "ör. Faber-Castell" : "ör. Kalem"} />
            <datalist id="scope-values">{(f.scope === "brand" ? facets.brands : facets.categories).map((v) => <option key={v} value={v} />)}</datalist>
          </div>
        )}
        {f.scope === "product" && <div className="flex items-end pb-2 text-xs text-muted-foreground">Bu kural tek bir ürüne bağlıdır (kuraldaki üründe uygulanır).</div>}
        <div className="space-y-1.5"><Label>Aksiyon</Label><select className={sel} value={f.effectType} onChange={(e) => set("effectType", e.target.value as "percent_below")}><option value="percent_below">Rakibin % altı</option><option value="fixed_below">Rakip − ₺</option></select></div>
        <div className="space-y-1.5"><Label>{f.effectType === "percent_below" ? "% değer" : "₺ değer"}</Label><Input type="number" step="0.01" value={f.effectValue} onChange={(e) => set("effectValue", e.target.value)} /></div>
        <div className="space-y-1.5"><Label>Min. Marj %</Label><Input type="number" step="0.01" value={f.minMarginPct} onChange={(e) => set("minMarginPct", e.target.value)} /></div>
        <div className="flex items-end pb-2"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.isActive} onChange={(e) => set("isActive", e.target.checked)} className="size-4" /> Aktif</label></div>
      </div>
      <div className="flex justify-end gap-2 border-t pt-3"><Button variant="outline" onClick={onDone}>Vazgeç</Button><Button onClick={submit}>Kaydet</Button></div>
    </div>
  );
}
