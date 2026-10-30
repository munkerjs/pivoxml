"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, ShieldCheck, Upload, Trash2, Send, FileText, Pencil, Plus, X, Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { BrandAuthorizationRow } from "@velocity/db";
import { getAuthorizations, saveAuthorization, removeAuthorization, uploadAuthDocument, pushAuthorizations } from "./actions";
import { BulkAuthorizationModal } from "./BulkAuthorizationModal";

interface FormState { brand: string; isAuthorized: boolean; documentUrl: string; documentTitle: string; note: string }
const EMPTY: FormState = { brand: "", isAuthorized: true, documentUrl: "", documentTitle: "", note: "" };

export function AuthorizedSellerManager({ initialRows, brands, siteCount }: { initialRows: BrandAuthorizationRow[]; brands: string[]; siteCount: number }) {
  const [rows, setRows] = React.useState<BrandAuthorizationRow[]>(initialRows);
  const [form, setForm] = React.useState<FormState>(EMPTY);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [pushing, setPushing] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const u = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));
  const reset = () => { setForm(EMPTY); setEditingId(null); if (fileRef.current) fileRef.current.value = ""; };

  const refresh = async () => { const d = await getAuthorizations(); if (d.ok) setRows(d.rows ?? []); };

  const onUpload = async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    setUploading(true);
    try {
      const r = await uploadAuthDocument(fd);
      if (r.ok && r.url) { u({ documentUrl: r.url }); toast.success("Belge yüklendi."); }
      else toast.error(r.error ?? "Yükleme hatası");
    } catch { toast.error("Yükleme hatası"); }
    finally { setUploading(false); }
  };

  const onSave = async () => {
    if (!form.brand.trim()) { toast.error("Marka girin."); return; }
    // Düzenlemede yalnız yazım değişebilir (DYMO → Dymo); başka marka = yeni beyan (eski satır kalırdı).
    const orig = editingId ? rows.find((r) => r.id === editingId)?.brand : undefined;
    if (orig && orig.trim().toLocaleLowerCase("tr") !== form.brand.trim().toLocaleLowerCase("tr")) {
      toast.error("Düzenlemede yalnız büyük/küçük harf yazımı değiştirilebilir. Başka marka için yeni beyan ekleyin.");
      return;
    }
    setSaving(true);
    try {
      const r = await saveAuthorization({ brand: form.brand.trim(), isAuthorized: form.isAuthorized, documentUrl: form.documentUrl, documentTitle: form.documentTitle, note: form.note });
      if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi"); return; }
      toast.success(`Kaydedildi — ${r.result?.pushed ?? 0}/${r.result?.total ?? 0} siteye gönderildi.`);
      reset();
      await refresh();
    } catch { toast.error("Kaydetme hatası"); }
    finally { setSaving(false); }
  };

  const onEdit = (row: BrandAuthorizationRow) => {
    setForm({ brand: row.brand, isAuthorized: row.isAuthorized, documentUrl: row.documentUrl, documentTitle: row.documentTitle, note: row.note });
    setEditingId(row.id);
    if (fileRef.current) fileRef.current.value = "";
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const onDelete = async (row: BrandAuthorizationRow) => {
    if (!window.confirm(`"${row.brand}" markası için yetkili satıcı beyanını silmek istiyor musun?`)) return;
    setBusyId(row.id);
    try {
      const r = await removeAuthorization(row.id);
      if (!r.ok) { toast.error(r.error ?? "Silinemedi"); return; }
      toast.success("Silindi.");
      if (editingId === row.id) reset();
      await refresh();
    } catch { toast.error("Silme hatası"); }
    finally { setBusyId(null); }
  };

  const onPush = async () => {
    setPushing(true);
    try {
      const r = await pushAuthorizations();
      if (!r.ok) { toast.error(r.error ?? "Gönderilemedi"); return; }
      toast.success(`${r.result?.pushed ?? 0}/${r.result?.total ?? 0} siteye gönderildi.`);
    } catch { toast.error("Gönderim hatası"); }
    finally { setPushing(false); }
  };

  return (
    <div className="space-y-5">
      {bulkOpen && <BulkAuthorizationModal brands={brands} existing={rows.map((r) => r.brand)} onClose={() => setBulkOpen(false)} onSaved={() => void refresh()} />}
      {/* Ekle / düzenle formu */}
      <Card>
        <CardContent className="space-y-4 py-5">
          <div className="flex items-center gap-2 text-sm font-semibold">
            {editingId ? <Pencil className="size-4" /> : <Plus className="size-4" />}
            {editingId ? "Beyanı düzenle" : "Yeni marka beyanı"}
            {editingId
              ? <Button variant="ghost" size="sm" className="ml-auto h-7" onClick={reset}><X className="size-3.5" /> Vazgeç</Button>
              : <Button variant="outline" size="sm" className="ml-auto h-7" onClick={() => setBulkOpen(true)}><Layers className="size-3.5" /> Toplu ekle</Button>}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Marka</Label>
              <Input list="auth-brands" value={form.brand} onChange={(e) => u({ brand: e.target.value })} placeholder="ör. Casio" />
              <datalist id="auth-brands">{brands.map((b) => <option key={b} value={b} />)}</datalist>
              <p className="text-[11px] text-muted-foreground">Listeden seç ya da elle yaz. Ürünün markasıyla eşleşir (büyük/küçük harf farkı gözetilmez); sitedeki kartta burada yazdığınız hâli görünür.</p>
            </div>
            <div className="space-y-1.5">
              <Label>Belge başlığı</Label>
              <Input value={form.documentTitle} onChange={(e) => u({ documentTitle: e.target.value })} placeholder="ör. Casio Yetkili Bayi Belgesi" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Yetki belgesi (PDF veya görsel)</Label>
            <div className="flex flex-wrap items-center gap-2">
              <input ref={fileRef} type="file" accept="application/pdf,image/png,image/jpeg,image/webp" className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) onUpload(f); }} />
              <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
                {uploading ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} Dosya yükle
              </Button>
              {form.documentUrl ? (
                <span className="flex items-center gap-2 text-sm">
                  <a href={form.documentUrl} target="_blank" rel="noopener" className="flex items-center gap-1 text-primary underline"><FileText className="size-4" /> Belgeyi aç</a>
                  <button type="button" onClick={() => u({ documentUrl: "" })} title="Belgeyi kaldır" className="text-muted-foreground hover:text-foreground"><X className="size-3.5" /></button>
                </span>
              ) : <span className="text-xs text-muted-foreground">Belge zorunlu değil — yoksa yalnız &quot;Yetkili Satıcı&quot; kartı gösterilir (görüntülenecek belge olmaz).</span>}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Kart metni (opsiyonel)</Label>
            <textarea value={form.note} onChange={(e) => u({ note: e.target.value })} rows={3}
              placeholder="Boş bırakılırsa otomatik metin kullanılır. {marka} ve {site} yer tutucularını kullanabilirsin."
              className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
            <p className="text-[11px] text-muted-foreground">Örn: &quot;{"{site}"}, {"{marka}"} markasının yetkili bayisidir.&quot; — Google Merchant kuralı: kart yalnız yetki BELGESİ yüklü markalarda ve muadil olmayan ürünlerde görünür; &quot;orijinal&quot;, &quot;hızlı teslimat&quot; gibi vaat eklemeyin.</p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={form.isAuthorized} onCheckedChange={(v) => u({ isAuthorized: v })} /> Bu markaya yetkiliyim (kartı göster)
            </label>
            <Button onClick={onSave} disabled={saving}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />} {editingId ? "Güncelle ve Gönder" : "Kaydet ve Gönder"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Mevcut beyanlar */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">Beyanlar ({rows.length})</span>
        <span className="text-xs text-muted-foreground">{siteCount} WooCommerce sitesine gönderilir</span>
        <Button variant="outline" size="sm" className="ml-auto" onClick={onPush} disabled={pushing || rows.length === 0}>
          {pushing ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Sitelere Gönder
        </Button>
      </div>

      {rows.length === 0 ? (
        <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">Henüz marka beyanı yok. Yukarıdan ekleyin.</CardContent></Card>
      ) : (
        <div className="space-y-2">
          {rows.map((row) => (
            <Card key={row.id} className={row.isAuthorized ? undefined : "opacity-60"}>
              <CardContent className="flex flex-wrap items-center gap-3 py-3">
                <ShieldCheck className={`size-5 shrink-0 ${row.isAuthorized ? "text-emerald-600" : "text-muted-foreground"}`} />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{row.brand}</span>
                    {row.isAuthorized ? <Badge variant="secondary" className="bg-emerald-500/10 text-emerald-700">Yetkili</Badge> : <Badge variant="outline">Pasif</Badge>}
                  </div>
                  {row.documentUrl ? (
                    <a href={row.documentUrl} target="_blank" rel="noopener" className="flex items-center gap-1 text-xs text-primary underline">
                      <FileText className="size-3.5" /> {row.documentTitle || "Belge"}
                    </a>
                  ) : <span className="text-xs text-amber-700 dark:text-amber-400">Belge yok — sitede kart GÖSTERİLMEZ (Google Merchant: belgesiz yetkili satıcı beyanı yapılmaz)</span>}
                </div>
                <div className="ml-auto flex items-center gap-1">
                  <Button variant="ghost" size="sm" onClick={() => onEdit(row)}><Pencil className="size-4" /></Button>
                  <Button variant="ghost" size="sm" onClick={() => onDelete(row)} disabled={busyId === row.id} className="text-destructive hover:text-destructive">
                    {busyId === row.id ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
