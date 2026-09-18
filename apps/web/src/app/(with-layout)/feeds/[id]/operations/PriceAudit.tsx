"use client";
import React, { useState } from "react";
import { toast } from "sonner";
import type { FeedPriceAudit } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { AlertTriangle, Search, RefreshCw, CheckCircle2 } from "lucide-react";
import { getPriceAudit, applyCurrencyFormat, applyProductFormat, runReparse } from "./priceAuditActions";

const FMT: Record<string, string> = { auto: "Otomatik / Feed varsayılanı", comma: "Virgül ondalık (1.234,56)", dot: "Nokta ondalık (1,234.56)" };
const fmtNum = (v: string | number | null) => (v == null || v === "" ? "—" : Number(v).toLocaleString("tr-TR", { maximumFractionDigits: 4 }));

function FormatSelect({ value, disabled, onChange }: { value: string; disabled?: boolean; onChange: (v: string) => void }) {
  return (
    <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}
      className="h-8 rounded-md border border-input bg-transparent px-2 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50">
      <option value="auto">{FMT.auto}</option>
      <option value="comma">{FMT.comma}</option>
      <option value="dot">{FMT.dot}</option>
    </select>
  );
}

export function PriceAudit({ feedId }: { feedId: string }) {
  const [audit, setAudit] = useState<FeedPriceAudit | null>(null);
  const [loading, setLoading] = useState(false);
  const [reparsing, setReparsing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const r = await getPriceAudit(feedId);
      if (!r.ok || !r.audit) { toast.error(r.error ?? "Denetlenemedi"); return; }
      setAudit(r.audit);
    } catch { toast.error("Denetlenemedi"); } finally { setLoading(false); }
  };

  const setCurrency = async (normalized: string, fmt: string) => {
    setBusy("cur:" + normalized);
    try {
      const r = await applyCurrencyFormat(feedId, normalized, fmt);
      if (!r.ok) { toast.error(r.error ?? "Uygulanamadı"); return; }
      toast.success(`${normalized} biçimi güncellendi — Yeniden Hesapla ile uygula`);
      await load();
    } finally { setBusy(null); }
  };
  const setProduct = async (id: string, fmt: string) => {
    setBusy("prod:" + id);
    try {
      const r = await applyProductFormat(feedId, [id], fmt === "auto" ? "" : fmt);
      if (!r.ok) { toast.error(r.error ?? "Uygulanamadı"); return; }
      toast.success("Ürün biçimi güncellendi — Yeniden Hesapla ile uygula");
      await load();
    } finally { setBusy(null); }
  };
  const reparse = async () => {
    setReparsing(true);
    try {
      const r = await runReparse(feedId);
      if (!r.ok) { toast.error(r.error ?? "Hesaplanamadı"); return; }
      if (r.invalidVat) toast.warning(`${r.invalidVat} üründe KDV oranı geçersiz; bu ürünlerin fiyatları korunarak atlandı.`);
      toast.success(`${r.updated ?? 0} ürün yeniden hesaplandı${r.noRaw ? ` · ${r.noRaw} üründe ham fiyat yok (feed'i bir kez çalıştırın)` : ""}`);
      await load();
    } finally { setReparsing(false); }
  };

  if (!audit) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Feed&apos;in fiyatlarını tarar: her para birimi için doğru sayı biçimini <strong>örnek ham fiyatlardan</strong> tahmin eder ve
          medyandan büyükçe sapan (yanlış çözülmüş olabilecek) ürünleri işaretler. Karışık-biçim gönderen feed&apos;lerde (ör. USD nokta,
          TL virgül) buradan <strong>para-birimi</strong> veya <strong>ürün</strong> bazında biçim belirleyebilirsiniz.
        </p>
        <Button type="button" onClick={load} disabled={loading}>
          <Search className="size-4" /> {loading ? "Denetleniyor…" : "Fiyatları Denetle"}
        </Button>
      </div>
    );
  }

  const anyMismatch = audit.perCurrency.some((c) => c.mismatch);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={load} disabled={loading}>
          <Search className="size-4" /> {loading ? "…" : "Yeniden Denetle"}
        </Button>
        <Button type="button" size="sm" onClick={reparse} disabled={reparsing}>
          <RefreshCw className="size-4" /> {reparsing ? "Hesaplanıyor…" : "Yeniden Hesapla (feed'i indirmeden)"}
        </Button>
        <span className="text-xs text-muted-foreground">{audit.totalProducts.toLocaleString("tr-TR")} ürün · {audit.perCurrency.length} para birimi</span>
      </div>

      {!audit.hasRawData && (
        <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>Bu feed henüz güncel sürümle çalışmadığı için <strong>ham fiyat verisi (price_raw) yok</strong>. Biçim tahmini ve ürün-bazlı yeniden hesap için feed&apos;i bir kez <strong>Şimdi Çalıştır</strong>. Aşağıdaki büyüklük-sapması listesi yine de mevcut fiyatlardan çıkarılır.</span>
        </div>
      )}

      {/* Para birimi başına analiz */}
      <div className="space-y-3">
        {audit.perCurrency.map((c) => (
          <div key={c.normalized + c.currency} className={`rounded-lg border p-3 ${c.mismatch ? "border-amber-400 bg-amber-50/50 dark:bg-amber-950/20" : ""}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-medium">
                <span className="rounded bg-muted px-2 py-0.5 font-mono">{c.currency || "—"}</span>
                {c.normalized !== c.currency && <span className="text-xs text-muted-foreground">→ {c.normalized}</span>}
                <span className="font-normal text-muted-foreground">{c.count.toLocaleString("tr-TR")} ürün · medyan {fmtNum(c.median)}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Biçim:</span>
                <FormatSelect value={c.currentFormat} disabled={!!busy && busy.startsWith("cur:")} onChange={(v) => setCurrency(c.normalized, v)} />
              </div>
            </div>

            {c.mismatch && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-amber-800 dark:text-amber-300">
                <AlertTriangle className="size-3.5" />
                <span>Örnek fiyatlar <strong>{FMT[c.suggestedFormat]}</strong> gibi görünüyor ama şu an <strong>{FMT[c.currentFormat]}</strong> uygulanıyor.</span>
                <Button type="button" size="sm" variant="secondary" disabled={!!busy && busy.startsWith("cur:")} onClick={() => setCurrency(c.normalized, c.suggestedFormat)}>
                  Öneriyi uygula ({FMT[c.suggestedFormat]})
                </Button>
              </div>
            )}
            {!c.mismatch && c.hasRaw && (
              <div className="mt-1.5 flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="size-3.5" /> Biçim tutarlı görünüyor.</div>
            )}

            {c.samples.length > 0 && (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead><tr className="text-left text-muted-foreground">
                    <th className="py-1 pr-4 font-medium">Ham</th>
                    <th className="py-1 pr-4 font-medium">Mevcut ({FMT[c.currentFormat]})</th>
                    <th className="py-1 font-medium">Öneri ({FMT[c.suggestedFormat]})</th>
                  </tr></thead>
                  <tbody>
                    {c.samples.map((s, i) => (
                      <tr key={i} className="border-t">
                        <td className="py-1 pr-4 font-mono">{s.raw}</td>
                        <td className={`py-1 pr-4 font-mono ${c.mismatch ? "text-red-600 dark:text-red-400" : ""}`}>{fmtNum(s.current)}</td>
                        <td className="py-1 font-mono">{fmtNum(s.suggested)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Şüpheli ürünler (büyüklük sapması / format uyuşmazlığı) */}
      <div>
        <h4 className="mb-2 text-sm font-medium">Şüpheli Ürünler {audit.flagged.length > 0 && <span className="font-normal text-muted-foreground">({audit.flagged.length}{audit.flaggedCapped ? "+" : ""})</span>}</h4>
        {audit.flagged.length === 0 ? (
          <p className="text-sm text-muted-foreground">{anyMismatch ? "Tekil aykırı ürün yok — yukarıdaki para-birimi önerisini uygulayın." : "Medyandan büyükçe sapan ürün bulunamadı."}</p>
        ) : (
          <div className="space-y-2">
            {audit.flagged.map((f) => (
              <div key={f.id} className="rounded-md border p-2.5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{f.name ?? f.matchValue}</div>
                    <div className="text-xs text-muted-foreground">SKU: {f.sku ?? "—"} · {f.currency ?? "—"} · {f.reason === "format_mismatch" ? "biçim uyuşmazlığı" : "büyüklük sapması"}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">Ürün biçimi:</span>
                    <FormatSelect value={f.override ?? "auto"} disabled={busy === "prod:" + f.id} onChange={(v) => setProduct(f.id, v)} />
                  </div>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono">
                  <span>Ham: <span className="text-foreground">{f.priceRaw ?? "—"}</span></span>
                  <span className="text-red-600 dark:text-red-400">Mevcut: {fmtNum(f.currentPrice)}</span>
                  {f.priceRaw && <span className="text-emerald-700 dark:text-emerald-400">Öneri ({FMT[f.suggestedFormat]}): {fmtNum(f.suggestedPrice)}</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
