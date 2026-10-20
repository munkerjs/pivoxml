"use client";
import React from "react";
import { useScrollLock } from "./useScrollLock";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

/** Portal tabanlı, ekran ortasında modal. Tüm sistemde form/seçim için ortak kullanılır. */
export function Modal({ open, onClose, title, children, className, overlayClassName }: {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  /** Katman (ör. "z-[170]"): offcanvas (z-150) içinden açılan pencereler için. */
  overlayClassName?: string;
}) {
  useScrollLock(open);
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className={cn("fixed inset-0 z-[100] flex items-center justify-center p-4", overlayClassName)}>
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className={cn("relative z-10 flex min-w-0 max-h-[92dvh] w-full max-w-2xl flex-col rounded-lg border bg-popover shadow-xl", className)}>
        {title && (
          <div className="flex items-center justify-between gap-2 border-b p-3">
            <h3 className="text-sm font-semibold">{title}</h3>
            <Button type="button" variant="ghost" size="icon" className="size-7" onClick={onClose}><X className="size-4" /></Button>
          </div>
        )}
        <div className="min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain p-4">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
