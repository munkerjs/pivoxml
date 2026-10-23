"use client";
// Toplu Görsel Stüdyosu: seçili ürünlerin görsellerini arka planda (worker) beyaz zemine, kesin ölçüye, eşit doluluğa
// getirip sıkıştırır; sonuç karta yazılır (Görseller kilitlenir) ve yayındaki sitelere görsel senkronuyla gider.
import * as React from "react";
import { toast } from "sonner";
import { Loader2, Square, Wand2 } from "lucide-react";
import Link from "next/link";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { DEFAULT_STUDIO, ENHANCE_OPTIONS, type StudioSettings } from "@/lib/imageStudio/settings";
import type { ImageStudioProgress } from "@/lib/imageStudio/queue";
import { shownPrice, type ImagePriceMap } from "@/lib/ai/imagePricing";
import { getStudioDefaultsAction, startImageStudioBulk, getImageStudioProgress, cancelImageStudio } from "./studioActions";

const ctl = "h-9 rounded-md border bg-background px-2 text-sm";
const SIZES = [[1000, 1000], [1200, 1200], [800, 800], [1500, 1500], [1080, 1350]] as const;
const mb = (n: number) => `${(n / 1024 / 1024).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} MB`;

export function BulkImageStudioModal({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone: () => void }) {
  const [s, setS] = React.useState<StudioSettings>(DEFAULT_STUDIO);
  const [falKeySet, setFalKeySet] = React.useState(false);
  const [prices, setPrices] = React.useState<ImagePriceMap>({});
  const [scope, setScope] = React.useState<"main" | "all">("main");
  const [prog, setProg] = React.useState<ImageStudioProgress | null>(null);
  const [starting, setStarting] = React.useState(false);
  const running = prog?.state === "queued" || prog?.state === "running";

  React.useEffect(() => {
    getStudioDefaultsAction().then((r) => { setS(r.defaults); setFalKeySet(r.falKeySet); setPrices(r.prices ?? {}); }).catch(() => {});
    getImageStudioProgress().then((p) => { if (p && (p.state === "queued" || p.state === "running")) setProg(p); }).catch(() => {});
  }, []);
  React.useEffect(() => {
    if (!running) return;
    const t = setInterval(async () => {
      const p = await getImageStudioProgress().catch(() => null);
      if (!p) return;
      setProg(p);
      if (p.state !== "queued" && p.state !== "running") { onDone(); toast.success(`Görsel standartlaştırma bitti: ${p.images} görsel işlendi${p.skipped ? `, ${p.skipped} atlandı` : ""}${p.failed ? `, ${p.failed} hata` : ""}`); }
    }, 2000);
    return () => clearInterval(t);
  }, [running, onDone]);

  const up = (p: Partial<StudioSettings>) => setS((x) => ({ ...x, ...p }));
  const start = async () => {
    setStarting(true);
    try {
      const r = await startImageStudioBulk(ids, s, scope);
      if (!r.ok) { toast.error(r.error ?? "Başlatılamadı"); return; }
      setProg(await getImageStudioProgress());
    } finally { setStarting(false); }
  };

  const pct = prog && prog.total ? Math.round((prog.processed / prog.total) * 100) : 0;
  return (
    <Modal open onClose={onClose} title={<span className="flex items-center gap-2"><Wand2 className="size-4" /> Görselleri Standartlaştır ({ids.length.toLocaleString("tr-TR")} ürün)</span>} className="max-w-2xl">
      <div className="space-y-4 text-sm">
        {!prog ? (
          <>
            <p className="text-muted-foreground">Görseller beyaz zemine, seçtiğiniz ölçüye, aynı doluluk ve hizaya getirilip sıkıştırılır. Sonuç ürün kartına yazılır (Görseller alanı kilitlenir; XML görseli ezmez) ve yayındaki sitelere gönderilir. Orijinal görsel adresleri stüdyo geçmişinde saklanır.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1"><span className="text-xs font-medium text-muted-foreground">Kapsam</span>
                <select className={cn(ctl, "w-full")} value={scope} onChange={(e) => setScope(e.target.value as "main" | "all")}>
                  <option value="main">Yalnız ana (kapak) görsel</option><option value="all">Tüm görseller (en fazla 10)</option>
                </select></label>
              <label className="space-y-1"><span className="text-xs font-medium text-muted-foreground">Ölçü (px)</span>
                <select className={cn(ctl, "w-full")} value={`${s.width}x${s.height}`} onChange={(e) => { const [w, h] = e.target.value.split("x").map(Number); up({ width: w, height: h }); }}>
                  {SIZES.map(([w, h]) => <option key={`${w}x${h}`} value={`${w}x${h}`}>{w} × {h}</option>)}
                  {!SIZES.some(([w, h]) => w === s.width && h === s.height) && <option value={`${s.width}x${s.height}`}>{s.width} × {s.height} (varsayılan)</option>}
                </select></label>
              <label className="space-y-1"><span className="flex justify-between text-xs font-medium text-muted-foreground"><span>Doluluk</span><span>%{Math.round(s.fill * 100)}</span></span>
                <input type="range" min={60} max={95} value={Math.round(s.fill * 100)} onChange={(e) => up({ fill: Number(e.target.value) / 100 })} className="w-full" /></label>
              <label className="space-y-1"><span className="flex justify-between text-xs font-medium text-muted-foreground"><span>Kalite</span><span>{s.quality}</span></span>
                <input type="range" min={50} max={95} value={s.quality} onChange={(e) => up({ quality: Number(e.target.value) })} className="w-full" /></label>
              <label className="space-y-1"><span className="text-xs font-medium text-muted-foreground">Hiza</span>
                <select className={cn(ctl, "w-full")} value={s.align} onChange={(e) => up({ align: e.target.value as StudioSettings["align"] })}><option value="center">Ortala</option><option value="bottom">Alta hizala</option></select></label>
              <label className="space-y-1"><span className="text-xs font-medium text-muted-foreground">Biçim</span>
                <select className={cn(ctl, "w-full")} value={s.format} onChange={(e) => up({ format: e.target.value as StudioSettings["format"] })}><option value="webp">WebP</option><option value="jpeg">JPEG</option></select></label>
              <label className="space-y-1 sm:col-span-2"><span className="text-xs font-medium text-muted-foreground">Netleştir</span>
                <select className={cn(ctl, "w-full")} value={s.enhance} onChange={(e) => up({ enhance: e.target.value as StudioSettings["enhance"] })}>
                  {ENHANCE_OPTIONS.map((o) => <option key={o.id} value={o.id} disabled={o.ai && !falKeySet}>{o.label}{o.ai ? ` (görsel başı ~$${shownPrice(o.id, o.priceUsd, prices).toFixed(2)} · ${ids.length} ürün ≈ $${(shownPrice(o.id, o.priceUsd, prices) * ids.length * (scope === "all" ? 3 : 1)).toFixed(2)})` : ""}</option>)}
                </select></label>
              <label className="space-y-1 sm:col-span-2"><span className="text-xs font-medium text-muted-foreground">Boyutlandırma</span>
                <select className={cn(ctl, "w-full")} value={s.mode} onChange={(e) => up({ mode: e.target.value as StudioSettings["mode"] })}>
                  <option value="fill">Eşit doluluk (önerilen) — kategoride hepsi aynı büyüklükte</option>
                  <option value="proportional">Gerçek ölçüye göre orantılı (en/boy/yükseklik dolu ürünlerde)</option>
                </select></label>
            </div>
            <div className="flex items-start justify-between gap-3 rounded-md border p-3">
              <div><div className="font-medium">Beyaz olmayan zeminde arka planı sil</div>
                <p className="text-xs text-muted-foreground">{falKeySet ? "fal.ai ile (yalnız zemini beyaz olmayan görsellerde, görsel başı birkaç sent). Kapalıysa bu görseller atlanır." : <>fal.ai anahtarı yok — zemini beyaz olmayan görseller atlanır. <Link href="/tools/ai" className="underline">Entegrasyonlar</Link></>}</p></div>
              <Switch checked={s.removeBackground && falKeySet} disabled={!falKeySet} onCheckedChange={(v) => up({ removeBackground: v })} />
            </div>
            <div className="flex justify-end gap-2 border-t pt-3">
              <Button variant="outline" onClick={onClose}>Vazgeç</Button>
              <Button onClick={start} disabled={starting || !ids.length}>{starting ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />} Başlat</Button>
            </div>
          </>
        ) : (
          <div className="space-y-3" role="status" aria-live="polite">
            <div className="flex items-center justify-between font-medium">
              <span>{prog.state === "queued" ? "Sırada…" : prog.state === "running" ? "İşleniyor…" : prog.state === "canceled" ? "İptal edildi" : prog.state === "error" ? "Hata" : "Tamamlandı"}</span>
              <span className="tabular-nums text-muted-foreground">{prog.processed.toLocaleString("tr-TR")} / {prog.total.toLocaleString("tr-TR")} ürün</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} /></div>
            <p className="text-xs text-muted-foreground">{prog.images} görsel işlendi · {prog.skipped} atlandı · {prog.failed} hata{prog.bytesIn ? ` · ${mb(prog.bytesIn)} → ${mb(prog.bytesOut)}` : ""}</p>
            {prog.error && <p className="text-xs text-destructive">{prog.error}</p>}
            {!!prog.issues.length && (
              <details className="text-xs"><summary className="cursor-pointer">Atlanan / hatalı ({prog.issues.length})</summary>
                <ul className="mt-2 max-h-48 space-y-1 overflow-auto">{prog.issues.map((x, i) => <li key={i}><a href={`/msc/${x.id}`} target="_blank" rel="noopener noreferrer" className="underline">{x.name || "Ürün"}</a>: {x.reason}</li>)}</ul>
              </details>
            )}
            <div className="flex justify-end gap-2 border-t pt-3">
              {running && <Button variant="outline" onClick={async () => { await cancelImageStudio(); toast.info("İptal istendi — mevcut ürün bitince durur."); }}><Square className="size-4" /> İptal et</Button>}
              <Button variant={running ? "ghost" : "default"} onClick={onClose}>{running ? "Arka planda devam etsin" : "Kapat"}</Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
