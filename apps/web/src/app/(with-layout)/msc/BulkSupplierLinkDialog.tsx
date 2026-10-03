"use client";
import React from "react";
import { AlertTriangle, Check, Loader2, Link2, Search, Eye } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/Modal";
import type { FeedProductLinkHit, FeedSourceConflict } from "@velocity/db";
import { getBulkSourceTargets, linkFeedSource, searchLinkableFeeds, searchReplacementFeeds, type BulkSourceTarget } from "./[id]/sourceActions";
import { freezeBulkSupplierLinkSelection, isExactDuplicateCard, partitionSupplierLinkCandidates } from "@/lib/msc/supplierLinkCandidates";

type Row = BulkSourceTarget & { query: string; hits: FeedProductLinkHit[]; selectedId: string; state: "searching" | "ready" | "linked" | "error"; message?: string };
type ConflictState = { row: Row; hit: FeedProductLinkHit; value: FeedSourceConflict; readOnly?: boolean };

export function BulkSupplierLinkDialog({ ids, onClose, onChanged }: { ids: string[]; onClose: () => void; onChanged: () => void }) {
  // Grid'in yenilenmesi seçimi boşaltabilir; bu popup açıkken işlem kaynağı olarak başlangıç seçimini sabit tut.
  const [targetIds] = React.useState(() => freezeBulkSupplierLinkSelection(ids));
  const [rows, setRows] = React.useState<Row[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [busyRowActions, setBusyRowActions] = React.useState<Record<string, "merge" | "details">>({});
  const [conflict, setConflict] = React.useState<ConflictState | null>(null);
  const [conflictDetails, setConflictDetails] = React.useState<Record<string, ConflictState>>({});
  const [replacementQuery, setReplacementQuery] = React.useState("");
  const [replacementHits, setReplacementHits] = React.useState<FeedProductLinkHit[]>([]);
  const [replacementId, setReplacementId] = React.useState("");
  const [searchingReplacement, setSearchingReplacement] = React.useState(false);
  const [resolutionBusy, setResolutionBusy] = React.useState(false);
  const changedRef = React.useRef(false);
  const setRowBusy = (id: string, action: "merge" | "details" | null) => setBusyRowActions((current) => {
    const next = { ...current };
    if (action) next[id] = action; else delete next[id];
    return next;
  });
  const closeDialog = () => {
    if (busy || resolutionBusy) return;
    if (changedRef.current) onChanged();
    onClose();
  };

  React.useEffect(() => {
    let alive = true;
    void (async () => {
      setLoading(true);
      const result = await getBulkSourceTargets(targetIds);
      if (!alive) return;
      if (!result.ok) { toast.error(result.error ?? "Ürünler alınamadı."); setRows([]); setLoading(false); return; }
      const targets = result.rows ?? [];
      setRows(targets.map((row) => ({ ...row, query: row.sku || row.barcode || "", hits: [], selectedId: "", state: "searching" })));
      // Arama isteklerini küçük gruplar hâlinde yap; çoklu seçimde feed arama API'sini yük altında bırakma.
      for (let i = 0; i < targets.length; i += 5) {
        const part = targets.slice(i, i + 5);
        const found = await Promise.all(part.map(async (target) => {
          const q = target.sku || target.barcode || "";
          if (!q) return { target, q, hits: [] as FeedProductLinkHit[] };
          const search = await searchLinkableFeeds(target.id, q);
          return { target, q, hits: search.hits ?? [] };
        }));
        if (!alive) return;
        setRows((current) => current.map((row) => {
          const item = found.find((f) => f.target.id === row.id);
          if (!item) return row;
          const exact = item.hits.find((hit) => (row.sku && hit.sku?.trim().toLocaleLowerCase() === row.sku.trim().toLocaleLowerCase()) || (row.barcode && hit.gtin?.trim() === row.barcode.trim()));
          return { ...row, hits: item.hits, selectedId: exact?.id ?? "", state: "ready" };
        }));
      }
      setLoading(false);
    })();
    return () => { alive = false; };
  }, [targetIds]);

  const patchRow = (id: string, patch: Partial<Row>) => setRows((current) => current.map((row) => row.id === id ? { ...row, ...patch } : row));
  const searchRow = async (row: Row, query: string) => {
    patchRow(row.id, { query, state: "searching", selectedId: "" });
    const result = await searchLinkableFeeds(row.id, query);
    patchRow(row.id, { hits: result.hits ?? [], state: "ready" });
  };
  const directRows = rows.filter((row) => {
    const hit = row.hits.find((candidate) => candidate.id === row.selectedId);
    return row.state === "ready" && hit && !hit.linkedMscId;
  });
  const resolutionRows = rows.filter((row) => {
    const hit = row.hits.find((candidate) => candidate.id === row.selectedId);
    return row.state === "ready" && hit && Boolean(hit.linkedMscId);
  });
  const noMatchRows = rows.filter((row) => row.state === "ready" && (!row.hits.length || !row.selectedId));

  const linkOne = async (row: Row, hit: FeedProductLinkHit, transferFromMscId?: string, replacementFeedProductId?: string, mergeDuplicate = false) => {
    const result = await linkFeedSource(row.id, hit.id, transferFromMscId, replacementFeedProductId, mergeDuplicate);
    if (result.conflict) { setConflict({ row, hit, value: result.conflict }); return "conflict" as const; }
    if (!result.ok) { patchRow(row.id, { state: "error", message: result.error ?? "Bağlama başarısız." }); return "error" as const; }
    changedRef.current = true;
    patchRow(row.id, { state: "linked", message: result.mergedMscId ? "Manuel kart birleştirildi; yayınlar korundu." : "Kaynak bağlandı." });
    return "linked" as const;
  };

  const linkAllDirect = async () => {
    if (!directRows.length) return;
    setBusy(true); setProgress(0);
    let completed = 0;
    for (const row of directRows) {
      const hit = row.hits.find((candidate) => candidate.id === row.selectedId);
      if (!hit) continue;
      patchRow(row.id, { state: "searching", message: "Bağlanıyor…" });
      await linkOne(row, hit);
      completed++;
      setProgress(completed);
    }
    setBusy(false);
    if (completed) toast.success(`${completed} doğrudan kaynak bağlama işlemi tamamlandı. Çakışmalı ürünleri ayrıca çözebilirsiniz.`);
  };

  const inspectConflict = async (row: Row, hit: FeedProductLinkHit, forceDetails = false) => {
    if (busyRowActions[row.id]) return;
    const action = forceDetails ? "details" : "merge";
    const cached = conflictDetails[row.id];
    if (cached) {
      const exactDuplicate = isExactDuplicateCard(
        { sku: cached.value.target.sku, name: cached.value.target.name, barcode: cached.value.target.barcode },
        { sku: cached.value.sku, name: cached.value.name, barcode: cached.value.barcode },
      );
      if (forceDetails || !exactDuplicate || !cached.value.merge.eligible) {
        setConflict({ ...cached, readOnly: row.state === "linked" });
        return;
      }
      setRowBusy(row.id, action);
      try { await linkOne(row, hit, cached.value.mscId, undefined, true); }
      finally { setRowBusy(row.id, null); }
      return;
    }
    setRowBusy(row.id, action);
    try {
      const result = await linkFeedSource(row.id, hit.id);
      if (result.conflict) {
        const details = { row, hit, value: result.conflict };
        setConflictDetails((current) => ({ ...current, [row.id]: details }));
        const exactDuplicate = isExactDuplicateCard(
          { sku: result.conflict.target.sku, name: result.conflict.target.name, barcode: result.conflict.target.barcode },
          { sku: result.conflict.sku, name: result.conflict.name, barcode: result.conflict.barcode },
        );
        if (exactDuplicate && result.conflict.merge.eligible && !forceDetails) {
          const merged = await linkOne(row, hit, result.conflict.mscId, undefined, true);
          if (merged === "error") toast.error("Kartlar birleştirilemedi; ayrıntıları kontrol edin.");
        } else {
          setConflict(details);
        }
      } else if (!result.ok) {
        patchRow(row.id, { state: "error", message: result.error ?? "Çakışma kontrolü başarısız." });
      } else {
        changedRef.current = true;
        patchRow(row.id, { state: "linked", message: "Kaynak bağlandı." });
      }
    } finally { setRowBusy(row.id, null); }
  };

  const resolveConflict = async (merge: boolean) => {
    if (!conflict) return;
    setResolutionBusy(true);
    const result = await linkOne(conflict.row, conflict.hit, conflict.value.mscId, merge ? undefined : replacementId, merge);
    setResolutionBusy(false);
    if (result === "linked") setConflict(null);
    else if (result === "error") toast.error("Kaynak bağlanamadı; ürünün durumunu yenileyip kontrol edin.");
  };

  const findReplacement = async () => {
    if (!conflict) return;
    setSearchingReplacement(true);
    const result = await searchReplacementFeeds(conflict.row.id, replacementQuery || conflict.value.sku || conflict.value.barcode || "");
    setReplacementHits(result.hits ?? []); setReplacementId(""); setSearchingReplacement(false);
  };

  React.useEffect(() => {
    if (!conflict) { setReplacementHits([]); setReplacementId(""); return; }
    setReplacementQuery(conflict.value.sku || conflict.value.barcode || "");
    setReplacementHits([]); setReplacementId("");
  }, [conflict]);

  return <>
    <Modal open onClose={closeDialog} title={`Toplu Tedarikçiye Bağla · ${targetIds.length} seçili ürün`} className="max-w-6xl">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/20 p-3">
          <div className="text-sm"><p className="font-medium">Eşleşen kaynaklar SKU/barkodla hazırlandı</p><p className="text-muted-foreground">Boşta olan kaynakları topluca bağlayın; başka karta bağlı kaynaklarda kart birleştirme veya kaynak değiştirme adımını ürün bazında tamamlayın.</p></div>
          <Button onClick={linkAllDirect} disabled={busy || loading || directRows.length === 0}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />}
            Uygun olanları topluca bağla ({directRows.length})
          </Button>
        </div>
        {busy && <p className="text-xs text-muted-foreground">İşlenen: {progress} / {directRows.length}</p>}
        <section className="space-y-2">
          <h4 className="text-sm font-semibold">Doğrudan bağlanabilir · {directRows.length}</h4>
          {directRows.length === 0 && <p className="rounded border p-3 text-sm text-muted-foreground">Otomatik bağlanmaya hazır eşleşme yok. Ürünlerdeki kaynak seçeneklerini kontrol edin.</p>}
          {directRows.map((row) => <ProductRow key={row.id} row={row} onSelect={(id) => patchRow(row.id, { selectedId: id })} onSearch={(query) => searchRow(row, query)} />)}
        </section>
        <section className="space-y-2">
          <h4 className="flex items-center gap-2 text-sm font-semibold">İşlem gerektiren · {resolutionRows.length}</h4>
          {resolutionRows.length === 0 && <p className="rounded border p-3 text-sm text-muted-foreground">Seçili eşleşmeler arasında başka karta bağlı kaynak yok.</p>}
          {resolutionRows.map((row) => {
            const hit = row.hits.find((candidate) => candidate.id === row.selectedId)!;
            const details = conflictDetails[row.id];
            return <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 p-3">
              <div className="min-w-0"><p className="truncate font-medium">{row.name}</p><p className="text-xs text-muted-foreground">SKU {row.sku || "—"} · kaynak şu kartta bağlı: {hit.linkedMscName || hit.linkedMscId}</p><p className="truncate text-xs">{hit.supplierName || "Tedarikçi"} · {hit.feedName || "Feed"} · {hit.name}</p></div>
              <div className="flex items-center gap-2">
                {row.state === "linked" ? <span className="text-xs text-emerald-700">✓ {row.message}</span> : <Button size="sm" variant="outline" disabled={Boolean(busyRowActions[row.id])} onClick={() => inspectConflict(row, hit)}>{busyRowActions[row.id] === "merge" ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />} Birleştir ve bağla</Button>}
                <Button size="sm" variant="ghost" disabled={Boolean(busyRowActions[row.id])} onClick={() => inspectConflict(row, hit, true)} title="Çakışma ayrıntılarını göster">{busyRowActions[row.id] === "details" ? <Loader2 className="size-4 animate-spin" /> : <Eye className="size-4" />}<span className="sr-only">Detay</span></Button>
              </div>
            </div>;
          })}
        </section>
        <section className="space-y-2">
          <h4 className="text-sm font-semibold">Eşleşme bulunmayan veya elle seçim gereken · {noMatchRows.length + rows.filter((row) => row.state === "error").length}</h4>
          {noMatchRows.map((row) => <ProductRow key={row.id} row={row} onSelect={(id) => patchRow(row.id, { selectedId: id })} onSearch={(query) => searchRow(row, query)} />)}
          {rows.filter((row) => row.state === "error").map((row) => <p key={row.id} className="rounded border border-destructive/30 p-3 text-sm"><strong>{row.name}</strong> · {row.message}</p>)}
        </section>
        {rows.some((row) => row.state === "linked") && <p className="flex items-center gap-2 rounded bg-emerald-500/10 p-3 text-sm text-emerald-800"><Check className="size-4" /> {rows.filter((row) => row.state === "linked").length} ürün bağlandı. Değişiklik geçmişine kaydedildi; yayınlar kaynak fiyat/stok bilgisiyle eşitlendi.</p>}
      </div>
    </Modal>
    <Modal open={!!conflict} onClose={() => !resolutionBusy && setConflict(null)} title="Tedarikçi kaynağı çakışması" className="max-w-5xl">
      {conflict && <div className="space-y-4 text-sm">
        <div className="flex gap-2 rounded border border-amber-500/40 bg-amber-500/10 p-3"><AlertTriangle className="size-5 shrink-0 text-amber-600" /><p>Kaynak başka karta bağlı. Ürün ve site yayınlarını inceleyin. Manuel hedef kartla yayınlar çakışmıyorsa birleştirme güvenle yapılabilir.</p></div>
        <div className="grid gap-3 md:grid-cols-3">
          <SummaryCard title={`Seçili hedef · ${conflict.value.target.manual ? "Manuel" : "Kaynaklı"}`} name={conflict.value.target.name} sku={conflict.value.target.sku} price={conflict.value.target.listPrice} stock={conflict.value.target.stock} channels={conflict.value.target.publications.map((p) => `${p.channelName}${p.live ? " (yayında)" : ""}`)} id={conflict.value.target.mscId} />
          <SummaryCard title="Kaynağın bağlı olduğu kart" name={conflict.value.name} sku={conflict.value.sku} price={conflict.value.listPrice} stock={conflict.value.stock} channels={conflict.value.publications.map((p) => `${p.channelName}${p.live ? " (yayında)" : ""}`)} id={conflict.value.mscId} />
          <div className="rounded border p-3"><p className="mb-1 text-xs uppercase text-muted-foreground">Seçilen kaynak</p><p className="font-semibold">{conflict.hit.name}</p><p>{conflict.hit.supplierName || "—"} · {conflict.hit.feedName || "Feed"}</p><p>SKU {conflict.hit.sku || "—"} · {conflict.hit.price || "—"} {conflict.hit.currency || ""}</p></div>
        </div>
        {conflict.readOnly ? <p className="rounded border border-emerald-500/40 bg-emerald-500/5 p-3 font-medium text-emerald-800">Kartlar birleştirildi ve kaynak bağlandı. Bu özet işlem öncesi kart bilgilerini gösterir.</p> : conflict.value.merge.eligible ? <div className="rounded border border-emerald-500/40 bg-emerald-500/5 p-3"><p className="font-semibold">Manuel kartı birleştir ve kaynağa bağla</p><p className="mt-1 text-muted-foreground">Manuel kart hedefte kalır, diğer kartın çakışmayan site yayınları taşınır; eski kart geri alınabilir çöp kutusuna alınır. Sitedeki ürün silinmez.</p><Button className="mt-3" disabled={resolutionBusy} onClick={() => resolveConflict(true)}>{resolutionBusy ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />} Birleştir ve bağla</Button></div> : <div className="space-y-3 rounded border p-3"><p className="font-medium text-amber-900">Otomatik birleştirme uygun değil: {conflict.value.merge.reason}</p><div className="flex gap-2"><Input value={replacementQuery} onChange={(event) => setReplacementQuery(event.target.value)} placeholder="Eski kart için SKU / barkod / ürün adı" /><Button variant="outline" onClick={findReplacement} disabled={searchingReplacement}>{searchingReplacement ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Ara</Button></div>{replacementHits.map((hit) => <button key={hit.id} className={`block w-full rounded border p-2 text-left ${replacementId === hit.id ? "border-primary bg-primary/5" : ""}`} onClick={() => setReplacementId(hit.id)}>{hit.name} · {hit.supplierName || "Tedarikçi"} · SKU {hit.sku || "—"}</button>)}<Button disabled={!replacementId || resolutionBusy} onClick={() => resolveConflict(false)}>{resolutionBusy ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />} Kaynakları değiştir ve bağla</Button></div>}
        <div className="flex justify-end"><Button variant="outline" disabled={resolutionBusy} onClick={() => setConflict(null)}>Daha sonra</Button></div>
      </div>}
    </Modal>
  </>;
}

function ProductRow({ row, onSelect, onSearch }: { row: Row; onSelect: (id: string) => void; onSearch: (query: string) => void }) {
  const [query, setQuery] = React.useState(row.query);
  React.useEffect(() => setQuery(row.query), [row.query]);
  const candidates = partitionSupplierLinkCandidates(row.hits);
  return <div className="grid gap-2 rounded-lg border p-3 md:grid-cols-[minmax(180px,1fr)_minmax(240px,1.4fr)_minmax(230px,1.5fr)] md:items-center">
    <div className="min-w-0"><p className="truncate font-medium">{row.name}</p><p className="text-xs text-muted-foreground">SKU {row.sku || "—"} · Barkod {row.barcode || "—"}</p>{row.state === "linked" && <p className="text-xs text-emerald-700">✓ {row.message}</p>}{row.state === "error" && <p className="text-xs text-destructive">{row.message}</p>}</div>
    <div className="flex gap-1"><Input value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => event.key === "Enter" && onSearch(query)} placeholder="SKU / barkod / ad" aria-label={`${row.name} için feed araması`} /><Button size="icon" variant="outline" aria-label="Feed'de ara" onClick={() => onSearch(query)}><Search className="size-4" /></Button></div>
    <div className="max-h-28 space-y-1 overflow-auto">{row.state === "searching" ? <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Loader2 className="size-3 animate-spin" /> Aranıyor…</span> : row.hits.length ? row.hits.map((hit) => <button type="button" key={hit.id} onClick={() => onSelect(hit.id)} className={`block w-full rounded border px-2 py-1 text-left text-xs ${row.selectedId === hit.id ? "border-primary bg-primary/5" : ""}`}><span className="block truncate font-medium">{hit.name}</span><span className="text-muted-foreground">{hit.supplierName || "Tedarikçi"} · SKU {hit.sku || "—"} · {hit.linkedMscId ? `Bağlı: ${hit.linkedMscName || "başka kart"}` : "Boşta"}</span></button>) : <span className="text-xs text-muted-foreground">Eşleşme bulunamadı.</span>}</div>
    <span className="sr-only">{candidates.directlyLinkable.length} boşta, {candidates.needsResolution.length} bağlı kaynak</span>
  </div>;
}

function SummaryCard({ title, name, sku, price, stock, channels, id }: { title: string; name: string; sku: string | null; price: string | null; stock: number; channels: string[]; id: string }) {
  return <div className="rounded border p-3"><p className="mb-1 text-xs uppercase text-muted-foreground">{title}</p><p className="font-semibold">{name}</p><p className="text-muted-foreground">SKU {sku || "—"} · Fiyat {price || "—"} · Stok {stock}</p><p className="mt-2 text-xs text-muted-foreground">Yayınlar: {channels.length ? channels.join(", ") : "yok"}</p><a href={`/msc/${id}`} target="_blank" rel="noreferrer" className="mt-2 inline-block text-primary underline">Kartı aç</a></div>;
}
