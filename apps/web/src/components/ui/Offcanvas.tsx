"use client";
import React from "react";
import { useScrollLock } from "./useScrollLock";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Sağdan açılan kenar paneli (offcanvas). Filtre/ayar panelleri için. */
export function Offcanvas({ open, onClose, title, children, footer, size = "md" }: {
  open: boolean;
  /** Panel genişliği: md (varsayılan, filtreler) · lg · xl (ayrıntı/grafik panelleri). */
  size?: "md" | "lg" | "xl";
  onClose: () => void;
  title?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  // Açıkken arka plandaki sayfanın kaymasını engelle (scroll offcanvas gövdesinde kalsın).
  useScrollLock(open);

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[150]">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className={`absolute right-0 top-0 flex h-full w-full ${size === "xl" ? "max-w-4xl" : size === "lg" ? "max-w-2xl" : "max-w-md"} flex-col border-l bg-popover shadow-xl`}>
        <div className="flex items-center justify-between gap-2 border-b p-3">
          <h3 className="text-sm font-semibold">{title}</h3>
          <Button type="button" variant="ghost" size="icon" className="size-7" onClick={onClose}><X className="size-4" /></Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">{children}</div>
        {footer && <div className="border-t p-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
