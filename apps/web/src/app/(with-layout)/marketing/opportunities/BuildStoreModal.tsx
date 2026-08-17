"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { listPublishTargets } from "../../msc/actions";
import { buildStoreSmart, type Margin } from "./actions";

export function BuildStoreModal({ ids, margin, onDone, onClose }: { ids: string[]; margin: Margin; onDone: () => void; onClose: () => void }) {
  const [targets, setTargets] = React.useState<{ id: string; name: string; type: string }[]>([]);
  const [channel, setChannel] = React.useState("");
  const [mType, setMType] = React.useState<Margin["type"]>(margin.type);
  const [mValue, setMValue] = React.useState(String(margin.value));
  const [useAi, setUseAi] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { listPublishTargets().then(setTargets).catch(() => {}); }, []);
  const run = async () => {
    if (!channel) { toast.error("Bir site seçin"); return; }
    setBusy(true);
    // Tek-tuş: çevir → kategori ağacı + marka planla → siteye kurup yayınla (smartBulkPublish).
    const r = await buildStoreSmart(ids, channel, { type: mType, value: Number(mValue) || 0 }, { useAi });
    setBusy(false);
    if (r.ok) {
      const parts = [`${r.created ?? 0} ürün işleme alındı`, `${r.published ?? 0} yayınlandı`];
      if (r.createdCats) parts.push(`${r.createdCats} kategori açıldı`);
      if (r.createdBrands) parts.push(`${r.createdBrands} marka açıldı`);
      if (r.failed) parts.push(`${r.failed} başarısız`);
      if (r.skippedNoRate) parts.push(`${r.skippedNoRate} ürün kur eksik → atlandı`);
      toast.success(parts.join(" · "));
      onDone();
    } else {
      // Dönüştürme sonrası bir adım patladıysa kartlar oluşmuş olabilir → kullanıcıya nereden yayınlayacağını söyle.
      const note = r.created ? ` — ${r.created} kart oluştu, Ürünler sayfasından yayınlayabilirsiniz` : "";
      toast.error((r.error ?? "Kurulamadı") + note);
    }
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{ids.length} ürün hedef marjla işleme alınacak; <strong>kategori ağacı ve markaları otomatik oluşturulup</strong> seçilen siteye yayınlanacak.</p>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1"><Label>Marj Tipi</Label>
          <SearchSelect value={mType} onChange={(v) => setMType(v as Margin["type"])} options={[{ value: "percent", label: "Yüzde (%)" }, { value: "multiplier", label: "Katına (×)" }, { value: "fixed", label: "Sabit (₺)" }]} />
        </div>
        <div className="space-y-1"><Label>Değer</Label><Input type="number" value={mValue} onChange={(e) => setMValue(e.target.value)} /></div>
      </div>
      <div className="space-y-1"><Label>Hedef Site</Label>
        <SearchSelect value={channel} onChange={setChannel} options={targets.map((t) => ({ value: t.id, label: `${t.name} (${t.type === "smartstore" ? "SmartStore" : "WooCommerce"})` }))} allLabel="— Site seçin —" placeholder="Site" />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} className="size-4 rounded border-input" />
        <span>Kategori ağacını AI ile grupla <span className="text-muted-foreground">(kapalıysa ürünün kendi kategori-yolu kullanılır)</span></span>
      </label>
      <div className="flex justify-end gap-2 border-t pt-3">
        <Button variant="outline" onClick={onClose} disabled={busy}>Vazgeç</Button>
        <Button onClick={run} disabled={busy || !channel}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Store className="size-4" />} Kur ve Yayınla</Button>
      </div>
    </div>
  );
}
