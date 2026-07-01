"use client";
import React from "react";
import { toast } from "sonner";
import { UploadCloud, Loader2, X, ArrowLeft, ArrowRight, DownloadCloud, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { uploadMscImages, getSourceImages } from "../actions";

export function MscImages({ mscId, images, onChange }: { mscId: string; images: string[]; onChange: (imgs: string[]) => void }) {
  const [uploading, setUploading] = React.useState(false);
  const [dragOver, setDragOver] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) => f.type.startsWith("image/"));
    if (files.length === 0) return;
    setUploading(true);
    const fd = new FormData();
    files.forEach((f) => fd.append("files", f));
    const r = await uploadMscImages(fd);
    setUploading(false);
    if (r.ok && r.urls) onChange([...images, ...r.urls]);
    else toast.error(r.error ?? "Yüklenemedi");
  };

  const importFromSource = async () => {
    setImporting(true);
    const src = await getSourceImages(mscId);
    setImporting(false);
    if (src.length === 0) { toast.info("Kaynak üründe görsel bulunamadı."); return; }
    const merged = [...images, ...src.filter((u) => !images.includes(u))];
    onChange(merged);
    toast.success(`${merged.length - images.length} görsel eklendi`);
  };

  const remove = (i: number) => onChange(images.filter((_, idx) => idx !== i));
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= images.length) return;
    const next = [...images];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">İlk görsel ana görsel (kapak) olarak kullanılır. Sürükleyerek sıralayabilirsiniz.</p>
        <Button type="button" variant="outline" size="sm" disabled={importing} onClick={importFromSource}>
          {importing ? <Loader2 className="size-4 animate-spin" /> : <DownloadCloud className="size-4" />} Kaynaktan Getir
        </Button>
      </div>

      {/* Sürükle-bırak / tıkla-yükle alanı */}
      <div
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); handleFiles(e.dataTransfer.files); }}
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-8 text-center transition ${dragOver ? "border-primary bg-primary/5" : "border-input hover:bg-muted/40"}`}
      >
        {uploading ? <Loader2 className="size-8 animate-spin text-primary" /> : <UploadCloud className="size-8 text-muted-foreground" />}
        <p className="text-sm font-medium">{uploading ? "Yükleniyor…" : "Görselleri buraya sürükleyin veya tıklayıp seçin"}</p>
        <p className="text-xs text-muted-foreground">PNG, JPG, WEBP · en fazla 5MB</p>
        <input ref={inputRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { if (e.target.files) handleFiles(e.target.files); e.target.value = ""; }} />
      </div>

      {images.length > 0 && (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
          {images.map((url, i) => (
            <div key={url + i} className="group relative aspect-square overflow-hidden rounded-md border bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="" className="size-full object-cover" />
              {i === 0 && <span className="absolute left-1 top-1 inline-flex items-center gap-0.5 rounded bg-primary px-1.5 py-0.5 text-[10px] font-medium text-primary-foreground"><Star className="size-3 fill-current" /> Kapak</span>}
              <div className="absolute inset-0 flex items-center justify-center gap-1 bg-black/40 opacity-0 transition group-hover:opacity-100">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="rounded bg-white/90 p-1 text-black disabled:opacity-40" title="Sola al"><ArrowLeft className="size-3.5" /></button>
                <button type="button" onClick={() => remove(i)} className="rounded bg-destructive p-1 text-white" title="Sil"><X className="size-3.5" /></button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === images.length - 1} className="rounded bg-white/90 p-1 text-black disabled:opacity-40" title="Sağa al"><ArrowRight className="size-3.5" /></button>
              </div>
            </div>
          ))}
        </div>
      )}
      {images.length === 0 && <p className="text-center text-sm text-muted-foreground">Henüz görsel yok. Yükleyin ya da &quot;Kaynaktan Getir&quot; ile ekleyin.</p>}
    </div>
  );
}
