"use client";
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, Plus, RefreshCw, Trash2, ExternalLink, CheckCircle2, AlertTriangle, Video, Sparkles, Layers, CornerDownRight } from "lucide-react";
import type { AffiliateProductListRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/Modal";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import type { ImportResult } from "@/lib/affiliate/importProduct";
import { affiliateKindOf, PLATFORM_LABEL, EXTERNAL_ID_LABEL } from "@/lib/affiliate/platformKind";
import { getAffiliateProducts, importAffiliateLink, expandAffiliateListingAction, rescrapeAffiliateProduct, removeAffiliateProduct } from "../actions";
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
          <span className="min-w-0">
            <span className="line-clamp-2 text-sm font-medium">{r.title || <span className="text-muted-foreground">{r.externalId} — bilgi bekleniyor</span>}</span>
            {r.primaryId ? (
              <span className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground" title="Bu ürün başka bir ürünün teklifi: sitede ana ürünün sayfasında platform düğmesi olarak görünür">
                <CornerDownRight className="size-3" /> Teklif · {r.primaryTitle || "ana ürün"}
              </span>
            ) : r.offerCount > 0 ? (
              <span className="mt-0.5 flex items-center gap-1 text-[11px] text-violet-700 dark:text-violet-300"><Layers className="size-3" /> +{r.offerCount} platform</span>
            ) : null}
          </span>
        </Link>
      ),
    },
    {
      id: "asin", header: "Kimlik", sortValue: (r) => r.externalId,
      cell: (r) => <span className="font-mono text-xs" title={EXTERNAL_ID_LABEL[affiliateKindOf(r.marketplace)]}>{r.externalId}</span>,
    },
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
        ? <Badge variant="secondary" className="bg-amber-500/10 text-amber-800 dark:text-amber-300" title={`${PLATFORM_LABEL[affiliateKindOf(r.marketplace)]} üzerinde satışta değil (${new Date(r.unavailableSince).toLocaleDateString("tr-TR")} itibarıyla)`}>Satışta değil</Badge>
        : <ScrapeBadge status={r.scrapeStatus} error={r.scrapeError} />,
    },
    { id: "status", header: "Durum", sortValue: (r) => r.status, cell: (r) => <StatusBadge status={r.status} /> },
    { id: "created", header: "Eklenme", sortValue: (r) => new Date(r.createdAt).getTime(), defaultHidden: true, cell: (r) => new Date(r.createdAt).toLocaleDateString("tr-TR") },
    {
      id: "actions", header: "", hideable: false,
      cell: (r) => (
        <div className="flex items-center justify-end gap-1">
          <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer" title={`${PLATFORM_LABEL[affiliateKindOf(r.marketplace)]} sayfasını aç`} className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"><ExternalLink className="size-4" /></a>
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
        searchText={(r) => `${r.title} ${r.externalId} ${r.brandName ?? ""} ${r.categoryName ?? ""} ${r.marketplace} ${r.primaryTitle ?? ""}`}
        searchPlaceholder="Ürün, ASIN / ilan no, marka, kategori ya da platform ara…"
        emptyText="Henüz ürün yok. “Ürün ekle” ile Amazon, Etsy ya da eBay linki girin."
        toolbar={<Button onClick={() => setAddOpen(true)}><Plus className="size-4" /> Ürün ekle</Button>}
      />
      {addOpen && <AddLinksModal onClose={() => setAddOpen(false)} onDone={refresh} />}
    </>
  );
}

function AddLinksModal({ onClose, onDone }: { onClose: () => void; onDone: () => Promise<void> }) {
  const [text, setText] = React.useState("");
  const [max, setMax] = React.useState(20);
  const [busy, setBusy] = React.useState(false);
  const [phase, setPhase] = React.useState("");
  const [results, setResults] = React.useState<(ImportResult & { url: string })[] | null>(null);
  const stop = React.useRef(false);
  const lines = [...new Set(text.split(/[\s,]+/).filter((s) => /^https?:\/\//i.test(s)))];
  const listing = (u: string) => /amazon\.[a-z.]+\/(s|b|gp\/bestsellers|gp\/new-releases|gp\/movers-and-shakers|gp\/most-wished-for|zgbs|stores)(\/|\?|$)|[?&](k|node)=/i.test(u) && !/\/(dp|gp\/product)\//i.test(u);

  const submit = async () => {
    setBusy(true); stop.current = false; setResults([]);
    try {
      // 1) Liste linklerini ürün linklerine aç.
      const links: string[] = [];
      for (const l of lines) {
        if (!listing(l)) { links.push(l); continue; }
        setPhase(`Liste okunuyor: ${l.slice(0, 60)}…`);
        const r = await expandAffiliateListingAction(l, max);
        if (r.ok) links.push(...(r.data ?? []));
        else setResults((x) => [...(x ?? []), { ok: false, error: r.error, url: l }]);
      }
      const uniq = [...new Set(links)].slice(0, 200);
      // 2) Ürünleri tek tek ekle.
      for (let i = 0; i < uniq.length; i++) {
        if (stop.current) break;
        setPhase(`Ürün ${i + 1}/${uniq.length} toplanıyor…`);
        const r = await importAffiliateLink(uniq[i]);
        const res: ImportResult & { url: string } = r.ok ? { ...(r.data ?? { ok: false }), url: uniq[i] } : { ok: false, error: r.error, url: uniq[i] };
        setResults((x) => [...(x ?? []), res]);
      }
      await onDone();
    } catch { toast.error("İçe aktarma başarısız."); }
    finally { setBusy(false); setPhase(""); }
  };

  return (
    <Modal open onClose={busy ? () => {} : onClose} title="Ürün ekle — Amazon, Etsy, eBay">
      <div className="space-y-3">
        {!results?.length && !busy ? (
          <>
            <div className="space-y-1.5">
              <Label>Ürün ya da liste linkleri</Label>
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} className={textareaCls}
                placeholder={"https://www.amazon.com/dp/B0XXXXXXXX\nhttps://www.amazon.com/s?k=coffee+maker\nhttps://www.etsy.com/listing/1234567890/…\nhttps://www.ebay.com/itm/204123456789"} />
              <p className="text-[11px] text-muted-foreground">
                Her satıra bir link. Amazon ürün linki (…/dp/ASIN, amzn.to) tek ürünü; Amazon arama, kategori ya da çok satanlar linki sayfadaki
                ürünleri (sponsorlu sonuçlar hariç) ekler; ABD/Kanada/Meksika/Brezilya için scrape.do gerekir. Etsy ilan linki (…/listing/&lt;no&gt;,
                etsy.me) ve eBay ilan linki (…/itm/&lt;no&gt;, ebay.us) resmi API&apos;lerle toplanır; Platformlar&apos;da anahtarları kayıtlı olmalı.
                Aynı ürün zaten ekliyse bilgisi güncellenir. Aynı ürünün başka platformdaki karşılığını ürün detayındaki “Platformlar” bölümünden bağlayın.
              </p>
            </div>
            <div className="flex items-center gap-2 text-sm">Liste linki başına en çok <Input type="number" min={1} max={50} value={max} onChange={(e) => setMax(Math.max(1, Math.min(50, Number(e.target.value) || 1)))} className="h-8 w-20" /> ürün</div>
          </>
        ) : (
          <ul className="max-h-[50vh] space-y-2 overflow-auto">
            {(results ?? []).map((r, i) => (
              <li key={(r.id ?? r.url) + i} className="flex items-start gap-2 rounded-md border p-2 text-sm">
                {r.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />}
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{r.title || (r.id ? "Ürün kaydedildi, bilgi alınamadı" : r.url)}</div>
                  <div className="text-xs text-muted-foreground">{r.ok ? `${r.created ? "Yeni ürün" : "Güncellendi"} · ${r.reviewsTotal ?? 0} yorum${r.via === "scrapedo" ? " · scrape.do" : r.via === "api" ? " · resmi API" : ""}` : r.error}</div>
                </div>
                {r.id && <Link href={`/affiliate/products/${r.id}`} className="shrink-0 text-xs text-primary underline">Aç</Link>}
              </li>
            ))}
          </ul>
        )}
        {busy && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> {phase}</p>}
        <div className="flex justify-end gap-2">
          {busy ? <Button variant="outline" onClick={() => { stop.current = true; }}>Durdur</Button> : results?.length ? (
            <>
              <Button variant="outline" onClick={() => { setResults(null); setText(""); }}>Başka ekle</Button>
              <Button onClick={onClose}>Kapat</Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={onClose}>Vazgeç</Button>
              <Button onClick={submit} disabled={!lines.length}><Plus className="size-4" /> Ekle</Button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
