"use client";
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Loader2, Save, Trash2, PlugZap, Plus, Boxes, ListTree, ClipboardList, Megaphone, Calculator, Settings as SettingsIcon, Store, ChevronLeft, ChevronRight, GitMerge, RefreshCw, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Modal } from "@/components/ui/Modal";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import type { ColumnDef } from "@tanstack/react-table";
import type { PublicationRow, ChannelPublicationRow } from "@velocity/db";
import { updateMarketplace, testMarketplace, deleteMarketplaces, saveCommissionAction, getMpPublicationForEdit, listChannelPubSkus, fetchMpOrders } from "../actions";
import type { MpOrder } from "@/lib/marketplace/types";
import { HepsiburadaPublish } from "../../msc/[id]/HepsiburadaPublish";
import {
  hbListingsAction, hbUpdatePriceAction, hbUpdateStockAction, hbSetSalableAction, hbDeleteListingAction, hbBulkUnlockAction, hbCommissionsAction,
} from "./hepsiburadaListingsActions";
import { hbCampaignsAction, hbCreateCampaignAction, hbCancelCampaignAction } from "./hepsiburadaCampaignsActions";
import { hbAdoptScan, hbAdoptCreate, type HbAdoptItem } from "./hepsiburadaAdoptActions";
import type { HbCampaign, HbCampaignType } from "@/lib/marketplace/hepsiburada/campaigns";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { CommissionTab, ProductPicker } from "./MarketplaceDetail";
import { PublishedProductsGrid } from "./PublishedProductsGrid";
import type { HbListing } from "@/lib/marketplace/hepsiburada/listings";
import { confirmDialog } from "@/lib/confirm";
import type { MpChannelView } from "./MarketplaceDetail";
import { SiteNav, type SiteNavGroup } from "../../channels/[id]/SiteNav";
import { MpStoreHeader, StoreProducts, useMpStore, type MpStoreQuick } from "./StoreProducts";

const money = (n: number | string, currency = "TRY") =>
  new Intl.NumberFormat("tr-TR", { style: "currency", currency }).format(typeof n === "string" ? parseFloat(n) || 0 : n);

type SectionId = "store" | "catalog" | "listings" | "adopt" | "orders" | "campaigns" | "commission" | "settings";
const SECTIONS: SectionId[] = ["store", "catalog", "listings", "adopt", "orders", "campaigns", "commission", "settings"];

export function HepsiburadaDetail({ channel }: { channel: MpChannelView }) {
  const [active, setActive] = React.useState<SectionId>("store");
  React.useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab") as SectionId | null;
    if (t && SECTIONS.includes(t)) setActive(t);
  }, []);
  const go = (k: string) => {
    setActive(k as SectionId);
    const u = new URL(window.location.href); u.searchParams.set("tab", k); window.history.replaceState(null, "", u);
  };
  const store = useMpStore(channel.id);
  const [quick, setQuick] = React.useState<MpStoreQuick>("all");
  const [link, setLink] = React.useState<"linked" | "pool" | "none" | "unlinked" | "">("");
  const pick = (k: MpStoreQuick | "linked" | "unlinked") => {
    if (k === "linked" || k === "unlinked") { setQuick("all"); setLink(k); } else { setQuick(k); setLink(""); }
    go("store");
  };
  const total = store.ov?.summary.total;
  const groups: SiteNavGroup[] = [
    { label: "Ürün", items: [
      { key: "store", label: "Hepsiburada'daki Ürünler", icon: Store, badge: total ? <span className="text-xs tabular-nums text-muted-foreground">{total.toLocaleString("tr-TR")}</span> : undefined },
      { key: "catalog", label: "Katalog / Gönderilenler", icon: Boxes },
      { key: "listings", label: "Fiyat / Stok Düzenle", icon: ListTree },
      { key: "adopt", label: "Devralma", icon: GitMerge },
    ] },
    { label: "Satış", items: [
      { key: "orders", label: "Siparişler", icon: ClipboardList },
      { key: "campaigns", label: "Kampanyalar", icon: Megaphone },
    ] },
    { label: "Yönetim", items: [
      { key: "commission", label: "Komisyon", icon: Calculator },
      { key: "settings", label: "Ayarlar", icon: SettingsIcon },
    ] },
  ];
  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <div>
        <Button asChild variant="ghost" size="sm" className="mb-2 -ml-2 text-muted-foreground">
          <Link href="/marketplaces"><ArrowLeft className="size-4" /> Pazaryerlerim</Link>
        </Button>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-2xl font-bold tracking-tight">{channel.name}</h1>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {channel.name !== "Hepsiburada" && <Badge variant="secondary">Hepsiburada</Badge>}
            {channel.testMode && <Badge variant="outline">Test ortamı (SIT)</Badge>}
            {channel.status ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge>}
            <span className="font-mono text-xs text-muted-foreground">Mağaza no: {channel.sellerId ?? "—"}</span>
          </div>
        </div>
      </div>

      <MpStoreHeader store={store} mpLabel="Hepsiburada" onPick={pick} />

      <div className="grid gap-6 md:grid-cols-[220px_1fr]">
        <SiteNav groups={groups} value={active} onChange={go} hrefFor={(k) => `?tab=${k}`} ariaLabel="Hepsiburada bölümleri" className="md:sticky md:top-4 md:self-start" />
        <div className="min-w-0">
          {active === "store" && <StoreProducts channelId={channel.id} mpLabel="Hepsiburada" store={store} quick={quick} setQuick={setQuick} link={link} setLink={(l) => setLink(l ?? "")} />}
          {active === "catalog" && <CatalogTab channelId={channel.id} />}
          {active === "listings" && <ListingsTab channelId={channel.id} />}
          {active === "adopt" && <AdoptTab channelId={channel.id} />}
          {active === "orders" && <OrdersTabHb channelId={channel.id} />}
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
  const [reloadSignal, setReloadSignal] = React.useState(0);

  const openEdit = async (row: ChannelPublicationRow) => {
    const r = await getMpPublicationForEdit(channelId, row.mscId);
    if (!r.ok || !r.existing) { toast.error(r.error ?? "Kayıt bulunamadı"); return; }
    setEdit({ mscId: row.mscId, existing: r.existing });
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Hepsiburada&apos;ya gönderdiğiniz ürünler (en son yayınlanan üstte). Filtreleyin, toplu marj/kaldırma yapın; &quot;Düzenle&quot; ile güncelleyin.</p>

      <Modal open={pickerOpen} onClose={() => setPickerOpen(false)} title="Hepsiburada'ya Gönderilecek Ürünü Seç" className="max-w-3xl">
        <ProductPicker channelId={channelId} onPick={(id) => { setPickerOpen(false); setSendMsc(id); }} />
      </Modal>
      <Modal open={!!sendMsc} onClose={() => setSendMsc(null)} title="Hepsiburada'ya Yayınla" className="max-w-4xl">
        {sendMsc && <HepsiburadaPublish mscId={sendMsc} channelId={channelId} onDone={() => { setSendMsc(null); setReloadSignal((k) => k + 1); }} onBack={() => { setSendMsc(null); setPickerOpen(true); }} />}
      </Modal>
      <Modal open={!!edit} onClose={() => setEdit(null)} title="Hepsiburada Ürününü Güncelle" className="max-w-4xl">
        {edit && <HepsiburadaPublish mscId={edit.mscId} channelId={channelId} existing={edit.existing} onDone={() => { setEdit(null); setReloadSignal((k) => k + 1); }} />}
      </Modal>

      <PublishedProductsGrid channelId={channelId} mpLabel="Hepsiburada" skuOf={(r) => r.externalSku ?? ""}
        onNew={() => setPickerOpen(true)} onEdit={openEdit} reloadSignal={reloadSignal} />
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
    { accessorKey: "productName", header: "Ürün", enableSorting: false, cell: ({ row }) => { const t = row.original.productName || row.original.merchantSku || "—"; return <span className="block max-w-[260px] truncate" title={t}>{t}</span>; } },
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
          // Yalnız KİLİTLİ listinglerin kilidi kaldırılabilir (yoksa HB "can not unlock" hatası verir).
          const hbSkus = selected.filter((l) => l.isLocked).map((l) => l.hepsiburadaSku).filter(Boolean);
          if (hbSkus.length === 0) { toast.error("Seçili kilitli ürün yok — yalnız 'Kilitli' rozetli ürünlerde çalışır."); throw new Error(); }
          const r = await hbBulkUnlockAction(channelId, hbSkus);
          if (!r.ok) { toast.error(r.error ?? "Kilit kaldırılamadı"); throw new Error(); }
          toast.success(`${hbSkus.length} ürünün kilidi kaldırıldı.`);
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
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const fetcher = React.useCallback(async (q: DataGridQuery) => {
    try {
      const r = await hbCampaignsAction(channelId, q.pageIndex, q.pageSize);
      if (!r.ok) { setErrorMsg(r.error ?? "Kampanyalar alınamadı"); return { rows: [], total: 0 }; }
      setErrorMsg(null);
      return { rows: r.items ?? [], total: r.total ?? 0 };
    } catch (e) { setErrorMsg((e as Error).message || "Kampanya servisine ulaşılamadı"); return { rows: [], total: 0 }; }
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
      {errorMsg && <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm text-amber-700">Kampanya servisine ulaşılamadı: {errorMsg}. (Test/SIT ortamında promosyon servisi tanımlı olmayabilir — kampanya oluşturmayı yine deneyebilirsiniz.)</div>}
      <Modal open={open} onClose={() => setOpen(false)} title="Yeni Kampanya" className="max-w-lg">
        <CampaignCreate channelId={channelId} onDone={() => { setOpen(false); setReloadKey((k) => k + 1); }} />
      </Modal>
      <DataGrid<HbCampaign>
        columns={columns}
        fetcher={fetcher}
        getRowId={(c) => c.id || `${c.name}|${c.startDate ?? ""}`}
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
  const [skuOpts, setSkuOpts] = React.useState<{ sku: string; name: string }[]>([]);
  const [selSkus, setSelSkus] = React.useState<string[]>([]);
  const [f, setF] = React.useState({ discountPercentage: "", maxDiscountAmount: "", conditionAmount: "", budget: "", discountAmount: "", conditionProductCount: "", mustPayProductCount: "", iterationCount: "1", maxCartCount: "" });
  const [busy, setBusy] = React.useState(false);
  const n = (v: string) => parseFloat(v.replace(",", ".")) || 0;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  // Yayında olan ürünlerin SKU'larını yükle (hedef seçimi için).
  React.useEffect(() => { listChannelPubSkus(channelId).then(setSkuOpts).catch(() => setSkuOpts([])); }, [channelId]);
  const nameOfSku = (sku: string) => skuOpts.find((o) => o.sku === sku)?.name ?? sku;

  const save = async () => {
    if (!name.trim() || !start || !end) { toast.error("Ad, başlangıç ve bitiş tarihi zorunlu."); return; }
    setBusy(true);
    const r = await hbCreateCampaignAction(channelId, {
      type, name: name.trim(),
      startDate: `${start}T00:00:00+00:00`, endDate: `${end}T23:59:59+00:00`,
      conditionSkus: selSkus,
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

      <div className="space-y-1.5">
        <Label>Hedef Ürünler <span className="text-xs font-normal text-muted-foreground">(opsiyonel — boşsa tüm ürünler)</span></Label>
        <SearchSelect value="" onChange={(sku) => { if (sku && !selSkus.includes(sku)) setSelSkus((s) => [...s, sku]); }}
          allLabel={skuOpts.length ? "Ürün ekle…" : "Yayında ürün yok"}
          options={skuOpts.filter((o) => !selSkus.includes(o.sku)).map((o) => ({ value: o.sku, label: `${o.name} (${o.sku})` }))} />
        {selSkus.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {selSkus.map((sku) => (
              <span key={sku} className="inline-flex items-center gap-1 rounded-full border bg-muted/50 px-2 py-0.5 text-xs">
                <span className="max-w-[180px] truncate" title={nameOfSku(sku)}>{nameOfSku(sku)}</span>
                <button type="button" onClick={() => setSelSkus((s) => s.filter((x) => x !== sku))} className="text-muted-foreground hover:text-destructive">×</button>
              </span>
            ))}
          </div>
        )}
      </div>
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

// ————————————————————————— Siparişler (OMS) —————————————————————————
// HB OMS statüleri Trendyol'dan farklı — kendi etiket/filtre setini kullanır.
const HB_STATUS_OPTS = [
  { value: "Open", label: "Yeni / Açık" },
  { value: "Packaged", label: "Paketlendi" },
  { value: "ReadyToShip", label: "Kargoya Hazır" },
  { value: "Shipped", label: "Kargoda" },
  { value: "Delivered", label: "Teslim Edildi" },
  { value: "CancelledByCustomer", label: "Müşteri İptali" },
  { value: "CancelledByMerchant", label: "Satıcı İptali" },
  { value: "UnDelivered", label: "Teslim Edilemedi" },
];
const hbStatusLabel = (s: string) => HB_STATUS_OPTS.find((o) => o.value === s)?.label ?? (s || "—");
const hbStatusTone = (s: string): "success" | "secondary" | "destructive" | "outline" =>
  s === "Delivered" ? "success"
    : s === "Shipped" || s === "ReadyToShip" ? "outline"
    : s.startsWith("Cancelled") || s === "UnDelivered" ? "destructive"
    : "secondary";

function OrdersTabHb({ channelId }: { channelId: string }) {
  const [items, setItems] = React.useState<MpOrder[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(0);
  const [days, setDays] = React.useState("14");
  const [status, setStatus] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [detail, setDetail] = React.useState<MpOrder | null>(null);

  const load = React.useCallback(async (p: number, d: string, st: string) => {
    setLoading(true);
    const r = await fetchMpOrders(channelId, { days: parseInt(d, 10) || 14, status: st || undefined, page: p });
    setLoading(false);
    if (!r.ok) { toast.error(r.error ?? "Siparişler alınamadı"); setItems([]); setTotal(0); return; }
    setItems(r.items ?? []); setTotal(r.total ?? 0);
  }, [channelId]);

  React.useEffect(() => { void load(0, "14", ""); }, [load]);

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Hepsiburada siparişleriniz (OMS). Duruma/tarihe göre süzün; detay için satıra tıklayın.</p>
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-40"><SearchSelect value={days} onChange={(v) => { setDays(v || "14"); setPage(0); void load(0, v || "14", status); }} allLabel="Son 14 gün"
          options={[{ value: "7", label: "Son 7 gün" }, { value: "14", label: "Son 14 gün" }, { value: "30", label: "Son 30 gün" }, { value: "90", label: "Son 90 gün" }]} /></div>
        <div className="w-48"><SearchSelect value={status} onChange={(v) => { setStatus(v); setPage(0); void load(0, days, v); }} allLabel="Tüm durumlar" options={HB_STATUS_OPTS} /></div>
        <Button variant="outline" size="sm" onClick={() => load(page, days, status)} disabled={loading}>
          {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yenile
        </Button>
        <span className="ml-auto text-sm text-muted-foreground">{total.toLocaleString("tr-TR")} sipariş</span>
      </div>
      <Card><CardContent className="overflow-x-auto p-0">
        <table className="w-full min-w-[720px] text-sm">
          <thead><tr className="border-b text-left text-xs text-muted-foreground">
            <th className="p-3">Sipariş No</th><th className="p-3">Tarih</th><th className="p-3">Müşteri</th><th className="p-3">Ürünler</th>
            <th className="p-3 text-right">Tutar</th><th className="p-3">Kargo Takip</th><th className="p-3">Durum</th>
          </tr></thead>
          <tbody>
            {items.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">{loading ? "Yükleniyor…" : "Sipariş yok."}</td></tr>}
            {items.map((o) => (
              <tr key={o.id} className="cursor-pointer border-b align-top last:border-0 hover:bg-muted/50" onClick={() => setDetail(o)}>
                <td className="p-3 font-mono text-xs">{o.orderNumber}</td>
                <td className="whitespace-nowrap p-3">{o.orderDate ? new Date(o.orderDate).toLocaleString("tr-TR") : "—"}</td>
                <td className="p-3">{o.customer}</td>
                <td className="max-w-[280px] p-3">
                  {o.lines.map((l, i) => <div key={i} className="truncate text-xs" title={l.productName}>{l.quantity}× {l.productName}</div>)}
                </td>
                <td className="p-3 text-right font-semibold tabular-nums">{money(o.totalPrice, o.currency)}</td>
                <td className="p-3 font-mono text-xs">{o.cargoTrackingNumber ?? "—"}{o.cargoProvider && <div className="text-muted-foreground">{o.cargoProvider}</div>}</td>
                <td className="p-3"><Badge variant={hbStatusTone(o.status)}>{hbStatusLabel(o.status)}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent></Card>
      <div className="flex items-center justify-end gap-2">
        <Button variant="outline" size="sm" disabled={page === 0 || loading} onClick={() => { const p = page - 1; setPage(p); void load(p, days, status); }}><ChevronLeft className="size-4" /> Önceki</Button>
        <span className="text-sm text-muted-foreground">Sayfa {page + 1}</span>
        <Button variant="outline" size="sm" disabled={(page + 1) * 50 >= total || loading} onClick={() => { const p = page + 1; setPage(p); void load(p, days, status); }}>Sonraki <ChevronRight className="size-4" /></Button>
      </div>

      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail ? `Sipariş ${detail.orderNumber}` : ""} className="max-w-2xl">
        {detail && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
              <div><div className="text-xs text-muted-foreground">Durum</div><Badge variant={hbStatusTone(detail.status)}>{hbStatusLabel(detail.status)}</Badge></div>
              <div><div className="text-xs text-muted-foreground">Tarih</div><div>{detail.orderDate ? new Date(detail.orderDate).toLocaleString("tr-TR") : "—"}</div></div>
              <div><div className="text-xs text-muted-foreground">Müşteri</div><div>{detail.customer || "—"}</div></div>
              <div><div className="text-xs text-muted-foreground">Kargo Takip No</div><div className="font-mono text-xs">{detail.cargoTrackingNumber ?? "—"}</div></div>
              <div><div className="text-xs text-muted-foreground">Kargo Firması</div><div>{detail.cargoProvider ?? "—"}</div></div>
              <div><div className="text-xs text-muted-foreground">Toplam Tutar</div><div className="font-semibold">{money(detail.totalPrice, detail.currency)}</div></div>
            </div>
            <div className="rounded-lg border">
              <table className="w-full text-sm">
                <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="p-2.5">Ürün</th><th className="p-2.5">Barkod/SKU</th><th className="p-2.5 text-right">Adet</th><th className="p-2.5 text-right">Fiyat</th></tr></thead>
                <tbody>
                  {detail.lines.map((l, i) => (
                    <tr key={i} className="border-b last:border-0">
                      <td className="p-2.5">{l.productName}</td>
                      <td className="p-2.5 font-mono text-xs">{l.barcode ?? "—"}</td>
                      <td className="p-2.5 text-right">{l.quantity}</td>
                      <td className="p-2.5 text-right tabular-nums">{money(l.price, detail.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ————————————————————————— Devralma (HB'de olup katalogda olmayanları içeri al) —————————————————————————
function AdoptTab({ channelId }: { channelId: string }) {
  const [page, setPage] = React.useState(0);
  const [items, setItems] = React.useState<HbAdoptItem[]>([]);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const [onlyNew, setOnlyNew] = React.useState(true);

  const keyOf = (it: HbAdoptItem) => it.merchantSku || it.barcode;

  const scan = React.useCallback(async (p: number) => {
    setLoading(true); setSel(new Set());
    const r = await hbAdoptScan(channelId, p);
    setLoading(false);
    if (!r.ok) { toast.error(r.error ?? "Tarama başarısız"); setItems([]); setTotal(0); return; }
    setItems(r.items ?? []); setTotal(r.total ?? 0); setPage(p);
  }, [channelId]);

  React.useEffect(() => { void scan(0); }, [scan]);

  const shown = onlyNew ? items.filter((i) => !i.existsLocally) : items;
  const adoptable = items.filter((i) => !i.existsLocally);
  const allSelected = adoptable.length > 0 && adoptable.every((i) => sel.has(keyOf(i)));
  const toggleAll = () => setSel(allSelected ? new Set() : new Set(adoptable.map(keyOf)));
  const toggle = (it: HbAdoptItem) => setSel((s) => { const n = new Set(s); const k = keyOf(it); n.has(k) ? n.delete(k) : n.add(k); return n; });

  const adopt = async () => {
    const chosen = items.filter((i) => !i.existsLocally && sel.has(keyOf(i)));
    if (!chosen.length) { toast.error("Devralınacak ürün seçin."); return; }
    setBusy(true);
    const r = await hbAdoptCreate(channelId, chosen.map((i) => ({ barcode: i.barcode, merchantSku: i.merchantSku, name: i.name, price: i.price, stock: i.stock, image: i.image })));
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "Devralma başarısız"); return; }
    toast.success(`${r.created ?? 0} ürün katalog kartı olarak devralındı${r.skipped ? ` · ${r.skipped} atlandı (zaten var)` : ""}.`);
    void scan(page);
  };

  const newCount = adoptable.length;
  const existCount = items.length - newCount;

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Hepsiburada&apos;daki ürünlerinizi tarar. Yerel katalogunuzda <strong>bulunmayanları</strong> seçip manuel ürün kartı olarak içeri alabilirsiniz (devralma). Barkod/stok koduyla eşleşen ürünler &quot;Katalogda var&quot; olarak işaretlenir.
      </p>

      <Card><CardContent className="flex flex-wrap items-center gap-2 py-3">
        <Button variant="outline" size="sm" onClick={() => scan(page)} disabled={loading || busy}>
          {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yenile
        </Button>
        <label className="flex items-center gap-2 text-sm"><Switch checked={onlyNew} onCheckedChange={setOnlyNew} /> Yalnızca yeni (katalogda olmayan)</label>
        <span className="text-sm text-muted-foreground">Bu sayfada: <strong>{newCount}</strong> yeni · {existCount} mevcut{total ? ` · toplam ~${total}` : ""}</span>
        <div className="ml-auto flex items-center gap-2">
          <Badge variant="secondary">{sel.size} seçili</Badge>
          <Button size="sm" onClick={adopt} disabled={busy || loading || sel.size === 0}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Seçilenleri Devral
          </Button>
        </div>
      </CardContent></Card>

      <Card><CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40">
              <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="w-10 px-3 py-2"><input type="checkbox" checked={allSelected} onChange={toggleAll} disabled={!adoptable.length} aria-label="Tümünü seç" /></th>
                <th className="px-3 py-2">Ürün</th>
                <th className="px-3 py-2">Barkod / Stok Kodu</th>
                <th className="px-3 py-2 text-right">Fiyat</th>
                <th className="px-3 py-2 text-right">Stok</th>
                <th className="px-3 py-2">Durum</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} className="px-3 py-12 text-center text-muted-foreground"><Loader2 className="mx-auto size-5 animate-spin" /></td></tr>
              ) : shown.length === 0 ? (
                <tr><td colSpan={6} className="px-3 py-12 text-center text-muted-foreground">{onlyNew ? "Devralınacak yeni ürün yok." : "Ürün bulunamadı."}</td></tr>
              ) : shown.map((it) => {
                const k = keyOf(it);
                return (
                  <tr key={k} className="border-b last:border-0 hover:bg-accent/40">
                    <td className="px-3 py-2">
                      <input type="checkbox" checked={sel.has(k)} onChange={() => toggle(it)} disabled={it.existsLocally} aria-label="Seç" />
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        {it.image ? <img src={it.image} alt="" className="size-9 shrink-0 rounded border object-cover" /> : <div className="size-9 shrink-0 rounded border bg-muted" />}
                        <span className="line-clamp-2 max-w-[26rem]">{it.name || "—"}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2 font-mono text-xs">{it.barcode || "—"}{it.merchantSku && it.merchantSku !== it.barcode ? <div className="text-muted-foreground">{it.merchantSku}</div> : null}</td>
                    <td className="px-3 py-2 text-right">{it.price != null ? money(it.price) : "—"}</td>
                    <td className="px-3 py-2 text-right">{it.stock}</td>
                    <td className="px-3 py-2">{it.existsLocally ? <Badge variant="secondary">Katalogda var</Badge> : <Badge variant="success">Yeni</Badge>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </CardContent></Card>

      <div className="flex items-center justify-between">
        <Button variant="outline" size="sm" onClick={() => scan(Math.max(0, page - 1))} disabled={loading || busy || page === 0}>Önceki</Button>
        <span className="text-sm text-muted-foreground">Sayfa {page + 1}</span>
        <Button variant="outline" size="sm" onClick={() => scan(page + 1)} disabled={loading || busy || items.length === 0}>Sonraki</Button>
      </div>
    </div>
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
