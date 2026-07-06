"use client";
import React from "react";
import { toast } from "sonner";
import { Plus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { createManualMsc } from "../actions";

const EMPTY = { name: "", sku: "", barcode: "", brand: "", category: "", listPrice: "", marginValue: "", vatRate: "20", stock: "0" };

/** Form-önce akış: modal doldurulup KAYDEDİLİNCE kart oluşur (boş kart yaratılmaz) → İşlem Bekleyenler'e düşer. */
export function NewManualButton({ onCreated }: { onCreated?: () => void }) {
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [f, setF] = React.useState(EMPTY);
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  const save = async () => {
    if (!f.name.trim()) { toast.error("Ürün adı zorunlu."); return; }
    setBusy(true);
    const r = await createManualMsc({
      name: f.name, sku: f.sku, barcode: f.barcode, brand: f.brand, category: f.category,
      listPrice: f.listPrice, marginValue: f.marginValue, vatRate: f.vatRate,
      stock: parseInt(f.stock, 10) || 0,
    });
    setBusy(false);
    if (r.ok) {
      toast.success("Kaydedildi — İşlem Bekleyenler'e eklendi");
      setOpen(false); setF(EMPTY);
      onCreated?.();
    } else toast.error(r.error ?? "Oluşturulamadı");
  };

  return (
    <>
      <Button onClick={() => setOpen(true)}><Plus className="size-4" /> Yeni Manuel Ürün</Button>
      <Modal open={open} onClose={() => !busy && setOpen(false)} title="Yeni Manuel Ürün" className="max-w-lg">
        <div className="space-y-3">
          <Field label="Ürün Adı *"><Input value={f.name} onChange={set("name")} placeholder="Ör. Ahşap Kalemlik" autoFocus /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="SKU"><Input value={f.sku} onChange={set("sku")} /></Field>
            <Field label="Barkod"><Input value={f.barcode} onChange={set("barcode")} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Marka"><Input value={f.brand} onChange={set("brand")} /></Field>
            <Field label="Kategori"><Input value={f.category} onChange={set("category")} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Maliyet (₺, KDV hariç)"><Input type="number" min="0" step="0.01" value={f.listPrice} onChange={set("listPrice")} placeholder="0.00" /></Field>
            <Field label="Kâr Marjı (%)"><Input type="number" min="0" step="0.1" value={f.marginValue} onChange={set("marginValue")} placeholder="Ör. 30" /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="KDV (%)"><Input type="number" min="0" step="1" value={f.vatRate} onChange={set("vatRate")} /></Field>
            <Field label="Stok"><Input type="number" min="0" step="1" value={f.stock} onChange={set("stock")} /></Field>
          </div>
          <p className="text-xs text-muted-foreground">Kaydedince kart <strong>İşlem Bekleyenler</strong>&apos;e düşer; görsel, açıklama, döviz/iskonto gibi detayları oradaki formdan tamamlayıp istediğiniz siteye yayınlarsınız.</p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Vazgeç</Button>
            <Button onClick={save} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Kaydet</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;
}
