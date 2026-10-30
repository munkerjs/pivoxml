"use client";
// Site > Tasarım > Pivomart > İç sayfaları taşı: Woodmart/Elementor ile yapılmış bilgi sayfalarını (Hakkımızda, Teslimat,
// KVKK…) temanın aracıyla (pm_migrate_pages) sade içeriğe taşır. Sıra (tema sözleşmesi §10): mağaza bilgileri dolu →
// deneme raporu → onay → taşı → kontrol listesi temizlenince Elementor/WoodMart Core pasif. Sözleşmeler (Mesafeli Satış,
// Ön Bilgilendirme) PivoXML şablonlarıdır; tema onları atlar. Eski içerik sitede saklanır (geri dönüş mümkün).
import React from "react";
import { toast } from "sonner";
import { AlertTriangle, ArrowRightLeft, ExternalLink, Eye, Loader2, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { confirmDialog } from "@/lib/confirm";
import { migratePivomartPages, type MigrateReport, type MigrateRow } from "./pivomartActions";

const STATUS: Record<MigrateRow["status"], { text: string; variant: "outline" | "secondary" | "success" }> = {
  would: { text: "Taşınacak", variant: "secondary" },
  migrated: { text: "Taşındı", variant: "success" },
  skipped: { text: "Atlandı", variant: "outline" },
};

/**
 * afterActivate = tema az önce etkinleştirildi (sihirbaz kendiliğinden açıldı); onDone = taşıma bitti (kart durumu tazelenir).
 * autoRun = geçiş penceresinde "Taşı" seçilmiş sayfalar: onay sorulmadan hemen taşınır, sonuç (kontrol listesi) gösterilir.
 */
export function PivomartMigrateModal({ channelId, afterActivate, autoRun, onClose, onDone }: { channelId: string; afterActivate?: boolean; autoRun?: number[]; onClose: () => void; onDone?: () => void }) {
  const [rep, setRep] = React.useState<MigrateReport | null>(null);
  const [busy, setBusy] = React.useState<string | null>("dry");
  const [picked, setPicked] = React.useState<Set<number>>(new Set());
  const [preview, setPreview] = React.useState<{ title: string; html: string } | null>(null);
  const [done, setDone] = React.useState<MigrateRow[] | null>(null);

  const dry = React.useCallback(async () => {
    setBusy("dry");
    try {
      const r = await migratePivomartPages(channelId, { dry: true });
      setRep(r);
      if (r.ok) setPicked(new Set((r.rows ?? []).filter((x) => x.status === "would").map((x) => x.id)));
    } finally { setBusy(null); }
  }, [channelId]);
  // autoRun varsa: seçim geçiş penceresinde yapıldı → önce raporu al (eksik bilgi uyarısı için), ardından seçilenleri taşı.
  const auto = React.useRef(autoRun?.length ? autoRun : null);
  React.useEffect(() => {
    void (async () => {
      await dry();
      const ids = auto.current;
      auto.current = null;
      if (ids) await exec(ids);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dry]);

  const show = async (row: MigrateRow) => {
    setBusy(`show:${row.id}`);
    try {
      const r = await migratePivomartPages(channelId, { dry: true, show: row.id });
      const html = r.rows?.[0]?.html;
      if (!r.ok || !html) { toast.error(r.error ?? "Önizleme alınamadı"); return; }
      setPreview({ title: row.title, html });
    } finally { setBusy(null); }
  };

  const run = async () => {
    const ids = [...picked];
    if (!(await confirmDialog({
      title: `${ids.length} sayfa taşınsın mı?`,
      text: "Seçili sayfaların içeriği sade metne çevrilip temaya taşınır. Eski içerik sayfada saklanır, Elementor verisi silinmez (geri dönülebilir). Sözleşme sayfalarına dokunulmaz.",
      confirmText: "Taşı",
    }))) return;
    await exec(ids);
  };

  const exec = async (ids: number[]) => {
    setBusy("run");
    try {
      const r = await migratePivomartPages(channelId, { dry: false, ids });
      if (!r.ok) { toast.error(r.error ?? "Taşınamadı"); return; }
      const rows = r.rows ?? [];
      setDone(rows);
      onDone?.();
      toast.success(`${rows.filter((x) => x.status === "migrated").length} sayfa taşındı.`);
    } finally { setBusy(null); }
  };

  const rows = done ?? rep?.rows ?? [];
  const would = (rep?.rows ?? []).filter((x) => x.status === "would");
  const checks = rows.filter((x) => x.check.length);
  return (
    <Modal open onClose={() => !busy?.startsWith("run") && onClose()} title="İç sayfaları Pivomart'a taşı" className="max-w-4xl">
      <div className="space-y-4 text-sm">
        {busy === "run" && <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Seçili sayfalar taşınıyor…</div>}
        {afterActivate && (
          <p className="flex items-start gap-2 rounded-md bg-amber-500/10 px-3 py-2 text-amber-800 dark:text-amber-300"><AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span><b>Pivomart etkin. Son adım:</b> Elementor ile yapılmış iç sayfalar yeni temada bozuk görünür — aşağıdaki sayfaları şimdi taşıyın.</span></p>
        )}
        <p className="text-muted-foreground">Woodmart/Elementor ile yapılmış bilgi sayfaları (Hakkımızda, Teslimat, KVKK…) sade içeriğe çevrilir; mağaza bilgileri
          (ünvan, adres, telefon…) metinde birebir geçiyorsa otomatik güncellenen kısa koda dönüşür. Ana sayfa, mağaza/sepet sayfaları, ürün vitrini içeren
          sayfalar ve <b>PivoXML sözleşmeleri</b> (Mesafeli Satış, Ön Bilgilendirme) atlanır.</p>

        {busy === "dry" && !rep && <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Deneme raporu hazırlanıyor…</div>}
        {rep && !rep.ok && <p className="flex items-center gap-2 rounded-md bg-amber-500/10 px-3 py-2 text-amber-800 dark:text-amber-300"><AlertTriangle className="size-4" /> {rep.error}</p>}

        {rep?.ok && !done && (
          <>
            {!!rep.missingFacts?.length && (
              <p className="flex items-start gap-2 rounded-md bg-amber-500/10 px-3 py-2 text-amber-800 dark:text-amber-300"><AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <span>Mağaza bilgilerinde eksik: <b>{rep.missingFacts.join(", ")}</b>. Bu bilgiler boşken metindeki karşılıkları kısa koda çevrilmez. Önce Pivomart ayarlarındaki
                  &quot;Mağaza bilgileri&quot; sekmesinden doldurup raporu yenileyin.</span></p>
            )}
            {!rep.elementor && <p className="text-xs text-muted-foreground">Elementor bu sitede kapalı: sayfa metni Elementor verisinden toplanır (biçim daha sade olabilir). En iyi sonuç için taşıma bitene kadar Elementor{rep.woodmartCore ? "" : " ve WoodMart Core"} açık kalsın.</p>}
          </>
        )}

        {rep?.ok && (
          <div className="max-h-[50vh] overflow-auto rounded-md border">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-muted/60 text-xs text-muted-foreground">
                <tr><th className="w-8 p-2" /><th className="p-2">Sayfa</th><th className="p-2">Durum</th><th className="p-2">Ayrıntı</th><th className="p-2" /></tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className="p-2">{!done && r.status === "would" && (
                      <input type="checkbox" checked={picked.has(r.id)} aria-label={`${r.title} taşınsın`}
                        onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(r.id); else n.delete(r.id); return n; })} />
                    )}</td>
                    <td className="p-2">{r.link ? <a href={r.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">{r.title || `#${r.id}`} <ExternalLink className="size-3" /></a> : r.title}</td>
                    <td className="p-2"><Badge variant={STATUS[r.status].variant}>{STATUS[r.status].text}</Badge></td>
                    <td className="p-2 text-xs text-muted-foreground">
                      {r.reason || (r.status !== "skipped" ? `${r.chars.toLocaleString("tr-TR")} karakter${r.facts ? ` · ${r.facts} mağaza bilgisi kısa koda çevrildi` : ""}` : "")}
                      {r.check.map((c, i) => <div key={i} className="mt-1 flex items-start gap-1 text-amber-700 dark:text-amber-400"><AlertTriangle className="mt-0.5 size-3 shrink-0" /> {c}</div>)}
                    </td>
                    <td className="p-2">{r.status !== "skipped" && (
                      <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => show(r)} title="Dönüşmüş içeriği önizle">
                        {busy === `show:${r.id}` ? <Loader2 className="size-4 animate-spin" /> : <Eye className="size-4" />}
                      </Button>
                    )}</td>
                  </tr>
                ))}
                {!rows.length && <tr><td colSpan={5} className="p-4 text-center text-muted-foreground">Taşınacak Elementor sayfası bulunamadı.</td></tr>}
              </tbody>
            </table>
          </div>
        )}

        {done && (
          <div className="space-y-1 rounded-md border p-3 text-xs">
            {checks.length
              ? <p className="text-amber-800 dark:text-amber-300"><b>{checks.length} sayfada kontrol gerekiyor</b> (mağaza bilgileriyle eşleşmeyen telefon/e-posta/IBAN/adres — çoğunlukla eski bilgi). Sayfaları açıp düzeltin; yasal metinler insan kontrolü ister.</p>
              : <p className="text-emerald-700 dark:text-emerald-400">Kontrol listesi temiz.</p>}
            <p className="text-muted-foreground">Sonraki adım: kontrol listesi boşalınca Pivomart kartı &gt; Eklentiler&apos;den Elementor{rep?.woodmartCore ? " ve WoodMart Core" : ""} pasifleştirilebilir (vitrin sayfaları da Pivomart düzeniyle kurulduysa). Geri dönüş için sayfa eski içeriği sitede saklanır.</p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
          {!done && <Button variant="ghost" size="sm" disabled={!!busy} onClick={() => void dry()}>{busy === "dry" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Raporu yenile</Button>}
          <Button variant="outline" size="sm" disabled={busy === "run"} onClick={onClose}>Kapat</Button>
          {!done && rep?.ok && (
            <Button size="sm" disabled={!!busy || !picked.size || !would.length} onClick={run}>
              {busy === "run" ? <Loader2 className="size-4 animate-spin" /> : <ArrowRightLeft className="size-4" />} Seçili {picked.size} sayfayı taşı
            </Button>
          )}
        </div>
      </div>
      {preview && (
        <Modal open onClose={() => setPreview(null)} title={`Önizleme — ${preview.title}`} className="max-w-3xl">
          {/* Siteden gelen HTML: betiksiz, izole çerçevede gösterilir. */}
          <iframe title="Önizleme" sandbox="" className="h-[65vh] w-full rounded-md border bg-white"
            srcDoc={`<!doctype html><meta charset="utf-8"><style>body{font:15px/1.6 system-ui,sans-serif;color:#111;padding:16px;max-width:72ch}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:4px 8px}</style>${preview.html}`} />
        </Modal>
      )}
    </Modal>
  );
}
