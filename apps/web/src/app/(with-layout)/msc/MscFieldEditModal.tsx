"use client";
import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Check, Plus, X } from "lucide-react";
import type { MscBulkField, MscBulkFieldUpdate } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { confirmDialog } from "@/lib/confirm";
import { bulkUpdateMscFields } from "./actions";

/** Alan düzenleme seçenekleri (Yayınlanan Ürünler toplu düzenleme + sipariş detayı ürün bazlı düzenleme). */
export const MSC_EDIT_FIELDS: { value: MscBulkField; label: string; type: "text" | "number" | "owner" }[] = [
  { value: "brand", label: "Marka", type: "text" },
  { value: "category", label: "Kategori", type: "text" },
  { value: "modelNo", label: "Model No", type: "text" },
  { value: "unit", label: "Stok Birimi", type: "text" },
  { value: "vatRate", label: "KDV Oranı (%)", type: "number" },
  { value: "stock", label: "Stok (Satış Adedi)", type: "number" },
  { value: "orderIncrement", label: "Adet Artış Miktarı", type: "number" },
  { value: "minStock", label: "Min Stok", type: "number" },
  { value: "maxStock", label: "Max Stok", type: "number" },
  { value: "marginValue", label: "Ekstra Kâr Değeri", type: "number" },
  { value: "contentOwner", label: "İçerik Sahibi (PivoSEO)", type: "owner" },
];
const OWNER_OPTIONS = [
  { value: "site", label: "Site ayarı (varsayılan)" },
  { value: "pivoxml", label: "pivoxml yönetsin" },
  { value: "pivoseo", label: "PivoSEO yönetsin" },
];
type FieldRow = { field: MscBulkField; value: string; lock: boolean; unitManual?: boolean };
/** "Stok Birimi" için hazır seçenekler + son sırada "Manuel Ekle" (serbest metin). */
const UNIT_PRESETS = ["Adet", "Kutu", "Koli", "Palet"];
const UNIT_MANUAL = "__manual__";

/** Bir veya birden çok ürüne birden fazla alanı aynı anda yazar (boş = temizle; kilit = feed senkronu ezmesin).
 *  initial: açılışta gelecek satırlar (ör. sipariş detayından "Ekstra Kâr" hazır değerle). */
export function MscFieldEditModal({ open, onClose, mscIds, title, initial, intro, onDone }: {
  open: boolean;
  onClose: () => void;
  mscIds: string[];
  title?: string;
  initial?: { field: MscBulkField; value?: string }[];
  intro?: React.ReactNode;
  onDone?: (updated: number) => void | Promise<void>;
}) {
  const [rows, setRows] = useState<FieldRow[]>([{ field: "brand", value: "", lock: false }]);
  const [busy, setBusy] = useState(false);
  const initialKey = JSON.stringify(initial ?? null);
  useEffect(() => {
    if (!open) return;
    const init = initial?.length ? initial.map((r) => ({ field: r.field, value: r.value ?? "", lock: false })) : [{ field: "brand" as MscBulkField, value: "", lock: false }];
    setRows(init);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialKey]);

  const used = new Set(rows.map((r) => r.field));
  const updateRow = (idx: number, patch: Partial<FieldRow>) => setRows((rs) => rs.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  const removeRow = (idx: number) => setRows((rs) => (rs.length <= 1 ? rs : rs.filter((_, i) => i !== idx)));
  const addRow = () => setRows((rs) => {
    const u = new Set(rs.map((r) => r.field));
    const next = MSC_EDIT_FIELDS.find((f) => !u.has(f.value));
    return next ? [...rs, { field: next.value, value: "", lock: false }] : rs;
  });
  const count = mscIds.length;
  const run = async () => {
    // Yalnız geçerli alanı olan satırlar (alan boşsa yok say — sayaç/özet doğru olsun).
    const valid = rows.filter((r) => MSC_EDIT_FIELDS.some((f) => f.value === r.field));
    if (!valid.length) { toast.error("Geçerli bir alan seçin."); return; }
    const updates: MscBulkFieldUpdate[] = valid.map((r) => ({ field: r.field, value: r.value, lock: r.lock }));
    const summary = valid
      .map((r) => `${MSC_EDIT_FIELDS.find((f) => f.value === r.field)?.label}: ${r.field === "contentOwner" ? (OWNER_OPTIONS.find((o) => o.value === (r.value || "site"))?.label ?? r.value) : r.value.trim() === "" ? "temizle" : `"${r.value}"`}${r.lock ? " 🔒" : ""}`)
      .join(" · ");
    if (!(await confirmDialog({
      title: title ?? "Alan Düzenle",
      text: `${count > 1 ? `Seçili ${count} ürüne` : "Bu ürüne"} şu değişiklikler uygulanacak — ${summary}. (🔒 = feed senkronu bu alanı ezmez.) Devam edilsin mi?`,
      confirmText: "Evet, uygula",
    }))) return;
    setBusy(true);
    try {
      const r = await bulkUpdateMscFields(mscIds, updates);
      if (r.ok) { toast.success(`${r.updated ?? 0} ürün güncellendi (${valid.length} alan)`); onClose(); await onDone?.(r.updated ?? 0); }
      else toast.error(r.error ?? "Güncellenemedi");
    } catch { toast.error("İşlem başarısız — bağlantı hatası."); }
    finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={title ?? `Toplu Alan Düzenle (${count} ürün)`} className="max-w-xl">
      <div className="space-y-3">
        {intro}
        <p className="text-sm text-muted-foreground">Bir veya birden çok alanı aynı anda güncelleyin. Değeri boş bırakırsanız o alan <strong>temizlenir</strong>. Kilit açıksa feed senkronu o alanı ezmez.</p>
        <div className="space-y-2">
          {rows.map((r, idx) => {
            const meta = MSC_EDIT_FIELDS.find((f) => f.value === r.field);
            return (
              <div key={idx} className="flex flex-wrap items-center gap-2 rounded-lg border p-2 sm:flex-nowrap">
                <div className="w-full shrink-0 sm:w-44">
                  <SearchSelect value={r.field} onChange={(v) => { if (v) updateRow(idx, { field: v as MscBulkField, value: "", unitManual: false }); }} options={MSC_EDIT_FIELDS.filter((f) => f.value === r.field || !used.has(f.value)).map((f) => ({ value: f.value, label: f.label }))} />
                </div>
                {r.field === "contentOwner" ? (
                  <div className="min-w-[120px] flex-1">
                    <SearchSelect value={r.value || "site"} onChange={(v) => updateRow(idx, { value: v && v !== "site" ? v : "" })} options={OWNER_OPTIONS} />
                  </div>
                ) : r.field === "unit" ? (
                  r.unitManual ? (
                    <div className="flex min-w-[120px] flex-1 items-center gap-1.5">
                      <Input className="flex-1" value={r.value} onChange={(e) => updateRow(idx, { value: e.target.value })} placeholder="Birim yaz (ör. Çift, Metre)" autoFocus />
                      <Button type="button" variant="ghost" size="sm" className="shrink-0 whitespace-nowrap px-2 text-xs" onClick={() => updateRow(idx, { unitManual: false, value: "" })}>Listeden seç</Button>
                    </div>
                  ) : (
                    <div className="min-w-[120px] flex-1">
                      <SearchSelect value={r.value} allLabel="— Birim seç —" onChange={(v) => { if (v === UNIT_MANUAL) updateRow(idx, { unitManual: true, value: "" }); else if (v) updateRow(idx, { value: v }); }} options={[...UNIT_PRESETS.map((u) => ({ value: u, label: u })), { value: UNIT_MANUAL, label: "Manuel Ekle…" }]} />
                    </div>
                  )
                ) : (
                  <Input className="min-w-[120px] flex-1" type={meta?.type === "number" ? "number" : "text"} value={r.value} onChange={(e) => updateRow(idx, { value: e.target.value })} placeholder={meta?.type === "number" ? "0 · boş=temizle" : "Değer · boş=temizle"} />
                )}
                {r.field !== "contentOwner" && (
                  <label className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs" title="Feed senkronu bu alanı ezmesin">
                    <Switch checked={r.lock} onCheckedChange={(c) => updateRow(idx, { lock: c })} /> Kilitle
                  </label>
                )}
                <Button variant="ghost" size="icon" className="size-8 shrink-0 text-muted-foreground" disabled={rows.length <= 1} onClick={() => removeRow(idx)} title="Alanı kaldır"><X className="size-4" /></Button>
              </div>
            );
          })}
        </div>
        {rows.some((row) => row.field === "contentOwner") && <p className="text-xs text-muted-foreground">İçerik sahibi tüm sitelerde geçerlidir ve site ayarının önüne geçer. PivoSEO kurulu sitelerde ürüne PivoSEO&apos;nun tanıdığı işaret birkaç dakika içinde yazılır.</p>}
        {rows.some((row) => row.field === "marginValue") && <p className="text-xs text-muted-foreground">Ekstra Kâr Değeri, ürün detayındaki aynı alanı günceller. Her ürünün mevcut Ekstra Kâr Tipi korunur; değer bu tipe göre yüzde (%), sabit tutar veya çarpan (×) olarak uygulanır.</p>}
        <Button variant="outline" size="sm" onClick={addRow} disabled={rows.length >= MSC_EDIT_FIELDS.length}><Plus className="size-4" /> Alan Ekle</Button>
        <div className="flex justify-end gap-2 border-t pt-4">
          <Button variant="outline" onClick={onClose} disabled={busy}>Vazgeç</Button>
          <Button onClick={run} disabled={busy || !count}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Uygula ({rows.length} alan)</Button>
        </div>
      </div>
    </Modal>
  );
}
