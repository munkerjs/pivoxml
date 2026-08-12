"use client";
import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Ürün görsellerini tam ekran, geçişli (prev/next + klavye ok tuşları + küçük
 * resim şeridi) gösteren lightbox. Tüm ürün gridlerinde görsele tıklayınca açılır.
 */
export function ImageLightbox({ images, startIndex = 0, title, onClose }: {
  images: string[];
  startIndex?: number;
  title?: string;
  onClose: () => void;
}) {
  const count = images.length;
  const [idx, setIdx] = useState(() => Math.min(Math.max(startIndex, 0), Math.max(count - 1, 0)));

  const go = useCallback((delta: number) => {
    setIdx((i) => (count ? (i + delta + count) % count : 0));
  }, [count]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    // arka plan kaymasını kilitle
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [go, onClose]);

  if (typeof document === "undefined" || !count) return null;

  return createPortal(
    <div className="fixed inset-0 z-[120] flex flex-col bg-black/85" onClick={onClose}>
      {/* Üst bar: başlık + sayaç + kapat */}
      <div className="flex items-center justify-between gap-2 p-3 text-white" onClick={(e) => e.stopPropagation()}>
        <div className="min-w-0 flex-1 truncate text-sm font-medium" title={title}>{title || "Ürün görselleri"}</div>
        <div className="shrink-0 text-xs tabular-nums text-white/70">{idx + 1} / {count}</div>
        <button type="button" onClick={onClose} className="ml-1 grid size-8 shrink-0 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20" aria-label="Kapat">
          <X className="size-5" />
        </button>
      </div>

      {/* Ana görsel + oklar */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden px-3" onClick={(e) => e.stopPropagation()}>
        {count > 1 && (
          <button type="button" onClick={() => go(-1)} className="absolute left-3 z-10 grid size-11 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/25" aria-label="Önceki">
            <ChevronLeft className="size-6" />
          </button>
        )}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={images[idx]} alt="" className="max-h-full max-w-full select-none rounded object-contain" draggable={false} />
        {count > 1 && (
          <button type="button" onClick={() => go(1)} className="absolute right-3 z-10 grid size-11 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/25" aria-label="Sonraki">
            <ChevronRight className="size-6" />
          </button>
        )}
      </div>

      {/* Küçük resim şeridi */}
      {count > 1 && (
        <div className="flex justify-center gap-2 overflow-x-auto p-3" onClick={(e) => e.stopPropagation()}>
          {images.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={`${src}-${i}`}
              src={src}
              alt=""
              onClick={() => setIdx(i)}
              className={cn(
                "size-14 shrink-0 cursor-pointer rounded object-cover ring-2 transition",
                i === idx ? "ring-white opacity-100" : "ring-transparent opacity-50 hover:opacity-90",
              )}
            />
          ))}
        </div>
      )}
    </div>,
    document.body,
  );
}
