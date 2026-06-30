"use client";
import React, { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { cn } from "@/lib/utils";

export function ProductGallery({ images }: { images: string[] }) {
  const [active, setActive] = useState(0);
  const [lightbox, setLightbox] = useState(false);
  const touchX = useRef<number | null>(null);

  if (!images.length) {
    return <div className="flex aspect-square w-full items-center justify-center rounded-lg border bg-muted text-sm text-muted-foreground">Görsel yok</div>;
  }

  const go = (dir: number) => setActive((i) => (i + dir + images.length) % images.length);
  const onTouchStart = (e: React.TouchEvent) => { touchX.current = e.touches[0].clientX; };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchX.current == null) return;
    const dx = e.changedTouches[0].clientX - touchX.current;
    if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
    touchX.current = null;
  };

  const NavBtn = ({ dir, side }: { dir: number; side: "left" | "right" }) => (
    <button type="button" onClick={(e) => { e.stopPropagation(); go(dir); }}
      className={cn("absolute top-1/2 z-10 -translate-y-1/2 rounded-full border bg-background/80 p-1 shadow hover:bg-background", side === "left" ? "left-2" : "right-2")}>
      {dir < 0 ? <ChevronLeft className="size-4" /> : <ChevronRight className="size-4" />}
    </button>
  );

  const Thumbs = ({ size }: { size: string }) => (
    <div className="flex flex-wrap gap-2">
      {images.map((img, i) => (
        <button key={i} type="button" onClick={() => setActive(i)}
          className={cn("overflow-hidden rounded-md border", size, i === active ? "ring-2 ring-primary" : "opacity-70 hover:opacity-100")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={img} alt="" className="h-full w-full object-cover" />
        </button>
      ))}
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="group relative aspect-square w-full overflow-hidden rounded-lg border bg-muted">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={images[active]} alt="" onClick={() => setLightbox(true)} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}
          className="h-full w-full cursor-zoom-in object-contain transition-transform duration-200 group-hover:scale-110" />
        {images.length > 1 && (
          <>
            <NavBtn dir={-1} side="left" />
            <NavBtn dir={1} side="right" />
            <span className="absolute bottom-2 right-2 rounded bg-black/60 px-1.5 py-0.5 text-xs text-white">{active + 1}/{images.length}</span>
          </>
        )}
      </div>
      {images.length > 1 && <Thumbs size="size-14" />}

      {lightbox && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-black/85 p-4" onClick={() => setLightbox(false)}>
          <button type="button" className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white hover:bg-white/20" onClick={() => setLightbox(false)}><X className="size-5" /></button>
          <div className="relative flex max-h-[80vh] w-full max-w-4xl items-center justify-center" onClick={(e) => e.stopPropagation()} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={images[active]} alt="" className="max-h-[80vh] w-auto object-contain" />
            {images.length > 1 && (
              <>
                <button type="button" onClick={() => go(-1)} className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"><ChevronLeft className="size-6" /></button>
                <button type="button" onClick={() => go(1)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"><ChevronRight className="size-6" /></button>
              </>
            )}
          </div>
          {images.length > 1 && (
            <div className="mt-4 max-w-full overflow-x-auto" onClick={(e) => e.stopPropagation()}>
              <Thumbs size="size-12" />
            </div>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}
