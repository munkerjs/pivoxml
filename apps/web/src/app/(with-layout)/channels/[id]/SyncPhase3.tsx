"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Eye, Send, Rocket, Square, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/Modal";
import type { AdoptedGateStats } from "@velocity/db";
import { getSyncGateInfo, setSyncGates, previewAdoptedSync, pushAdoptedBatch, type SyncPreview } from "./reconcileActions";

const tl = (n: number | null) => (n == null ? "—" : "₺" + n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/** FAZ 3 — Kontrollü Fiyat/Stok Senkronu. İlk gerçek site YAZIMI burada: önizle → test partisi → tümü.
 *  Kapılar (updateFields) feed senkronunun devralınanlara otomatik akmasını yönetir. */
export function SyncPhase3({ channelId, onChanged }: { channelId: string; onChanged?: () => void }) {
  const [gates, setGates] = React.useState<AdoptedGateStats | null>(null);
  const [preview, setPreview] = React.useState<SyncPreview | null>(null);
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [busy, setBusy] = React.useState<"preview" | "gates" | "test" | "all" | null>(null);
  const [confirm, setConfirm] = React.useState<"test" | "all" | null>(null);
  const [pushed, setPushed] = React.useState(0);
  const cancelRef = React.useRef(false);

  const loadGates = React.useCallback(() => { getSyncGateInfo(channelId).then(setGates); }, [channelId]);
  React.useEffect(() => { loadGates(); }, [loadGates]);

  const priceOpen = (gates?.both ?? 0) + (gates?.priceOnly ?? 0) + (gates?.openAll ?? 0);
  const stockOpen = (gates?.both ?? 0) + (gates?.stockOnly ?? 0) + (gates?.openAll ?? 0);
  const total = gates?.total ?? 0;

  const doPreview = async () => {
    setBusy("preview");
    const r = await previewAdoptedSync(channelId);
    setBusy(null);
    if (!r.ok || !r.preview) { toast.error(r.error ?? "Önizleme alınamadı"); return; }
    setPreview(r.preview); setPreviewOpen(true);
  };

  const applyGates = async (price: boolean, stock: boolean) => {
    setBusy("gates");
    const r = await setSyncGates(channelId, price, stock);
    setBusy(null);
    if (r.ok) { toast.success(`Kapılar güncellendi — ${r.updated?.toLocaleString("tr-TR")} yayın (${price ? "fiyat" : ""}${price && stock ? "+" : ""}${stock ? "stok" : ""}${!price && !stock ? "kapalı" : " otomatik senkron"})`); loadGates(); }
    else toast.error(r.error ?? "Güncellenemedi");
  };

  // Push: test = tek parti (10); all = istemci döngüsü.
  const runPush = async (mode: "test" | "all") => {
    setConfirm(null); cancelRef.current = false;
    setBusy(mode); setPushed(0);
    let totalPushed = 0, totalFailed = 0;
    try {
      if (mode === "test") {
        const r = await pushAdoptedBatch(channelId, 0, 10, { price: true, stock: true });
        if (!r.ok) { toast.error(r.error ?? "Push hatası"); setBusy(null); return; }
        totalPushed = r.pushed ?? 0; totalFailed = r.failed ?? 0;
        toast.success(`Test partisi: ${totalPushed} ürün siteye yazıldı${totalFailed ? `, ${totalFailed} hata` : ""} — sitede kontrol edin.`);
      } else {
        let offset = 0;
        for (;;) {
          if (cancelRef.current) { toast.info(`Durduruldu — ${totalPushed.toLocaleString("tr-TR")} ürün yazıldı, kalanlar bekliyor`); break; }
          const r = await pushAdoptedBatch(channelId, offset, 50, { price: true, stock: true });
          if (!r.ok) { toast.error(r.error ?? "Push hatası"); break; }
          totalPushed += r.pushed ?? 0; totalFailed += r.failed ?? 0;
          setPushed(totalPushed);
          if (r.next == null) { toast.success(`Tamamlandı — ${totalPushed.toLocaleString("tr-TR")} ürün siteye yazıldı${totalFailed ? `, ${totalFailed} hata` : ""}`); break; }
          offset = r.next;
        }
      }
    } finally { setBusy(null); onChanged?.(); }
  };

  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 font-semibold"><Rocket className="size-4 text-primary" /> Kontrollü Senkron <Badge variant="outline">Faz 3 — siteye yazar</Badge></div>
          <p className="mt-1 text-sm text-muted-foreground">
            Devralınan ürünlerde fiyat/stok senkronu. Sıra: <strong>Önizle</strong> → <strong>Test partisi (10)</strong> → <strong>Tümünü uygula</strong>.
            Kapılar açıkken tedarikçi XML&apos;i her senkron olduğunda fiyat/stok siteye otomatik akar.
          </p>
          {gates && (
            <div className="mt-2 flex flex-wrap gap-4 text-sm tabular-nums">
              <span className="inline-flex items-center gap-1"><ShieldCheck className="size-4 text-muted-foreground" /> Toplam: <strong>{total.toLocaleString("tr-TR")}</strong></span>
              <span>Fiyat kapısı açık: <strong className={priceOpen ? "text-emerald-600" : ""}>{priceOpen.toLocaleString("tr-TR")}</strong></span>
              <span>Stok kapısı açık: <strong className={stockOpen ? "text-emerald-600" : ""}>{stockOpen.toLocaleString("tr-TR")}</strong></span>
              <span>Tamamen kapalı: <strong className={gates.closed === total ? "text-amber-600" : ""}>{gates.closed.toLocaleString("tr-TR")}</strong></span>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {busy === "all" ? (
            <Button variant="outline" onClick={() => { cancelRef.current = true; }}><Square className="size-4" /> Durdur</Button>
          ) : (
            <>
              <Button variant="outline" onClick={doPreview} disabled={busy !== null}>
                {busy === "preview" ? <Loader2 className="size-4 animate-spin" /> : <Eye className="size-4" />} Önizleme
              </Button>
              <Button variant="outline" onClick={() => setConfirm("test")} disabled={busy !== null}>
                {busy === "test" ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Test Partisi (10)
              </Button>
              <Button onClick={() => setConfirm("all")} disabled={busy !== null}><Rocket className="size-4" /> Tümünü Uygula</Button>
            </>
          )}
        </div>
      </div>

      {/* Kapı yönetimi */}
      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 p-3 text-sm">
        <span className="font-medium">Otomatik senkron kapıları:</span>
        <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => applyGates(true, true)}>Fiyat + Stok AÇ</Button>
        <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => applyGates(false, true)}>Yalnız Stok AÇ</Button>
        <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => applyGates(false, false)}>Hepsini KAPAT</Button>
        <span className="text-xs text-muted-foreground">Önce Test Partisi ile doğrulayıp sonra açmanız önerilir. Kapalıyken feed senkronu bu ürünlere dokunmaz.</span>
      </div>

      {busy === "all" && (
        <div className="mt-3 rounded-lg border bg-muted/30 p-3">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium">Siteye yazılıyor… <span className="tabular-nums text-primary">{pushed.toLocaleString("tr-TR")}</span> ürün</span>
            <span className="text-xs text-muted-foreground">Her yazım Geçmiş&apos;e (senkron kaydı) işlenir</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted"><div className="h-full w-1/3 animate-pulse rounded-full bg-primary" /></div>
        </div>
      )}

      {/* Önizleme modalı */}
      <Modal open={previewOpen} onClose={() => setPreviewOpen(false)} title="Senkron Önizlemesi — siteye ne yazılacak?" className="max-w-3xl">
        {preview && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border p-3 text-center"><div className="text-2xl font-bold tabular-nums">{preview.total.toLocaleString("tr-TR")}</div><div className="text-xs text-muted-foreground">Devralınan ürün</div></div>
              <div className="rounded-lg border p-3 text-center"><div className={`text-2xl font-bold tabular-nums ${preview.priceChanges ? "text-amber-600" : "text-emerald-600"}`}>{preview.priceChanges.toLocaleString("tr-TR")}</div><div className="text-xs text-muted-foreground">Fiyatı değişecek (ort. fark {tl(preview.avgAbsDiff)})</div></div>
              <div className="rounded-lg border p-3 text-center"><div className={`text-2xl font-bold tabular-nums ${preview.stockChanges ? "text-amber-600" : "text-emerald-600"}`}>{preview.stockChanges.toLocaleString("tr-TR")}</div><div className="text-xs text-muted-foreground">Stoğu değişecek</div></div>
            </div>
            {preview.rows.length === 0 ? (
              <p className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm text-emerald-700">Hiçbir şey değişmeyecek — motor fiyatları sitedekiyle birebir (devralma fiyatı korudu). Senkronu güvenle açabilirsiniz.</p>
            ) : (
              <>
                <p className="text-xs text-muted-foreground">En büyük fiyat farkından sırayla ilk {preview.rows.length} değişiklik:</p>
                <div className="max-h-80 overflow-auto rounded-md border">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-muted/60 text-left text-xs text-muted-foreground"><tr>
                      <th className="p-2">Ürün</th><th className="p-2 text-right">Sitedeki</th><th className="p-2 text-right">Yazılacak</th><th className="p-2 text-right">Fark</th><th className="p-2 text-right">Stok (site→biz)</th>
                    </tr></thead>
                    <tbody>
                      {preview.rows.map((r) => (
                        <tr key={r.pubId} className="border-t">
                          <td className="max-w-[240px] truncate p-2" title={r.name}>{r.name}<div className="font-mono text-[10px] text-muted-foreground">{r.sku}</div></td>
                          <td className="p-2 text-right tabular-nums">{tl(r.sitePrice)}</td>
                          <td className="p-2 text-right tabular-nums font-medium">{tl(r.enginePrice)}</td>
                          <td className={`p-2 text-right tabular-nums font-semibold ${Math.abs(r.priceDiff) < 0.01 ? "text-muted-foreground" : r.priceDiff > 0 ? "text-emerald-600" : "text-destructive"}`}>{r.priceDiff > 0 ? "+" : ""}{tl(r.priceDiff)}</td>
                          <td className="p-2 text-right tabular-nums">{r.siteStock ?? "—"} → {r.ourStock}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            <div className="flex justify-end"><Button variant="outline" onClick={() => setPreviewOpen(false)}>Kapat</Button></div>
          </div>
        )}
      </Modal>

      {/* Onay modalları */}
      <Modal open={confirm !== null} onClose={() => setConfirm(null)} title={confirm === "test" ? "Test Partisi Gönder" : "Tümünü Uygula"}>
        <div className="space-y-3">
          <p className="text-sm">
            {confirm === "test"
              ? "İlk 10 devralınan ürünün fiyat + stok bilgisi SİTEYE YAZILACAK. Sonucu sitede kontrol edip beğenirseniz tümünü uygularsınız."
              : <>Devralınan <strong>tüm ürünlerin</strong> fiyat + stok bilgisi SİTEYE YAZILACAK.{preview ? <> Önizlemeye göre <strong>{preview.priceChanges.toLocaleString("tr-TR")}</strong> üründe fiyat, <strong>{preview.stockChanges.toLocaleString("tr-TR")}</strong> üründe stok değişecek.</> : " Önce Önizleme'ye bakmanız önerilir."}</>}
            {" "}Her yazım senkron kaydına işlenir; işlem istediğiniz an durdurulabilir.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirm(null)}>Vazgeç</Button>
            <Button onClick={() => runPush(confirm!)}>{confirm === "test" ? "Gönder (10)" : "Uygula"}</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
