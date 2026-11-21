"use client";
// "Fiyat takibine ekle": önce doğrulanmış rakip önerileri otomatik takibe alınır; yoksa rakip site + ürün adresi sorulur.
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trackProductAction, acceptSuggestionAction, addTrackingUrlAction, type TrackResult } from "./actions";

const COMPARE = "/pricing-rules/competitors?tab=compare";

export function TrackModal({ mscId, name, onClose }: { mscId: string; name: string; onClose: () => void }) {
  const [res, setRes] = React.useState<TrackResult | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [targetId, setTargetId] = React.useState("");
  const [url, setUrl] = React.useState("");

  React.useEffect(() => {
    let alive = true;
    trackProductAction(mscId)
      .then((r) => {
        if (!alive) return;
        setRes(r);
        if (r.status === "added") toast.success(`${r.accepted} rakip sayfası takibe alındı.`);
        if (r.status === "needUrl" && r.targets[0]) setTargetId(r.targets[0].id);
      })
      .catch(() => { if (alive) setRes({ status: "error", error: "İşlem tamamlanamadı. Sayfayı yenileyip tekrar deneyin." }); });
    return () => { alive = false; };
  }, [mscId]);

  const addUrl = async () => {
    if (!targetId) { toast.error("Rakip site seçin."); return; }
    setBusy(true);
    try {
      const r = await addTrackingUrlAction(mscId, targetId, url);
      if (r.ok) { toast.success("Takibe alındı; fiyat birkaç dakika içinde çekilir."); setRes({ status: "added", accepted: 1, skipped: 0 }); }
      else toast.error(r.error ?? "Eklenemedi.");
    } catch { toast.error("Eklenemedi. Tekrar deneyin."); }
    finally { setBusy(false); }
  };
  const acceptOne = async (id: string) => {
    setBusy(true);
    try {
      const r = await acceptSuggestionAction(id);
      if (r.ok) { toast.success("Öneri takibe alındı."); setRes({ status: "added", accepted: 1, skipped: 0 }); } else toast.error(r.error ?? "Takibe alınamadı.");
    } catch { toast.error("Takibe alınamadı."); }
    finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title="Fiyat takibine ekle" className="max-w-lg">
      <div className="space-y-4 text-sm">
        <p className="font-medium">{name}</p>
        {!res && <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Rakip önerileri kontrol ediliyor…</div>}
        {res?.status === "error" && <p className="text-destructive">{res.error}</p>}
        {res?.status === "already" && <p>Bu ürün zaten fiyat takibinde. Karşılaştırmayı <Link href={COMPARE} className="text-primary hover:underline">Rakip Fiyat Takibi</Link> sayfasında görebilirsiniz.</p>}
        {res?.status === "added" && (
          <div className="space-y-1">
            <p>Ürün fiyat karşılaştırmasına eklendi{res.accepted > 1 ? ` (${res.accepted} rakip sayfası)` : ""}. Fiyatlar birkaç dakika içinde çekilir.</p>
            {res.error && <p className="text-amber-700 dark:text-amber-400">{res.error}</p>}
            <Link href={COMPARE} className="text-primary hover:underline">Fiyat Karşılaştırma&apos;ya git →</Link>
          </div>
        )}
        {res?.status === "needUrl" && (
          res.targets.length === 0 ? (
            <p>Henüz rakip site eklemediniz. Önce <Link href="/pricing-rules/competitors?tab=targets" className="text-primary hover:underline">Rakip Siteler</Link> sekmesinden bir rakip site ekleyin; sistem o sitede bu ürünü kendisi de arar (Ürün Önerileri).</p>
          ) : (
            <div className="space-y-3">
              <p className="text-muted-foreground">Bu ürün için doğrulanmış rakip önerisi yok. Rakip sitedeki ürünün adresini yapıştırın.</p>
              {res.suggestions.length > 0 && (
                <div className="space-y-1.5 rounded-md border p-2">
                  <p className="text-xs font-medium text-muted-foreground">Sistemin bulduğu, emin olmadığı eşleşmeler — doğruysa takibe alın:</p>
                  {res.suggestions.slice(0, 5).map((s) => (
                    <div key={s.id} className="flex items-center gap-2">
                      <a href={s.url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate text-xs text-primary hover:underline" title={s.url}>{s.targetName}: {s.compName || s.url}</a>
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => acceptOne(s.id)}>Takibe al</Button>
                    </div>
                  ))}
                </div>
              )}
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Rakip site</label>
                <select value={targetId} onChange={(e) => setTargetId(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
                  {res.targets.map((t) => <option key={t.id} value={t.id}>{t.name}{t.baseUrl ? ` (${t.baseUrl.replace(/^https?:\/\//, "")})` : ""}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Rakipteki ürün adresi</label>
                <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://rakip.com/urun/..." />
              </div>
              <div className="flex justify-end"><Button onClick={addUrl} disabled={busy || !url.trim()}>{busy ? "Ekleniyor…" : "Takibe al"}</Button></div>
            </div>
          )
        )}
        <p className="text-xs text-muted-foreground">Paket limitiniz kadar ürün takip edilebilir.</p>
      </div>
    </Modal>
  );
}
