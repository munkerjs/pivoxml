"use client";
import React, { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { fetchFeedSample, fetchFeedSampleForFeed, type FetchSampleInput } from "./xmlActions";
import type { ParsedProduct } from "@/lib/feeds/xml";

/**
 * "XML Yapısını Getir": canlı XML çeker, ürünler arası gezinir, alanları listeler.
 * - `feedId` verilirse kayıtlı feed config'i sunucuda okunur (gizli anahtar client'a gitmez).
 * - aksi halde XML ayarlarını içinde bulunduğu formdan okur (yeni feed formu).
 * - `onPick` verilirse her alan satırı tıklanabilir olur (alan eşleme: kaynak yolu seç).
 */
export function XmlExplorer({ targetField, feedId, onPick }: {
  targetField?: string;
  feedId?: string;
  onPick?: (path: string) => void;
}) {
  const [products, setProducts] = useState<ParsedProduct[]>([]);
  const [idx, setIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [detected, setDetected] = useState("");

  const readFromForm = (form: HTMLFormElement): FetchSampleInput => {
    const fd = new FormData(form);
    let headers: Record<string, string> = {};
    try { const h = String(fd.get("authHeaders") ?? "").trim(); if (h) headers = JSON.parse(h); } catch { headers = {}; }
    const ua = String(fd.get("userAgent") ?? "");
    const uaManual = String(fd.get("userAgentManual") ?? "");
    return {
      xmlUrl: String(fd.get("xmlUrl") ?? ""),
      productNodePath: String(fd.get("productNodePath") ?? "") || undefined,
      username: String(fd.get("authUsername") ?? "") || undefined,
      password: String(fd.get("authPassword") ?? "") || undefined,
      headers,
      userAgent: ua === "manual" ? uaManual : ua,
    };
  };

  const run = async (form: HTMLFormElement | null) => {
    setLoading(true); setErr(null);
    const res = feedId
      ? await fetchFeedSampleForFeed(feedId)
      : form ? await fetchFeedSample(readFromForm(form)) : { ok: false as const, error: "Form bulunamadı" };
    setLoading(false);
    if (!res.ok) { setErr(res.error ?? "Hata"); setProducts([]); return; }
    setProducts(res.products ?? []); setIdx(0); setDetected(res.detectedPath ?? "");
    if (targetField && res.detectedPath && form) {
      const input = form.elements.namedItem(targetField) as HTMLInputElement | null;
      if (input && !input.value) input.value = res.detectedPath;
    }
  };

  const p = products[idx];
  return (
    <div className="space-y-2 rounded-md border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" disabled={loading} onClick={(e) => run((e.currentTarget as HTMLButtonElement).form)}>
          {loading ? "Getiriliyor…" : (onPick ? "XML'den Seç" : "XML Yapısını Getir")}
        </Button>
        {detected && <span className="text-xs text-muted-foreground">Algılanan ürün yolu: <code className="rounded bg-muted px-1">{detected}</code></span>}
        {onPick && products.length > 0 && <span className="text-xs text-muted-foreground">Bir alana tıklayarak kaynak yolunu seçin.</span>}
      </div>
      {err && <p className="text-sm text-destructive">{err}</p>}
      {products.length > 0 && p && (
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm">
            <Button type="button" variant="ghost" size="icon" className="size-7" disabled={idx === 0} onClick={() => setIdx((i) => Math.max(0, i - 1))}><ChevronLeft className="size-4" /></Button>
            <span>Ürün {idx + 1} / {products.length}</span>
            <Button type="button" variant="ghost" size="icon" className="size-7" disabled={idx === products.length - 1} onClick={() => setIdx((i) => Math.min(products.length - 1, i + 1))}><ChevronRight className="size-4" /></Button>
          </div>
          <div className="max-h-64 overflow-auto rounded border">
            <table className="w-full text-sm">
              <tbody>
                {p.fields.map((f, i) => (
                  <tr key={i} onClick={onPick ? () => onPick(f.path) : undefined}
                    className={cn("border-b last:border-0", onPick && "cursor-pointer hover:bg-accent")}>
                    <td className="px-2 py-1 font-mono text-xs text-muted-foreground">{f.path}</td>
                    <td className="px-2 py-1">{f.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
