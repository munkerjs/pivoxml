"use client";
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Truck, Package, Search, Link2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fmtTRY } from "@/lib/msc/pricing";
import { Modal } from "@/components/ui/Modal";
import { getProductSource, searchLinkableFeeds, searchReplacementFeeds, linkFeedSource, type SourceInfo } from "./sourceActions";
import type { FeedProductLinkHit, FeedSourceConflict } from "@velocity/db";

export function SourcesTab({ mscId }: { mscId: string }) {
  const [data, setData] = React.useState<SourceInfo | null | "loading">("loading");
  const [showLink, setShowLink] = React.useState(false);
  const reload = React.useCallback(() => getProductSource(mscId).then((d) => setData(d ?? null)), [mscId]);
  React.useEffect(() => { reload(); }, [reload]);

  if (data === "loading") return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-4">
      {data ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 p-3 text-sm">
            <span className="flex items-center gap-2"><Truck className="size-4 text-primary" /> Tedarikçi: <strong>{data.supplierName}</strong> · Feed: <strong>{data.feedName}</strong></span>
            <Button variant="ghost" size="sm" onClick={() => setShowLink((v) => !v)}><Link2 className="size-4" /> Farklı feed'e bağla</Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Info label="Liste Fiyatı" value={`${data.listPrice} ${data.currency}`} />
            <Info label="Net Maliyet (₺)" value={fmtTRY(data.netCostTRY)} highlight />
            <Info label="Stok" value={String(data.stock)} icon={<Package className="size-4 text-muted-foreground" />} />
            <Info label="Barkod" value={data.gtin || "—"} mono />
          </div>
        </>
      ) : (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-4 text-sm">
          <p className="font-medium">Bu ürünün bağlı bir tedarikçi kaynağı yok.</p>
          <p className="mt-1 text-muted-foreground">Bu yüzden fiyat/stok feed'den güncellenmiyor. Aşağıdan ürünü bir feed'de arayıp bağlayın — fiyat otomatik tazelenir.</p>
        </div>
      )}

      {(!data || showLink) && <LinkPanel mscId={mscId} onLinked={() => { setShowLink(false); reload(); }} />}
    </div>
  );
}

function LinkPanel({ mscId, onLinked }: { mscId: string; onLinked: () => void }) {
  const router = useRouter();
  const [q, setQ] = React.useState("");
  const [hits, setHits] = React.useState<FeedProductLinkHit[] | null>(null);
  const [searching, setSearching] = React.useState(false);
  const [linkingId, setLinkingId] = React.useState<string | null>(null);
  const [conflict, setConflict] = React.useState<{ hit: FeedProductLinkHit; owner: FeedSourceConflict } | null>(null);
  const [replacementQuery, setReplacementQuery] = React.useState("");
  const [replacementHits, setReplacementHits] = React.useState<FeedProductLinkHit[]>([]);
  const [replacementId, setReplacementId] = React.useState("");
  const [searchingReplacement, setSearchingReplacement] = React.useState(false);

  const doSearch = React.useCallback(async (query: string) => {
    setSearching(true);
    try {
      const r = await searchLinkableFeeds(mscId, query);
      if (!r.ok) { toast.error(r.error ?? "Arama hatası"); return; }
      if (r.usedQuery && !query) setQ(r.usedQuery);
      setHits(r.hits ?? []);
    } catch { toast.error("Arama hatası"); }
    finally { setSearching(false); }
  }, [mscId]);

  // İlk açılışta ürünün kendi SKU'suyla otomatik ara.
  React.useEffect(() => { doSearch(""); }, [doSearch]);

  const findReplacement = async (query: string) => {
    setSearchingReplacement(true);
    try {
      const r = await searchReplacementFeeds(mscId, query);
      if (!r.ok) { toast.error(r.error ?? "Kaynak arama hatası"); return; }
      setReplacementHits(r.hits ?? []);
      setReplacementId("");
    } catch { toast.error("Yeni tedarikçi kaynağı aranamadı."); }
    finally { setSearchingReplacement(false); }
  };

  const link = async (h: FeedProductLinkHit, transferFromMscId?: string, replacementFeedProductId?: string) => {
    setLinkingId(h.id);
    try {
      const r = await linkFeedSource(mscId, h.id, transferFromMscId, replacementFeedProductId);
      if (r.conflict) {
        setConflict({ hit: h, owner: r.conflict });
        const initialQuery = r.conflict.sku || r.conflict.barcode || "";
        setReplacementQuery(initialQuery);
        await findReplacement(initialQuery);
        return;
      }
      if (!r.ok) { toast.error(r.error ?? "Bağlanamadı"); return; }
      const synced = r.synced ?? 0;
      toast.success(`Kaynağa bağlandı · fiyat ${r.listPrice ?? "?"} tazelendi${synced ? ` · ${synced} yayın siteye gönderildi` : ""}${r.failed ? ` (${r.failed} hata)` : ""}.`);
      onLinked();
      router.refresh(); // fiyat/marj yeniden hesaplansın
      setConflict(null);
    } catch (e) { toast.error((e as Error).message || "Bağlama hatası"); }
    finally { setLinkingId(null); }
  };

  return (
    <div className="space-y-3 rounded-lg border p-3">
      <p className="flex items-center gap-1.5 text-sm font-medium"><Search className="size-4" /> Feed'de Ara ve Bağla</p>
      <div className="flex gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && doSearch(q)} placeholder="SKU / barkod / ürün adı" />
        <Button variant="outline" onClick={() => doSearch(q)} disabled={searching}>{searching ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Ara</Button>
      </div>

      {hits === null ? null : hits.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground">Eşleşen feed ürünü yok. Farklı bir SKU/ad deneyin.</p>
      ) : (
        <div className="max-h-80 divide-y overflow-auto rounded-md border">
          {hits.map((h) => (
            <div key={h.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <div className="min-w-0">
                <div className="truncate font-medium">{h.name}</div>
                <div className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                  {h.supplierName && <span>Tedarikçi: <strong>{h.supplierName}</strong></span>}
                  <span>Feed: <strong>{h.feedName ?? "—"}</strong></span>
                  {h.sku && <span>SKU: {h.sku}</span>}
                  {h.gtin && <span>Barkod: {h.gtin}</span>}
                </div>
              </div>
              <div className="flex items-center gap-3 whitespace-nowrap">
                <span className="tabular-nums font-semibold">{h.price ?? "?"} {h.currency ?? ""}</span>
                <Button size="sm" onClick={() => link(h)} disabled={linkingId !== null}>
                  {linkingId === h.id ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />} Bağla
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={!!conflict} onClose={() => linkingId === null && setConflict(null)} title="Tedarikçi kaynağı başka ürüne bağlı" className="max-w-xl">
        {conflict && <div className="space-y-4 text-sm">
          <div className="flex gap-3 rounded-md border border-amber-500/40 bg-amber-500/10 p-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-600" />
            <div><p className="font-semibold">Bu feed ürünü hâlihazırda başka bir ürün kartını güncelliyor.</p><p className="mt-1 text-muted-foreground">Eski kartı yetim bırakmamak için önce ona bağlanacak yeni, şu anda kullanılmayan bir tedarikçi kaynağı seçin. Aktarım ancak iki ürünün de yeni kaynağı hazır olduğunda yapılır.</p></div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-md border p-3"><p className="mb-1 text-xs font-medium uppercase text-muted-foreground">Mevcut ürün</p><p className="font-semibold">{conflict.owner.name || "—"}</p><p className="text-muted-foreground">SKU: {conflict.owner.sku || "—"} · Fiyat: {conflict.owner.listPrice ?? "—"} · Stok: {conflict.owner.stock}</p><a className="mt-1 inline-block text-primary underline underline-offset-2" href={`/msc/${conflict.owner.mscId}`} target="_blank" rel="noreferrer">Ürün kartını aç</a>
              {conflict.owner.publications.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Kanal kayıtları: {conflict.owner.publications.map((p) => `${p.channelName}${p.live ? " (yayında)" : ""}`).join(", ")}</p>}
            </div>
            <div className="rounded-md border p-3"><p className="mb-1 text-xs font-medium uppercase text-muted-foreground">Bu karta bağlanacak kaynak</p><p className="font-semibold">{conflict.hit.name}</p><p className="text-muted-foreground">SKU: {conflict.hit.sku || "—"} · Feed fiyatı: {conflict.hit.price ?? "—"} {conflict.hit.currency ?? ""}</p></div>
          </div>
          <div className="space-y-2 rounded-md border p-3">
            <div><p className="font-medium">Eski ürün için yeni tedarikçi kaynağı</p><p className="text-xs text-muted-foreground">Bu seçim eski kartın fiyat ve stok güncellemelerini devralacağı kaynaktır. Başka bir ürüne bağlı kaynaklar listelenmez.</p></div>
            <div className="flex gap-2"><Input value={replacementQuery} onChange={(e) => setReplacementQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && findReplacement(replacementQuery)} placeholder="SKU / barkod / ürün adı" /><Button variant="outline" onClick={() => findReplacement(replacementQuery)} disabled={searchingReplacement}>{searchingReplacement ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Ara</Button></div>
            {replacementHits.length > 0 ? <div className="max-h-48 divide-y overflow-auto rounded border">{replacementHits.map((candidate) => <button type="button" key={candidate.id} onClick={() => setReplacementId(candidate.id)} className={`block w-full p-2 text-left text-sm hover:bg-muted ${replacementId === candidate.id ? "bg-primary/10 ring-1 ring-inset ring-primary" : ""}`}><span className="block truncate font-medium">{candidate.name}</span><span className="text-xs text-muted-foreground">{candidate.supplierName || "Tedarikçi yok"} · {candidate.feedName || "Feed"} · SKU {candidate.sku || "—"} · {candidate.price ?? "—"} {candidate.currency || ""}</span></button>)}</div> : <p className="text-xs text-muted-foreground">{searchingReplacement ? "Aranıyor…" : "Uygun kaynak bulunamadı. Eski ürün için kullanılmayan bir kaynağı arayın."}</p>}
          </div>
          <p className="text-muted-foreground">Onayda iki kaynak aynı işlemde değiştirilir; her iki ürün kartı da bağlı kalır ve yeni fiyat/stoklar varsa mevcut yayınlarına gönderilir. Mevcut yayınlar silinmez.</p>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setConflict(null)} disabled={linkingId !== null}>Vazgeç</Button><Button onClick={() => link(conflict.hit, conflict.owner.mscId, replacementId)} disabled={linkingId !== null || !replacementId}>{linkingId ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />} İki kaynağı değiştir ve bağla</Button></div>
        </div>}
      </Modal>
    </div>
  );
}

function Info({ label, value, highlight, mono, icon }: { label: string; value: string; highlight?: boolean; mono?: boolean; icon?: React.ReactNode }) {
  return (
    <div className={`rounded-lg border p-3 ${highlight ? "border-primary/30 bg-primary/5" : ""}`}>
      <p className="flex items-center gap-1 text-xs text-muted-foreground">{icon}{label}</p>
      <p className={`text-lg font-bold ${mono ? "font-mono text-sm" : "tabular-nums"} ${highlight ? "text-primary" : ""}`}>{value}</p>
    </div>
  );
}
