"use client";
// Baskı dosyası düğmeleri (kart sekmesi + sipariş detayı): İndir / Bambu Studio'da aç / Model sayfası.
// İndirme adresi her tıklamada sunucudan 2 saatlik imzalı alınır; dilimleyici dosyayı bu adresten kendi indirir.
import React from "react";
import { toast } from "sonner";
import { Download, ExternalLink, Loader2, Box } from "lucide-react";
import type { MscPrintFileRef } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { slicerOpenUrl } from "@/lib/printedProducts/printFiles";
import { PRINT_SITE_LABEL, type PrintSite } from "@/lib/printedProducts/sites";
import { formatBytes } from "@/lib/msc/videos";
import { printFileLinkAction } from "./printFileActions";

const SLICEABLE = new Set(["3mf", "stl", "step", "stp", "obj"]);

export function PrintFileRow({ file, extra }: { file: MscPrintFileRef; extra?: React.ReactNode }) {
  const [busy, setBusy] = React.useState<"dl" | "bambu" | null>(null);
  const go = async (kind: "dl" | "bambu") => {
    setBusy(kind);
    try {
      const r = await printFileLinkAction(file.id);
      if (!r.ok || !r.path) { toast.error(r.error ?? "Bağlantı alınamadı."); return; }
      const abs = `${window.location.origin}${r.path}`;
      if (kind === "dl") window.location.href = abs;
      else {
        window.location.href = slicerOpenUrl("bambu", abs);
        toast.message("Bambu Studio açılmadıysa", { description: "Bilgisayarınızda Bambu Studio yüklü olmalı. Açılmazsa dosyayı İndir ile alıp Bambu Studio'ya sürükleyin." });
      }
    } catch { toast.error("İşlem başarısız; sayfayı yenileyip tekrar deneyin."); }
    finally { setBusy(null); }
  };
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm">
      <Box className="size-4 shrink-0 text-violet-600" />
      <span className="min-w-0 flex-1 truncate" title={file.name}>{file.name}</span>
      <span className="text-[11px] uppercase text-muted-foreground">{file.ext} · {formatBytes(file.size)}</span>
      <Button type="button" size="sm" variant="outline" className="h-7" disabled={!!busy} onClick={() => go("dl")}>
        {busy === "dl" ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />} İndir
      </Button>
      {SLICEABLE.has(file.ext) && (
        <Button type="button" size="sm" variant="outline" className="h-7" disabled={!!busy} onClick={() => go("bambu")} title="Bilgisayarda Bambu Studio yüklüyse dosyayı doğrudan açar (deneysel)">
          {busy === "bambu" ? <Loader2 className="size-3.5 animate-spin" /> : <ExternalLink className="size-3.5" />} Bambu Studio&apos;da aç
        </Button>
      )}
      {extra}
    </div>
  );
}

export function ModelPageLink({ url, site }: { url: string; site: string }) {
  if (!/^https?:\/\//i.test(url)) return null;
  const label = PRINT_SITE_LABEL[site as PrintSite] ?? "Model sayfası";
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-violet-700 hover:underline dark:text-violet-300">
      <ExternalLink className="size-3.5" /> Model sayfasını aç ({label})
    </a>
  );
}
