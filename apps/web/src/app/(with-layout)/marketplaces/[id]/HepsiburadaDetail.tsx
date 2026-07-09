"use client";
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Loader2, Save, Trash2, PlugZap, ExternalLink, Plus, Coins, Boxes, ListTree, ClipboardList, Megaphone, Calculator, Settings as SettingsIcon, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Modal } from "@/components/ui/Modal";
import { DataGrid, type DataGridQuery } from "@/components/common/DataGrid";
import type { ColumnDef } from "@tanstack/react-table";
import type { MpProduct } from "@/lib/marketplace/types";
import type { PublicationRow } from "@velocity/db";
import { fetchMpProducts, updateMarketplace, testMarketplace, deleteMarketplaces, saveCommissionAction, bulkSetMpMarkup, bulkUnpublishMp } from "../actions";
import { HepsiburadaPublish } from "../../msc/[id]/HepsiburadaPublish";
import { getHbPublication } from "../../msc/[id]/hepsiburadaActions";
import {
  hbListingsAction, hbUpdatePriceAction, hbUpdateStockAction, hbSetSalableAction, hbDeleteListingAction, hbBulkUnlockAction, hbCommissionsAction,
} from "./hepsiburadaListingsActions";
import { hbCampaignsAction, hbCreateCampaignAction, hbCancelCampaignAction } from "./hepsiburadaCampaignsActions";
import type { HbCampaign, HbCampaignType } from "@/lib/marketplace/hepsiburada/campaigns";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { CommissionTab } from "./MarketplaceDetail";
import { BulkMargin } from "./BulkMargin";
import type { HbListing } from "@/lib/marketplace/hepsiburada/listings";
import { confirmDialog } from "@/lib/confirm";
import type { MpChannelView } from "./MarketplaceDetail";

const money = (n: number | string, currency = "TRY") =>
  new Intl.NumberFormat("tr-TR", { style: "currency", currency }).format(typeof n === "string" ? parseFloat(n) || 0 : n);

type SectionId = "catalog" | "listings" | "orders" | "campaigns" | "commission" | "settings";
const NAV: { group: string; items: { id: SectionId; label: string; icon: typeof Boxes }[] }[] = [
  { group: "Ürün", items: [
    { id: "catalog", label: "Katalog / Ürünler", icon: Boxes },
    { id: "listings", label: "Listeler (Fiyat/Stok)", icon: ListTree },
  ] },
  { group: "Satış", items: [
    { id: "orders", label: "Siparişler", icon: ClipboardList },
    { id: "campaigns", label: "Kampanyalar", icon: Megaphone },
  ] },
  { group: "Yönetim", items: [
    { id: "commission", label: "Komisyon", icon: Calculator },
    { id: "settings", label: "Ayarlar", icon: SettingsIcon },
  ] },
];

export function HepsiburadaDetail({ channel }: { channel: MpChannelView }) {
  const [active, setActive] = React.useState<SectionId>("catalog");
  return (
    <div className="mx-auto max-w-7xl">
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2 text-muted-foreground">
        <Link href="/marketplaces"><ArrowLeft className="size-4" /> Pazaryerlerim&apos;e Dön</Link>
      </Button>
      <div className="mb-4">
        <h1 className="text-2xl font-bold tracking-tight">{channel.name}</h1>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm">
          <Badge variant="secondary">Hepsiburada</Badge>
          {channel.testMode && <Badge variant="outline">SIT (Test)</Badge>}
          {channel.status ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge>}
          <span className="font-mono text-xs text-muted-foreground">Mağaza ID: {channel.sellerId ?? "—"}</span>
        </div>
      </div>

      {/* Mobil: yatay sekme şeridi */}
      <nav className="mb-4 -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 lg:hidden">
        {NAV.flatMap((g) => g.items).map((it) => {
          const Icon = it.icon;
          return (
            <button key={it.id} onClick={() => setActive(it.id)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors ${active === it.id ? "border-primary bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:bg-accent"}`}>
              <Icon className="size-4" /> {it.label}
            </button>
          );
        })}
      </nav>

      <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
        <nav className="hidden space-y-2 lg:block">
          {NAV.map((g) => (
            <details key={g.group} open className="rounded-lg border bg-card">
              <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {g.group}<ChevronDown className="size-3.5" />
              </summary>
              <div className="space-y-0.5 px-1.5 pb-1.5">
                {g.items.map((it) => {
                  const Icon = it.icon;
                  return (
                    <button key={it.id} onClick={() => setActive(it.id)}
                      className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors ${active === it.id ? "bg-primary/10 font-medium text-primary" : "text-foreground hover:bg-accent"}`}>
                      <Icon className="size-4" /> {it.label}
                    </button>
                  );
                })}
              </div>
            </details>
          ))}
        </nav>

        <div className="min-w-0">
          {active === "catalog" && <CatalogTab channelId={channel.id} />}
          {active === "listings" && <ListingsTab channelId={channel.id} />}
          {active === "orders" && <Staged title="Siparişler" desc="Hepsiburada OMS sipariş yönetimi. Sipariş entegrasyonu dokümanı iletilince kurulacak." />}
          {active === "campaigns" && <CampaignsTab channelId={channel.id} />}
          {active === "commission" && <CommissionTabHb channelId={channel.id} />}
          {active === "settings" && <SettingsTab channel={channel} />}
        </div>
      </div>
    </div>
  );
}

// ————————————————————————— Katalog / Ürünler —————————————————————————
function CatalogTab({ channelId }: { channelId: string }) {
  const [sendMsc, setSendMsc] = React.useState<string | null>(null);
  const [edit, setEdit] = React.useState<{ mscId: string; existing: PublicationRow } | null>(null);
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [rowsRef, setRowsRef] = React.useState<Record<string, MpProduct>>({});
  const [selSkus, setSelSkus] = React.useState<string[]>([]);
  const [marginOpen, setMarginOpen] = React.useState(false);

  const openEdit = async (merchantSku: string | null) => {
    if (!merchantSku) { toast.error("Stok kodu yok."); return; }
    const r = await getHbPublication(channelId, merchantSku);
    if (!r.ok || !r.mscId || !r.existing) { toast.error(r.error ?? "Kayıt bulunamadı"); return; }
    setEdit({ mscId: r.mscId, existing: r.existing });
  };

  const bulkRemove = async () => {
    if (!(await confirmDialog({ text: `${selSkus.length} ürün satıştan kaldırılsın mı (stok 0)?`, danger: true, confirmText: "Kaldır" }))) return;
    const r = await bulkUnpublishMp(channelId, selSkus);
    if (r.ok) { toast.success(`${r.removed} ürün satıştan kaldırıldı${r.failed ? `, ${r.failed} başarısız` : ""}.`); setReloadKey((k) => k + 1); } else toast.error(r.error ?? "Başarısız");
  };

  const fetcher = React.useCallback(async (q: DataGridQuery) => {
    const r = await fetchMpProducts(channelId, q.pageIndex, q.pageSize, q.globalFilter || undefined);
    if (!r.ok) { toast.error(r.error ?? "Ürünler alınamadı"); return { rows: [], total: 0 }; }
    const items = r.items ?? [];
    setRowsRef(Object.fromEntries(items.map((p) => [(p.stockCode ?? "") + (p.barcode ?? ""), p])));
    return { rows: items, total: r.total ?? 0 };
  }, [channelId]);

  const columns = React.useMemo<ColumnDef<MpProduct, unknown>[]>(() => [
    { id: "image", header: "Görsel", enableSorting: false, cell: ({ row }) => row.original.imageUrl
      // eslint-disable-next-line @next/next/no-img-element
      ? <img src={row.original.imageUrl} alt="" className="size-10 rounded border object-cover" /> : <div className="size-10 rounded border bg-muted" /> },
    { accessorKey: "title", header: "Ürün", enableSorting: false, cell: ({ row }) => <span className="block max-w-[280px] truncate font-medium" title={row.original.title}>{row.original.title}</span> },
    { accessorKey: "barcode", header: "Barkod", enableSorting: false, cell: ({ row }) => <span className="font-mono text-xs">{row.original.barcode || "—"}</span> },
    { accessorKey: "stockCode", header: "merchantSku", enableSorting: false, cell: ({ row }) => <span className="font-mono text-xs">{row.original.stockCode ?? "—"}</span> },
    { accessorKey: "salePrice", header: "Fiyat", enableSorting: false, cell: ({ row }) => <span className="tabular-nums">{row.original.salePrice != null ? money(row.original.salePrice) : "—"}</span> },
    { accessorKey: "quantity", header: "Stok", enableSorting: false, cell: ({ row }) => <span className="tabular-nums">{row.original.quantity}</span> },
    { accessorKey: "approved", header: "Durum", enableSorting: false, cell: ({ row }) => row.original.approved ? <Badge variant="success">Satışta</Badge> : <Badge variant="outline">Beklemede</Badge> },
    { id: "edit", header: "İşlem", enableSorting: false, cell: ({ row }) => <Button size="sm" variant="outline" onClick={() => openEdit(row.original.stockCode)}>Düzenle</Button> },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], []);

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Hepsiburada kataloğuna gönderdiğiniz ürünler (MPOP). Yeni ürün açmak için &quot;Yeni Ürün Gönder&quot;; HB kataloğunda barkodu olan ürünler için forma girip &quot;Hızlı Listele&quot; kullanın.</p>

      <Modal open={pickerOpen} onClose={() => setPickerOpen(false)} title="Hepsiburada'ya Gönderilecek Ürünü Seç" className="max-w-3xl">
        <MscPicker onPick={(id) => { setPickerOpen(false); setSendMsc(id); }} />
      </Modal>
      <Modal open={!!sendMsc} onClose={() => setSendMsc(null)} title="Hepsiburada'ya Yayınla" className="max-w-4xl">
        {sendMsc && <HepsiburadaPublish mscId={sendMsc} channelId={channelId} onDone={() => { setSendMsc(null); setReloadKey((k) => k + 1); }} onBack={() => { setSendMsc(null); setPickerOpen(true); }} />}
      </Modal>
      <Modal open={!!edit} onClose={() => setEdit(null)} title="Hepsiburada Ürününü Güncelle" className="max-w-4xl">
        {edit && <HepsiburadaPublish mscId={edit.mscId} channelId={channelId} existing={edit.existing} onDone={() => { setEdit(null); setReloadKey((k) => k + 1); }} />}
      </Modal>
      <Modal open={marginOpen} onClose={() => setMarginOpen(false)} title="Toplu Kâr Marjı Ata" className="max-w-sm">
        <BulkMargin channelId={channelId} skus={selSkus} onDone={() => { setMarginOpen(false); setReloadKey((k) => k + 1); }} />
      </Modal>

      <DataGrid<MpProduct>
        columns={columns}
        fetcher={fetcher}
        getRowId={(p) => (p.stockCode ?? "") + (p.barcode ?? "")}
        searchPlaceholder="merchantSku ile ara…"
        reloadKey={reloadKey}
        enableColumnToggle
        enableSelection
        onSelectionChange={(ids) => setSelSkus(ids.map((id) => rowsRef[id]?.stockCode ?? "").filter(Boolean))}
        toolbarLeft={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setPickerOpen(true)}><Plus className="size-4" /> Yeni Ürün Gönder</Button>
            {selSkus.length > 0 && <>
              <Button size="sm" variant="outline" onClick={() => setMarginOpen(true)}><Coins className="size-4" /> Toplu Kâr Marjı ({selSkus.length})</Button>
              <Button size="sm" variant="outline" className="text-destructive" onClick={bulkRemove}>Satıştan Kaldır</Button>
            </>}
          </div>
        }
      />
    </div>
  );
}

// Basit MSC seçici (Trendyol'un zengin picker'ı yerine sade — sadece arama).
function MscPicker({ onPick }: { onPick: (mscId: string) => void }) {
  const [q, setQ] = React.useState("");
  const [items, setItems] = React.useState<{ id: string; name: string; sku: string; barcode: string; image: string | null }[]>([]);
  const [loading, setLoading] = React.useState(false);

  const search = React.useCallback(async (query: string) => {
    setLoading(true);
    const { searchMscForHb } = await import("../../msc/[id]/hepsiburadaPickerAction");
    const r = await searchMscForHb(query);
    setLoading(false);
    setItems(r);
  }, []);
  React.useEffect(() => { const h = setTimeout(() => search(q), 300); return () => clearTimeout(h); }, [q, search]);

  return (
    <div className="space-y-3">
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ürün adı / SKU / barkod ara…" autoFocus />
      <div className="max-h-96 space-y-1 overflow-auto">
        {loading && <div className="py-4 text-center text-sm text-muted-foreground"><Loader2 className="inline size-4 animate-spin" /> Aranıyor…</div>}
        {!loading && items.length === 0 && <div className="py-4 text-center text-sm text-muted-foreground">Sonuç yok. Yazarak arayın.</div>}
        {items.map((m) => (
          <button key={m.id} type="button" onClick={() => onPick(m.id)} className="flex w-full items-center gap-3 rounded-md border p-2 text-left hover:bg-accent">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {m.image ? <img src={m.image} alt="" className="size-10 shrink-0 rounded border object-cover" /> : <div className="size-10 shrink-0 rounded border bg-muted" />}
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{m.name}</div>
              <div className="truncate font-mono text-xs text-muted-foreground">SKU: {m.sku || "—"} · Barkod: {m.barcode || "—"}</div>
            </div>
            <ExternalLink className="size-4 shrink-0 text-muted-foreground" />
          </button>
        ))}
      </div>
    </div>
  );
}

// ————————————————————————— Listeler (Fiyat/Stok/Satış) —————————————————————————
function ListingsTab({ channelId }: { channelId: string }) {
  const [reloadKey, setReloadKey] = React.useState(0);
  const [edit, setEdit] = React.useState<HbListing | null>(null);
  const [selected, setSelected] = React.useState<HbListing[]>([]);
  const [rowsRef, setRowsRef] = React.useState<Record<string, HbListing>>({});

  const fetcher = React.useCallback(async (q: DataGridQuery) => {
    const r = await hbListingsAction(channelId, q.pageIndex * q.pageSize, q.pageSize, q.globalFilter || undefined);
    if (!r.ok) { toast.error(r.error ?? "Listeler alınamadı"); return { rows: [], total: 0 }; }
    const items = r.items ?? [];
    setRowsRef(Object.fromEntries(items.map((x) => [x.merchantSku || x.hepsiburadaSku, x])));
    return { rows: items, total: r.total ?? 0 };
  }, [channelId]);

  const setSalable = async (l: HbListing, salable: boolean) => {
    const r = await hbSetSalableAction(channelId, l.hepsiburadaSku || l.merchantSku, salable);
    if (r.ok) { toast.success(salable ? "Satışa açıldı." : "Satışa kapatıldı."); setReloadKey((k) => k + 1); } else toast.error(r.error ?? "İşlem başarısız");
  };
  const del = async (l: HbListing) => {
    if (!(await confirmDialog({ text: `${l.merchantSku || l.hepsiburadaSku} listingi silinsin mi? (Satıştaki silinemez)`, danger: true, confirmText: "Sil" }))) return;
    const r = await hbDeleteListingAction(channelId, l.hepsiburadaSku, l.merchantSku);
    if (r.ok) { toast.success("Silindi."); setReloadKey((k) => k + 1); } else toast.error(r.error ?? "Silinemedi");
  };

  const columns = React.useMemo<ColumnDef<HbListing, unknown>[]>(() => [
    { accessorKey: "merchantSku", header: "merchantSku", enableSorting: false, cell: ({ row }) => <span className="font-mono text-xs">{row.original.merchantSku || "—"}</span> },
    { accessorKey: "hepsiburadaSku", header: "HB SKU", enableSorting: false, cell: ({ row }) => <span className="font-mono text-xs">{row.original.hepsiburadaSku || "—"}</span> },
    { accessorKey: "productName", header: "Ürün", enableSorting: false, cell: ({ row }) => <span className="block max-w-[260px] truncate" title={row.original.productName}>{row.original.productName || "—"}</span> },
    { accessorKey: "price", header: "Fiyat", enableSorting: false, cell: ({ row }) => <span className="tabular-nums">{row.original.price != null ? money(row.original.price) : "—"}</span> },
    { accessorKey: "availableStock", header: "Stok", enableSorting: false, cell: ({ row }) => <span className="tabular-nums">{row.original.availableStock}</span> },
    { id: "durum", header: "Durum", enableSorting: false, cell: ({ row }) => (
      <div className="flex flex-wrap gap-1">
        {row.original.isSalable ? <Badge variant="success">Satışta</Badge> : <Badge variant="outline">Kapalı</Badge>}
        {row.original.isLocked && <Badge variant="destructive" title={row.original.lockReasons.join(", ")}>Kilitli</Badge>}
        {row.original.isSuspended && <Badge variant="secondary">Askıda</Badge>}
      </div>
    ) },
  ], []);

  const rowActions = React.useCallback((l: HbListing) => [
    { label: "Fiyat / Stok Düzenle", onClick: () => setEdit(l) },
    { label: l.isSalable ? "Satışa Kapat" : "Satışa Aç", onClick: () => setSalable(l, !l.isSalable) },
    { label: "Sil", danger: true, onClick: () => del(l) },
  ], [channelId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Hepsiburada&apos;daki aktif listingleriniz (fiyat/stok/satış durumu). Fiyat virgülle işlenir; stok/fiyat 0 → satışa kapanır. Kilitli (MinLock/MaxLock) ürünleri seçip toplu kilit kaldırabilirsiniz.</p>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit ? `Fiyat / Stok — ${edit.merchantSku || edit.hepsiburadaSku}` : ""} className="max-w-sm">
        {edit && <ListingEdit channelId={channelId} listing={edit} onDone={() => { setEdit(null); setReloadKey((k) => k + 1); }} />}
      </Modal>

      <DataGrid<HbListing>
        columns={columns}
        fetcher={fetcher}
        getRowId={(l) => l.merchantSku || l.hepsiburadaSku}
        rowActions={rowActions}
        enableSelection
        reloadKey={reloadKey}
        searchPlaceholder="merchantSku ile ara…"
        onSelectionChange={(ids) => setSelected(ids.map((id) => rowsRef[id]).filter(Boolean))}
        bulkActions={[{ label: "Kilit Kaldır", run: async () => {
          const hbSkus = selected.map((l) => l.hepsiburadaSku).filter(Boolean);
          const r = await hbBulkUnlockAction(channelId, hbSkus);
          if (!r.ok) { toast.error(r.error ?? "Kilit kaldırılamadı"); throw new Error(); }
          setReloadKey((k) => k + 1);
        } }]}
      />
    </div>
  );
}

function ListingEdit({ channelId, listing, onDone }: { channelId: string; listing: HbListing; onDone: () => void }) {
  const [price, setPrice] = React.useState(listing.price != null ? String(listing.price) : "");
  const [stock, setStock] = React.useState(String(listing.availableStock));
  const [busy, setBusy] = React.useState(false);

  const save = async () => {
    setBusy(true);
    const p = parseFloat(price.replace(",", "."));
    const s = parseInt(stock, 10);
    let err: string | undefined;
    if (Number.isFinite(p) && p !== listing.price) {
      const r = await hbUpdatePriceAction(channelId, listing.merchantSku, listing.hepsiburadaSku, p);
      if (!r.ok) err = r.error;
    }
    if (!err && Number.isFinite(s) && s !== listing.availableStock) {
      const r = await hbUpdateStockAction(channelId, listing.merchantSku, listing.hepsiburadaSku, s);
      if (!r.ok) err = r.error;
    }
    setBusy(false);
    if (err) { toast.error(err); return; }
    toast.success("Güncellendi (HB işliyor).");
    onDone();
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label>Fiyat (₺)</Label><Input type="number" step="0.01" min="0" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
        <div className="space-y-1.5"><Label>Stok</Label><Input type="number" min="0" value={stock} onChange={(e) => setStock(e.target.value)} /></div>
      </div>
      <p className="text-[11px] text-muted-foreground">Stok/fiyat 0 gönderirseniz ürün satışa kapanır. Fiyat platform aralığı dışındaysa kilitlenebilir (kilidi bu ekrandan kaldırın).</p>
      <div className="flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={onDone} disabled={busy}>Vazgeç</Button>
        <Button size="sm" onClick={save} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet</Button>
      </div>
    </div>
  );
}

// ————————————————————————— Kampanyalar (self-campaign sepet indirimleri) —————————————————————————
function CampaignsTab({ channelId }: { channelId: string }) {
  const [reloadKey, setReloadKey] = React.useState(0);
  const [open, setOpen] = React.useState(false);

  const fetcher = React.useCallback(async (q: DataGridQuery) => {
    const r = await hbCampaignsAction(channelId, q.pageIndex, q.pageSize);
    if (!r.ok) { toast.error(r.error ?? "Kampanyalar alınamadı"); return { rows: [], total: 0 }; }
    return { rows: r.items ?? [], total: r.total ?? 0 };
  }, [channelId]);

  const cancel = async (c: HbCampaign) => {
    if (!(await confirmDialog({ text: `"${c.name || c.id}" kampanyası iptal edilsin mi?`, danger: true, confirmText: "İptal Et" }))) return;
    const r = await hbCancelCampaignAction(channelId, Number(c.id));
    if (r.ok) { toast.success("Kampanya iptal edildi."); setReloadKey((k) => k + 1); } else toast.error(r.error ?? "İptal edilemedi");
  };

  const fmtDate = (s: string | null) => s ? new Date(s).toLocaleDateString("tr-TR") : "—";
  const columns = React.useMemo<ColumnDef<HbCampaign, unknown>[]>(() => [
    { accessorKey: "name", header: "Kampanya", enableSorting: false, cell: ({ row }) => <span className="font-medium">{row.original.name || row.original.description || row.original.id}</span> },
    { accessorKey: "type", header: "Tür", enableSorting: false, cell: ({ row }) => <Badge variant="secondary">{row.original.type || "—"}</Badge> },
    { id: "dates", header: "Tarih", enableSorting: false, cell: ({ row }) => <span className="text-xs text-muted-foreground">{fmtDate(row.original.startDate)} – {fmtDate(row.original.endDate)}</span> },
    { accessorKey: "status", header: "Durum", enableSorting: false, cell: ({ row }) => <Badge variant="outline">{row.original.status || "—"}</Badge> },
  ], []);

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Hepsiburada sepet indirimleri (Sepete TL / Yüzde / X-Al-Y-Öde). Kampanya belirli SKU veya kategorilere uygulanabilir.</p>
      <Modal open={open} onClose={() => setOpen(false)} title="Yeni Kampanya" className="max-w-lg">
        <CampaignCreate channelId={channelId} onDone={() => { setOpen(false); setReloadKey((k) => k + 1); }} />
      </Modal>
      <DataGrid<HbCampaign>
        columns={columns}
        fetcher={fetcher}
        getRowId={(c) => c.id}
        reloadKey={reloadKey}
        hideSearch
        rowActions={(c) => [{ label: "İptal Et", danger: true, onClick: () => cancel(c) }]}
        toolbarLeft={<Button size="sm" onClick={() => setOpen(true)}><Plus className="size-4" /> Yeni Kampanya</Button>}
      />
    </div>
  );
}

function CampaignCreate({ channelId, onDone }: { channelId: string; onDone: () => void }) {
  const [type, setType] = React.useState<HbCampaignType>("percent");
  const [name, setName] = React.useState("");
  const [start, setStart] = React.useState("");
  const [end, setEnd] = React.useState("");
  const [oneTime, setOneTime] = React.useState(false);
  const [skus, setSkus] = React.useState("");
  const [f, setF] = React.useState({ discountPercentage: "", maxDiscountAmount: "", conditionAmount: "", budget: "", discountAmount: "", conditionProductCount: "", mustPayProductCount: "", iterationCount: "1", maxCartCount: "" });
  const [busy, setBusy] = React.useState(false);
  const n = (v: string) => parseFloat(v.replace(",", ".")) || 0;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  const save = async () => {
    if (!name.trim() || !start || !end) { toast.error("Ad, başlangıç ve bitiş tarihi zorunlu."); return; }
    setBusy(true);
    const r = await hbCreateCampaignAction(channelId, {
      type, name: name.trim(),
      startDate: `${start}T00:00:00+00:00`, endDate: `${end}T23:59:59+00:00`,
      conditionSkus: skus.split(/[,\s\n]+/).map((s) => s.trim()).filter(Boolean),
      oneTimeUsage: oneTime,
      discountPercentage: n(f.discountPercentage), maxDiscountAmount: n(f.maxDiscountAmount), conditionAmount: n(f.conditionAmount),
      budget: n(f.budget), discountAmount: n(f.discountAmount),
      conditionProductCount: n(f.conditionProductCount), mustPayProductCount: n(f.mustPayProductCount), iterationCount: n(f.iterationCount) || 1, maxCartCount: n(f.maxCartCount),
    });
    setBusy(false);
    if (r.ok) { toast.success("Kampanya oluşturuldu."); onDone(); } else toast.error(r.error ?? "Oluşturulamadı");
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5"><Label>Kampanya Türü</Label>
          <SearchSelect value={type} onChange={(v) => setType((v as HbCampaignType) || "percent")} allLabel="Yüzde İndirim"
            options={[{ value: "percent", label: "Sepete Yüzde İndirimi" }, { value: "tl", label: "Sepete TL İndirimi" }, { value: "xy", label: "X Al Y Öde" }]} />
        </div>
        <div className="space-y-1.5"><Label>Kampanya Adı *</Label><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Yaz İndirimi" /></div>
        <div className="space-y-1.5"><Label>Başlangıç *</Label><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></div>
        <div className="space-y-1.5"><Label>Bitiş *</Label><Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
      </div>

      {type === "percent" && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5"><Label>İndirim %</Label><Input type="number" value={f.discountPercentage} onChange={set("discountPercentage")} /></div>
          <div className="space-y-1.5"><Label>Maks. İndirim ₺</Label><Input type="number" value={f.maxDiscountAmount} onChange={set("maxDiscountAmount")} /></div>
          <div className="space-y-1.5"><Label>Alt Limit ₺</Label><Input type="number" value={f.conditionAmount} onChange={set("conditionAmount")} /></div>
        </div>
      )}
      {type === "tl" && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5"><Label>İndirim ₺</Label><Input type="number" value={f.discountAmount} onChange={set("discountAmount")} /></div>
          <div className="space-y-1.5"><Label>Alt Limit ₺</Label><Input type="number" value={f.conditionAmount} onChange={set("conditionAmount")} /></div>
          <div className="space-y-1.5"><Label>Bütçe ₺</Label><Input type="number" value={f.budget} onChange={set("budget")} /></div>
        </div>
      )}
      {type === "xy" && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5"><Label>Al (X)</Label><Input type="number" value={f.conditionProductCount} onChange={set("conditionProductCount")} /></div>
          <div className="space-y-1.5"><Label>Öde (Y)</Label><Input type="number" value={f.mustPayProductCount} onChange={set("mustPayProductCount")} /></div>
          <div className="space-y-1.5"><Label>Tekrar</Label><Input type="number" value={f.iterationCount} onChange={set("iterationCount")} /></div>
        </div>
      )}

      <div className="space-y-1.5"><Label>Hedef SKU&apos;lar <span className="text-xs font-normal text-muted-foreground">(opsiyonel, virgülle)</span></Label><Input value={skus} onChange={(e) => setSkus(e.target.value)} placeholder="SKU1, SKU2… (boşsa tüm ürünler)" /></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={oneTime} onChange={(e) => setOneTime(e.target.checked)} className="size-4 accent-primary" /> Müşteri başına tek kullanım</label>

      <div className="flex justify-end gap-2 border-t pt-3">
        <Button variant="outline" size="sm" onClick={onDone} disabled={busy}>Vazgeç</Button>
        <Button size="sm" onClick={save} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Megaphone className="size-4" />} Oluştur</Button>
      </div>
    </div>
  );
}

// ————————————————————————— Komisyon (kategori yönetimi + SKU bazlı sorgu) —————————————————————————
function CommissionTabHb({ channelId }: { channelId: string }) {
  return (
    <div className="space-y-6">
      <HbSkuCommission channelId={channelId} />
      <CommissionTab channelId={channelId} mpType="hepsiburada" mpLabel="Hepsiburada" />
    </div>
  );
}

function HbSkuCommission({ channelId }: { channelId: string }) {
  const [input, setInput] = React.useState("");
  const [rows, setRows] = React.useState<{ sku: string; commission: number | null; category: string | null }[] | null>(null);
  const [busy, setBusy] = React.useState(false);

  const query = async () => {
    setBusy(true);
    const r = await hbCommissionsAction(channelId, input);
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "Sorgulanamadı"); return; }
    setRows(r.rows ?? []);
    if ((r.rows ?? []).length === 0) toast.info("Sonuç yok.");
  };
  const saveCat = async (category: string, commission: number) => {
    const r = await saveCommissionAction(category, commission, "hepsiburada");
    if (r.ok) toast.success(`"${category}" komisyonu (%${commission}) kaydedildi.`); else toast.error(r.error ?? "Kaydedilemedi");
  };

  return (
    <Card><CardContent className="space-y-3 pt-6">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><Calculator className="size-4 text-primary" /> Listing Komisyon Sorgula (SKU bazlı)</h3>
      <p className="text-xs text-muted-foreground">Hepsiburada&apos;da komisyon <strong>listing/SKU bazlıdır</strong> (kategori tablosu yok). merchantSku veya HB SKU&apos;larını virgülle girin (maks 50). Kategori dönerse tek tıkla kategori komisyonuna kaydedebilirsiniz.</p>
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex-1 space-y-1"><Label className="text-xs">SKU listesi</Label><Input value={input} onChange={(e) => setInput(e.target.value)} placeholder="SKU1, SKU2, SKU3…" className="h-8" /></div>
        <Button size="sm" onClick={query} disabled={busy || !input.trim()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Calculator className="size-4" />} Sorgula</Button>
      </div>
      {rows && rows.length > 0 && (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[420px] text-sm">
            <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground"><tr><th className="p-2">SKU</th><th className="p-2">Kategori</th><th className="p-2 text-right">Komisyon</th><th className="w-24 p-2" /></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-b last:border-0">
                  <td className="p-2 font-mono text-xs">{r.sku}</td>
                  <td className="p-2">{r.category ?? "—"}</td>
                  <td className="p-2 text-right tabular-nums font-medium">{r.commission != null ? `%${r.commission}` : "—"}</td>
                  <td className="p-2">{r.category && r.commission != null && <Button size="sm" variant="outline" onClick={() => saveCat(r.category!, r.commission!)}>Kategoriye Kaydet</Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </CardContent></Card>
  );
}

function Staged({ title, desc }: { title: string; desc: string }) {
  return (
    <Card><CardContent className="flex flex-col items-center gap-2 py-16 text-center">
      <Loader2 className="size-6 text-muted-foreground" />
      <h3 className="text-base font-semibold">{title}</h3>
      <p className="max-w-md text-sm text-muted-foreground">{desc}</p>
    </CardContent></Card>
  );
}

// ————————————————————————— Ayarlar —————————————————————————
function SettingsTab({ channel }: { channel: MpChannelView }) {
  const router = useRouter();
  const [f, setF] = React.useState({ name: channel.name, sellerId: channel.sellerId ?? "", apiKey: "", apiSecret: "", testMode: channel.testMode, status: channel.status });
  const [busy, setBusy] = React.useState<"save" | "test" | "del" | null>(null);
  const [delOpen, setDelOpen] = React.useState(false);

  const save = async () => {
    setBusy("save");
    const r = await updateMarketplace(channel.id, { name: f.name, sellerId: f.sellerId, testMode: f.testMode, status: f.status, ...(f.apiKey ? { apiKey: f.apiKey } : {}), ...(f.apiSecret ? { apiSecret: f.apiSecret } : {}) });
    setBusy(null);
    if (r.ok) { toast.success("Kaydedildi"); router.refresh(); } else toast.error(r.error ?? "Kaydedilemedi");
  };
  const test = async () => { setBusy("test"); const r = await testMarketplace(channel.id); setBusy(null); if (r.ok) toast.success("Bağlantı başarılı ✅"); else toast.error(r.error ?? "Bağlantı hatası"); };
  const del = async () => { setBusy("del"); const r = await deleteMarketplaces([channel.id]); setBusy(null); if (r.ok) { toast.success("Bağlantı silindi"); router.push("/marketplaces"); } else toast.error(r.error ?? "Silinemedi"); };

  return (
    <Card><CardContent className="max-w-xl space-y-4 pt-6">
      <div className="space-y-1.5"><Label>Hesap Adı</Label><Input value={f.name} onChange={(e) => setF((s) => ({ ...s, name: e.target.value }))} /></div>
      <div className="space-y-1.5"><Label>Mağaza ID (Merchant ID)</Label><Input value={f.sellerId} onChange={(e) => setF((s) => ({ ...s, sellerId: e.target.value }))} className="font-mono" /></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label>User-Agent (Geliştirici Kullanıcı Adı)</Label><Input value={f.apiKey} onChange={(e) => setF((s) => ({ ...s, apiKey: e.target.value }))} placeholder={channel.apiKey ? "•••• (değiştirmek için yazın)" : "ör. firma_dev"} className="font-mono" autoComplete="off" /></div>
        <div className="space-y-1.5"><Label>Secret Key (Şifre)</Label><Input type="password" value={f.apiSecret} onChange={(e) => setF((s) => ({ ...s, apiSecret: e.target.value }))} placeholder={channel.hasSecret ? "•••• (değiştirmek için yazın)" : ""} className="font-mono" autoComplete="new-password" /></div>
      </div>
      <div className="flex items-center justify-between rounded-lg border p-3"><div className="text-sm font-medium">SIT (Test) Ortamı</div><Switch checked={f.testMode} onCheckedChange={(v) => setF((s) => ({ ...s, testMode: v }))} /></div>
      <div className="flex items-center justify-between rounded-lg border p-3"><div className="text-sm font-medium">Aktif</div><Switch checked={f.status} onCheckedChange={(v) => setF((s) => ({ ...s, status: v }))} /></div>
      <div className="flex justify-between gap-2 pt-2">
        <Button variant="destructive" onClick={() => setDelOpen(true)} disabled={busy !== null}><Trash2 className="size-4" /> Bağlantıyı Sil</Button>
        <div className="flex gap-2">
          <Button variant="outline" onClick={test} disabled={busy !== null}>{busy === "test" ? <Loader2 className="size-4 animate-spin" /> : <PlugZap className="size-4" />} Test Et</Button>
          <Button onClick={save} disabled={busy !== null}>{busy === "save" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet</Button>
        </div>
      </div>
      <Modal open={delOpen} onClose={() => setDelOpen(false)} title="Hepsiburada Bağlantısını Sil">
        <div className="space-y-3">
          <p className="text-sm">Bu bağlantı ve yayın kayıtları silinir. <strong>Hepsiburada'daki ürünlerinize dokunulmaz.</strong></p>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setDelOpen(false)}>Vazgeç</Button><Button variant="destructive" onClick={del} disabled={busy === "del"}>Sil</Button></div>
        </div>
      </Modal>
    </CardContent></Card>
  );
}
