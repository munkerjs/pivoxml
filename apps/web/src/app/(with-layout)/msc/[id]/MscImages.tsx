"use client";
import React from "react";
import { toast } from "sonner";
import { UploadCloud, Loader2, X, ArrowLeft, ArrowRight, Star, ZoomIn, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ImageStudioModal } from "./ImageStudioModal";
import { ImageLightbox } from "@/components/ui/ImageLightbox";
import { uploadMscImages, getSourceImages } from "../actions";

/** onLock: kullanıcı görselleri düzenlediğinde (ekle/sil/sırala) çağrılır — "images" alanını kilitler. */
export function MscImages({ mscId, images, onChange, onLock }: { mscId: string; images: string[]; onChange: (imgs: string[]) => void; onLock: () => void }) {
  const [zoom, setZoom] = React.useState<number | null>(null);
  const [studio, setStudio] = React.useState<number | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [dragOver, setDragOver] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  // Görsel yoksa kaynak feed ürününden otomatik getir (kilitlemez — sadece gösterir).
  React.useEffect(() => {
    if (images.length > 0) return;
    getSourceImages(mscId).then((src) => { if (src.length) onChange(src); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mscId]);

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) => f.type.startsWith("image/"));
    if (files.length === 0) return;
    setUploading(true);
    const fd = new FormData();
    files.forEach((f) => fd.append("files", f));
    const r = await uploadMscImages(fd);
    setUploading(false);
    if (r.ok && r.urls) { onChange([...images, ...r.urls]); onLock(); }
    else toast.error(r.error ?? "Yüklenemedi");
  };

  const remove = (i: number) => { onChange(images.filter((_, idx) => idx !== i)); onLock(); };
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= images.length) return;
    const next = [...images];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next); onLock();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-3xl text-sm text-muted-foreground">İlk görsel kapak olarak kullanılır. Kaynak görseller otomatik gelir; ekler/siler/sıralarsan &quot;Görseller&quot; alanı kilitlenir (senkron dokunmaz).</p>
        {images.length > 0 && <Button type="button" variant="outline" size="sm" onClick={() => setStudio(0)}><Wand2 className="size-4" /> Görsel Stüdyosu</Button>}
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
            <div key={url + i} className="group relative aspect-square overflow-hidden rounded-md border bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="" className="size-full object-contain p-1.5" />
              {i === 0 && <span className="absolute left-1 top-1 inline-flex items-center gap-0.5 rounded bg-primary px-1.5 py-0.5 text-[10px] font-medium text-primary-foreground"><Star className="size-3 fill-current" /> Kapak</span>}
              {/* Üzerine gelince büyüteç: görsele tıklayınca büyük hali; alt şeritte sırala/sil. */}
              <button type="button" onClick={() => setZoom(i)} aria-label="Görseli büyüt"
                className="absolute inset-0 grid cursor-zoom-in place-items-center bg-black/0 transition group-hover:bg-black/35 focus-visible:bg-black/35 focus-visible:outline-none">
                <span className="grid size-10 place-items-center rounded-full bg-white/95 text-black opacity-0 shadow-md transition group-hover:opacity-100 group-focus-within:opacity-100"><ZoomIn className="size-5" /></span>
              </button>
              <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-gradient-to-t from-black/60 to-transparent p-1.5 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="rounded bg-white/90 p-1 text-black disabled:opacity-40" title="Sola al"><ArrowLeft className="size-3.5" /></button>
                <button type="button" onClick={() => setStudio(i)} className="rounded bg-white/90 p-1 text-black" title="Görsel Stüdyosu'nda aç (beyaz zemin, ölçü, sıkıştırma)"><Wand2 className="size-3.5" /></button>
                <button type="button" onClick={() => remove(i)} className="rounded bg-destructive p-1 text-white" title="Sil"><X className="size-3.5" /></button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === images.length - 1} className="rounded bg-white/90 p-1 text-black disabled:opacity-40" title="Sağa al"><ArrowRight className="size-3.5" /></button>
              </div>
            </div>
          ))}
        </div>
      )}
      {zoom != null && <ImageLightbox images={images} startIndex={zoom} onClose={() => setZoom(null)} />}
      {studio != null && <ImageStudioModal mscId={mscId} images={images} startIndex={studio} onClose={() => setStudio(null)} onApply={(next) => { onChange(next); onLock(); }} />}
      {images.length === 0 && <p className="text-center text-sm text-muted-foreground">Henüz görsel yok. Yükleyin ya da &quot;Kaynaktan Getir&quot; ile ekleyin.</p>}
    </div>
  );
}
