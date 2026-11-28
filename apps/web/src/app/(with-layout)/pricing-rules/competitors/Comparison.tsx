"use client";
// Fiyat Karşılaştırma: ürün başına bir satır. Her sitemiz o siteye bağlı rakiplerle ayrı kıyaslanır; satırda EN AVANTAJLI site
// gösterilir (en az bir sitede ucuzsak "ucuz"), "Bizim site" seçilince o sitenin kıyası. Açılınca rakip linkleri;
// ürüne tıklayınca fiyat geçmişi grafiği + hızlı işlemler panelde.
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowDown, ArrowUp, Bot, Boxes, ChevronDown, ChevronRight, ExternalLink, Gavel, Loader2, PackageX, Pencil, Plus, Search, Trash2,
} from "lucide-react";
import type { ProductSearchHit } from "@velocity/db";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { Offcanvas } from "@/components/ui/Offcanvas";
import { confirmDialog } from "@/lib/confirm";
import { cn } from "@/lib/utils";
import {
  createProductRule, getQuickRuleInfo, getTargets, searchProducts, addTrackingLink, removeTrackingLink, editTrackingLink, getProductPriceHistory,
  type CompetitorDashboard, type CompProduct, type CompOffer, type QuickRuleInfo,
} from "./actions";
import { Pill, Sparkline, STATUS, ago, effectText, pct, ruleFor, tl } from "./ui";

const selCls = "h-(--control-h) w-full rounded-md border border-input bg-transparent px-3 text-sm";
type LinkCtx = { linkId: string; mscId: string | null; productName: string; targetName: string; url: string; channelIds: string[] };
/** "Bizim site" süzgeci seçiliyse satırı o sitenin kıyasıyla göster (yoksa en avantajlı site). */
function viewFor(p: CompProduct, siteId: string): CompProduct {
  if (!siteId || !p.mscId) return p;
  const sc = p.sites.find((x) => x.channelId === siteId);
  if (!sc) return p;
  return {
    ...p, channelId: sc.channelId, siteName: sc.name, ourPrice: sc.price, basePrice: sc.base, repriced: sc.repriced,
    diff: sc.diff, diffPct: sc.diffPct, rank: sc.rank, competitors: sc.competitors, best: p.offers.find((o) => o.linkId === sc.bestLinkId) ?? null,
    status: sc.status === "nodata" ? (p.offers.some((o) => o.lastError) ? "error" : "nodata") : sc.status,
    ourUnitPrice: sc.price / Math.max(1, p.ourPack),
  };
}
const linkCtx = (p: CompProduct, o: CompOffer): LinkCtx => ({ linkId: o.linkId, mscId: p.mscId, productName: p.name, targetName: o.targetName, url: o.url, channelIds: o.channelIds });
const FILTERS: { key: string; label: string }[] = [
  { key: "all", label: "Tümü" }, { key: "expensive", label: "Pahalıyız" }, { key: "cheaper", label: "En ucuz / eşit" },
  { key: "auto", label: "Otomatik fiyatlı" }, { key: "nodata", label: "Veri yok" }, { key: "error", label: "Okunamadı" }, { key: "external", label: "Yalnız izleme" },
];
type SortKey = "diff" | "name" | "checked";

export function Comparison({ data, reload, status, onStatus }: { data: CompetitorDashboard; reload: () => void; status: string; onStatus: (s: string) => void }) {
  const [q, setQ] = React.useState("");
  const [site, setSite] = React.useState("");
  const [ourSite, setOurSite] = React.useState("");
  const [sort, setSort] = React.useState<SortKey>("diff");
  const [open, setOpen] = React.useState<Set<string>>(new Set());
  const [detail, setDetail] = React.useState<CompProduct | null>(null);
  const [ruleFor_, setRuleFor] = React.useState<QuickRuleCtx | null>(null);
  const [editRow, setEditRow] = React.useState<LinkCtx | null>(null);
  const [adding, setAdding] = React.useState<AddPreset | true | null>(null);

  const matchStatus = (p: CompProduct) => status === "all" ? true : status === "cheaper" ? p.status === "cheaper" || p.status === "equal"
    : status === "auto" ? p.repriced : p.status === status;
  const base = data.products.filter((p) => !ourSite || !p.mscId || p.sites.some((x) => x.channelId === ourSite)).map((p) => viewFor(p, ourSite));
  const counts = Object.fromEntries(FILTERS.map((f) => [f.key, base.filter((p) => (f.key === "all" ? true : f.key === "cheaper" ? p.status === "cheaper" || p.status === "equal" : f.key === "auto" ? p.repriced : p.status === f.key)).length]));
  const s = q.trim().toLocaleLowerCase("tr");
  const rows = base
    .filter((p) => matchStatus(p) && (!site || p.offers.some((o) => o.targetId === site))
      && (!s || [p.name, p.sku, p.brand, ...p.offers.map((o) => o.targetName)].some((v) => (v ?? "").toLocaleLowerCase("tr").includes(s))))
    .sort((a, b) => sort === "name" ? a.name.localeCompare(b.name, "tr")
      : sort === "checked" ? (Date.parse(b.offers[0]?.lastScrapedAt ?? "") || 0) - (Date.parse(a.offers[0]?.lastScrapedAt ?? "") || 0)
      : (b.diffPct ?? -1e9) - (a.diffPct ?? -1e9));
  const toggle = (k: string) => setOpen((o) => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const removeLink = async (o: LinkCtx) => {
    if (!(await confirmDialog({ title: "Rakip linki silinsin mi?", text: `${o.productName} için ${o.targetName} takibi kaldırılacak. Geçmiş fiyat kayıtları da silinir.`, danger: true, confirmText: "Sil" }))) return;
    if ((await removeTrackingLink(o.linkId)).ok) { toast.success("Takip kaldırıldı"); reload(); }
  };

  if (!data.products.length) return (
    <div className="rounded-xl border border-dashed px-6 py-14 text-center">
      <Search className="mx-auto mb-3 size-8 text-muted-foreground" />
      <h3 className="text-base font-semibold">Henüz takip edilen ürün yok</h3>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Bir ürününüzü rakip sitedeki aynı ürünün sayfasıyla eşleyin; fiyatı düzenli çekilir, sizinkiyle karşılaştırılır ve isterseniz kurala göre otomatik ayarlanır.</p>
      <Button className="mt-4" onClick={() => setAdding(true)} disabled={!data.targets.length}><Plus className="size-4" /> İlk rakip linkini ekle</Button>
      {!data.targets.length && <p className="mt-2 text-xs text-muted-foreground">Önce “Rakip Siteler” sekmesinden bir site tanımlayın.</p>}
      <Modal overlayClassName="z-[170]" open={!!adding} onClose={() => setAdding(null)} title="Rakip linki ekle" className="max-w-lg"><AddLinkForm stores={data.stores} onDone={() => { setAdding(null); reload(); }} /></Modal>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex max-w-full overflow-x-auto rounded-lg border bg-card p-0.5 [scrollbar-width:none]" role="radiogroup" aria-label="Duruma göre süz">
          {FILTERS.filter((f) => f.key === "all" || counts[f.key] > 0 || status === f.key).map((f) => (
            <button key={f.key} type="button" role="radio" aria-checked={status === f.key} onClick={() => onStatus(f.key)}
              className={cn("shrink-0 rounded-md px-2.5 py-1 text-xs whitespace-nowrap", status === f.key ? "bg-muted font-semibold text-foreground" : "text-muted-foreground hover:text-foreground")}>
              {f.label} <span className="tabular-nums opacity-70">{counts[f.key]}</span>
            </button>
          ))}
        </div>
        <div className="relative min-w-48 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ürün, SKU, marka, rakip…" className="pl-8" />
        </div>
        {data.stores.length > 1 && (
          <select aria-label="Bizim site" title="Bir site seçince her ürün o sitedeki fiyatınızla gösterilir" value={ourSite} onChange={(e) => setOurSite(e.target.value)} className="h-(--control-h) rounded-md border border-input bg-card px-2.5 text-sm">
            <option value="">Tüm sitelerim</option>
            {data.stores.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        )}
        <select aria-label="Rakip site" value={site} onChange={(e) => setSite(e.target.value)} className="h-(--control-h) rounded-md border border-input bg-card px-2.5 text-sm">
          <option value="">Tüm rakipler</option>
          {data.targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select aria-label="Sıralama" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="h-(--control-h) rounded-md border border-input bg-card px-2.5 text-sm">
          <option value="diff">En pahalı olduğumuz önce</option><option value="name">Ürün adına göre</option><option value="checked">Son kontrol edilen</option>
        </select>
        <Button size="sm" className="ml-auto" onClick={() => setAdding(true)}><Plus className="size-4" /> Rakip linki ekle</Button>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b bg-muted/40 text-left text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              <th className="w-8 px-2 py-2" /><th className="px-3 py-2">Ürün</th><th className="px-3 py-2 text-right">Bizim fiyat</th>
              <th className="px-3 py-2 text-right">En ucuz rakip</th><th className="px-3 py-2 text-right">Fark</th><th className="px-3 py-2">Eğilim</th>
              <th className="px-3 py-2">Durum</th><th className="px-3 py-2">Otomatik fiyat</th><th className="px-3 py-2" />
            </tr></thead>
            <tbody>
              {rows.map((p) => {
                const isOpen = open.has(p.key);
                const rule = ruleFor(data.rules, p);
                const st = STATUS[p.status];
                return (
                  <React.Fragment key={p.key}>
                    <tr className={cn("border-b align-middle hover:bg-muted/30", isOpen && "bg-muted/20")}>
                      <td className="px-2 py-2">
                        <button type="button" onClick={() => toggle(p.key)} aria-expanded={isOpen} aria-label="Rakipleri göster" className="grid size-6 place-items-center rounded hover:bg-muted">
                          {isOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                        </button>
                      </td>
                      <td className="max-w-80 px-3 py-2">
                        <button type="button" onClick={() => setDetail(p)} className="flex items-center gap-2.5 text-left">
                          {p.image
                            // eslint-disable-next-line @next/next/no-img-element -- ürün görseli harici URL
                            ? <img src={p.image} alt="" className="size-9 shrink-0 rounded border bg-white object-contain" loading="lazy" />
                            : <span className="grid size-9 shrink-0 place-items-center rounded border bg-muted"><Boxes className="size-4 text-muted-foreground" /></span>}
                          <span className="min-w-0">
                            <span className="line-clamp-1 font-medium hover:underline">{p.name}</span>
                            {p.mscId && <span className="block truncate text-[11px] font-medium text-foreground/80">{p.siteName ?? "Yayında değil (tahmini)"}{!ourSite && p.siteSummary ? ` · ${p.siteSummary}` : ""}</span>}
                            <span className="block truncate text-[11px] text-muted-foreground">{[p.sku, p.brand].filter(Boolean).join(" · ") || (p.mscId ? "—" : "Bize ait değil")} · {p.competitors} rakip</span>
                          </span>
                        </button>
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                        <div className="font-semibold">{tl(p.ourPrice)}</div>
                        <OurUnit p={p} />
                        {p.repriced && p.basePrice != null && Math.abs(p.basePrice - (p.ourPrice ?? 0)) > 0.005 && <div className="text-[11px] text-muted-foreground line-through">{tl(p.basePrice)}</div>}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                        <div className="font-semibold">{tl(p.best?.scaledPrice ?? p.best?.price)}</div>
                        {p.best && <PackNote o={p.best} ourPack={p.ourPack} />}
                        <div className="max-w-36 truncate text-[11px] text-muted-foreground">{p.best?.targetName ?? "—"}</div>
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                        {p.diff == null ? <span className="text-muted-foreground">—</span> : (
                          <>
                            <div className={cn("font-semibold", p.diff > 0.005 ? "text-[var(--sev-critical)]" : p.diff < -0.005 ? "text-[var(--sev-success)]" : "")}>{pct(p.diffPct)}</div>
                            <div className="text-[11px] text-muted-foreground">{p.diff > 0 ? "+" : p.diff < 0 ? "−" : ""}{tl(Math.abs(p.diff))}</div>
                          </>
                        )}
                      </td>
                      <td className="px-3 py-2"><Sparkline values={p.best?.history ?? p.offers[0]?.history ?? []} /></td>
                      <td className="px-3 py-2">
                        <Pill tone={st.tone}>{st.label}</Pill>
                        {p.rank != null && p.competitors > 0 && <div className="mt-0.5 text-[11px] text-muted-foreground">{p.rank}. sırada / {p.competitors + 1}</div>}
                      </td>
                      <td className="max-w-52 px-3 py-2">
                        {!p.mscId ? <span className="text-[11px] text-muted-foreground">—</span>
                          : rule ? <span className="block truncate text-[11px]" title={`${rule.name}: ${effectText(rule.effectType, rule.effectValue)}`}><Bot className="mr-1 inline size-3.5 text-[var(--brand)]" />{effectText(rule.effectType, rule.effectValue)}</span>
                          : <button type="button" className="text-[11px] font-medium text-[var(--link)] hover:underline" onClick={() => setRuleFor(quickCtx(p))}>+ Kural ekle</button>}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <Button size="sm" variant="ghost" onClick={() => setDetail(p)}>Ayrıntı</Button>
                      </td>
                    </tr>
                    {isOpen && p.offers.map((o) => (
                      <tr key={o.linkId} className="border-b bg-muted/10 text-[13px]">
                        <td />
                        <td className="px-3 py-1.5 pl-8">
                          <span className="font-medium">{o.targetName}</span>
                          <a href={o.url} target="_blank" rel="noopener noreferrer" className="ml-1.5 inline-flex items-center gap-0.5 text-[11px] text-[var(--link)] hover:underline">sayfayı aç <ExternalLink className="size-3" /></a>
                          {p.mscId && <div className="text-[11px] text-muted-foreground">Kıyas: {o.siteLabel}</div>}
                          {o.lastError && <div className="flex items-center gap-1 text-[11px] text-[var(--sev-warning-fg)]" title={o.lastError}><AlertTriangle className="size-3" /> {o.lastError.slice(0, 80)}</div>}
                        </td>
                        <td />
                        <td className="px-3 py-1.5 text-right tabular-nums">{tl(o.scaledPrice ?? o.price)}<PackNote o={o} ourPack={p.ourPack} />{o.stock && <div className="text-[11px] text-muted-foreground">{o.stock}</div>}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums text-[11px]">{p.ourPrice != null && o.scaledPrice != null && (!p.mscId || !p.channelId || o.channelIds.length === 0 || o.channelIds.includes(p.channelId)) ? pct(((p.ourPrice - o.scaledPrice) / o.scaledPrice) * 100) : "—"}</td>
                        <td className="px-3 py-1.5"><Sparkline values={o.history} width={72} height={20} /></td>
                        <td className="px-3 py-1.5 text-[11px] text-muted-foreground" colSpan={2}>Son kontrol: {ago(o.lastScrapedAt)}</td>
                        <td className="px-3 py-1.5 text-right whitespace-nowrap">
                          <button type="button" title="Düzenle" onClick={() => setEditRow(linkCtx(p, o))} className="p-1 text-muted-foreground hover:text-foreground"><Pencil className="size-4" /></button>
                          <button type="button" title="Takibi kaldır" onClick={() => removeLink(linkCtx(p, o))} className="p-1 text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></button>
                        </td>
                      </tr>
                    ))}
                  </React.Fragment>
                );
              })}
              {!rows.length && <tr><td colSpan={9} className="px-3 py-10 text-center text-muted-foreground">Bu filtreyle eşleşen ürün yok.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Her sitenizin fiyatı yalnız o siteye bağlı rakiplerle kıyaslanır. Satırda en avantajlı siteniz görünür (en az bir sitede en ucuzsanız “ucuz”); tüm siteler “Ayrıntı”da. Fiyatlar KDV dahildir; otomatik fiyat uygulanan sitede sitede geçen fiyat gösterilir, kural öncesi fiyat üstü çizilidir. “Sıra” o sitedeki fiyatımızın rakipler arasındaki sırasıdır (1 = en ucuz).</p>

      <ProductDrawerHost product={detail} data={data} reload={reload} onClose={() => setDetail(null)} siteId={ourSite} />
      <Modal overlayClassName="z-[170]" open={ruleFor_ !== null} onClose={() => setRuleFor(null)} title="Otomatik fiyat kuralı" className="max-w-4xl">
        {ruleFor_ && <QuickRule ctx={ruleFor_} onDone={(ok) => { setRuleFor(null); if (ok) reload(); }} />}
      </Modal>
      <Modal overlayClassName="z-[170]" open={!!adding} onClose={() => setAdding(null)} title="Rakip linki ekle" className="max-w-lg">
        {adding && <AddLinkForm stores={data.stores} preset={adding === true ? undefined : adding} onDone={() => { setAdding(null); reload(); }} />}
      </Modal>
      <Modal overlayClassName="z-[170]" open={editRow !== null} onClose={() => setEditRow(null)} title="Takip kaydını düzenle" className="max-w-lg">
        {editRow && <EditLinkForm row={editRow} stores={data.stores} onDone={() => { setEditRow(null); reload(); }} />}
      </Modal>
    </div>
  );
}

/** Ürün paneli + panelden açılan pencereler (kural, rakip ekle/düzenle, sil) — hangi sekmedeysen orada açılır
 *  (Fiyat Karşılaştırma ve Otomatik Fiyatlama ortak kullanır). */
export function ProductDrawerHost({ product, data, reload, onClose, siteId = "" }: { product: CompProduct | null; data: CompetitorDashboard; reload: () => void; onClose: () => void; siteId?: string }) {
  const [ruleCtx, setRuleCtx] = React.useState<QuickRuleCtx | null>(null);
  const [editRow, setEditRow] = React.useState<LinkCtx | null>(null);
  const [adding, setAdding] = React.useState<AddPreset | null>(null);
  const removeLink = async (o: LinkCtx) => {
    if (!(await confirmDialog({ title: "Rakip linki silinsin mi?", text: `${o.productName} için ${o.targetName} takibi kaldırılacak. Geçmiş fiyat kayıtları da silinir.`, danger: true, confirmText: "Sil" }))) return;
    if ((await removeTrackingLink(o.linkId)).ok) { toast.success("Takip kaldırıldı"); reload(); }
  };
  // Yenilemeden sonra panel güncel veriyi göstersin (aynı ürünün yeni satırı).
  const found = product ? data.products.find((p) => p.key === product.key) ?? product : null;
  const live = found ? viewFor(found, siteId) : null;
  return (
    <>
      <ProductDrawer product={live} data={data} onClose={onClose}
        onRule={(p) => setRuleCtx(quickCtx(p))}
        onAdd={(p) => setAdding({ mscId: p.mscId!, name: p.name, channelId: p.channelId })}
        onEdit={setEditRow} onRemove={removeLink} />
      <Modal overlayClassName="z-[170]" open={ruleCtx !== null} onClose={() => setRuleCtx(null)} title="Otomatik fiyat kuralı" className="max-w-4xl">
        {ruleCtx && <QuickRule ctx={ruleCtx} onDone={(ok) => { setRuleCtx(null); if (ok) reload(); }} />}
      </Modal>
      <Modal overlayClassName="z-[170]" open={!!adding} onClose={() => setAdding(null)} title="Rakip linki ekle" className="max-w-lg">
        {adding && <AddLinkForm stores={data.stores} preset={adding} onDone={() => { setAdding(null); reload(); }} />}
      </Modal>
      <Modal overlayClassName="z-[170]" open={editRow !== null} onClose={() => setEditRow(null)} title="Takip kaydını düzenle" className="max-w-lg">
        {editRow && <EditLinkForm row={editRow} stores={data.stores} onDone={() => { setEditRow(null); reload(); }} />}
      </Modal>
    </>
  );
}

// ── Ürün paneli: fiyat geçmişi grafiği + rakip listesi + işlemler ──────────────────────────────────────────
const LINE_COLORS = ["var(--chart-1)", "var(--chart-4)", "var(--chart-3)", "var(--chart-2)", "var(--chart-5)", "#64748b"];
function ProductDrawer({ product: p, data, onClose, onRule, onAdd, onEdit, onRemove }: {
  product: CompProduct | null; data: CompetitorDashboard; onClose: () => void; onRule: (p: CompProduct) => void; onAdd: (p: CompProduct) => void;
  onEdit: (l: LinkCtx) => void; onRemove: (l: LinkCtx) => void;
}) {
  const [series, setSeries] = React.useState<{ linkId: string; points: { t: string; p: number }[] }[] | null>(null);
  React.useEffect(() => {
    if (!p) return;
    setSeries(null);
    // Sunucu ham (rakip sitede yazan) fiyatı döner; tablodaki KDV dahil ölçeğe son ölçüm oranıyla çevrilir.
    getProductPriceHistory(p.offers.map((o) => o.linkId), 0, {}).then((r) => setSeries(r.map((x) => {
      const o = p.offers.find((y) => y.linkId === x.linkId);
      const lastRaw = x.points[x.points.length - 1]?.p || 0;
      const lastInc = o?.history[o.history.length - 1] ?? o?.price ?? lastRaw;
      const k = lastRaw > 0 && lastInc > 0 ? lastInc / lastRaw : 1;
      return { linkId: x.linkId, points: x.points.map((pt) => ({ t: pt.t, p: pt.p * k })) };
    })));
  }, [p]);
  if (!p) return null;
  const rule = ruleFor(data.rules, p);
  const closeRule = ruleFor(data.rules, p, false);
  return (
    <Offcanvas open onClose={onClose} size="xl" title={<span className="line-clamp-1">{p.name}{p.siteName && <span className="font-normal text-muted-foreground"> · {p.siteName}</span>}</span>}
      footer={p.mscId ? (
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" size="sm" asChild><Link href={`/msc/${p.mscId}?from=sold`}>Ürün kartını aç</Link></Button>
          <Button variant="outline" size="sm" onClick={() => onAdd(p)}><Plus className="size-4" /> Rakip ekle</Button>
          <Button size="sm" onClick={() => onRule(p)}><Gavel className="size-4" /> Kural oluştur</Button>
        </div>
      ) : undefined}>
      <div className="space-y-4">
        <div className="grid gap-2 sm:grid-cols-4">
          <Mini label="Bizim fiyat" value={tl(p.ourPrice)} sub={p.siteName ? `${p.siteName}${p.repriced && p.basePrice != null && Math.abs(p.basePrice - (p.ourPrice ?? 0)) > 0.005 ? ` · otomatik, normalde ${tl(p.basePrice)}` : ""}` : "Yayında değil (tahmini)"} />
          <Mini label="En ucuz rakip" value={tl(p.best?.scaledPrice ?? p.best?.price)} sub={p.best ? `${p.best.targetName}${p.best.normalized ? ` · ${p.best.pack > 1 ? `${p.best.pack}'li` : "tekli"} ${tl(p.best.price)} → senin paketine` : ""}` : "—"} />
          <Mini label="Fark" value={pct(p.diffPct)} sub={p.diff == null ? "—" : `${p.diff > 0 ? "+" : "−"}${tl(Math.abs(p.diff))}`} tone={p.diff == null ? undefined : p.diff > 0.005 ? "bad" : "good"} />
          <Mini label="Sıramız" value={p.rank != null ? `${p.rank} / ${p.competitors + 1}` : "—"} sub="1 = en ucuz" />
        </div>
        {p.mscId && p.sites.length > 0 && (
          <section className="rounded-xl border p-3 text-sm">
            <h4 className="mb-2 text-sm font-semibold">Site site durum <span className="font-normal text-muted-foreground">(KDV dahil · her site yalnız kendisine bağlı rakiplerle kıyaslanır)</span></h4>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="text-left text-[11px] text-muted-foreground"><tr>
                  <th className="py-1 pr-2 font-medium">Sitemiz</th><th className="px-2 py-1 text-right font-medium">Fiyatımız</th><th className="px-2 py-1 font-medium">En ucuz rakip</th>
                  <th className="px-2 py-1 text-right font-medium">Fark</th><th className="px-2 py-1 font-medium">Sıra</th><th className="py-1 pl-2 font-medium">Durum</th>
                </tr></thead>
                <tbody className="divide-y">
                  {p.sites.map((x) => {
                    const b = p.offers.find((o) => o.linkId === x.bestLinkId);
                    const st = STATUS[x.status];
                    return (
                      <tr key={x.channelId || x.name} className={cn(x.channelId && x.channelId === p.channelId && "bg-muted/40")}>
                        <td className="py-1.5 pr-2"><div className="font-medium">{x.name}</div>{x.repriced && <div className="text-[11px] text-[var(--brand)]">Otomatik fiyat · normalde {tl(x.base)}</div>}</td>
                        <td className="px-2 py-1.5 text-right font-semibold tabular-nums">{tl(x.price)}</td>
                        <td className="px-2 py-1.5"><div className="tabular-nums">{tl(x.bestPrice)}</div><div className="max-w-40 truncate text-[11px] text-muted-foreground">{b?.targetName ?? (x.competitors ? "okunamadı" : "bu siteye bağlı rakip yok")}</div></td>
                        <td className={cn("px-2 py-1.5 text-right tabular-nums", x.diff != null && x.diff > 0.005 ? "text-[var(--sev-critical)]" : x.diff != null && x.diff < -0.005 ? "text-[var(--sev-success)]" : "")}>{x.diff == null ? "—" : <>{pct(x.diffPct)}<div className="text-[11px] text-muted-foreground">{x.diff > 0 ? "+" : x.diff < 0 ? "−" : ""}{tl(Math.abs(x.diff))}</div></>}</td>
                        <td className="px-2 py-1.5 tabular-nums">{x.rank != null ? `${x.rank} / ${x.competitors + 1}` : "—"}</td>
                        <td className="py-1.5 pl-2"><Pill tone={st.tone}>{st.label}</Pill></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
        <section className="rounded-xl border p-3">
          <h4 className="mb-2 text-sm font-semibold">Fiyat geçmişi</h4>
          {series === null ? <div className="vt-skel h-48 rounded-lg" /> : <HistoryChart series={series} offers={p.offers} our={p.ourPrice} />}
        </section>
        <section className="rounded-xl border p-3 text-sm">
          <h4 className="mb-1 text-sm font-semibold">Otomatik fiyatlama</h4>
          {!p.mscId ? <p className="text-muted-foreground">Bize ait olmayan ürün — yalnız izlenir, fiyatlanmaz.</p>
            : rule ? <p><Bot className="mr-1 inline size-4 text-[var(--brand)]" /><b>{rule.name}</b>: {effectText(rule.effectType, rule.effectValue)} · en düşük kâr marjı %{Number(rule.minMarginPct).toLocaleString("tr-TR")}.{p.repriced && p.repriceUpdatedAt ? ` Son uygulama ${ago(p.repriceUpdatedAt)}.` : " Şu an fiyat değişikliği gerekmiyor."}</p>
            : <p className="text-muted-foreground">Bu ürüne uyan aktif kural yok; fiyatınız elle/genel fiyat kurallarıyla belirlenir.</p>}
          {closeRule && closeRule.effectType === "close_on_removal" && <p className="mt-1 text-xs text-muted-foreground"><PackageX className="mr-1 inline size-3.5" /> “{closeRule.name}”: rakip ürünü kaldırırsa bu ürün satışa kapatılır.</p>}
        </section>
        <section>
          <h4 className="mb-2 text-sm font-semibold">Rakipler ({p.offers.length})</h4>
          <ul className="divide-y rounded-xl border">
            {[...p.offers].sort((a, b) => (a.scaledPrice ?? 1e12) - (b.scaledPrice ?? 1e12)).map((o, i) => (
              <li key={o.linkId} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: LINE_COLORS[p.offers.indexOf(o) % LINE_COLORS.length] }} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{o.targetName}{i === 0 && o.price != null && <Pill tone="success" className="ml-1.5">En ucuz</Pill>}</div>
                  <div className="truncate text-[11px] text-muted-foreground">{o.stock ?? "Stok bilgisi yok"} · son kontrol {ago(o.lastScrapedAt)}{p.mscId ? ` · kıyas: ${o.siteLabel}` : ""}</div>
                  {o.lastError && <div className="text-[11px] text-[var(--sev-warning-fg)]">{o.lastError}</div>}
                </div>
                <div className="text-right font-semibold tabular-nums">{tl(o.scaledPrice ?? o.price)}<PackNote o={o} ourPack={p.ourPack} /></div>
                <div className="flex gap-0.5">
                  <a href={o.url} target="_blank" rel="noopener noreferrer" title="Rakip sayfası" className="p-1 text-muted-foreground hover:text-foreground"><ExternalLink className="size-4" /></a>
                  <button type="button" title="Düzenle" onClick={() => onEdit(linkCtx(p, o))} className="p-1 text-muted-foreground hover:text-foreground"><Pencil className="size-4" /></button>
                  <button type="button" title="Takibi kaldır" onClick={() => onRemove(linkCtx(p, o))} className="p-1 text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Offcanvas>
  );
}

function Mini({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-lg border p-2.5">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className={cn("text-lg font-bold tabular-nums", tone === "bad" && "text-[var(--sev-critical)]", tone === "good" && "text-[var(--sev-success)]")}>{value}</div>
      <div className="truncate text-[11px] text-muted-foreground">{sub}</div>
    </div>
  );
}

/** Rakip fiyat çizgileri (zaman ekseni ortak) + bizim güncel fiyat kesikli yatay çizgi. Bağımlılıksız SVG. */
function HistoryChart({ series, offers, our }: { series: { linkId: string; points: { t: string; p: number }[] }[]; offers: CompOffer[]; our: number | null }) {
  const [hover, setHover] = React.useState<number | null>(null);
  const all = series.flatMap((s) => s.points);
  if (!all.length) return <p className="py-10 text-center text-sm text-muted-foreground">Henüz fiyat ölçümü yok. Rakip sitede çekim yapılınca grafik dolar.</p>;
  const W = 720, H = 200, P = { l: 56, r: 12, t: 10, b: 24 };
  const ts = all.map((x) => Date.parse(x.t)); const t0 = Math.min(...ts), t1 = Math.max(...ts) || t0 + 1;
  const vals = all.map((x) => x.p).concat(our != null ? [our] : []);
  let lo = Math.min(...vals), hi = Math.max(...vals); const pad = (hi - lo || hi * 0.1 || 1) * 0.12; lo -= pad; hi += pad;
  const X = (t: number) => P.l + ((t - t0) / Math.max(1, t1 - t0)) * (W - P.l - P.r);
  const Y = (v: number) => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);
  const ticks = [0, 0.5, 1].map((k) => lo + (hi - lo) * k);
  const hoverT = hover != null ? t0 + (hover / (W - P.l - P.r)) * (t1 - t0) : null;
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Rakip fiyat geçmişi"
        onMouseMove={(e) => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); const x = ((e.clientX - r.left) / r.width) * W - P.l; setHover(x >= 0 && x <= W - P.l - P.r ? x : null); }}
        onMouseLeave={() => setHover(null)}>
        {ticks.map((v, i) => <g key={i}><line x1={P.l} x2={W - P.r} y1={Y(v)} y2={Y(v)} stroke="var(--border)" strokeDasharray="3 3" /><text x={P.l - 6} y={Y(v) + 3} textAnchor="end" fontSize="10" fill="var(--muted-foreground)">{tl(v, 0)}</text></g>)}
        <text x={P.l} y={H - 6} fontSize="10" fill="var(--muted-foreground)">{new Date(t0).toLocaleDateString("tr-TR", { day: "numeric", month: "short" })}</text>
        <text x={W - P.r} y={H - 6} textAnchor="end" fontSize="10" fill="var(--muted-foreground)">{new Date(t1).toLocaleDateString("tr-TR", { day: "numeric", month: "short" })}</text>
        {our != null && <g><line x1={P.l} x2={W - P.r} y1={Y(our)} y2={Y(our)} stroke="var(--brand)" strokeWidth={1.5} strokeDasharray="6 4" /><text x={W - P.r} y={Y(our) - 4} textAnchor="end" fontSize="10" fontWeight="600" fill="var(--brand)">Bizim {tl(our, 0)}</text></g>}
        {series.map((s) => {
          const idx = offers.findIndex((o) => o.linkId === s.linkId);
          const color = LINE_COLORS[Math.max(0, idx) % LINE_COLORS.length];
          const d = s.points.map((pt, i) => `${i ? "L" : "M"}${X(Date.parse(pt.t)).toFixed(1)},${Y(pt.p).toFixed(1)}`).join(" ");
          return <g key={s.linkId}><path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />{s.points.length === 1 && <circle cx={X(Date.parse(s.points[0].t))} cy={Y(s.points[0].p)} r={3} fill={color} />}</g>;
        })}
        {hover != null && <line x1={P.l + hover} x2={P.l + hover} y1={P.t} y2={H - P.b} stroke="var(--muted-foreground)" strokeOpacity={0.4} />}
      </svg>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
        {offers.map((o, i) => {
          const pts = series.find((s) => s.linkId === o.linkId)?.points ?? [];
          const at = hoverT != null ? [...pts].reverse().find((pt) => Date.parse(pt.t) <= hoverT) : pts[pts.length - 1];
          return <span key={o.linkId} className="inline-flex items-center gap-1"><span className="h-0.5 w-3 rounded" style={{ background: LINE_COLORS[i % LINE_COLORS.length] }} />{o.targetName} <b className="tabular-nums">{at ? tl(at.p) : "—"}</b></span>;
        })}
        {hoverT != null && <span className="ml-auto text-muted-foreground">{new Date(hoverT).toLocaleString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>}
      </div>
    </div>
  );
}

// ── Formlar ─────────────────────────────────────────────────────────────────────────────────────────────
function EditLinkForm({ row, stores, onDone }: { row: LinkCtx; stores: Store[]; onDone: () => void }) {
  const isExternal = !row.mscId;
  const [url, setUrl] = React.useState(row.url);
  const [sites, setSites] = React.useState<SiteSel>(row.channelIds.length ? row.channelIds : "all");
  const [title, setTitle] = React.useState(isExternal ? row.productName : "");
  const [saving, setSaving] = React.useState(false);
  const save = async () => {
    if (!url.trim()) { toast.error("Adres gerekli."); return; }
    if (isExternal && !title.trim()) { toast.error("Takip adı gerekli."); return; }
    if (!isExternal && sites !== "all" && !sites.length) { toast.error("En az bir site seçin."); return; }
    setSaving(true);
    const r = await editTrackingLink(row.linkId, url, isExternal ? title : undefined, isExternal ? undefined : sites === "all" ? [] : sites, row.mscId);
    setSaving(false);
    if (r.ok) { toast.success("Güncellendi"); onDone(); } else toast.error(r.error ?? "Güncellenemedi");
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground"><strong className="text-foreground">{row.productName}</strong> · {row.targetName}</p>
      {isExternal && <div className="space-y-1.5"><Label>Takip adı</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} /></div>}
      <div className="space-y-1.5"><Label>Rakip ürün sayfası</Label><Input value={url} onChange={(e) => setUrl(e.target.value)} /></div>
      {!isExternal && <SitePicker stores={stores} value={sites} onChange={setSites} />}
      <div className="flex justify-end gap-2 border-t pt-3"><Button variant="outline" size="sm" onClick={onDone}>Vazgeç</Button><Button size="sm" onClick={save} disabled={saving}>{saving && <Loader2 className="size-4 animate-spin" />} Kaydet</Button></div>
    </div>
  );
}

/** Ürün ara (görsel, SKU, barkod, stok, fiyatla) + rakip ürün sayfası + rakip site. Kataloğda olmayan ürün de adla izlenebilir
 *  (otomatik fiyatlama yalnız kataloğdaki ürünlerde mümkün — fiyatı bizde olmayan ürün fiyatlanamaz). `preset` → ürün seçili gelir. */
type Picked = { id: string | null; name: string; sku?: string | null; barcode?: string | null; image?: string | null; stock?: number; salePrice?: number; publishedCount?: number; brand?: string | null };
type AddPreset = { mscId: string; name: string; channelId?: string | null };
function AddLinkForm({ onDone, preset, stores }: { onDone: () => void; preset?: AddPreset; stores: Store[] }) {
  const [sites, setSites] = React.useState<SiteSel>(preset?.channelId ? [preset.channelId] : stores.length === 1 ? "all" : []);
  const [q, setQ] = React.useState("");
  const [hits, setHits] = React.useState<ProductSearchHit[] | null>(null);
  const [searching, setSearching] = React.useState(false);
  const [picked, setPicked] = React.useState<Picked | null>(preset ? { id: preset.mscId, name: preset.name } : null);
  const [targets, setTargets] = React.useState<{ id: string; name: string; baseUrl: string | null }[]>([]);
  const [targetId, setTargetId] = React.useState("");
  const [url, setUrl] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => { getTargets().then((ts) => setTargets(ts.map((t) => ({ id: t.id, name: t.name, baseUrl: t.baseUrl })))); }, []);
  React.useEffect(() => {
    if (picked || q.trim().length < 2) { setHits(null); return; }
    setSearching(true);
    const id = setTimeout(() => { searchProducts(q).then((h) => { setHits(h); setSearching(false); }); }, 250);
    return () => clearTimeout(id);
  }, [q, picked]);
  // Adres yapıştırılınca alan adından rakip siteyi otomatik seç.
  React.useEffect(() => {
    if (targetId || !url) return;
    try { const h = new URL(url).hostname.replace(/^www\./, ""); const t = targets.find((x) => x.baseUrl && new URL(x.baseUrl).hostname.replace(/^www\./, "") === h); if (t) setTargetId(t.id); } catch { /* yoksay */ }
  }, [url, targets, targetId]);

  const save = async () => {
    if (!picked) { toast.error("Takip edilecek ürünü seçin."); return; }
    if (!url.trim()) { toast.error("Rakip ürün sayfasının adresini girin."); return; }
    if (!targetId) { toast.error("Rakip site seçin."); return; }
    if (picked.id && sites !== "all" && !sites.length) { toast.error("Bu rakibin hangi sitenizle karşılaştırılacağını seçin."); return; }
    setSaving(true);
    const r = await addTrackingLink(picked.id, picked.id ? null : picked.name.trim(), targetId, url, picked.id ? (sites === "all" ? [] : sites) : undefined);
    setSaving(false);
    if (r.ok) { toast.success("Rakip linki eklendi — bir sonraki çekimde fiyatı okunur."); onDone(); } else toast.error(r.error ?? "Eklenemedi");
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label>Takip edilecek ürün</Label>
        {picked ? (
          <div className="flex items-center gap-3 rounded-lg border bg-muted/20 p-2.5">
            <Thumb src={picked.image} />
            <div className="min-w-0 flex-1">
              <div className="line-clamp-1 text-sm font-semibold">{picked.name}</div>
              {picked.id ? <ProductMeta p={picked} /> : <div className="text-[11px] text-[var(--sev-warning-fg)]">Kataloğunuzda yok — yalnız rakip fiyatı izlenir, otomatik fiyatlama yapılamaz.</div>}
            </div>
            {!preset && <button type="button" onClick={() => { setPicked(null); }} className="shrink-0 text-xs text-[var(--link)] hover:underline">değiştir</button>}
          </div>
        ) : (
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ürün adı, SKU, barkod, model ya da marka…" className="pl-8" autoFocus />
              {searching && <Loader2 className="absolute top-1/2 right-2.5 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
            </div>
            {hits && (
              <div className="max-h-72 overflow-y-auto rounded-lg border">
                {hits.map((h) => (
                  <button type="button" key={h.id} onClick={() => { setPicked(h); setHits(null); }} className="flex w-full items-center gap-3 border-b px-2.5 py-2 text-left last:border-0 hover:bg-muted/50">
                    <Thumb src={h.image} />
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-1 text-sm font-medium">{h.name}</div>
                      <ProductMeta p={h} />
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-sm font-semibold tabular-nums">{tl(h.salePrice)}</div>
                      <div className={cn("text-[11px] tabular-nums", h.stock <= 0 ? "text-[var(--sev-critical)]" : "text-muted-foreground")}>Stok {h.stock.toLocaleString("tr-TR")}</div>
                    </div>
                  </button>
                ))}
                {!hits.length && <p className="px-3 py-3 text-xs text-muted-foreground">Kataloğunuzda eşleşen ürün yok.</p>}
                <button type="button" onClick={() => { setPicked({ id: null, name: q.trim() }); setHits(null); }}
                  className="flex w-full items-center gap-2 border-t bg-muted/30 px-2.5 py-2 text-left text-xs hover:bg-muted/60">
                  <Plus className="size-3.5" /> “<b>{q.trim()}</b>” adıyla katalog dışı ürün olarak izle
                </button>
              </div>
            )}
          </>
        )}
      </div>
      <div className="space-y-1.5"><Label>Rakip ürün sayfası</Label><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://rakip.com/urun/... ya da Akakçe ürün sayfası" /></div>
      <div className="space-y-1.5">
        <Label>Rakip site</Label>
        <select className={selCls} value={targetId} onChange={(e) => setTargetId(e.target.value)}>
          <option value="">— Seçin —</option>
          {targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <p className="text-[11px] text-muted-foreground">{targets.length ? "Adresi yapıştırınca site otomatik seçilir." : "Önce “Rakip Siteler” sekmesinden bir site tanımlayın."}</p>
      </div>
      {picked?.id && <SitePicker stores={stores} value={sites} onChange={setSites} />}
      {picked?.id && <p className="flex items-start gap-1.5 rounded-lg bg-muted/40 p-2.5 text-[11px] text-muted-foreground"><Bot className="mt-px size-3.5 shrink-0" /> Eklendikten sonra “Kural ekle” ile bu ürünün fiyatını rakibe göre otomatik ayarlayabilirsiniz (kâr tabanı korunur).</p>}
      <div className="flex justify-end gap-2 border-t pt-3"><Button variant="outline" size="sm" onClick={onDone}>Vazgeç</Button><Button size="sm" onClick={save} disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Ekle</Button></div>
    </div>
  );
}

type Store = { id: string; name: string };
/** "all" = tüm siteler (sonradan eklenen site de dahil); dizi = yalnız seçilenler. */
type SiteSel = "all" | string[];
/** Bu rakip hangi sitemizin fiyatıyla karşılaştırılsın? (Otomatik fiyat da yalnız seçilen sitelerde bu rakibe bakar.) */
export function SitePicker({ stores, value, onChange }: { stores: Store[]; value: SiteSel; onChange: (v: SiteSel) => void }) {
  const all = value === "all";
  const toggle = (id: string) => {
    const cur = all ? stores.map((x) => x.id) : value;
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    onChange(next.length === stores.length && stores.length > 0 ? "all" : next);
  };
  return (
    <div className="space-y-1.5">
      <Label>Hangi sitenizle karşılaştırılsın?</Label>
      <div className="flex flex-wrap gap-1.5">
        <label className={cn("flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-sm", all && "border-[var(--cta)] bg-[color-mix(in_srgb,var(--cta)_6%,transparent)]")}>
          <input type="checkbox" checked={all} onChange={() => onChange(all ? [] : "all")} /> Tüm siteler
        </label>
        {stores.map((x) => {
          const on = all || value.includes(x.id);
          return (
            <label key={x.id} className={cn("flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-sm", on && !all && "border-[var(--cta)] bg-[color-mix(in_srgb,var(--cta)_6%,transparent)]")}>
              <input type="checkbox" checked={on} onChange={() => toggle(x.id)} /> {x.name}
            </label>
          );
        })}
      </div>
      <p className="text-[11px] text-muted-foreground">Rakibin fiyatı yalnız seçtiğiniz sitelerdeki fiyatınızla kıyaslanır; otomatik fiyat da yalnız o sitelerde bu rakibe göre ayarlanır.</p>
    </div>
  );
}

function Thumb({ src }: { src?: string | null }) {
  return src
    // eslint-disable-next-line @next/next/no-img-element -- ürün görseli harici URL
    ? <img src={src} alt="" className="size-11 shrink-0 rounded-md border bg-white object-contain" loading="lazy" />
    : <span className="grid size-11 shrink-0 place-items-center rounded-md border bg-muted"><Boxes className="size-4 text-muted-foreground" /></span>;
}
function ProductMeta({ p }: { p: Picked | ProductSearchHit }) {
  const parts = [p.brand, p.sku ? `SKU ${p.sku}` : null, p.barcode ? `Barkod ${p.barcode}` : null].filter(Boolean);
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
      {parts.length > 0 && <span className="truncate font-mono">{parts.join(" · ")}</span>}
      {p.stock != null && <span className={cn("tabular-nums", (p.stock ?? 0) <= 0 && "text-[var(--sev-critical)]")}>Stok {(p.stock ?? 0).toLocaleString("tr-TR")}</span>}
      {p.salePrice != null && <span className="tabular-nums">{tl(p.salePrice)}</span>}
      {p.publishedCount != null && (p.publishedCount > 0 ? <span className="text-[var(--sev-success)]">{p.publishedCount} sitede yayında</span> : <span>Yayında değil</span>)}
    </div>
  );
}

type QuickRuleCtx = { mscId: string; productName: string; targetName: string; compIncVat: number | null; channelId: string | null; siteName: string | null };
const quickCtx = (p: CompProduct): QuickRuleCtx => ({
  mscId: p.mscId!, productName: p.name, targetName: p.best?.targetName ?? p.offers[0]?.targetName ?? "", channelId: p.channelId, siteName: p.siteName,
  compIncVat: p.best?.scaledPrice ?? p.best?.price ?? null,
});
const numIn = (v: string) => parseFloat(String(v).replace(",", "."));

function QuickRule({ ctx, onDone }: { ctx: QuickRuleCtx; onDone: (ok: boolean) => void }) {
  const [kind, setKind] = React.useState<"below" | "above" | "close">("below");
  const [percent, setPercent] = React.useState("1");
  const [minMargin, setMinMargin] = React.useState("10");
  const [saving, setSaving] = React.useState(false);
  const [info, setInfo] = React.useState<QuickRuleInfo | null>(null);
  React.useEffect(() => {
    getQuickRuleInfo(ctx.mscId).then(setInfo).catch(() => setInfo({ ok: false, error: "Ürün bilgisi alınamadı.", netCost: 0, vatRate: 0, extraShipping: 0, baseExVat: 0, supplierMargin: 0, marginValue: 0, marginType: "percent", rules: [], sites: [], repriceRules: [] }));
  }, [ctx.mscId]);
  const m = numIn(minMargin);
  const marginOk = Number.isFinite(m) && m >= 0 && m <= 1000;
  const save = async () => {
    if (kind !== "close" && !marginOk) { toast.error("En düşük kâr marjını 0 ile 1000 arasında girin."); return; }
    setSaving(true);
    try {
      const r = await createProductRule(ctx.mscId, ctx.productName, kind, numIn(percent) || 0, kind === "close" ? 10 : m);
      if (r.ok) { toast.success("Kural oluşturuldu — bir sonraki çekimde uygulanır."); onDone(true); } else toast.error(r.error ?? "Oluşturulamadı");
    } catch { toast.error("Oluşturulamadı"); }
    finally { setSaving(false); }
  };
  const Opt = ({ v, icon: Icon, title, desc }: { v: typeof kind; icon: React.ElementType; title: string; desc: string }) => (
    <label className={cn("flex cursor-pointer items-start gap-2 rounded-lg border p-2.5", kind === v && "border-[var(--cta)] bg-[color-mix(in_srgb,var(--cta)_6%,transparent)]")}>
      <input type="radio" name="qr" checked={kind === v} onChange={() => setKind(v)} className="mt-0.5" />
      <span className="min-w-0"><span className="flex items-center gap-1.5 text-sm font-medium"><Icon className="size-4" /> {title}</span><span className="text-xs text-muted-foreground">{desc}</span></span>
    </label>
  );
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground"><strong className="text-foreground">{ctx.productName}</strong>{ctx.siteName && ` · ${ctx.siteName}`}{ctx.targetName && ` · en ucuz rakip ${ctx.targetName}`}</p>
      <p className="text-[11px] text-muted-foreground">Kural ürünün tüm sitelerinde geçerlidir; her sitede fiyat o siteye bağlı rakiplere göre ayrı hesaplanır.</p>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3">
          <Opt v="below" icon={ArrowDown} title="Rakibin altına in" desc={`En ucuz rakibin belirtilen % altına iner; en düşük %${marginOk ? m.toLocaleString("tr-TR") : "…"} kâr marjının altına inmez.`} />
          <Opt v="above" icon={ArrowUp} title="Rakibin üstünde dur" desc="En ucuz rakibin belirtilen % üstünde fiyatlar." />
          <Opt v="close" icon={PackageX} title="Rakip kaldırırsa satışa kapat" desc="Rakip sayfası kaldırılırsa (404) ürününüzün stoğu sıfırlanır." />
          {kind !== "close" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label className="text-xs">Rakipten fark (%)</Label><Input inputMode="decimal" value={percent} onChange={(e) => setPercent(e.target.value)} className="h-8" /></div>
              <div className="space-y-1"><Label className="text-xs">En düşük kâr marjı (%)</Label><Input inputMode="decimal" value={minMargin} onChange={(e) => setMinMargin(e.target.value)} className={cn("h-8", !marginOk && "border-destructive")} /></div>
              <p className="col-span-2 text-[11px] text-muted-foreground">Fiyat hiçbir zaman net maliyetin bu yüzde kadar üstünün altına inmez.</p>
            </div>
          )}
        </div>
        <QuickRuleSide info={info} ctx={ctx} kind={kind} percent={numIn(percent) || 0} minMargin={marginOk ? m : null} />
      </div>
      <div className="flex justify-end gap-2 border-t pt-3"><Button variant="outline" size="sm" onClick={() => onDone(false)}>Vazgeç</Button><Button size="sm" onClick={save} disabled={saving}>{saving && <Loader2 className="size-4 animate-spin" />} Oluştur</Button></div>
    </div>
  );
}

const marginText = (type: string, v: number) => type === "fixed" ? `+${tl(v)}` : type === "multiplier" ? `×${v.toLocaleString("tr-TR")}` : `%${v.toLocaleString("tr-TR")}`;

/** Sağ panel: ürünün mevcut fiyatlandırması + uyan kurallar + bu kuralla en düşük kâr / beklenen yeni fiyat.
 *  Hesap motorun (lib/scraper/reprice decideReprice) aynısıdır: kıyas müşterinin gördüğü fiyatla (en pahalı site + ek kargo),
 *  taban = maliyet × (1 + marj) + ek kargo, "altına in" fiyatı asla yükseltmez. Kargo kâra karışmaz. */
function QuickRuleSide({ info, ctx, kind, percent, minMargin }: { info: QuickRuleInfo | null; ctx: QuickRuleCtx; kind: "below" | "above" | "close"; percent: number; minMargin: number | null }) {
  if (!info) return <div className="flex items-center gap-2 rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Ürün bilgileri alınıyor…</div>;
  if (!info.ok) return <div className="rounded-lg border p-3 text-sm text-destructive">{info.error}</div>;
  const vat = 1 + info.vatRate / 100;
  const inc = (exVat: number) => exVat * vat;
  const ship = info.extraShipping;
  // 0203: kıyas satırın sitesiyle (otomatik fiyat site başına çalışır); site yoksa en yüksek site fiyatı.
  const own = ctx.channelId ? info.sites.find((x) => x.channelId === ctx.channelId) : undefined;
  const current = own ? own.exVat + ship : info.sites.length ? Math.max(...info.sites.map((x) => x.exVat)) + ship : info.baseExVat + ship;
  const comp = ctx.compIncVat != null && ctx.compIncVat > 0 ? ctx.compIncVat / vat : null;
  // Kuruş düzeyinde karşılaştır (44×1,15 = 50,5999… mevcut 50,60'tan "küçük" sayılıp sahte "yeni fiyat" çıkıyordu).
  const c2 = (v: number) => Math.round(v * 100) / 100;
  let calc: { floor: number; minProfit: number; target: number | null; floored: boolean; next: number | null; note: string } | null = null;
  if (kind !== "close" && minMargin != null) {
    const floor = info.netCost * (1 + minMargin / 100) + ship;
    let next: number | null = null; let note = ""; let target: number | null = null; let floored = false;
    if (comp == null) note = "Rakip fiyatı yok — kural rakip fiyatı okununca uygulanır.";
    else {
      target = kind === "above" ? comp * (1 + percent / 100) : comp * (1 - percent / 100);
      floored = c2(floor) > c2(target);
      const n = Math.max(target, floor);
      if (kind === "below" && c2(target) >= c2(current)) note = "Zaten rakibe göre hedefin altındasınız — fiyat değişmez.";
      else if (kind === "below" && c2(n) >= c2(current)) note = "En düşük kâr marjı daha aşağı inmeye izin vermiyor — fiyat değişmez.";
      else if (c2(n) === c2(current)) note = "Fiyatınız zaten bu — değişmez.";
      else { next = n; note = floored ? "Rakibe göre hedefe inilemedi: en düşük kâr marjında durdu. Marjı düşürürseniz fiyat da düşer." : ""; }
    }
    calc = { floor, minProfit: floor - ship - info.netCost, target, floored, next, note };
  }
  const Row = ({ k, v, strong }: { k: string; v: React.ReactNode; strong?: boolean }) => (
    <div className="flex items-baseline justify-between gap-3 text-sm"><span className="text-muted-foreground">{k}</span><span className={cn("tabular-nums text-right", strong && "font-semibold")}>{v}</span></div>
  );
  return (
    <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
      <div className="space-y-1">
        <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Mevcut fiyatlandırma</div>
        <Row k="Net maliyet (KDV hariç)" v={tl(info.netCost)} />
        {info.supplierMargin > 0 && <Row k="Tedarikçi marjı" v={`%${info.supplierMargin.toLocaleString("tr-TR")}`} />}
        <Row k="Ekstra kâr" v={info.marginValue ? marginText(info.marginType, info.marginValue) : "yok"} />
        <Row k="Baz satış (KDV dahil)" v={tl(inc(info.baseExVat))} />
        {ship > 0 && <Row k="Ek kargo (KDV hariç)" v={tl(ship)} />}
      </div>
      <div className="space-y-1 border-t pt-2">
        <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Uyan fiyat kuralları</div>
        {info.rules.length ? info.rules.map((r) => (
          <div key={r.id} className="text-sm"><span className="font-medium">{r.name}</span> <span className="tabular-nums">{r.effectType === "percent" ? `${r.effectValue >= 0 ? "+" : ""}%${r.effectValue.toLocaleString("tr-TR")}` : `${r.effectValue >= 0 ? "+" : ""}${tl(r.effectValue)}`}</span><div className="text-[11px] text-muted-foreground">{r.sites}</div></div>
        )) : <p className="text-sm text-muted-foreground">Bu ürüne uyan fiyat kuralı yok.</p>}
        {info.sites.length > 0 && (
          <div className="pt-1">{info.sites.map((x, i) => <Row key={i} k={x.channelId && x.channelId === ctx.channelId ? `${x.name} (bu satır)` : x.name} v={tl(inc(x.exVat + ship))} strong={!!x.channelId && x.channelId === ctx.channelId} />)}</div>
        )}
        {info.repriceRules.length > 0 && (
          <p className="rounded-md bg-amber-50 p-2 text-[11px] text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
            Bu ürüne zaten uyan otomatik fiyat kuralı var: {info.repriceRules.map((r) => `${r.name} (${effectText(r.effectType, r.effectValue)}, en az %${Number(r.minMarginPct).toLocaleString("tr-TR")} kâr)`).join("; ")}.
          </p>
        )}
      </div>
      {kind !== "close" && (
        <div className="space-y-2 border-t pt-2">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Bu kuralla</div>
          {!calc ? <p className="text-sm text-destructive">Geçerli bir kâr marjı girin.</p> : (() => {
            const pctOf = (exVatNoShip: number) => (info.netCost > 0 ? ((exVatNoShip - info.netCost) / info.netCost) * 100 : 0);
            const nowPct = pctOf(current - ship);
            const newExVat = calc.next ?? current;
            const newPct = pctOf(newExVat - ship);
            const newProfit = newExVat - ship - info.netCost;
            // Renk: kırmızı = zarar / %5 altı, sarı = kâr tabanına takıldı, yeşil = sağlıklı.
            const tone = newProfit <= 0 || newPct < 5 ? "red" : calc.next != null && calc.floored ? "amber" : "green";
            const toneCls = { red: "border-red-300 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300", amber: "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300", green: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300" }[tone];
            const p1 = (v: number) => `%${v.toLocaleString("tr-TR", { maximumFractionDigits: 1 })}`;
            return (
              <>
                <div className={cn("rounded-lg border p-3", toneCls)}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-sm">{calc.next != null ? "Yeni fiyat" : "Fiyat değişmez"}</span>
                    <span className="text-xl font-bold tabular-nums">{tl(inc(newExVat))}</span>
                  </div>
                  {calc.target != null && (
                    <div className="mt-1 flex items-baseline justify-between gap-3 text-sm">
                      <span>Rakibe göre hedef ({kind === "above" ? "+" : "−"}%{percent.toLocaleString("tr-TR")})</span>
                      <span className={cn("tabular-nums", calc.floored && "line-through opacity-60")}>{tl(inc(calc.target))}</span>
                    </div>
                  )}
                  <div className="mt-1 flex items-baseline justify-between gap-3">
                    <span className="text-sm">Kârınız</span>
                    <span className="font-semibold tabular-nums">
                      {calc.next != null && Math.abs(newPct - nowPct) > 0.05 && <span className="font-normal opacity-70">{p1(nowPct)} → </span>}
                      {p1(newPct)} · {tl(newProfit)}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  {calc.note || (calc.next != null ? "Rakibin hedefine göre fiyat bu olur." : "")}
                  {" "}Fiyat en fazla <b className="text-foreground">{tl(inc(calc.floor))}</b>&apos;ye iner; o zaman kârınız {p1(minMargin ?? 0)} ({tl(calc.minProfit)}).
                  {comp != null && <> En ucuz rakip {tl(inc(comp))}.</>}
                </p>
              </>
            );
          })()}
        </div>
      )}
    </div>
  );
}

/** Bizim adet fiyatımız (paketliysek) ve adet artış miktarı. */
function OurUnit({ p }: { p: CompProduct }) {
  if (p.ourPack <= 1 && p.minQty <= 1) return null;
  return (
    <div className="text-[11px] font-normal text-muted-foreground">
      {p.ourPack > 1 && p.ourUnitPrice != null && <>{p.ourPack}'li · adet {tl(p.ourUnitPrice)}</>}
      {p.minQty > 1 && <>{p.ourPack > 1 ? " · " : ""}min {p.minQty} adet</>}
    </div>
  );
}
/** Rakip fiyatı bizim paket ölçeğine çevrildiyse: sayfadaki fiyat + paket + adet fiyatı. */
function PackNote({ o, ourPack }: { o: CompOffer; ourPack: number }) {
  if (!o.normalized || o.price == null) return null;
  return (
    <div className="text-[11px] font-normal text-muted-foreground" title={`Birim fiyat kıyası: rakip ${o.pack > 1 ? `${o.pack}'li` : "tekli"} satıyor; fiyatı senin ${ourPack > 1 ? `${ourPack}'li` : "tekli"} paketine çevrildi.`}>
      {o.pack > 1 ? `${o.pack}'li` : "tekli"} {tl(o.price)} · adet {tl(o.unitPrice)}
    </div>
  );
}
