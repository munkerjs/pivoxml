"use client";
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, Plus, RefreshCw, Trash2, ExternalLink, CheckCircle2, AlertTriangle, Video, Sparkles } from "lucide-react";
import type { AffiliateProductListRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import type { ImportResult } from "@/lib/affiliate/importProduct";
import { getAffiliateProducts, addAffiliateLinks, rescrapeAffiliateProduct, removeAffiliateProduct } from "../actions";
import { ScrapeBadge, StatusBadge, money, Stars, textareaCls } from "../shared";

export function AffiliateProductsManager({ initialRows }: { initialRows: AffiliateProductListRow[] }) {
  const [rows, setRows] = React.useState(initialRows);
  const [addOpen, setAddOpen] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const refresh = async () => { const r = await getAffiliateProducts(); if (r.ok && r.data) setRows(r.data); };

  const onRescrape = async (row: AffiliateProductListRow) => {
    setBusyId(row.id);
    try {
      const r = await rescrapeAffiliateProduct(row.id);
      if (!r.ok) toast.error(r.error);
      else if (r.data?.ok) toast.success(`Güncellendi — ${r.data.reviewsTotal ?? 0} yorum.`);
      else toast.error(r.data?.error ?? "Çekilemedi");
      await refresh();
    } finally { setBusyId(null); }
  };

  const onDelete = async (row: AffiliateProductListRow) => {
    if (!window.confirm(`"${row.title || row.externalId}" ürününü ve toplanan yorumlarını silmek istiyor musunuz?`)) return;
    setBusyId(row.id);
    try {
      const r = await removeAffiliateProduct(row.id);
      if (!r.ok) toast.error(r.error); else { toast.success("Silindi."); setRows((rs) => rs.filter((x) => x.id !== row.id)); }
    } finally { setBusyId(null); }
  };

  const columns: SimpleColumn<AffiliateProductListRow>[] = [
    {
      id: "title", header: "Ürün", sortValue: (r) => r.title.toLocaleLowerCase("tr"), hideable: false,
      cell: (r) => (
        <Link href={`/affiliate/products/${r.id}`} className="flex min-w-[260px] max-w-[460px] items-center gap-3 hover:underline">
          {r.image
            ? <img src={r.image} alt="" className="size-11 shrink-0 rounded border bg-white object-contain" loading="lazy" />
            : <div className="size-11 shrink-0 rounded border bg-muted" />}
          <span className="line-clamp-2 text-sm font-medium">{r.title || <span className="text-muted-foreground">{r.externalId} — bilgi bekleniyor</span>}</span>
        </Link>
      ),
    },
    { id: "asin", header: "ASIN", sortValue: (r) => r.externalId, cell: (r) => <span className="font-mono text-xs">{r.externalId}</span> },
    { id: "platform", header: "Platform", sortValue: (r) => r.platformName ?? "", cell: (r) => <span className="whitespace-nowrap text-sm">{r.platformName ?? r.marketplace}</span> },
    { id: "brand", header: "Marka", sortValue: (r) => r.brandName ?? "", cell: (r) => r.brandName ?? <span className="text-muted-foreground">—</span> },
    { id: "category", header: "Kategori", sortValue: (r) => r.categoryName ?? "", cell: (r) => r.categoryName ?? <span className="text-muted-foreground">—</span> },
    { id: "price", header: "Fiyat", sortValue: (r) => parseFloat(r.price ?? "") || 0, className: "text-right tabular-nums", headClassName: "text-right", cell: (r) => <span className="whitespace-nowrap">{money(r.price, r.currency)}</span> },
    { id: "rating", header: "Puan", sortValue: (r) => parseFloat(r.rating ?? "") || 0, cell: (r) => <Stars value={r.rating} /> },
    {
      id: "reviews", header: "Yorum", sortValue: (r) => r.savedReviews, className: "tabular-nums",
      cell: (r) => <span title="Toplanan / Amazon'daki toplam değerlendirme">{r.savedReviews}{r.reviewCount != null ? <span className="text-muted-foreground"> / {r.reviewCount.toLocaleString("tr-TR")}</span> : null}</span>,
    },
    { id: "insights", header: "AI özet", sortValue: (r) => (r.hasInsights ? 1 : 0), cell: (r) => r.hasInsights ? <Sparkles className="size-4 text-violet-600" aria-label="Amazon AI yorum özeti var" /> : <span className="text-muted-foreground">—</span> },
    { id: "videos", header: "Video", sortValue: (r) => r.videoCount, cell: (r) => r.videoCount ? <span className="inline-flex items-center gap-1"><Video className="size-3.5" />{r.videoCount}</span> : <span className="text-muted-foreground">—</span> },
    {
      id: "scrape", header: "Veri", sortValue: (r) => (r.unavailableSince ? "0" : r.scrapeStatus),
      cell: (r) => r.unavailableSince
        ? <Badge variant="secondary" className="bg-amber-500/10 text-amber-800 dark:text-amber-300" title={`Amazon'da satışta değil (${new Date(r.unavailableSince).toLocaleDateString("tr-TR")} itibarıyla)`}>Amazon&apos;da yok</Badge>
        : <ScrapeBadge status={r.scrapeStatus} error={r.scrapeError} />,
    },
    { id: "status", header: "Durum", sortValue: (r) => r.status, cell: (r) => <StatusBadge status={r.status} /> },
    { id: "created", header: "Eklenme", sortValue: (r) => new Date(r.createdAt).getTime(), defaultHidden: true, cell: (r) => new Date(r.createdAt).toLocaleDateString("tr-TR") },
    {
      id: "actions", header: "", hideable: false,
      cell: (r) => (
        <div className="flex items-center justify-end gap-1">
          <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer" title="Amazon'da aç" className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"><ExternalLink className="size-4" /></a>
          <Button variant="ghost" size="sm" title="Yeniden topla" onClick={() => onRescrape(r)} disabled={busyId === r.id}>
            {busyId === r.id ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
          </Button>
          <Button variant="ghost" size="sm" title="Sil" onClick={() => onDelete(r)} disabled={busyId === r.id} className="text-destructive hover:text-destructive"><Trash2 className="size-4" /></Button>
        </div>
      ),
    },
  ];

  return (
    <>
      <SimpleGrid
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        searchText={(r) => `${r.title} ${r.externalId} ${r.brandName ?? ""} ${r.categoryName ?? ""}`}
        searchPlaceholder="Ürün, ASIN, marka ya da kategori ara…"
        emptyText="Henüz ürün yok. “Ürün ekle” ile Amazon linki girin."
        toolbar={<Button onClick={() => setAddOpen(true)}><Plus className="size-4" /> Ürün ekle</Button>}
      />
      {addOpen && <AddLinksModal onClose={() => setAddOpen(false)} onDone={refresh} />}
    </>
  );
}

function AddLinksModal({ onClose, onDone }: { onClose: () => void; onDone: () => Promise<void> }) {
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [results, setResults] = React.useState<ImportResult[] | null>(null);
  const count = [...new Set(text.split(/[\s,]+/).filter((s) => /^https?:\/\//i.test(s)))].length;

  const submit = async () => {
    setBusy(true);
    try {
      const r = await addAffiliateLinks(text);
      if (!r.ok) { toast.error(r.error); return; }
      setResults(r.data ?? []);
      await onDone();
    } catch { toast.error("İçe aktarma başarısız."); }
    finally { setBusy(false); }
  };

  return (
    <Modal open onClose={busy ? () => {} : onClose} title="Amazon'dan ürün ekle">
      {!results ? (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Ürün linkleri</Label>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} className={textareaCls} disabled={busy}
              placeholder={"https://www.amazon.com.tr/dp/B0XXXXXXXX\nhttps://amzn.to/…"} />
            <p className="text-[11px] text-muted-foreground">
              Her satıra bir link (en çok 25). Kısa linkler (amzn.to) de olur. Aynı ürün zaten ekliyse bilgisi güncellenir.
              Amazon bazen sunucudan gelen istekleri robot doğrulamasıyla durdurur; o ürünlerde detay sayfasından sayfanın HTML&apos;ini yükleyerek tamamlarsınız.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={busy}>Vazgeç</Button>
            <Button onClick={submit} disabled={busy || !count}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} {busy ? `Toplanıyor (${count} link)…` : `${count || ""} ürünü ekle`.trim()}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <ul className="space-y-2">
            {results.map((r, i) => (
              <li key={r.id ?? i} className="flex items-start gap-2 rounded-md border p-2 text-sm">
                {r.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />}
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{r.title || (r.id ? "Ürün kaydedildi, bilgi alınamadı" : "Eklenemedi")}</div>
                  <div className="text-xs text-muted-foreground">
                    {r.ok ? `${r.created ? "Yeni ürün" : "Güncellendi"} · ${r.reviewsTotal ?? 0} yorum` : r.error}
                  </div>
                </div>
                {r.id && <Link href={`/affiliate/products/${r.id}`} className="shrink-0 text-xs text-primary underline">Aç</Link>}
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setResults(null); setText(""); }}>Başka ekle</Button>
            <Button onClick={onClose}>Kapat</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
