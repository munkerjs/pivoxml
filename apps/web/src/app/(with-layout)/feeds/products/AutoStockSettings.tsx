"use client";
import React, { useState } from "react";
import { ChevronDown, Zap } from "lucide-react";
import type { AutoStockSetting } from "@velocity/db";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { notifyPendingChanged, notifyPoolChanged } from "@/lib/pendingBadge";
import { saveAutoStock } from "./autoStockActions";

export function AutoStockSettings({ initial }: { initial: AutoStockSetting }) {
  const [open, setOpen] = useState(false); // her zaman KAPALI aç (kullanıcı isteği); durum rozeti başlıkta görünür
  const [enabled, setEnabled] = useState(initial.enabled);
  const [minStock, setMinStock] = useState(String(initial.minStock));
  const [minPrice, setMinPrice] = useState(String(initial.minPrice));
  const [requireImage, setRequireImage] = useState(initial.requireImage);
  const [requireCategory, setRequireCategory] = useState(initial.requireCategory);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<AutoStockSetting>(initial);

  const dirty =
    enabled !== saved.enabled ||
    (Number(minStock) || 1) !== saved.minStock ||
    (Number(minPrice) || 0) !== saved.minPrice ||
    requireImage !== saved.requireImage ||
    requireCategory !== saved.requireCategory;

  async function onSave() {
    // Açıkken kapatma → geri-alma uyarısı (yalnız otomatik aktarılanlar havuza döner).
    if (saved.enabled && !enabled) {
      if (!window.confirm("Otomatik İşleme Alma kapatılacak. Bu ayarla otomatik aktarılan ve henüz bir sitede yayınlanmamış ürünler tekrar Bekleme Havuzu'na dönecek. Devam edilsin mi?")) return;
    }
    setSaving(true);
    try {
      const r = await saveAutoStock({
        enabled,
        minStock: Number(minStock) || 1,
        minPrice: Number(minPrice) || 0,
        requireImage,
        requireCategory,
      });
      if (!r.ok || !r.setting) { toast.error(r.error || "Kaydedilemedi."); return; }
      setSaved(r.setting);
      setEnabled(r.setting.enabled);
      setMinStock(String(r.setting.minStock));
      setMinPrice(String(r.setting.minPrice));
      setRequireImage(r.setting.requireImage);
      setRequireCategory(r.setting.requireCategory);
      const parts: string[] = ["Ayar kaydedildi."];
      if (r.converted) parts.push(`${r.converted} ürün İşlem Bekleyenler'e aktarıldı${r.capped ? " (kalanı feed çalıştıkça gelecek)" : ""}.`);
      else if (r.setting.enabled && !r.reverted) parts.push("Şu an koşula uyan yeni ürün yok; stok geldikçe otomatik aktarılacak.");
      if (r.reverted) parts.push(`${r.reverted} ürün Bekleme Havuzu'na döndürüldü.`);
      if (r.error) { toast.warning(parts.join(" ") + " " + r.error); } else { toast.success(parts.join(" ")); }
      if (r.converted || r.reverted) { notifyPendingChanged(); notifyPoolChanged(); }
    } catch (e) {
      toast.error(`Hata: ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mb-4 rounded-lg border bg-card">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
        <span className="flex size-8 items-center justify-center rounded-md bg-primary/10 text-primary"><Zap className="size-4" /></span>
        <span className="flex-1">
          <span className="flex items-center gap-2 text-sm font-medium">
            Otomatik İşleme Alma
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${saved.enabled ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-muted text-muted-foreground"}`}>
              {saved.enabled ? "Açık" : "Kapalı"}
            </span>
          </span>
          <span className="mt-0.5 block text-xs text-muted-foreground">Koşulları sağlayan havuz ürünlerini otomatik olarak İşlem Bekleyenler&apos;e taşı — feed her çalıştığında yeni stoklananları da ekler.</span>
        </span>
        <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="border-t px-4 py-4">
          <label className="flex items-center gap-3">
            <Switch checked={enabled} onCheckedChange={setEnabled} />
            <span className="text-sm font-medium">Otomatik aktarımı etkinleştir</span>
          </label>

          <Separator className="my-4" />

          <div className={`grid gap-4 sm:grid-cols-2 ${enabled ? "" : "pointer-events-none opacity-50"}`}>
            <div className="space-y-1.5">
              <Label htmlFor="as-minstock">En az stok</Label>
              <Input id="as-minstock" type="number" min={1} step={1} value={minStock} onChange={(e) => setMinStock(e.target.value)} />
              <p className="text-xs text-muted-foreground">Bu adet ve üzerinde stoğu olan ürünler aktarılır.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="as-minprice">En az fiyat (₺)</Label>
              <Input id="as-minprice" type="number" min={0} step="0.01" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} />
              <p className="text-xs text-muted-foreground">Dönüştürülmüş TL fiyatı bu değerin altındakiler atlanır. 0 = sınır yok.</p>
            </div>
            <label className="flex items-center gap-3 sm:col-span-2">
              <Switch checked={requireImage} onCheckedChange={setRequireImage} disabled={!enabled} />
              <span className="text-sm">Yalnız en az bir görseli olanlar</span>
            </label>
            <label className="flex items-center gap-3 sm:col-span-2">
              <Switch checked={requireCategory} onCheckedChange={setRequireCategory} disabled={!enabled} />
              <span className="text-sm">Yalnız kategorisi dolu olanlar</span>
            </label>
          </div>

          <div className="mt-4 flex items-center gap-3">
            <Button onClick={onSave} disabled={saving || !dirty}>{saving ? "Kaydediliyor…" : "Kaydet"}</Button>
            {!dirty && !saving && <span className="text-xs text-muted-foreground">Değişiklik yok</span>}
          </div>
        </div>
      )}
    </div>
  );
}
