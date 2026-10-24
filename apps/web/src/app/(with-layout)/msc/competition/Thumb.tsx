"use client";
// Rekabet Analizi küçük ürün görseli: tıklayınca büyür (ImageLightbox). Satır/kart tıklamasını tetiklemez.
import React from "react";
import { ImageIcon } from "lucide-react";
import { ImageLightbox } from "@/components/ui/ImageLightbox";
import { cn } from "@/lib/utils";
import { imgUrl } from "@/lib/img";

export function Thumb({ src, title, className }: { src: string | null; title?: string; className?: string }) {
  const [open, setOpen] = React.useState(false);
  const box = cn("relative block shrink-0 overflow-hidden rounded border bg-white", className ?? "size-11");
  if (!src) return <span className={box}><span className="absolute inset-0 flex items-center justify-center"><ImageIcon className="size-4 text-muted-foreground" /></span></span>;
  return (
    <>
      <button type="button" className={cn(box, "cursor-zoom-in hover:ring-2 hover:ring-primary/40")} title="Büyüt"
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imgUrl(src, 128) ?? src} alt="" className="absolute inset-0 h-full w-full object-contain p-0.5" loading="lazy" />
      </button>
      {/* Portal olayları React ağacında yukarı kabarır: satır tıklamasına (detay açma) ulaşmasın. */}
      {open && <span className="contents" onClick={(e) => e.stopPropagation()}><ImageLightbox images={[imgUrl(src, 1600) ?? src]} title={title} onClose={() => setOpen(false)} /></span>}
    </>
  );
}
