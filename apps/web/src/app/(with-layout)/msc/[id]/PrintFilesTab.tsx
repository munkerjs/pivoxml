"use client";
// Kart > Baskı Dosyaları: kartın kendi üretim dosyası (.3mf önerilir — filament/doluluk/plaka ayarları içinde).
// Dosyalar gizli klasörde; siteye GİTMEZ. Sipariş detayında İndir / Bambu Studio'da aç düğmeleriyle görünür.
// Kartın <form>'u İÇİNDE: tüm düğmeler type="button".
import React from "react";
import { toast } from "sonner";
import { Loader2, Trash2, UploadCloud } from "lucide-react";
import type { MscPrintFileRef } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/lib/confirm";
import { PRINT_CHUNK_BYTES, PRINT_MAX_BYTES, PRINT_MAX_FILES, printExtOf } from "@/lib/printedProducts/printFiles";
import { listPrintFilesAction, removePrintFileAction, type PrintInfo } from "./printFileActions";
import { PrintFileRow, ModelPageLink } from "./PrintFileButtons";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function uploadPrintFile(mscId: string, file: File, onProgress: (p: number) => void): Promise<MscPrintFileRef> {
  const uploadId = crypto.randomUUID().replace(/-/g, "");
  const total = Math.ceil(file.size / PRINT_CHUNK_BYTES);
  for (let i = 0; i < total; i++) {
    const blob = file.slice(i * PRINT_CHUNK_BYTES, Math.min(file.size, (i + 1) * PRINT_CHUNK_BYTES));
    const qs = new URLSearchParams({ mscId, uploadId, index: String(i), total: String(total), size: String(file.size), name: file.name });
    for (let attempt = 0; ; attempt++) {
      let res: Response | null = null;
      try { res = await fetch(`/api/msc/print-files/upload?${qs}`, { method: "POST", body: blob, headers: { "Content-Type": "application/octet-stream" } }); }
      catch (e) { if (attempt >= 3) throw e; await sleep(1500 * (attempt + 1)); continue; }
      const j = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; file?: MscPrintFileRef } | null;
      if (res.ok && j?.ok) { if (i === total - 1) { if (!j.file) throw new Error("Sunucu dosya bilgisini döndürmedi."); return j.file; } break; }
      if (res.status >= 500 && attempt < 3) { await sleep(1500 * (attempt + 1)); continue; }
      throw new Error(j?.error ?? `Yükleme başarısız (HTTP ${res.status}).`);
    }
    onProgress((i + 1) / total);
  }
  throw new Error("Boş dosya.");
}

export function PrintFilesTab({ mscId }: { mscId: string }) {
  const [info, setInfo] = React.useState<PrintInfo | null | undefined>(undefined);
  const [upload, setUpload] = React.useState<{ name: string; pct: number } | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const load = React.useCallback(() => { listPrintFilesAction(mscId).then(setInfo).catch(() => setInfo(null)); }, [mscId]);
  React.useEffect(() => { load(); }, [load]);
  const files = info?.files ?? [];
  const full = files.length >= PRINT_MAX_FILES;

  const onPick = async (list: FileList | null) => {
    const file = list?.[0];
    if (inputRef.current) inputRef.current.value = "";
    if (!file || upload) return;
    if (!printExtOf(file.name)) { toast.error("Yalnız .3mf, .stl, .step, .obj ya da .gcode yüklenebilir."); return; }
    if (file.size > PRINT_MAX_BYTES) { toast.error("Dosya en fazla 300 MB olabilir."); return; }
    setUpload({ name: file.name, pct: 0 });
    try { await uploadPrintFile(mscId, file, (pct) => setUpload({ name: file.name, pct })); toast.success("Baskı dosyası eklendi."); load(); }
    catch (e) { toast.error((e as Error).message || "Yükleme başarısız."); }
    finally { setUpload(null); }
  };
  const remove = async (f: MscPrintFileRef) => {
    if (!(await confirmDialog({ title: "Dosya silinsin mi?", text: `${f.name} kalıcı olarak silinir.`, confirmText: "Sil", danger: true }))) return;
    const r = await removePrintFileAction(mscId, f.id);
    if (r.ok) { toast.success("Silindi."); load(); } else toast.error(r.error ?? "Silinemedi.");
  };

  if (info === undefined) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</p>;
  return (
    <div className="space-y-4">
      <div className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground">
        Bu ürünü basarken kullandığınız dosyayı buraya yükleyin. <strong>.3mf</strong> önerilir: Bambu Studio projesi filament, doluluk ve
        plaka ayarlarınızı da saklar. Sipariş geldiğinde sipariş detayından <em>İndir</em> ya da <em>Bambu Studio&apos;da aç</em> ile açarsınız.
        Dosyalar yalnız panelde durur, mağaza sitesine gönderilmez.
      </div>
      {info?.url && <ModelPageLink url={info.url} site={info.site} />}
      <div className="space-y-2">
        {files.length === 0 && <p className="text-sm text-muted-foreground">Henüz baskı dosyası yok.</p>}
        {files.map((f) => (
          <PrintFileRow key={f.id} file={f} extra={
            <Button type="button" size="sm" variant="ghost" className="h-7 text-destructive" onClick={() => remove(f)} title="Sil"><Trash2 className="size-3.5" /></Button>
          } />
        ))}
      </div>
      <input ref={inputRef} type="file" accept=".3mf,.stl,.step,.stp,.obj,.gcode" className="hidden" onChange={(e) => onPick(e.target.files)} />
      {upload ? (
        <div className="space-y-1.5 rounded-lg border p-3">
          <p className="flex items-center gap-2 text-sm font-medium"><Loader2 className="size-4 animate-spin text-primary" /> {upload.name}: %{Math.round(upload.pct * 100)}</p>
          <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-[width]" style={{ width: `${Math.max(2, upload.pct * 100)}%` }} /></div>
        </div>
      ) : (
        <Button type="button" variant="outline" disabled={full} onClick={() => inputRef.current?.click()}>
          <UploadCloud className="size-4" /> {full ? `En çok ${PRINT_MAX_FILES} dosya` : "Baskı dosyası yükle (.3mf / .stl / .step / .obj / .gcode, ≤300 MB)"}
        </Button>
      )}
    </div>
  );
}
