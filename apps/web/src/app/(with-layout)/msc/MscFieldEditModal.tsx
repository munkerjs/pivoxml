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
import { bulkUpdateMscFields, bulkSetManualStock, fetchManualStockTargets } from "./actions";

/** Alan düzenleme seçenekleri — ürün detayındaki tüm düzenlenebilir alanlar, sekme gruplarıyla
 *  (Yayınlanan Ürünler toplu düzenleme + sipariş detayı ürün bazlı düzenleme). Görseller / özel alanlar /
 *  adet paketi kendi editörlerinde. */
type FieldType = "text" | "textarea" | "number" | "owner" | "bool" | "choice" | "keywords" | "manualStock";
/** Kart alanı DEĞİL, sitedeki yayın kaydının alanı (site ek stoğu) — ayrı eylemle yazılır (bulkSetManualStock). */
const MANUAL_STOCK = "manualStock" as MscBulkField;
export const MSC_EDIT_FIELDS: { value: MscBulkField; label: string; group: string; type: FieldType; options?: { value: string; label: string }[]; hint?: string }[] = [
  { value: "name", label: "Ürün Adı", group: "Temel", type: "text", hint: "Ürüne özel alan — seçili tüm ürünlere AYNI ad yazılır." },
  { value: "sku", label: "Stok Kodu (SKU)", group: "Temel", type: "text", hint: "Ürüne özel alan — eşleştirme anahtarıdır; çok ürüne aynı SKU yazmayın." },
  { value: "barcode", label: "Barkod", group: "Temel", type: "text", hint: "Ürüne özel alan — çok ürüne aynı barkod yazmayın." },
  { value: "modelNo", label: "Model No", group: "Temel", type: "text" },
  { value: "brand", label: "Marka", group: "Temel", type: "text" },
  { value: "category", label: "Kategori", group: "Temel", type: "text" },
  { value: "shortDescription", label: "Kısa Açıklama", group: "Temel", type: "textarea" },
  { value: "longDescription", label: "Uzun Açıklama", group: "Temel", type: "textarea" },
  { value: "published", label: "Durum (Yayında / Taslak)", group: "Temel", type: "bool", options: [{ value: "true", label: "Yayında" }, { value: "false", label: "Taslak" }] },
  { value: "listPrice", label: "Liste Fiyatı (maliyet)", group: "Fiyat", type: "number" },
  { value: "listPriceTry", label: "Liste Fiyatı — TL olarak gir", group: "Fiyat", type: "number", hint: "Değeri TL yazın: dövizli ürünlerde o ürünün kuruna bölünüp ham fiyat ürünün para biriminde kaydedilir (TRY ürünlerde aynen yazılır)." },
  { value: "costCurrency", label: "Maliyet Para Birimi", group: "Fiyat", type: "choice", options: ["TRY", "USD", "EUR", "GBP"].map((v) => ({ value: v, label: v })) },
  { value: "fxRate", label: "Kur", group: "Fiyat", type: "number", hint: "Dövizli maliyetin TL'ye çevrim kuru (TRY için 1)." },
  { value: "discount1", label: "İskonto 1 (%)", group: "Fiyat", type: "number" },
  { value: "discount2", label: "İskonto 2 (%)", group: "Fiyat", type: "number" },
  { value: "discount3", label: "İskonto 3 (%)", group: "Fiyat", type: "number" },
  { value: "discount4", label: "İskonto 4 (%)", group: "Fiyat", type: "number" },
  { value: "discount5", label: "İskonto 5 (%)", group: "Fiyat", type: "number" },
  { value: "supplierMargin", label: "Tedarikçi Marjı (%)", group: "Fiyat", type: "number" },
  { value: "marginType", label: "Ekstra Kâr Tipi", group: "Fiyat", type: "choice", options: [{ value: "percent", label: "Yüzde (%)" }, { value: "fixed", label: "Sabit tutar (₺)" }, { value: "multiplier", label: "Çarpan (×)" }] },
  { value: "marginValue", label: "Ekstra Kâr Değeri", group: "Fiyat", type: "number" },
  { value: "vatRate", label: "KDV Oranı (%)", group: "Fiyat", type: "number" },
  { value: "saleCurrency", label: "Satış Para Birimi", group: "Fiyat", type: "choice", options: ["TRY", "USD", "EUR", "GBP"].map((v) => ({ value: v, label: v })) },
  { value: "askPriceWhenOutOfStock", label: "Stok yokken \"Fiyat Sorunuz\"", group: "Fiyat", type: "bool", options: [{ value: "true", label: "Açık" }, { value: "false", label: "Kapalı" }] },
  { value: "freeShipping", label: "Ücretsiz Kargo", group: "Nakliye", type: "bool", options: [{ value: "true", label: "Açık" }, { value: "false", label: "Kapalı" }] },
  { value: "stock", label: "Stok (Satış Adedi)", group: "Stok & Sipariş", type: "number" },
  { value: MANUAL_STOCK, label: "Manuel Stok (site ek stoğu)", group: "Stok & Sipariş", type: "manualStock", hint: "Sitede görünen stok = kart stoğu + bu ek stok. Yalnız ürünün o sitede yayın kaydı varsa yazılır; değişiklik geçmişe kaydedilir ve siteye birkaç dakika içinde gönderilir." },
  { value: "minStock", label: "Min Stok", group: "Stok & Sipariş", type: "number" },
  { value: "maxStock", label: "Max Stok", group: "Stok & Sipariş", type: "number" },
  { value: "orderIncrement", label: "Adet Artış Miktarı", group: "Stok & Sipariş", type: "number" },
  { value: "unit", label: "Stok Birimi", group: "Stok & Sipariş", type: "text" },
  { value: "weight", label: "Ağırlık (kg)", group: "Nakliye", type: "number" },
  { value: "en", label: "En (cm)", group: "Nakliye", type: "number" },
  { value: "boy", label: "Boy (cm)", group: "Nakliye", type: "number" },
  { value: "yukseklik", label: "Yükseklik (cm)", group: "Nakliye", type: "number" },
  { value: "extraShipping", label: "Ek Kargo Ücreti (₺)", group: "Nakliye", type: "number" },
  { value: "deliveryDays", label: "Teslim Süresi (gün)", group: "Nakliye", type: "number" },
  { value: "metaTitle", label: "Meta Başlık", group: "SEO", type: "text" },
  { value: "metaDescription", label: "Meta Açıklama", group: "SEO", type: "textarea" },
  { value: "metaKeywords", label: "Anahtar Kelimeler", group: "SEO", type: "keywords", hint: "Virgülle ayırın; mevcut liste tamamen değiştirilir." },
  { value: "sefUrl", label: "SEF URL", group: "SEO", type: "text", hint: "Ürüne özel alan — çok ürüne aynı URL yazmayın." },
  { value: "contentOwner", label: "İçerik Sahibi (PivoSEO)", group: "SEO", type: "owner" },
];
/** Feed senkronunun ezebildiği (kilitlenebilir) alanlar — diğerlerinde "Kilitle" gösterilmez. */
const LOCKABLE = new Set<MscBulkField>(["name", "sku", "barcode", "modelNo", "brand", "category", "shortDescription", "longDescription", "metaTitle", "metaDescription", "sefUrl", "weight", "orderIncrement", "unit", "stock"]);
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
  // Manuel stok satırı: hedef site ("" = yayın kaydı olan tüm siteler) + seçili kartların site listesi.
  const [msChannel, setMsChannel] = useState("");
  const [msTargets, setMsTargets] = useState<{ id: string; name: string; pubs: number; withStock: number }[] | null>(null);
  const hasManualRow = rows.some((r) => r.field === MANUAL_STOCK);
  const idsKey = mscIds.join(",");
  useEffect(() => {
    if (!open || !hasManualRow || msTargets) return;
    fetchManualStockTargets(mscIds).then(setMsTargets).catch(() => setMsTargets([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, hasManualRow, idsKey]);
  useEffect(() => { if (!open) { setMsTargets(null); setMsChannel(""); } }, [open]);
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
    const msRow = valid.find((r) => r.field === MANUAL_STOCK);
    const msQty = msRow ? Number(msRow.value.trim() === "" ? 0 : msRow.value) : 0;
    if (msRow && (!Number.isInteger(msQty) || msQty < 0)) { toast.error("Manuel stok sıfır veya pozitif tam sayı olmalı."); return; }
    const fieldRows = valid.filter((r) => r.field !== MANUAL_STOCK);
    // Seçmeli alanlar dokunulmadıysa ekranda görünen varsayılan değer gönderilir; kilit yalnız kilitlenebilir alanlarda.
    const shownValue = (r: FieldRow) => {
      const m = MSC_EDIT_FIELDS.find((f) => f.value === r.field);
      return (m?.type === "bool" || m?.type === "choice") && !r.value ? (m.options?.[m.type === "bool" ? 1 : 0]?.value ?? "") : r.value;
    };
    const updates: MscBulkFieldUpdate[] = fieldRows.map((r) => ({ field: r.field, value: shownValue(r), lock: r.lock && LOCKABLE.has(r.field) }));
    const summary = valid
      .map((r) => {
        const m = MSC_EDIT_FIELDS.find((f) => f.value === r.field);
        const v = shownValue(r);
        if (r.field === MANUAL_STOCK) return `${m?.label}: ${msQty} (${msChannel ? (msTargets?.find((t) => t.id === msChannel)?.name ?? "seçili site") : "tüm siteler"})`;
        const shown = r.field === "contentOwner" ? (OWNER_OPTIONS.find((o) => o.value === (v || "site"))?.label ?? v)
          : m?.options ? (m.options.find((o) => o.value === v)?.label ?? v)
          : v.trim() === "" ? "temizle" : `"${v.length > 60 ? v.slice(0, 60) + "…" : v}"`;
        return `${m?.label}: ${shown}${r.lock && LOCKABLE.has(r.field) ? " 🔒" : ""}`;
      })
      .join(" · ");
    if (!(await confirmDialog({
      title: title ?? "Alan Düzenle",
      text: `${count > 1 ? `Seçili ${count} ürüne` : "Bu ürüne"} şu değişiklikler uygulanacak — ${summary}. (🔒 = feed senkronu bu alanı ezmez.) Devam edilsin mi?`,
      confirmText: "Evet, uygula",
    }))) return;
    setBusy(true);
    try {
      let updated = 0;
      if (updates.length) {
        const r = await bulkUpdateMscFields(mscIds, updates);
        if (!r.ok) { toast.error(r.error ?? "Güncellenemedi"); return; }
        updated = r.updated ?? 0;
      }
      if (msRow) {
        const m = await bulkSetManualStock(mscIds, msQty, msChannel || null);
        if (!m.ok) { toast.error(m.error ?? "Manuel stok güncellenemedi"); return; }
        toast.success(`Manuel stok: ${m.updated ?? 0} site kaydı güncellendi`);
        if (!updates.length) updated = m.updated ?? 0;
      }
      if (updates.length) toast.success(`${updated} ürün güncellendi (${updates.length} alan)`);
      onClose(); await onDone?.(updated);
    } catch { toast.error("İşlem başarısız — bağlantı hatası."); }
    finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={title ?? `Toplu Alan Düzenle (${count} ürün)`} className="max-w-2xl">
      <div className="space-y-3">
        {intro}
        <p className="text-sm text-muted-foreground">Ürün detayındaki alanların herhangi birini (bir veya birden çok) aynı anda güncelleyin. Değeri boş bırakırsanız o alan <strong>temizlenir</strong>. Kilit açıksa feed senkronu o alanı ezmez. Fiyatı ve içeriği etkileyen alanlar sitelere birkaç dakika içinde gönderilir.</p>
        <div className="space-y-2">
          {rows.map((r, idx) => {
            const meta = MSC_EDIT_FIELDS.find((f) => f.value === r.field);
            return (
              <div key={idx} className="flex flex-wrap items-center gap-2 rounded-lg border p-2 sm:flex-nowrap">
                <div className="w-full shrink-0 sm:w-56">
                  <SearchSelect value={r.field} onChange={(v) => { if (v) updateRow(idx, { field: v as MscBulkField, value: "", unitManual: false }); }} options={MSC_EDIT_FIELDS.filter((f) => f.value === r.field || !used.has(f.value)).map((f) => ({ value: f.value, label: `${f.group} · ${f.label}`, search: `${f.label} ${f.group}` }))} />
                </div>
                {r.field === MANUAL_STOCK ? (
                  <div className="flex min-w-[120px] flex-1 flex-wrap items-center gap-2">
                    <Input className="w-28" type="number" min={0} step={1} value={r.value} onChange={(e) => updateRow(idx, { value: e.target.value })} placeholder="0" />
                    <div className="min-w-[160px] flex-1">
                      <SearchSelect value={msChannel} allLabel={`Tüm siteler${msTargets ? ` (${msTargets.reduce((a, t) => a + t.pubs, 0)} kayıt)` : ""}`} onChange={(v) => setMsChannel(v ?? "")}
                        options={(msTargets ?? []).map((t) => ({ value: t.id, label: `${t.name} · ${t.pubs} kayıt${t.withStock ? ` · ${t.withStock} ek stoklu` : ""}` }))} />
                    </div>
                  </div>
                ) : r.field === "contentOwner" ? (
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
                ) : meta?.type === "bool" || meta?.type === "choice" ? (
                  <div className="min-w-[120px] flex-1">
                    <SearchSelect value={r.value || (meta.options?.[meta.type === "bool" ? 1 : 0]?.value ?? "")} onChange={(v) => updateRow(idx, { value: v ?? "" })} options={meta.options ?? []} />
                  </div>
                ) : meta?.type === "textarea" ? (
                  <textarea className="min-h-20 min-w-[120px] flex-1 rounded-md border border-input bg-transparent px-3 py-2 text-sm" value={r.value} onChange={(e) => updateRow(idx, { value: e.target.value })} placeholder="Metin · boş=temizle" />
                ) : (
                  <Input className="min-w-[120px] flex-1" type={meta?.type === "number" ? "number" : "text"} step={meta?.type === "number" ? "any" : undefined} value={r.value} onChange={(e) => updateRow(idx, { value: e.target.value })}
                    placeholder={meta?.type === "number" ? "0 · boş=temizle" : meta?.type === "keywords" ? "kelime1, kelime2 · boş=temizle" : "Değer · boş=temizle"} />
                )}
                {LOCKABLE.has(r.field) && (
                  <label className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs" title="Feed senkronu bu alanı ezmesin">
                    <Switch checked={r.lock} onCheckedChange={(c) => updateRow(idx, { lock: c })} /> Kilitle
                  </label>
                )}
                <Button variant="ghost" size="icon" className="size-8 shrink-0 text-muted-foreground" disabled={rows.length <= 1} onClick={() => removeRow(idx)} title="Alanı kaldır"><X className="size-4" /></Button>
              </div>
            );
          })}
        </div>
        {rows.map((r) => MSC_EDIT_FIELDS.find((f) => f.value === r.field)?.hint).filter(Boolean).map((h, i) => <p key={i} className="text-xs text-amber-700 dark:text-amber-400">• {h}</p>)}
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
