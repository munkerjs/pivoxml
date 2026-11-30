"use client";
// Kart > Toplu & Kurumsal Sipariş: ürün sayfasındaki "Kurumsal / toplu alım" kartı bu üründe nasıl görünsün.
// Kendi Kaydet'i var; kartın <form>'u İÇİNDE → düğmeler type="button", Enter formu göndermez.
// Siteye Woo meta `_pm_bulk` ile gider; Pivomart teması ≥0.2.44 okur (diğer temalarda etkisiz).
import React from "react";
import { toast } from "sonner";
import { Loader2, Package, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { bulkOrderUrlError, type BulkMode, type BulkOrder } from "@/lib/bulkOrder/schema";
import { getBulkOrderAction, saveBulkOrderAction } from "./bulkOrderActions";

const MODES: { value: BulkMode; title: string; hint: string }[] = [
  { value: "default", title: "Site ayarını kullan", hint: "Sitenin Pivomart > Satın alma ayarı ne diyorsa o. Aşağıdaki boş olmayan alanlar yine bu ürüne özel uygulanır." },
  { value: "show", title: "Bu üründe göster", hint: "Sitede kart kapalı olsa da bu ürün sayfasında görünür." },
  { value: "hide", title: "Bu üründe gizle", hint: "Bu ürün sayfasında kart görünmez." },
];
type Form = { mode: BulkMode; label: string; text: string; url: string; minQty: string; wa: string };
const toForm = (b: BulkOrder | null): Form => ({ mode: b?.mode ?? "default", label: b?.label ?? "", text: b?.text ?? "", url: b?.url ?? "", minQty: b?.minQty ? String(b.minQty) : "", wa: b?.wa ?? "" });

export function BulkOrderTab({ mscId, productName }: { mscId: string; productName: string }) {
  const [f, setF] = React.useState<Form | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [dirty, setDirty] = React.useState(false);
  React.useEffect(() => { getBulkOrderAction(mscId).then((b) => setF(toForm(b))).catch(() => setF(toForm(null))); }, [mscId]);
  const set = (p: Partial<Form>) => { setDirty(true); setF((x) => (x ? { ...x, ...p } : x)); };

  const save = async () => {
    if (!f) return;
    const err = bulkOrderUrlError(f.url);
    if (err) { toast.error(err); return; }
    setSaving(true);
    try {
      const r = await saveBulkOrderAction(mscId, { ...f, minQty: parseInt(f.minQty) || undefined });
      if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi."); return; }
      setF(toForm(r.config ?? null)); setDirty(false);
      toast.success(r.queued ? `Kaydedildi. ${r.queued} sitede güncelleme sıraya alındı (birkaç dakika içinde).` : "Kaydedildi.");
    } catch { toast.error("Kaydedilemedi; sayfayı yenileyip tekrar deneyin."); }
    finally { setSaving(false); }
  };

  if (!f) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</p>;
  const off = f.mode === "hide";
  const sub = [f.minQty && parseInt(f.minQty) > 1 ? `${parseInt(f.minQty)}+ adet` : "", f.text.trim()].filter(Boolean).join(" · ");
  const waPreview = (f.wa.trim() || "Toplu alım teklifi: {urun} ({kod})").replace("{urun}", productName).replace("{kod}", "…").replace("{adet}", f.minQty || "");
  return (
    <div className="space-y-4" onKeyDown={(e) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") e.preventDefault(); }}>
      <div className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground">
        Ürün sayfasındaki <strong>&quot;Kurumsal / toplu alım için teklif alın&quot;</strong> kartını bu ürün için ayarlayın. Boş bıraktığınız alanlar
        sitenin genel ayarından (Site &gt; Tasarım &gt; Pivomart &gt; Satın alma) gelir; bağlantı da yoksa site WhatsApp numarasına hazır mesajla gider.
        Pivomart teması <strong>0.2.44 veya üstü</strong> gerekir.
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        {MODES.map((m) => (
          <button type="button" key={m.value} onClick={() => set({ mode: m.value })}
            className={`rounded-lg border p-3 text-left text-sm transition ${f.mode === m.value ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/40"}`}>
            <span className="font-medium">{m.title}</span>
            <span className="mt-1 block text-xs text-muted-foreground">{m.hint}</span>
          </button>
        ))}
      </div>

      <div className={`grid gap-4 lg:grid-cols-[1fr_340px] ${off ? "pointer-events-none opacity-50" : ""}`}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><p className="mb-1 text-xs text-muted-foreground">Başlık</p>
            <Input value={f.label} maxLength={120} placeholder="Boş = site ayarı (ör. Kurumsal / toplu alım için teklif alın)" onChange={(e) => set({ label: e.target.value })} /></div>
          <div className="sm:col-span-2"><p className="mb-1 text-xs text-muted-foreground">Alt satır (isteğe bağlı)</p>
            <Input value={f.text} maxLength={240} placeholder="Ör. Firmanıza özel fiyat ve faturalı satış" onChange={(e) => set({ text: e.target.value })} /></div>
          <div><p className="mb-1 text-xs text-muted-foreground">En az adet (isteğe bağlı)</p>
            <Input type="number" min={2} value={f.minQty} placeholder="Ör. 50" onChange={(e) => set({ minQty: e.target.value })} /></div>
          <div><p className="mb-1 text-xs text-muted-foreground">Bağlantı (isteğe bağlı)</p>
            <Input value={f.url} maxLength={500} placeholder="https://… , mailto:… , tel:… ya da /iletisim" onChange={(e) => set({ url: e.target.value })} />
            {bulkOrderUrlError(f.url) && <p className="mt-1 text-[11px] text-destructive">{bulkOrderUrlError(f.url)}</p>}</div>
          <div className="sm:col-span-2"><p className="mb-1 text-xs text-muted-foreground">WhatsApp hazır mesajı (bağlantı boşsa kullanılır)</p>
            <Input value={f.wa} maxLength={300} placeholder="Boş = sitenin metni. Kullanılabilir: {urun} {kod} {adet}" onChange={(e) => set({ wa: e.target.value })} /></div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Ürün sayfasında görünüm (örnek)</p>
          <div className="flex items-center gap-2.5 rounded-lg bg-muted/60 px-3.5 py-3 text-sm font-semibold">
            <Package className="size-4 shrink-0" />
            <span className="flex-1">{f.label.trim() || "Kurumsal / toplu alım için teklif alın"}{sub && <small className="mt-0.5 block text-xs font-normal text-muted-foreground">{sub}</small>}</span>
            <ChevronRight className="size-4" />
          </div>
          <p className="text-[11px] text-muted-foreground">{f.url.trim() ? `Tıklayınca: ${f.url.trim()}` : `Tıklayınca WhatsApp: “${waPreview}”`}</p>
        </div>
      </div>

      <div className="sticky bottom-0 flex justify-end gap-2 border-t bg-background/80 py-3 backdrop-blur">
        <Button type="button" onClick={save} disabled={saving || !dirty}>{saving ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button>
      </div>
    </div>
  );
}
