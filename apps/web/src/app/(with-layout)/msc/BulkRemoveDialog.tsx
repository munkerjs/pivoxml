"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { Loader2, SearchCheck, Trash2 } from "lucide-react";
import { previewBulkRemoval, removeSelectedPublicationBatch } from "./bulkRemoveActions";

type Site = { id: string; name: string; ids: string[] };
export function BulkRemoveDialog({ ids, onClose, onChanged }: { ids: string[]; onClose: () => void; onChanged: () => void }) {
  const [sites, setSites] = useState<Site[]>([]);
  const [target, setTarget] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [started, setStarted] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState({ done: 0, removed: 0, failed: 0, skipped: 0, present: 0 });
  // delete = sitedeki ürünü sil · missing = yalnız sitede olmayan/çöpteki ürünlerin bağını temizle (sitedekine dokunma)
  const [mode, setMode] = useState<"delete" | "missing">("delete");
  const [failures, setFailures] = useState<{ id: string; error: string }[]>([]);
  const site = sites.find(s => s.id === target);
  useEffect(() => {
    let cancelled = false;
    previewBulkRemoval(ids).then(result => {
      if (cancelled) return;
      if (!result.ok) setError(result.error);
      else setSites(result.sites);
    }).catch(() => { if (!cancelled) setError("Yayın özeti alınamadı. Pencereyi kapatıp tekrar deneyin."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [ids]);
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);
  async function remove() {
    if (!site || busy || started) return;
    setBusy(true); setStarted(true); setError("");
    try {
      for (let i = 0; i < site.ids.length; i += 5) {
        const result = await removeSelectedPublicationBatch(site.ids.slice(i, i + 5), site.id, mode);
        if (!result.ok) throw new Error(result.error);
        setProgress(p => ({
          done: p.done + result.results.length,
          removed: p.removed + result.results.filter(r => r.state === "removed").length,
          failed: p.failed + result.results.filter(r => r.state === "failed").length,
          skipped: p.skipped + result.results.filter(r => r.state === "skipped").length,
          present: p.present + result.results.filter(r => r.state === "present").length,
        }));
        setFailures(p => [...p, ...result.results.filter(r => r.state === "failed").map(r => ({ id: r.id, error: r.error ?? "Silme doğrulanamadı." }))]);
      }
    } catch (e) { setError(e instanceof Error ? e.message : "İşlem kesildi. Kalan ürünleri tekrar seçip deneyebilirsiniz."); }
    finally { setBusy(false); onChanged(); }
  }
  return <Modal open onClose={() => { if (!busy) onClose(); }} title="Yayından Kaldır" className="max-w-2xl">
    <div className="space-y-4">
      <p className="text-sm"><strong>{ids.length.toLocaleString("tr-TR")}</strong> ürün seçildi. Kaldırılacak WooCommerce sitesini seçin.</p>
      {loading ? <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" /> Yayınlar kontrol ediliyor…</p> : <div className="max-h-64 overflow-auto space-y-2">
        {sites.map(s => <label key={s.id} className="flex cursor-pointer items-center gap-3 rounded-md border p-3 text-sm">
          <input type="radio" name="remove-site" checked={target === s.id} disabled={started} onChange={() => setTarget(s.id)} />
          <span className="min-w-0 flex-1 truncate" title={s.name}>{s.name}</span>
          <strong>{s.ids.length.toLocaleString("tr-TR")} ürün</strong>
        </label>)}
        {!sites.length && !error && <p className="text-sm text-muted-foreground">Seçilen ürünlerde kaldırılabilir WooCommerce yayını bulunamadı.</p>}
      </div>}
      {!loading && !!sites.length && <div className="grid gap-2 sm:grid-cols-2">
        {([["delete", "Siteden sil", "Seçili ürünler sitede kalıcı olarak silinir."], ["missing", "Yalnız sitede olmayanları temizle", "Sitede silinmiş ya da çöpteki ürünlerin bağı kaldırılır; sitedeki ürünlere dokunulmaz."]] as const).map(([v, t, d]) => (
          <label key={v} className={`flex cursor-pointer gap-2 rounded-md border p-3 text-sm ${mode === v ? "border-primary bg-primary/5" : ""}`}>
            <input type="radio" name="remove-mode" className="mt-0.5" checked={mode === v} disabled={started} onChange={() => setMode(v)} />
            <span><strong className="block">{t}</strong><span className="text-xs text-muted-foreground">{d}</span></span>
          </label>
        ))}
      </div>}
      {site && mode === "delete" && <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm space-y-2">
        <p><strong>{site.name}</strong> sitesindeki <strong>{site.ids.length.toLocaleString("tr-TR")}</strong> ürün kalıcı olarak silinecek.</p>
        <p>Diğer sitelerdeki yayınlar ve PivoXML ürün kartları korunur. Başka yayını kalmayan ürünler İşlem Bekleyenler’de görünür.</p>
        {ids.length > site.ids.length && <p>Bu sitede yayını olmayan {ids.length - site.ids.length} seçili ürün işleme alınmaz.</p>}
      </div>}
      {site && mode === "missing" && <div className="rounded-md border p-3 text-sm space-y-2">
        <p><strong>{site.name}</strong> sitesinde <strong>{site.ids.length.toLocaleString("tr-TR")}</strong> ürün tek tek kontrol edilecek. Sitede bulunmayan ya da çöpte olanların yayın bağı kaldırılır; başka yayını kalmayanlar İşlem Bekleyenler’e döner.</p>
        <p className="text-muted-foreground">Sitede duran ürünler (stokta olmayan, taslak ya da özel dahil) silinmez ve değişmez. Site yanıt vermezse bağ korunur.</p>
      </div>}
      {started && <div className="space-y-2 text-sm" role="status" aria-live="polite">
        <p>{busy ? (mode === "missing" ? "Kontrol ediliyor" : "Kaldırılıyor") : "İşlem sonucu"}: {progress.done} / {site?.ids.length ?? 0} işlendi</p>
        <progress className="h-2 w-full" max={site?.ids.length || 1} value={progress.done} />
        <p>{mode === "missing"
          ? <>{progress.removed} ürünün bağı temizlendi (İşlem Bekleyenler’e döndü) · {progress.present} ürün sitede duruyor · {progress.failed} kontrol edilemedi</>
          : <>{progress.removed} silindi · {progress.failed} başarısız · {progress.skipped} yayın durumu değiştiği için atlandı</>}</p>
        {busy && <p className="text-muted-foreground">İşlem tamamlanana kadar sayfayı açık tutun.</p>}
      </div>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!!failures.length && <details className="text-sm"><summary>Başarısız ürünler ({failures.length})</summary><ul className="mt-2 max-h-48 overflow-auto space-y-2">{failures.map(f => <li key={f.id}><a className="underline" href={`/msc/${f.id}`} target="_blank" rel="noopener noreferrer">Ürünü aç</a>: {f.error}</li>)}</ul></details>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={busy} onClick={onClose}>{started ? "Kapat" : "Vazgeç"}</Button>
        {!started && (mode === "missing"
          ? <Button disabled={loading || !site || busy} onClick={remove}><SearchCheck className="size-4" /> Kontrol et ve temizle ({site?.ids.length ?? 0})</Button>
          : <Button variant="destructive" disabled={loading || !site || busy} onClick={remove}><Trash2 className="size-4" /> Kaldır ({site?.ids.length ?? 0})</Button>)}
      </div>
    </div>
  </Modal>;
}
