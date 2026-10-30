"use client";
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowLeft, Loader2, Plus, Trash2, Send, RefreshCw, ExternalLink, MoreHorizontal, Pencil, PackageX, ImageOff } from "lucide-react";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { confirmDialog } from "@/lib/confirm";
import { MscFieldEditModal } from "../../../../msc/MscFieldEditModal";
import { unpublishFromChannel, syncPublishedPrices } from "../../../../msc/[id]/publishActions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import {
  getOrder, getOrderNotes, setOrderStatus, setOrderShipped, addOrderProduct, setOrderLineQty, addOrderFee, removeOrderFee,
  addOrderNote, fetchSiteProducts, fetchPoolCosts, fetchMscCostBasis, fetchMscIdsForOrder, fetchOrderFrozenCosts, fetchOrderProductSiteState, fetchMscMarginInfo, fetchMscByOrderNames, listOrderCarriersAction, type WooOrderDetail, type WooOrderNote, type WooProduct, type WooAddress, type WooInvoiceInfo,
} from "../../actions";
import { AddressEditModal } from "./AddressEditModal";
import { ContractsCard } from "./ContractsCard";
import { trStateName } from "@/lib/tr-geo";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";
const SHIPPED = "vst-shipped"; // eklentinin kayıtlı statü slug'ı (wc-vst-shipped). "kargoya-verildi" WC'de YOK → completed'e düşerdi.
const STATUS: { v: string; l: string }[] = [
  { v: "pending", l: "Bekliyor" }, { v: "processing", l: "Hazırlanıyor" }, { v: "on-hold", l: "Beklemede" },
  { v: SHIPPED, l: "Kargoya Verildi" },
  { v: "completed", l: "Tamamlandı" }, { v: "cancelled", l: "İptal" }, { v: "refunded", l: "İade" }, { v: "failed", l: "Başarısız" },
];
const money = (v: string, cur: string) => `${v || "0"} ${cur}`;

export function OrderDetail({ channelId, channelName, storeUrl, orderId }: { channelId: string; channelName: string; storeUrl: string; orderId: number }) {
  const [order, setOrder] = React.useState<WooOrderDetail | null>(null);
  const [notes, setNotes] = React.useState<WooOrderNote[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [err, setErr] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [addProd, setAddProd] = React.useState(false);
  const [addFee, setAddFee] = React.useState(false);
  const [ship, setShip] = React.useState(false);
  const [addrEdit, setAddrEdit] = React.useState<"billing" | "shipping" | null>(null);
  const [carrier, setCarrier] = React.useState("");
  const [tracking, setTracking] = React.useState("");
  const [carriers, setCarriers] = React.useState<{ id: string; name: string; trackingUrlTemplate: string }[]>([]);
  const [costs, setCosts] = React.useState<Record<string, { costTry: number | null }>>({}); // havuz yedeği
  const [mscCost, setMscCost] = React.useState<{ byWoo: Record<number, number>; bySku: Record<string, number> }>({ byWoo: {}, bySku: {} });
  // Sipariş anındaki birim tedarikçi maliyeti (sipariş havuzunda donmuş) — güncel kart maliyetinden önceliklidir.
  type FrozenItem = { name: string; sku: string; unitCost: number | null; mscId: string | null; mscSku: string | null; mscName: string | null; mscImage: string | null };
  const [frozen, setFrozen] = React.useState<{ recordedAt: string; items: FrozenItem[] } | null>(null);
  // Kart bağı olmayan (ör. senkrondan önce siteden silinmiş) kalemler için ürün adıyla birebir eşleşen kart.
  const [byName, setByName] = React.useState<Record<string, { id: string; sku: string | null; image: string | null }>>({});
  // Kalemdeki ürün sitede hâlâ var mı (siteden kaldırılmış / yayında değil etiketi).
  // "⋯" menüsü: ürün bazlı alan düzenleme (toplu alan düzenle ile aynı) + yayından kaldırma.
  const [editTarget, setEditTarget] = React.useState<{ mscId: string; name: string; marginType: string; marginValue: string | null } | null>(null);
  const [siteState, setSiteState] = React.useState<Record<number, "removed" | "unpublished">>({});
  const [mscIds, setMscIds] = React.useState<{ byWoo: Record<number, string>; bySku: Record<string, string> }>({ byWoo: {}, bySku: {} }); // ürün kartı detay linki

  const load = React.useCallback(async (initial = false) => {
    if (initial) setLoading(true);
    setErr(null);
    const [o, n] = await Promise.all([getOrder(channelId, orderId), getOrderNotes(channelId, orderId)]);
    if (o.ok && o.order) setOrder(o.order); else if (initial) setErr(o.error ?? "Sipariş alınamadı");
    if (n.ok) setNotes(n.notes ?? []);
    if (initial) setLoading(false);
  }, [channelId, orderId]);
  React.useEffect(() => { load(true); }, [load]);
  React.useEffect(() => { listOrderCarriersAction().then(setCarriers).catch(() => {}); }, []);

  // Kâr için maliyet — ÖNCELİK: ürün kartının (MSC) net maliyeti (Woo id → sonra SKU); yoksa havuz eşleşmesi (yedek).
  React.useEffect(() => {
    const items = order?.lineItems ?? [];
    const skus = [...new Set(items.map((li) => li.sku).filter(Boolean))];
    const pids = [...new Set(items.map((li) => li.productId).filter(Boolean))];
    if (skus.length) fetchPoolCosts(skus).then(setCosts).catch(() => {}); // yedek
    if (items.length) fetchOrderFrozenCosts(channelId, orderId).then(setFrozen).catch(() => {});
    if (items.length) fetchMscByOrderNames(items.map((li) => li.name)).then(setByName).catch(() => {});
    if (items.length) fetchOrderProductSiteState(channelId, items.map((li) => li.productId)).then(setSiteState).catch(() => {});
    if (pids.length || skus.length) {
      fetchMscCostBasis(channelId, pids, skus).then(setMscCost).catch(() => {});
      fetchMscIdsForOrder(channelId, pids, skus).then(setMscIds).catch(() => {}); // ürün → detay linki
    }
  }, [order, channelId, orderId]);

  const mscIdFor = React.useCallback((productId: number, sku: string | null | undefined): string | undefined =>
    mscIds.byWoo[productId] ?? (sku ? mscIds.bySku[sku] : undefined), [mscIds]);

  const refreshNotes = React.useCallback(async () => {
    const n = await getOrderNotes(channelId, orderId);
    if (n.ok) setNotes(n.notes ?? []);
  }, [channelId, orderId]);

  // Woo PUT yanıtı güncel siparişi döndürür → sayfayı yeniden yüklemeden state'i tazeleriz.
  const act = async (fn: () => Promise<{ ok: boolean; order?: WooOrderDetail; error?: string }>, ok: string) => {
    setBusy(true);
    try {
      const r = await fn();
      if (r.ok) { if (r.order) setOrder(r.order); toast.success(ok); }
      else toast.error(r.error ?? "İşlem başarısız");
    } finally { setBusy(false); }
  };

  const refresh = async () => { setBusy(true); try { await load(); } finally { setBusy(false); } };

  const openEdit = async (mscId: string, name: string) => {
    const info = (await fetchMscMarginInfo([mscId]).catch(() => ({})))[mscId as never] as { marginType: string; marginValue: string | null } | undefined;
    setEditTarget({ mscId, name, marginType: info?.marginType ?? "percent", marginValue: info?.marginValue ?? null });
  };
  const unpublish = async (mscId: string, name: string) => {
    if (!(await confirmDialog({
      title: "Siteden yayından kaldır",
      text: `"${name}" bu siteden (${channelName}) KALICI olarak silinecek ve yayın bağlantısı kaldırılacak. Sipariş kaydı etkilenmez; ürün kartı pivoxml'de kalır. Devam edilsin mi?`,
      confirmText: "Evet, siteden kaldır",
    }))) return;
    setBusy(true);
    try {
      const r = await unpublishFromChannel(mscId, channelId);
      if (r.ok) {
        toast.success("Ürün siteden kaldırıldı");
        const items = order?.lineItems ?? [];
        fetchOrderProductSiteState(channelId, items.map((li) => li.productId)).then(setSiteState).catch(() => {});
      } else toast.error(r.error ?? "Kaldırılamadı");
    } finally { setBusy(false); }
  };

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;
  if (err || !order) return (
    <div className="mx-auto max-w-3xl">
      <Back channelId={channelId} />
      <p className="rounded-md bg-destructive/10 p-4 text-sm text-destructive">{err ?? "Sipariş bulunamadı."}</p>
    </div>
  );

  const o = order;
  // Ürün-bazlı kâr: satır satış (KDV hariç) − net maliyet × adet. Yalnız havuzda eşleşen + TRY siparişler.
  const isTRY = !o.currency || o.currency === "TRY";
  // Donmuş maliyet eşleştirmesi: aynı SKU+ad birden fazla satırda olabilir → sırayla tüket.
  // Havuz kalemi ↔ Woo satırı: SKU ile (sırayla); SKU'suz satır (silinmiş ürün) sıradaki SKU'suz havuz kalemiyle.
  // Havuzdaki Woo kalemlerinde ürün adı tutulmaz → ad ile eşleştirilmez.
  const poolByLine = new Map<number, FrozenItem>();
  if (frozen) {
    const left = [...frozen.items];
    for (const li of o.lineItems) {
      const i = left.findIndex((f) => f.sku === (li.sku ?? ""));
      if (i >= 0) { poolByLine.set(li.id, left[i]); left.splice(i, 1); }
    }
  }
  const frozenByLine = new Map<number, number>();
  for (const [id, f] of poolByLine) if (f.unitCost != null) frozenByLine.set(id, f.unitCost);
  // Ürün kartı / görsel / SKU: canlı Woo bağı → havuzda donmuş kart bağı → birebir ad eşleşmesi.
  const cardFor = (li: (typeof o.lineItems)[number]) => {
    const pool = poolByLine.get(li.id);
    const named = byName[li.name.trim().toLowerCase()];
    return {
      mscId: mscIdFor(li.productId, li.sku) ?? pool?.mscId ?? named?.id ?? undefined,
      image: li.image || pool?.mscImage || named?.image || null,
      sku: li.sku || pool?.mscSku || named?.sku || "",
    };
  };
  const unitCostOf = (li: (typeof o.lineItems)[number]): { unit: number; atOrder: boolean } | null => {
    const f = frozenByLine.get(li.id);
    if (f != null) return { unit: f, atOrder: true };
    // Yedek: GÜNCEL maliyet — MSC (Woo id → SKU); yoksa havuz.
    const c = mscCost.byWoo[li.productId] ?? (li.sku ? mscCost.bySku[li.sku] : undefined) ?? (li.sku ? costs[li.sku]?.costTry ?? undefined : undefined);
    return c == null ? null : { unit: c, atOrder: false };
  };
  const lineProfit = (li: (typeof o.lineItems)[number]): { cost: number; profit: number } | null => {
    if (!isTRY) return null;
    const c = unitCostOf(li);
    if (c == null) return null;
    return { cost: c.unit * li.quantity, profit: (parseFloat(li.total) || 0) - c.unit * li.quantity };
  };
  // Woo satır "total" KDV hariç ve indirim sonrası tutardır → birim = total / adet.
  const unitSale = (li: (typeof o.lineItems)[number]) => li.quantity > 0 ? (parseFloat(li.total) || 0) / li.quantity : 0;
  const adminUrl = storeUrl ? `${storeUrl.replace(/\/+$/, "")}/wp-admin/post.php?post=${o.id}&action=edit` : null;
  const totalSale = o.lineItems.reduce((s, li) => s + (parseFloat(li.total) || 0), 0);
  const totalCost = o.lineItems.reduce((s, li) => s + (lineProfit(li)?.cost ?? 0), 0);
  const totalProfit = o.lineItems.reduce((s, li) => s + (lineProfit(li)?.profit ?? 0), 0);
  const anyProfit = o.lineItems.some((li) => lineProfit(li) != null);
  const tl = (n: number) => `₺${n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return (
    <div className="mx-auto min-w-0 max-w-[1320px] space-y-4">
      <div className="flex items-center justify-between gap-3">
        <Back channelId={channelId} />
        <Button variant="outline" size="sm" disabled={busy} onClick={refresh}>{busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yenile</Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Sipariş #{o.number}</h1>
          <p className="text-sm text-muted-foreground">{channelName} · {o.date ? new Date(o.date).toLocaleString("tr-TR") : "—"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {adminUrl && (
            <Button asChild variant="outline" size="sm">
              <a href={adminUrl} target="_blank" rel="noopener noreferrer" title="Siparişi WooCommerce yönetim panelinde yeni sekmede aç"><ExternalLink className="size-4" /> Sitede Aç</a>
            </Button>
          )}
          <Label className="text-sm">Durum</Label>
          <select className={sel + " w-40"} value={o.status} disabled={busy} onChange={(e) => { if (e.target.value === SHIPPED) setShip(true); else act(() => setOrderStatus(channelId, orderId, e.target.value), "Durum güncellendi"); }}>
            {STATUS.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}
            {!STATUS.some((s) => s.v === o.status) && <option value={o.status}>{o.status}</option>}
          </select>
        </div>
      </div>

      {/* Ürünler */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm">Ürünler</CardTitle>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setAddProd(true)}><Plus className="size-4" /> Ürün Ekle</Button>
        </CardHeader>
        <CardContent className="p-0">
          {/* Mobilde 10 sütun sığmaz: tablo kendi kabında yatay kayar, sayfa sağa taşmaz. */}
          <div className="overflow-x-auto overscroll-x-contain">
          <table className="w-full min-w-[960px] text-sm">
            <thead className="border-y bg-muted/40 text-left text-xs text-muted-foreground [&_th]:whitespace-nowrap"><tr><th className="w-14 px-3 py-2">Görsel</th><th className="px-3 py-2">Ürün</th><th className="px-3 py-2">SKU</th><th className="px-3 py-2">Adet</th><th className="px-3 py-2 text-right">Birim (KDV hariç)</th><th className="px-3 py-2 text-right">Tutar (KDV hariç)</th><th className="px-3 py-2 text-right" title="Tedarikçideki birim net maliyet (KDV hariç). Sipariş havuzuna düştüğü andaki değer; yoksa güncel kart maliyeti.">Birim Maliyet</th><th className="px-3 py-2 text-right">Net Maliyet</th><th className="px-3 py-2 text-right">Kâr</th><th className="px-3 py-2 text-right">İşlem</th></tr></thead>
            <tbody className="divide-y">
              {o.lineItems.length === 0 && <tr><td colSpan={10} className="px-3 py-4 text-center text-muted-foreground">Ürün yok.</td></tr>}
              {o.lineItems.map((li) => {
                const p = lineProfit(li);
                const uc = isTRY ? unitCostOf(li) : null;
                const card = cardFor(li);
                return (
                <tr key={li.id}>
                  <td className="px-3 py-2">
                    {(() => {
                      const img = card.image
                        ? <img src={card.image} alt="" loading="lazy" className="size-10 rounded border bg-white object-contain" />
                        : <span className="flex size-10 items-center justify-center rounded border bg-muted text-muted-foreground"><ImageOff className="size-4" /></span>;
                      return card.mscId ? <a href={`/msc/${card.mscId}`} target="_blank" rel="noopener noreferrer" title="Ürün kartını yeni sekmede aç">{img}</a> : img;
                    })()}
                  </td>
                  <td className="min-w-[180px] max-w-[320px] px-3 py-2 font-medium">
                    <div className="truncate">
                      {card.mscId
                        ? <a href={`/msc/${card.mscId}`} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline" title="Ürün kartını yeni sekmede aç">{li.name}</a>
                        : li.name}
                    </div>
                    {siteState[li.productId] === "removed" && <Badge variant="destructive" className="mt-1 text-[10px] font-medium" title="Bu ürün artık sitede yok (silinmiş ya da çöpte)">Siteden Kaldırıldı</Badge>}
                    {siteState[li.productId] === "unpublished" && <Badge variant="secondary" className="mt-1 text-[10px] font-medium" title="Ürün sitede duruyor ama yayında değil (taslak/özel)">Yayında Değil</Badge>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs" title={li.sku ? undefined : card.sku ? "Sitede SKU yok — pivoxml ürün kartındaki SKU" : undefined}>
                    {li.sku || (card.sku ? <span className="text-muted-foreground">{card.sku}</span> : "—")}
                  </td>
                  <td className="px-3 py-2">
                    <QtyInput value={li.quantity} disabled={busy} onCommit={(q) => act(() => setOrderLineQty(channelId, orderId, li.id, q), "Adet güncellendi")} />
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{money(unitSale(li).toFixed(2), o.currency)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{money(li.total, o.currency)}</td>
                  <td className="px-3 py-2 text-right tabular-nums" title={uc ? (uc.atOrder ? `Sipariş anındaki tedarikçi maliyeti (${frozen ? new Date(frozen.recordedAt).toLocaleString("tr-TR") : ""} kaydı)` : "Sipariş anı maliyeti kayıtlı değil — güncel kart maliyeti gösteriliyor") : "Maliyet bulunamadı"}>
                    {uc ? <>{tl(uc.unit)}{!uc.atOrder && <span className="ml-1 text-[10px] text-amber-600">güncel</span>}</> : <span className="text-muted-foreground">—</span>}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-muted-foreground" title={p ? "Birim maliyet × adet" : "Maliyet bulunamadı"}>{p ? tl(p.cost) : "—"}</td>
                  <td className={`px-3 py-2 text-right tabular-nums font-medium ${p ? (p.profit < 0 ? "text-destructive" : "text-emerald-600") : ""}`}>{p ? `${p.profit > 0 ? "+" : ""}${tl(p.profit)}` : <span className="text-muted-foreground">—</span>}</td>
                  <td className="px-3 py-2 text-right">
                    {(() => {
                      const mid = card.mscId;
                      return (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="sm" disabled={busy} aria-label="İşlemler"><MoreHorizontal className="size-4" /></Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-56">
                            {mid ? <>
                              <DropdownMenuItem onSelect={() => openEdit(mid, li.name)}><Pencil /> Ürün İşlemleri</DropdownMenuItem>
                              <DropdownMenuItem asChild><a href={`/msc/${mid}`} target="_blank" rel="noopener noreferrer"><ExternalLink /> Ürün kartını aç</a></DropdownMenuItem>
                              <DropdownMenuItem variant="destructive" disabled={siteState[li.productId] === "removed"} onSelect={() => unpublish(mid, li.name)}><PackageX /> Siteden yayından kaldır</DropdownMenuItem>
                            </> : <DropdownMenuItem disabled>Ürün kartı bulunamadı</DropdownMenuItem>}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" onSelect={() => act(() => setOrderLineQty(channelId, orderId, li.id, 0), "Ürün siparişten çıkarıldı")}><Trash2 /> Siparişten çıkar</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      );
                    })()}
                  </td>
                </tr>
                );
              })}
            </tbody>
            {o.lineItems.length > 0 && (
              <tfoot className="border-t bg-muted/30 font-medium">
                <tr>
                  <td className="px-3 py-2" colSpan={4}>Toplam</td>
                  <td className="px-3 py-2" />
                  <td className="px-3 py-2 text-right tabular-nums">{money(totalSale.toFixed(2), o.currency)}</td>
                  <td className="px-3 py-2" />
                  <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{anyProfit ? tl(totalCost) : "—"}</td>
                  <td className={`px-3 py-2 text-right tabular-nums ${anyProfit ? (totalProfit < 0 ? "text-destructive" : "text-emerald-600") : ""}`}>{anyProfit ? `${totalProfit > 0 ? "+" : ""}${tl(totalProfit)}` : "—"}</td>
                  <td className="px-3 py-2" />
                </tr>
              </tfoot>
            )}
          </table>
          </div>
        </CardContent>
      </Card>

      <MscFieldEditModal
        open={!!editTarget}
        onClose={() => setEditTarget(null)}
        mscIds={editTarget ? [editTarget.mscId] : []}
        title={editTarget ? `Ürün İşlemleri — ${editTarget.name}` : "Ürün İşlemleri"}
        initial={editTarget ? [{ field: "marginValue", value: editTarget.marginValue ?? "" }] : undefined}
        intro={editTarget && (
          <p className="rounded-md bg-muted/50 px-3 py-2 text-xs">
            Mevcut Ekstra Kâr: <strong>{editTarget.marginValue == null || editTarget.marginValue === "" ? "—" : editTarget.marginType === "fixed" ? `₺${editTarget.marginValue}` : editTarget.marginType === "multiplier" ? `×${editTarget.marginValue}` : `%${editTarget.marginValue}`}</strong>.
            Değişiklik ürün kartına yazılır ve yayında olduğu tüm sitelere fiyat/stok olarak gönderilir; bu siparişin kâr hesabı değişmez.
          </p>
        )}
        onDone={async () => {
          const id = editTarget?.mscId;
          if (!id) return;
          const r = await syncPublishedPrices(id).catch(() => null);
          if (r?.ok) toast.success(r.updated ? `Sitelere gönderildi (${r.updated})` : "Sitelerdeki değer zaten güncel");
          else toast.info("Değişiklik kaydedildi; siteye birkaç dakika içinde gönderilecek");
        }}
      />

      {/* Ücretler / Maliyet */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm">Ücretler / Maliyet</CardTitle>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setAddFee(true)}><Plus className="size-4" /> Ücret/Maliyet Ekle</Button>
        </CardHeader>
        <CardContent className="p-0">
          <table className="w-full text-sm">
            <tbody className="divide-y">
              {o.feeLines.length === 0 && <tr><td className="px-3 py-3 text-center text-muted-foreground">Ek ücret yok.</td></tr>}
              {o.feeLines.map((fl) => (
                <tr key={fl.id}><td className="px-3 py-2 font-medium">{fl.name}</td><td className="px-3 py-2 text-right tabular-nums">{money(fl.total, o.currency)}</td><td className="w-10 px-3 py-2 text-right"><Button variant="ghost" size="sm" disabled={busy} onClick={() => act(() => removeOrderFee(channelId, orderId, fl.id), "Ücret silindi")}><Trash2 className="size-4 text-destructive" /></Button></td></tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2 [&>*]:min-w-0">
        {/* Toplamlar */}
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Toplamlar</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            <RowKV k="Kargo" v={money(o.shippingTotal, o.currency)} />
            <RowKV k="İndirim" v={money(o.discountTotal, o.currency)} />
            <RowKV k="Vergi" v={money(o.totalTax, o.currency)} />
            <div className="my-1 border-t" />
            <div className="flex justify-between font-bold"><span>Genel Toplam</span><span className="tabular-nums">{money(o.total, o.currency)}</span></div>
            {anyProfit && <div className="flex justify-between font-medium"><span>Tahmini Kâr <span className="text-xs font-normal text-muted-foreground">(kart maliyeti)</span></span><span className={`tabular-nums ${totalProfit < 0 ? "text-destructive" : "text-emerald-600"}`}>{totalProfit > 0 ? "+" : ""}{tl(totalProfit)}</span></div>}
            <RowKV k="Ödeme" v={o.paymentMethodTitle || "—"} />
          </CardContent>
        </Card>

        {/* Menşe / Origin */}
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Menşe Bilgileri</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            <RowKV k="Kaynak" v={o.origin.source || "—"} />
            <RowKV k="Kaynak Tipi" v={o.origin.sourceType || "—"} />
            <RowKV k="Ortam (medium)" v={o.origin.medium || "—"} />
            <RowKV k="Kampanya" v={o.origin.campaign || "—"} />
            <RowKV k="Cihaz" v={o.origin.device || "—"} />
            <RowKV k="Yönlendiren" v={o.origin.referrer || "—"} />
          </CardContent>
        </Card>

        <AddressCard title="Fatura Bilgileri" a={o.billing} invoice={o.invoice} onEdit={() => setAddrEdit("billing")} disabled={busy} />
        <AddressCard title="Teslimat Bilgileri" a={o.shipping} onEdit={() => setAddrEdit("shipping")} disabled={busy} />
        <ContractsCard channelId={channelId} orderId={orderId} />
      </div>

      {o.customerNote && <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Müşteri Notu</CardTitle></CardHeader><CardContent className="text-sm text-muted-foreground">{o.customerNote}</CardContent></Card>}

      {/* Notlar */}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">Sipariş Notları</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <AddNote channelId={channelId} orderId={orderId} onDone={refreshNotes} />
          <div className="space-y-2">
            {notes.length === 0 && <p className="text-sm text-muted-foreground">Not yok.</p>}
            {notes.map((n) => (
              <div key={n.id} className={`rounded-md border p-2 text-sm ${n.customerNote ? "border-blue-500/30 bg-blue-500/5" : "bg-muted/30"}`}>
                <div className="whitespace-pre-wrap">{n.note}</div>
                <div className="mt-1 text-xs text-muted-foreground">{n.customerNote ? "Müşteriye gönderildi · " : ""}{n.author} · {n.date ? new Date(n.date).toLocaleString("tr-TR") : ""}</div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <AddressEditModal open={addrEdit !== null} onClose={() => setAddrEdit(null)} channelId={channelId} orderId={orderId} order={o}
        initialTab={addrEdit ?? "billing"} onSaved={(next) => { setOrder(next); refreshNotes(); }} />
      <Modal open={addProd} onClose={() => setAddProd(false)} title="Siparişe Ürün Ekle" className="max-w-2xl">
        <AddProduct channelId={channelId} onPick={(pid, qty) => { setAddProd(false); act(() => addOrderProduct(channelId, orderId, pid, qty), "Ürün eklendi"); }} />
      </Modal>
      <Modal open={addFee} onClose={() => setAddFee(false)} title="Ücret / Maliyet Ekle" className="max-w-md">
        <AddFee onSubmit={(name, total) => { setAddFee(false); act(() => addOrderFee(channelId, orderId, name, total), "Ücret eklendi"); }} />
      </Modal>
      <Modal open={ship} onClose={() => setShip(false)} title="Kargoya Verildi" className="max-w-md">
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Kargo bilgisi girin; sipariş &quot;Kargoya Verildi&quot; durumuna alınır ve müşteriye not olarak iletilir.</p>
          <div className="space-y-1.5"><Label>Kargo Firması</Label>
            {carriers.length > 0 ? (
              <select className={sel} value={carrier} onChange={(e) => setCarrier(e.target.value)}>
                <option value="">— Firma seç —</option>
                {carriers.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
              </select>
            ) : (
              <Input value={carrier} onChange={(e) => setCarrier(e.target.value)} placeholder="Araçlar › Kargolar'dan firma ekleyin (veya elle yazın)" />
            )}
          </div>
          <div className="space-y-1.5"><Label>Takip Numarası</Label><Input value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="Kargo takip no" /></div>
          <div className="flex justify-end gap-2 border-t pt-3">
            <Button variant="outline" onClick={() => setShip(false)}>Vazgeç</Button>
            <Button disabled={busy || (!carrier.trim() && !tracking.trim())} onClick={() => {
              setShip(false);
              const cc = carriers.find((c) => c.name === carrier.trim());
              const tpl = (cc?.trackingUrlTemplate ?? "").trim();
              const trk = tracking.trim();
              const url = tpl && trk ? (tpl.includes("{tracking}") ? tpl.replace(/\{tracking\}/g, encodeURIComponent(trk)) : tpl + encodeURIComponent(trk)) : "";
              act(() => setOrderShipped(channelId, orderId, carrier.trim(), trk, SHIPPED, url), "Sipariş kargoya verildi olarak işaretlendi");
            }}>
              <Send className="size-4" /> Kargoya Verildi Yap
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function Back({ channelId }: { channelId: string }) {
  void channelId; // sipariş detayından birleşik Siparişler listesine dön (menüde "Siparişler" aktif).
  return <Button asChild variant="ghost" size="sm" className="-ml-2 text-muted-foreground"><Link href="/channels/orders"><ArrowLeft className="size-4" /> Siparişlere Dön</Link></Button>;
}
function RowKV({ k, v }: { k: string; v: string }) { return <div className="flex justify-between gap-3"><span className="shrink-0 text-muted-foreground">{k}</span><span className="min-w-0 break-words text-right font-medium">{v}</span></div>; }
function AddressCard({ title, a, invoice, onEdit, disabled }: { title: string; a: WooAddress; invoice?: WooInvoiceInfo; onEdit: () => void; disabled?: boolean }) {
  // TR siparişlerde il kodu (TR34) adla, ilçe/il "Kadıköy / İstanbul" biçiminde gösterilir.
  const il = !a.country || a.country === "TR" ? trStateName(a.state) : a.state;
  const place = [a.city, il].filter(Boolean).join(" / ");
  return (
    <Card><CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm">{title}</CardTitle>
        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={disabled} onClick={onEdit}><Pencil className="size-3.5" /> Düzenle</Button>
      </CardHeader>
      <CardContent className="space-y-0.5 text-sm">
        <div className="font-medium">{a.name || "—"}{a.company ? ` · ${a.company}` : ""}</div>
        {a.address && <div className="text-muted-foreground">{a.address}</div>}
        {(place || a.postcode) && <div className="text-muted-foreground">{[a.postcode, place, a.country && a.country !== "TR" ? a.country : ""].filter(Boolean).join(" ")}</div>}
        {a.phone && <div className="text-muted-foreground">☎ {a.phone}</div>}
        {a.email && <div className="text-muted-foreground">✉ {a.email}</div>}
        {invoice?.type === "bireysel" && <div className="pt-1 text-muted-foreground">Bireysel fatura{invoice.tckn ? ` · TCKN ${invoice.tckn}` : ""}</div>}
        {invoice?.type === "kurumsal" && <div className="pt-1 text-muted-foreground">Kurumsal fatura · {invoice.firma || "—"}{invoice.vergiDairesi ? ` · ${invoice.vergiDairesi} VD` : ""}{invoice.vergiNo ? ` · ${invoice.vergiNo}` : ""}</div>}
      </CardContent>
    </Card>
  );
}

function QtyInput({ value, disabled, onCommit }: { value: number; disabled?: boolean; onCommit: (q: number) => void }) {
  const [v, setV] = React.useState(String(value));
  React.useEffect(() => setV(String(value)), [value]);
  return <Input className="h-8 w-20" type="number" min="1" value={v} disabled={disabled} onChange={(e) => setV(e.target.value)}
    onBlur={() => { const n = parseInt(v) || 1; if (n !== value) onCommit(n); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />;
}

function AddFee({ onSubmit }: { onSubmit: (name: string, total: string) => void }) {
  const [name, setName] = React.useState("");
  const [total, setTotal] = React.useState("");
  return (
    <div className="space-y-3">
      <div className="space-y-1.5"><Label>Ad</Label><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="ör. Kurulum, Ek Kargo" /></div>
      <div className="space-y-1.5"><Label>Tutar</Label><Input type="number" step="0.01" value={total} onChange={(e) => setTotal(e.target.value)} /></div>
      <div className="flex justify-end"><Button disabled={!name.trim() || !total.trim()} onClick={() => onSubmit(name.trim(), total.trim())}>Ekle</Button></div>
    </div>
  );
}

function AddNote({ channelId, orderId, onDone }: { channelId: string; orderId: number; onDone: () => void }) {
  const [note, setNote] = React.useState("");
  const [customer, setCustomer] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const send = async () => {
    if (!note.trim()) return;
    setSaving(true);
    const r = await addOrderNote(channelId, orderId, note.trim(), customer);
    setSaving(false);
    if (r.ok) { toast.success("Not eklendi"); setNote(""); setCustomer(false); onDone(); } else toast.error(r.error ?? "Eklenemedi");
  };
  return (
    <div className="space-y-2 rounded-md border p-3">
      <textarea className={sel + " h-16 py-2"} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Sipariş notu…" />
      <div className="flex items-center justify-between">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={customer} onChange={(e) => setCustomer(e.target.checked)} /> Müşteriye gönder</label>
        <Button size="sm" disabled={saving || !note.trim()} onClick={send}><Send className="size-4" /> Not Ekle</Button>
      </div>
    </div>
  );
}

function AddProduct({ channelId, onPick }: { channelId: string; onPick: (productId: number, qty: number) => void }) {
  const [q, setQ] = React.useState("");
  const [items, setItems] = React.useState<WooProduct[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [sel2, setSel2] = React.useState<WooProduct | null>(null);
  const [qty, setQty] = React.useState("1");
  const search = async () => { setLoading(true); const r = await fetchSiteProducts(channelId, 1, q || undefined); setItems(r.ok ? (r.products ?? []) : []); setLoading(false); };
  React.useEffect(() => { search(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); search(); } }} placeholder="Ürün ara…" />
        <Button variant="outline" disabled={loading} onClick={search}>Ara</Button>
      </div>
      <div className="max-h-64 overflow-y-auto rounded-md border">
        {loading && <div className="py-6 text-center"><Loader2 className="mx-auto size-5 animate-spin" /></div>}
        {!loading && items.map((p) => (
          <button key={p.id} type="button" onClick={() => setSel2(p)} className={`flex w-full items-center gap-2 border-b px-3 py-2 text-left text-sm hover:bg-muted/50 ${sel2?.id === p.id ? "bg-primary/10" : ""}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {p.image ? <img src={p.image} alt="" className="size-8 rounded object-cover" /> : <div className="size-8 rounded bg-muted" />}
            <span className="flex-1 truncate">{p.name}</span>
            <span className="font-mono text-xs text-muted-foreground">{p.sku}</span>
            <span className="tabular-nums">{p.regularPrice || p.price}</span>
          </button>
        ))}
        {!loading && items.length === 0 && <div className="py-6 text-center text-sm text-muted-foreground">Ürün yok.</div>}
      </div>
      <div className="flex items-center justify-end gap-2">
        <Label className="text-sm">Adet</Label>
        <Input className="w-20" type="number" min="1" value={qty} onChange={(e) => setQty(e.target.value)} />
        <Button disabled={!sel2} onClick={() => sel2 && onPick(sel2.id, parseInt(qty) || 1)}>Siparişe Ekle</Button>
      </div>
    </div>
  );
}
