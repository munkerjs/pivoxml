"use client";
// Yetkili Satıcı > Toplu ekle: markaları listeden işaretle (ya da satır satır yaz) → aynı belge/başlık/metin hepsine yazılır,
// sitelere tek kez gönderilir. Beyanı olan markalar varsayılan ATLANIR (mevcut belge ezilmesin); "üzerine yaz" ile güncellenir.
import React from "react";
import { toast } from "sonner";
import { FileText, Layers, Loader2, Search, Upload, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { Switch } from "@/components/ui/switch";
import { saveAuthorizationsBulk, uploadAuthDocument } from "./actions";

const low = (s: string) => s.trim().toLocaleLowerCase("tr");

export function BulkAuthorizationModal({ brands, existing, onClose, onSaved }: { brands: string[]; existing: string[]; onClose: () => void; onSaved: () => void }) {
  const [q, setQ] = React.useState("");
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [extra, setExtra] = React.useState("");
  const [overwrite, setOverwrite] = React.useState(false);
  const [isAuthorized, setIsAuthorized] = React.useState(true);
  const [documentUrl, setDocumentUrl] = React.useState("");
  const [documentTitle, setDocumentTitle] = React.useState("");
  const [note, setNote] = React.useState("");
  const [uploading, setUploading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const has = React.useMemo(() => new Set(existing.map(low)), [existing]);
  const shown = React.useMemo(() => { const k = low(q); return k ? brands.filter((b) => low(b).includes(k)) : brands; }, [brands, q]);
  // Seçilen + elle yazılan (satır/virgül), küçük harfe göre tekil.
  const all = React.useMemo(() => {
    const m = new Map<string, string>();
    for (const b of [...picked, ...extra.split(/[\n,;]+/)]) { const v = b.trim(); if (v && !m.has(low(v))) m.set(low(v), v); }
    return [...m.values()];
  }, [picked, extra]);
  const willSkip = overwrite ? 0 : all.filter((b) => has.has(low(b))).length;

  const toggle = (b: string, on: boolean) => setPicked((p) => { const n = new Set(p); if (on) n.add(b); else n.delete(b); return n; });
  const pickShown = (on: boolean) => setPicked((p) => { const n = new Set(p); for (const b of shown) { if (on) n.add(b); else n.delete(b); } return n; });

  const onUpload = async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    setUploading(true);
    try {
      const r = await uploadAuthDocument(fd);
      if (r.ok && r.url) { setDocumentUrl(r.url); toast.success("Belge yüklendi."); }
      else toast.error(r.error ?? "Yükleme hatası");
    } catch { toast.error("Yükleme hatası"); }
    finally { setUploading(false); }
  };

  const save = async () => {
    if (!all.length) { toast.error("En az bir marka seçin."); return; }
    setSaving(true);
    try {
      const r = await saveAuthorizationsBulk({ brands: all, overwrite, isAuthorized, documentUrl, documentTitle, note });
      if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi"); return; }
      toast.success(`${r.saved ?? 0} marka kaydedildi${r.skipped ? `, ${r.skipped} atlandı (beyanı vardı)` : ""} — ${r.result?.pushed ?? 0}/${r.result?.total ?? 0} siteye gönderildi.`);
      onSaved();
      onClose();
    } catch { toast.error("Kaydetme hatası"); }
    finally { setSaving(false); }
  };

  return (
    <Modal open onClose={() => !saving && onClose()} title="Toplu marka beyanı" className="max-w-3xl">
      <div className="space-y-4 text-sm">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Markalar ({picked.size} seçili)</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Marka ara…" className="pl-8" />
            </div>
            <div className="flex gap-2 text-xs">
              <button type="button" className="text-primary hover:underline" onClick={() => pickShown(true)}>Görünenleri seç ({shown.length})</button>
              <button type="button" className="text-muted-foreground hover:underline" onClick={() => pickShown(false)}>Görünenleri bırak</button>
            </div>
            <div className="h-64 overflow-auto rounded-md border">
              {shown.map((b) => (
                <label key={b} className="flex cursor-pointer items-center gap-2 px-2 py-1.5 hover:bg-muted/50">
                  <input type="checkbox" checked={picked.has(b)} onChange={(e) => toggle(b, e.target.checked)} />
                  <span className="truncate">{b}</span>
                  {has.has(low(b)) && <Badge variant="outline" className="ml-auto shrink-0 text-[10px]">beyan var</Badge>}
                </label>
              ))}
              {!shown.length && <p className="p-3 text-center text-xs text-muted-foreground">Eşleşen marka yok.</p>}
            </div>
            <Label className="pt-1">Listede olmayanlar (her satıra bir marka)</Label>
            <textarea value={extra} onChange={(e) => setExtra(e.target.value)} rows={3} placeholder={"Dymo\nCasio"}
              className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
          </div>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Belge başlığı</Label>
              <Input value={documentTitle} onChange={(e) => setDocumentTitle(e.target.value)} placeholder="ör. {marka} Yetkili Bayi Belgesi" />
              <p className="text-[11px] text-muted-foreground">{"{marka}"} her markanın adıyla değişir.</p>
            </div>
            <div className="space-y-1.5">
              <Label>Yetki belgesi (hepsine aynı belge)</Label>
              <div className="flex flex-wrap items-center gap-2">
                <input ref={fileRef} type="file" accept="application/pdf,image/png,image/jpeg,image/webp" className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) void onUpload(f); }} />
                <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
                  {uploading ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} Dosya yükle
                </Button>
                {documentUrl && (
                  <span className="flex items-center gap-2">
                    <a href={documentUrl} target="_blank" rel="noopener" className="flex items-center gap-1 text-primary underline"><FileText className="size-4" /> Belgeyi aç</a>
                    <button type="button" onClick={() => setDocumentUrl("")} title="Belgeyi kaldır" className="text-muted-foreground hover:text-foreground"><X className="size-3.5" /></button>
                  </span>
                )}
              </div>
              {!documentUrl && <p className="text-[11px] text-amber-700 dark:text-amber-400">Belgesiz markada sitede kart GÖSTERİLMEZ (Google Merchant). Belgeyi sonra tek tek de ekleyebilirsiniz.</p>}
            </div>
            <div className="space-y-1.5">
              <Label>Kart metni (opsiyonel)</Label>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3}
                placeholder="Boş = otomatik metin. {marka} ve {site} kullanılabilir."
                className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
            </div>
            <label className="flex items-center gap-2"><Switch checked={isAuthorized} onCheckedChange={setIsAuthorized} /> Bu markalara yetkiliyim (kartı göster)</label>
            <label className="flex items-center gap-2"><Switch checked={overwrite} onCheckedChange={setOverwrite} /> Beyanı olan markaların üzerine yaz</label>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
          <span className="mr-auto text-xs text-muted-foreground">
            {all.length} marka{willSkip ? ` · ${willSkip} tanesi beyanı olduğu için atlanacak` : ""}
          </span>
          <Button variant="outline" size="sm" onClick={onClose} disabled={saving}>Vazgeç</Button>
          <Button size="sm" onClick={save} disabled={saving || uploading || all.length - willSkip === 0}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Layers className="size-4" />} {all.length - willSkip} markayı kaydet ve gönder
          </Button>
        </div>
      </div>
    </Modal>
  );
}
