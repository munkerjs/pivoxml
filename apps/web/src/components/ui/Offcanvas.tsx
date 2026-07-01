"use client";
import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Sağdan açılan kenar paneli (offcanvas). Filtre/ayar panelleri için. */
export function Offcanvas({ open, onClose, title, children, footer }: {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  // Açıkken arka plandaki sayfanın kaymasını engelle (scroll offcanvas gövdesinde kalsın).
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[100]">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col border-l bg-popover shadow-xl">
        <div className="flex items-center justify-between gap-2 border-b p-3">
          <h3 className="text-sm font-semibold">{title}</h3>
          <Button type="button" variant="ghost" size="icon" className="size-7" onClick={onClose}><X className="size-4" /></Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
        {footer && <div className="border-t p-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
