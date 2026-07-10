"use client";
import React from "react";
import { BrowserMultiFormatReader, type IScannerControls } from "@zxing/browser";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";

/** Kamerayla barkod tarar (mobilde arka kamera). Okunca onScan(code) çağırır ve kapanır. */
export function BarcodeScanner({ open, onClose, onScan }: { open: boolean; onClose: () => void; onScan: (code: string) => void }) {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const controlsRef = React.useRef<IScannerControls | null>(null);
  const [err, setErr] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setErr(null);
    const reader = new BrowserMultiFormatReader();
    let cancelled = false;
    (async () => {
      try {
        const controls = await reader.decodeFromConstraints(
          { video: { facingMode: { ideal: "environment" } } },
          videoRef.current!,
          (result, _e, ctrl) => { if (result) { ctrl.stop(); onScan(result.getText()); } },
        );
        if (cancelled) controls.stop(); else controlsRef.current = controls;
      } catch {
        setErr("Kamera açılamadı. Tarayıcıda kamera iznini verdiğinizden emin olun.");
      }
    })();
    return () => { cancelled = true; controlsRef.current?.stop(); controlsRef.current = null; };
  }, [open, onScan]);

  return (
    <Modal open={open} onClose={onClose} title="Barkod Tara" className="max-w-sm">
      <div className="space-y-2">
        {err ? (
          <p className="text-sm text-destructive">{err}</p>
        ) : (
          <div className="relative overflow-hidden rounded-md border bg-black">
            <video ref={videoRef} className="aspect-square w-full object-cover" muted playsInline />
            <div className="pointer-events-none absolute inset-6 rounded-md border-2 border-white/70" />
          </div>
        )}
        <p className="text-xs text-muted-foreground">Barkodu kutunun içine gösterin; otomatik okunur.</p>
        <div className="flex justify-end"><Button variant="outline" onClick={onClose}>Kapat</Button></div>
      </div>
    </Modal>
  );
}
