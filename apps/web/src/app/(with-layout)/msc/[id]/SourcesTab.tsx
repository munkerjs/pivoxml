"use client";
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Truck, Package, Search, Link2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fmtTRY } from "@/lib/msc/pricing";
import { Modal } from "@/components/ui/Modal";
import { getProductSource, searchLinkableFeeds, searchReplacementFeeds, linkFeedSource, getSourceAlternatives, type SourceInfo } from "./sourceActions";
import type { FeedProductLinkHit, FeedSourceConflict, CompetitionMemberDetail } from "@velocity/db";
import { Badge } from "@/components/ui/badge";
import { confirmDialog } from "@/lib/confirm";
import { Thumb } from "../competition/Thumb";
import { unitOf, UnitPrice, UnitVerdict, packLabel } from "../competition/unit";

export function SourcesTab({ mscId }: { mscId: string }) {
  const [data, setData] = React.useState<SourceInfo | null | "loading">("loading");
  const [showLink, setShowLink] = React.useState(false);
  const [alts, setAlts] = React.useState<Awaited<ReturnType<typeof getSourceAlternatives>>>(null);
  // Rekabet Analizi'nden seçilen alternatif kaynak → LinkPanel'in güvenli bağlama akışıyla (çakışma kontrolü dahil) bağlanır.
  const [pending, setPending] = React.useState<FeedProductLinkHit | null>(null);
  const reload = React.useCallback(() => {
    getSourceAlternatives(mscId).then(setAlts).catch(() => setAlts(null));
    return getProductSource(mscId).then((d) => setData(d ?? null));
  }, [mscId]);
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

      {alts && alts.members.length > 1 && (
        <Alternatives members={alts.members} onSwitch={async (m) => {
          const ok = await confirmDialog({
            title: "Kaynağı değiştir",
            text: `Bu kartın fiyat ve stoğu bundan sonra ${m.supplierName} feed'inden gelecek (net ${m.netCost != null ? fmtTRY(m.netCost) : "?"}${m.minQty > 1 ? `, min ${m.minQty} adet` : ""}). Yeni fiyat yayındaki sitelere gönderilir.`,
            confirmText: "Kaynağa geç",
          });
          if (!ok) return;
          setShowLink(true);
          setPending({ id: m.feedProductId, feedId: "", feedName: m.feedName, supplierName: m.supplierName, sku: m.sku, gtin: m.gtin, name: m.name,
            price: m.price != null ? String(m.price) : null, currency: m.currency, linkedMscId: null, linkedMscName: null });
        }} />
      )}

      {(!data || showLink) && <LinkPanel mscId={mscId} pending={pending} onPendingDone={() => setPending(null)} onLinked={() => { setShowLink(false); setPending(null); reload(); }} />}
    </div>
  );
}

/** Rekabet Analizi: aynı ürünün diğer tedarikçilerdeki fiyatları; "Bu kaynağa geç" ile kart o feed'e bağlanır. */
function Alternatives({ members, onSwitch }: { members: CompetitionMemberDetail[]; onSwitch: (m: CompetitionMemberDetail) => void }) {
  const current = members.find((m) => m.mscId);
  // Kıyas birim (adet) fiyatıyla: "50 Li" ₺220 → adet ₺4,40.
  const cur = current ? unitOf(current.netCost, current.pack) : null;
  const rows = [...members].sort((a, b) => (unitOf(a.netCost, a.pack) ?? Infinity) - (unitOf(b.netCost, b.pack) ?? Infinity));
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium">Diğer tedarikçilerde bu ürün <span className="font-normal text-muted-foreground">(Rekabet Analizi)</span></p>
        <a href="/msc/competition" className="text-xs text-primary hover:underline">Rekabet Analizi&apos;ni aç</a>
      </div>
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr><th className="px-3 py-1.5">Tedarikçi / Ürün</th><th className="px-3 py-1.5 text-right">Birim fiyat</th><th className="px-3 py-1.5 text-right">Adet farkı</th><th className="px-3 py-1.5 text-right">Min. adet</th><th className="px-3 py-1.5 text-right">Stok</th><th className="px-3 py-1.5" /></tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((m) => {
              const isCur = m === current;
              const u = unitOf(m.netCost, m.pack);
              const diff = !isCur && cur != null && u != null ? u - cur : null;
              // Paket adedi farklı kaynağa geçmek kartın maliyetini paket fiyatına çevirir (tekli kart → 50'li fiyat) → kapalı.
              const packMismatch = !!current && m.pack !== current.pack;
              return (
                <tr key={m.feedProductId} className={isCur ? "bg-sky-50/70 dark:bg-sky-950/30" : undefined}>
                  <td className="px-3 py-1.5">
                    <div className="flex items-center gap-2">
                      <Thumb src={m.image} title={m.name} className="size-9" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 font-medium">{m.supplierName}{isCur && <Badge className="bg-sky-600 text-white">Şu anki kaynak</Badge>}</div>
                        <div className="line-clamp-1 text-xs text-muted-foreground" title={m.name}>{m.name}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-1.5 text-right">
                    <UnitPrice cost={m.netCost} pack={m.pack} />
                    {!isCur && current && <div className="mt-0.5 flex justify-end"><UnitVerdict mine={{ cost: m.netCost, pack: m.pack }} other={{ cost: current.netCost, pack: current.pack }} /></div>}
                  </td>
                  <td className={`px-3 py-1.5 text-right text-xs tabular-nums ${diff == null ? "text-muted-foreground" : diff < 0 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"}`}>
                    {diff == null ? "—" : `${diff < 0 ? "−" : "+"}${fmtTRY(Math.abs(diff))}${cur ? ` (%${Math.round((Math.abs(diff) / cur) * 100)})` : ""}`}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{m.minQty > 1 ? <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">{m.minQty} adet</span> : <span className="text-muted-foreground">1</span>}</td>
                  <td className={`px-3 py-1.5 text-right tabular-nums ${(m.stock ?? 0) > 0 ? "text-emerald-600" : "text-destructive"}`}>{m.stock ?? 0}</td>
                  <td className="whitespace-nowrap px-3 py-1.5 text-right">
                    {!isCur && !m.mscId && (packMismatch
                      ? <span className="text-[11px] text-muted-foreground" title="Kaynağı farklı paket adedine geçirmek kartın maliyetini paket fiyatına çevirir; satış fiyatın bozulur. Bu ürün için ayrı kart açın.">Paket farklı ({m.pack > 1 ? packLabel(m.pack) : "tekli"} ↔ {(current!.pack > 1 ? packLabel(current!.pack) : "tekli")})</span>
                      : <Button variant="outline" size="sm" onClick={() => onSwitch(m)}><Link2 className="size-4" /> Bu kaynağa geç</Button>)}
                    {!isCur && m.mscId && <a href={`/msc/${m.mscId}`} className="text-xs text-primary hover:underline" title="Bu tedarikçi ürününden açılmış başka bir kart var">Başka kart →</a>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">Birim fiyat = paket net maliyeti ÷ paket adedi, KDV hariç. Min. adet = tedarikçinin koli/asgari satış şartı. Paket adedi farklı kaynağa geçiş kapalıdır (kart maliyeti paket fiyatı olurdu).</p>
    </div>
  );
}

function LinkPanel({ mscId, onLinked, pending, onPendingDone }: { mscId: string; onLinked: () => void; pending?: FeedProductLinkHit | null; onPendingDone?: () => void }) {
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
  const [showAlternativeSource, setShowAlternativeSource] = React.useState(false);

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

  const link = async (h: FeedProductLinkHit, transferFromMscId?: string, replacementFeedProductId?: string, mergeDuplicate = false) => {
    setLinkingId(h.id);
    try {
      const r = await linkFeedSource(mscId, h.id, transferFromMscId, replacementFeedProductId, mergeDuplicate);
      if (r.conflict) {
        setConflict({ hit: h, owner: r.conflict });
        const initialQuery = r.conflict.sku || r.conflict.barcode || "";
        setReplacementQuery(initialQuery);
        setShowAlternativeSource(!r.conflict.merge.eligible);
        setReplacementHits([]);
        setReplacementId("");
        if (!r.conflict.merge.eligible) await findReplacement(initialQuery);
        return;
      }
      if (!r.ok) { toast.error(r.error ?? "Bağlanamadı"); return; }
      const synced = r.synced ?? 0;
      toast.success(r.mergedMscId
        ? `Manuel ürün birleştirildi · eski kart geri alınabilir çöp kutusuna taşındı${synced ? ` · ${synced} yayın güncellendi` : ""}${r.failed ? ` (${r.failed} hata)` : ""}.`
        : `Kaynağa bağlandı · fiyat ${r.listPrice ?? "?"} tazelendi${synced ? ` · ${synced} yayın siteye gönderildi` : ""}${r.failed ? ` (${r.failed} hata)` : ""}.`);
      onLinked();
      router.refresh(); // fiyat/marj yeniden hesaplansın
      setConflict(null);
    } catch (e) { toast.error((e as Error).message || "Bağlama hatası"); }
    finally { setLinkingId(null); }
  };

  // Rekabet Analizi'nden "Bu kaynağa geç" → aynı bağlama akışı (çakışma varsa karşılaştırma penceresi açılır).
  const linkRef = React.useRef(link);
  linkRef.current = link;
  const doneRef = React.useRef(onPendingDone);
  doneRef.current = onPendingDone;
  React.useEffect(() => {
    if (!pending) return;
    linkRef.current(pending).finally(() => doneRef.current?.());
  }, [pending]);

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

      <Modal open={!!conflict} onClose={() => linkingId === null && setConflict(null)} title="Ürün kaynağı ve yayınları" className="max-w-3xl">
        {conflict && <div className="space-y-4 text-sm">
          <div className="flex gap-3 rounded-md border border-amber-500/40 bg-amber-500/10 p-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-600" />
            <div><p className="font-semibold">Bu tedarikçi kaynağı başka bir ürün kartına bağlı.</p><p className="mt-1 text-muted-foreground">Aşağıdaki yayınları ve kaynakları karşılaştırın. Aynı ürüne ait manuel ve tedarikçili kartlar güvenli biçimde birleştirilebilir; eski kayıt geri alınabilir çöp kutusunda kalır.</p></div>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-md border p-3"><p className="mb-1 text-xs font-medium uppercase text-muted-foreground">Şu anki ürün · {conflict.owner.target.manual ? "Manuel" : "Kaynaklı"}</p><p className="font-semibold">{conflict.owner.target.name || "—"}</p><p className="text-muted-foreground">SKU: {conflict.owner.target.sku || "—"} · Barkod: {conflict.owner.target.barcode || "—"} · Fiyat: {conflict.owner.target.listPrice ?? "—"} · Stok: {conflict.owner.target.stock}</p><a className="mt-1 inline-block text-primary underline underline-offset-2" href={`/msc/${conflict.owner.target.mscId}`} target="_blank" rel="noreferrer">Ürün kartını aç</a>
              <p className="mt-2 text-xs text-muted-foreground">Yayınları: {conflict.owner.target.publications.length ? conflict.owner.target.publications.map((p) => `${p.channelName}${p.live ? " (yayında)" : ""}`).join(", ") : "yok"}</p>
            </div>
            <div className="rounded-md border p-3"><p className="mb-1 text-xs font-medium uppercase text-muted-foreground">Kaynağın mevcut kartı</p><p className="font-semibold">{conflict.owner.name || "—"}</p><p className="text-muted-foreground">SKU: {conflict.owner.sku || "—"} · Barkod: {conflict.owner.barcode || "—"} · Fiyat: {conflict.owner.listPrice ?? "—"} · Stok: {conflict.owner.stock}</p><a className="mt-1 inline-block text-primary underline underline-offset-2" href={`/msc/${conflict.owner.mscId}`} target="_blank" rel="noreferrer">Ürün kartını aç</a>
              <p className="mt-2 text-xs text-muted-foreground">Yayınları: {conflict.owner.publications.length ? conflict.owner.publications.map((p) => `${p.channelName}${p.live ? " (yayında)" : ""}`).join(", ") : "yok"}</p>
            </div>
            <div className="rounded-md border p-3"><p className="mb-1 text-xs font-medium uppercase text-muted-foreground">Seçilen tedarikçi kaynağı</p><p className="font-semibold">{conflict.hit.name}</p><p className="text-muted-foreground">Tedarikçi: {conflict.hit.supplierName || "—"} · Feed: {conflict.hit.feedName || "—"}</p><p className="text-muted-foreground">SKU: {conflict.hit.sku || "—"} · Fiyat: {conflict.hit.price ?? "—"} {conflict.hit.currency ?? ""}</p></div>
          </div>
          {conflict.owner.merge.eligible && <div className="rounded-md border border-emerald-500/40 bg-emerald-500/5 p-3">
            <p className="font-semibold text-emerald-800">Önerilen: manuel kartı tedarikçi kartıyla birleştir</p>
            <p className="mt-1 text-muted-foreground">SKU/barkod eşleşiyor ve yayınlı siteler farklı. Manuel ürün kartı ana kart olarak kalır; mevcut yayın kayıtları bu karta taşınır, tedarikçi fiyatı/stoku bağlanır. Eski kaynak kartı yayınları taşındıktan sonra geri alınabilir çöp kutusuna alınır. Site ürünleri silinmez.</p>
            <Button className="mt-3" onClick={() => link(conflict.hit, conflict.owner.mscId, undefined, true)} disabled={linkingId !== null}>{linkingId ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />} Manuel kartı birleştir ve kaynağa bağla</Button>
          </div>}
          {!conflict.owner.merge.eligible && <p className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-amber-900">Otomatik birleştirme uygun değil: {conflict.owner.merge.reason}</p>}
          {conflict.owner.merge.eligible && <Button type="button" variant="ghost" size="sm" onClick={() => setShowAlternativeSource((value) => !value)}>{showAlternativeSource ? "Alternatif kaynak seçimini gizle" : "Bu kartlar ayrı kalmalıysa alternatif kaynak seç"}</Button>}
          {showAlternativeSource && <div className="space-y-2 rounded-md border p-3">
            <div><p className="font-medium">Eski ürün için yeni tedarikçi kaynağı</p><p className="text-xs text-muted-foreground">Bu seçim eski kartın fiyat ve stok güncellemelerini devralacağı kaynaktır. Başka bir ürüne bağlı kaynaklar listelenmez.</p></div>
            <div className="flex gap-2"><Input value={replacementQuery} onChange={(e) => setReplacementQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && findReplacement(replacementQuery)} placeholder="SKU / barkod / ürün adı" /><Button variant="outline" onClick={() => findReplacement(replacementQuery)} disabled={searchingReplacement}>{searchingReplacement ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Ara</Button></div>
            {replacementHits.length > 0 ? <div className="max-h-48 divide-y overflow-auto rounded border">{replacementHits.map((candidate) => <button type="button" key={candidate.id} onClick={() => setReplacementId(candidate.id)} className={`block w-full p-2 text-left text-sm hover:bg-muted ${replacementId === candidate.id ? "bg-primary/10 ring-1 ring-inset ring-primary" : ""}`}><span className="block truncate font-medium">{candidate.name}</span><span className="text-xs text-muted-foreground">{candidate.supplierName || "Tedarikçi yok"} · {candidate.feedName || "Feed"} · SKU {candidate.sku || "—"} · {candidate.price ?? "—"} {candidate.currency || ""}</span></button>)}</div> : <p className="text-xs text-muted-foreground">{searchingReplacement ? "Aranıyor…" : "Uygun kaynak bulunamadı. Eski ürün için kullanılmayan bir kaynağı arayın."}</p>}
          </div>}
          {showAlternativeSource && <div className="flex justify-end"><Button onClick={() => link(conflict.hit, conflict.owner.mscId, replacementId)} disabled={linkingId !== null || !replacementId}>{linkingId ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />} Kaynakları değiştir</Button></div>}
          <div className="flex justify-end"><Button variant="outline" onClick={() => setConflict(null)} disabled={linkingId !== null}>Vazgeç</Button></div>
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
