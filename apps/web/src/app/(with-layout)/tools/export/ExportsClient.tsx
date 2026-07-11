"use client";
// Dışa Aktar liste ekranı: mevcut XML'ler + "Yeni XML Oluştur" (modal form).
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, FileCode2, Copy, Trash2, RefreshCw } from "lucide-react";
import type { ExportFeedRow } from "@velocity/db";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { confirmDialog } from "@/lib/confirm";
import { copyToClipboard } from "@/lib/clipboard";
import { ExportForm, EXPORT_CRON_PRESETS } from "./ExportForm";
import { deleteExportAction, generateNowAction } from "./actions";

export function ExportsClient({ exports }: { exports: ExportFeedRow[] }) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  const cronLabel = (v: string) => EXPORT_CRON_PRESETS.find((c) => c.v === v)?.label ?? v;
  const copy = async (text: string) => {
    const ok = await copyToClipboard(text);
    if (ok) toast.success("Bağlantı kopyalandı");
    else toast.error("Kopyalanamadı — bağlantıyı elle seçip kopyalayın");
  };

  const del = async (e: ExportFeedRow) => {
    if (!(await confirmDialog({ text: `"${e.name}" XML'i silinsin mi? Dağıttığınız bağlantı çalışmaz olur.`, danger: true, confirmText: "Sil" }))) return;
    const r = await deleteExportAction(e.id);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success("Silindi"); router.refresh();
  };

  const genNow = async (e: ExportFeedRow) => {
    setBusy(e.id);
    const r = await generateNowAction(e.id);
    setBusy(null);
    if (!r.ok) { toast.error(r.error); return; }
    if (r.capped) toast.warning("Kural eşleşmesi üst sınıra dayandı — bazı ürünler XML dışında kaldı.");
    toast.success(`XML üretildi (${r.count} ürün)`); router.refresh();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{exports.length} XML tanımlı</p>
        <Button onClick={() => setCreateOpen(true)}><Plus className="size-4" /> Yeni XML Oluştur</Button>
      </div>

      {exports.length === 0 ? (
        <div className="rounded-lg border border-dashed py-14 text-center">
          <FileCode2 className="mx-auto mb-3 size-8 text-muted-foreground" />
          <p className="font-medium">Henüz dışa aktarma XML'i yok</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
            Seçtiğiniz ürünleri (kaynağı fark etmez) kâr marjı ekleyerek XML olarak dağıtın; worker belirlediğiniz aralıkla günceller.
          </p>
          <Button className="mt-4" onClick={() => setCreateOpen(true)}><Plus className="size-4" /> Yeni XML Oluştur</Button>
        </div>
      ) : (
        <div className="divide-y rounded-lg border">
          {exports.map((e) => {
            const url = `${origin}/api/export/${e.token}`;
            return (
              <div key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Link href={`/tools/export/${e.id}`} className="font-medium text-foreground hover:underline">{e.name}</Link>
                    {e.isActive ? <Badge variant="success">Yayında</Badge> : <Badge variant="secondary">Pasif</Badge>}
                    <Badge variant="outline">{e.currency}</Badge>
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {e.itemCount} ürün · {cronLabel(e.cronExpr)}
                    {e.lastRunAt && ` · son üretim: ${new Date(e.lastRunAt).toLocaleString("tr-TR")}`}
                    {e.lastError && (e.lastError.startsWith("⚠") ? <span className="text-amber-600"> · {e.lastError}</span> : <span className="text-destructive"> · hata: {e.lastError}</span>)}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button variant="outline" size="sm" onClick={() => copy(url)}><Copy className="size-3.5" /> URL</Button>
                  <Button variant="outline" size="sm" disabled={busy === e.id} onClick={() => genNow(e)}>
                    <RefreshCw className={`size-3.5 ${busy === e.id ? "animate-spin" : ""}`} /> Şimdi Üret
                  </Button>
                  <Button asChild variant="outline" size="sm"><Link href={`/tools/export/${e.id}`}>Yönet</Link></Button>
                  <Button variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive" onClick={() => del(e)}><Trash2 className="size-4" /></Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Yeni XML Oluştur" className="max-w-3xl">
        <ExportForm />
      </Modal>
    </div>
  );
}
