"use client";
// Export detayı: ayarlar (form) + ürün kalemleri (grid, marj düzenleme) + ürün ekleme (arama + marj) + URL/üretim.
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, Copy, RefreshCw, ExternalLink, Search, Loader2, KeyRound, FileCode2 } from "lucide-react";
import type { ExportFeedRow, ExportItemRow, ExportFeedPickOption } from "@velocity/db";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Modal } from "@/components/ui/Modal";
import { DataGrid } from "@/components/Common/DataGrid";
import { copyToClipboard } from "@/lib/clipboard";
import { confirmDialog } from "@/lib/confirm";
import { GeneralForm, PriceFieldsForm, RulesForm, IpForm } from "./SettingsForms";
import {
  fetchExportItems, addItemsAction, updateItemMarginAction, removeItemsAction,
  generateNowAction, searchMscAction, searchPoolAction, addPoolItemsAction,
  searchShopProductsAction, addShopItemsAction, rotateTokenAction, previewXmlAction,
  listExportFeedSourcesAction, addFeedProductsAction, addAllMatchingAction,
} from "../actions";

const selCls = "h-8 rounded-md border border-input bg-transparent px-2 text-sm";

function MarginCell({ row, onSaved }: { row: ExportItemRow; onSaved: () => void }) {
  const [type, setType] = React.useState<"percent" | "fixed">(row.marginType);
  const [val, setVal] = React.useState(String(parseFloat(row.marginValue) || 0));
  const dirty = type !== row.marginType || (parseFloat(val) || 0) !== (parseFloat(row.marginValue) || 0);
  const save = async () => {
    const r = await updateItemMarginAction(row.id, type, parseFloat(val) || 0);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success("Marj güncellendi"); onSaved();
  };
  return (
    <div className="flex items-center gap-1.5">
      <select className={selCls} value={type} onChange={(e) => setType(e.target.value as "percent" | "fixed")}>
        <option value="percent">%</option>
        <option value="fixed">₺</option>
      </select>
      <Input className="h-8 w-20 tabular-nums" type="number" step="0.01" value={val} onChange={(e) => setVal(e.target.value)} />
      {dirty && <Button size="sm" variant="outline" className="h-8" onClick={save}>Kaydet</Button>}
    </div>
  );
}

export function ExportDetail({ exp, sources }: {
  exp: ExportFeedRow;
  sources: { key: string; label: string }[];
}) {
  const router = useRouter();
  const [reloadKey, setReloadKey] = React.useState(0);
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [genBusy, setGenBusy] = React.useState(false);
  const [rotating, setRotating] = React.useState(false);
  const [preview, setPreview] = React.useState<{ xml: string; total: number; shown: number } | null>(null);
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [previewBusy, setPreviewBusy] = React.useState(false);
  // mount SONRASI: origin + yerel tarih formatı yalnız istemcide belirir → SSR/hydration uyuşmazlığı olmaz.
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => { setMounted(true); }, []);
  const origin = mounted && typeof window !== "undefined" ? window.location.origin : "";
  const url = `${origin}/api/export/${exp.token}`;
  const priceFieldCount = (exp.fields ?? []).filter((f) => f.source === "price" || f.source === "priceExVat").length;

  const reload = () => setReloadKey((k) => k + 1);
  const copy = async () => {
    const ok = await copyToClipboard(url);
    if (ok) toast.success("Bağlantı kopyalandı");
    else toast.error("Kopyalanamadı — bağlantıyı elle seçip kopyalayın");
  };
  const genNow = async () => {
    setGenBusy(true);
    const r = await generateNowAction(exp.id);
    setGenBusy(false);
    if (!r.ok) { toast.error(r.error); return; }
    if (r.capped) toast.warning("Kural eşleşmesi üst sınıra dayandı — bazı ürünler XML dışında kaldı. Kuralı daraltın.");
    toast.success(`XML üretildi (${r.count} ürün)`); router.refresh();
  };
  const rotate = async () => {
    if (!(await confirmDialog({ text: "Bağlantı yenilensin mi? Şu anda dağıttığınız URL çalışmaz olur; yeni URL'i tüketicilere iletmeniz gerekir.", danger: true, confirmText: "Yenile" }))) return;
    setRotating(true);
    const r = await rotateTokenAction(exp.id);
    setRotating(false);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success("Bağlantı yenilendi — eski URL artık geçersiz"); router.refresh();
  };
  const openPreview = async () => {
    setPreviewOpen(true); setPreviewBusy(true); setPreview(null);
    const r = await previewXmlAction(exp.id);
    setPreviewBusy(false);
    if (!r.ok) { toast.error(r.error); setPreviewOpen(false); return; }
    setPreview({ xml: r.xml, total: r.total, shown: r.shown });
  };

  const fetcher = React.useCallback(
    (q: { pageIndex: number; pageSize: number; sorting: { id: string; desc: boolean }[]; globalFilter: string }) =>
      fetchExportItems(exp.id, q),
    [exp.id],
  );

  const columns = React.useMemo<ColumnDef<ExportItemRow, unknown>[]>(() => [
    { accessorKey: "name", header: "Ürün Adı", enableSorting: false, cell: ({ row }) => <span className="font-medium">{row.original.name ?? "—"}</span> },
    { accessorKey: "sku", header: "SKU", enableSorting: false, cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "brand", header: "Marka", enableSorting: false, cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "stock", header: "Stok", enableSorting: false, cell: ({ getValue }) => (getValue() as number) ?? 0 },
    { id: "margin", header: "Ekstra Kâr Marjı", enableSorting: false, cell: ({ row }) => <MarginCell row={row.original} onSaved={reload} /> },
  ], []);

  return (
    <div className="space-y-4">
      {/* URL + durum bandı */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-semibold">{exp.name}</span>
            {exp.isActive ? <Badge variant="success">Yayında</Badge> : <Badge variant="secondary">Pasif</Badge>}
            <Badge variant="outline">{exp.currency}</Badge>
          </div>
          <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
            <code className="truncate rounded bg-muted px-1.5 py-0.5">{url}</code>
            {mounted && exp.lastRunAt && <span className="shrink-0">son üretim: {new Date(exp.lastRunAt).toLocaleString("tr-TR")}</span>}
          </div>
          {exp.lastError && (exp.lastError.startsWith("⚠")
            ? <p className="mt-1 text-xs text-amber-600">{exp.lastError}</p>
            : <p className="mt-1 text-xs text-destructive">Son üretim hatası: {exp.lastError}</p>)}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={copy}><Copy className="size-3.5" /> Kopyala</Button>
          <Button asChild variant="outline" size="sm"><a href={url} target="_blank" rel="noreferrer"><ExternalLink className="size-3.5" /> Aç</a></Button>
          <Button variant="outline" size="sm" onClick={openPreview}><FileCode2 className="size-3.5" /> XML Önizle</Button>
          <Button variant="outline" size="sm" disabled={rotating} onClick={rotate}><KeyRound className={`size-3.5 ${rotating ? "animate-pulse" : ""}`} /> Bağlantıyı Yenile</Button>
          <Button size="sm" disabled={genBusy} onClick={genNow}><RefreshCw className={`size-3.5 ${genBusy ? "animate-spin" : ""}`} /> Şimdi Üret</Button>
        </div>
      </div>

      <Tabs defaultValue="items">
        <TabsList className="flex-wrap">
          <TabsTrigger value="items">Ürünler {exp.itemCount > 0 && <Badge variant="secondary" className="ml-1">{exp.itemCount}</Badge>}</TabsTrigger>
          <TabsTrigger value="general">Ayarlar &amp; Alanlar</TabsTrigger>
          <TabsTrigger value="prices">Fiyat Alanları {priceFieldCount > 0 && <Badge variant="secondary" className="ml-1">{priceFieldCount}</Badge>}</TabsTrigger>
          <TabsTrigger value="rules">Dahil Etme Kuralları {exp.rules?.enabled && <Badge variant="success" className="ml-1">açık</Badge>}</TabsTrigger>
          <TabsTrigger value="ip">IP Kısıtlaması {(exp.allowedIps?.length ?? 0) > 0 && <Badge variant="secondary" className="ml-1">{exp.allowedIps!.length}</Badge>}</TabsTrigger>
        </TabsList>

        <TabsContent value="items" className="pt-4">
          <DataGrid<ExportItemRow>
            columns={columns}
            fetcher={fetcher}
            getRowId={(r) => r.id}
            enableSelection
            reloadKey={reloadKey}
            searchPlaceholder="Ürün adı ara…"
            bulkActions={[{
              label: "Seçilenleri çıkar",
              confirm: "Seçili ürünler bu XML'den çıkarılsın mı?",
              run: async (ids) => {
                const r = await removeItemsAction(exp.id, ids);
                if (!r.ok) { toast.error(r.error); return; }
                router.refresh();
              },
            }]}
            toolbarLeft={
              <Button size="sm" onClick={() => setPickerOpen(true)}><Plus className="size-4" /> Ürün Ekle</Button>
            }
          />
          <p className="mt-2 text-xs text-muted-foreground">Elle eklenen ürünler kendi marjını taşır. Kural ile toplu dahil etmek için &quot;Dahil Etme Kuralları&quot; sekmesini kullanın.</p>
        </TabsContent>

        <TabsContent value="general" className="pt-4">
          <Card><CardContent className="pt-6"><GeneralForm exp={exp} sources={sources} /></CardContent></Card>
        </TabsContent>
        <TabsContent value="prices" className="pt-4">
          <Card><CardHeader className="pb-2"><CardTitle className="text-base">Fiyat Alanları</CardTitle></CardHeader><CardContent><PriceFieldsForm exp={exp} /></CardContent></Card>
        </TabsContent>
        <TabsContent value="rules" className="pt-4">
          <Card><CardContent className="pt-6"><RulesForm exp={exp} /></CardContent></Card>
        </TabsContent>
        <TabsContent value="ip" className="pt-4">
          <Card><CardContent className="pt-6"><IpForm exp={exp} /></CardContent></Card>
        </TabsContent>
      </Tabs>

      <ProductPicker open={pickerOpen} onClose={() => setPickerOpen(false)} exportId={exp.id}
        onAdded={() => { reload(); router.refresh(); }} />

      <Modal open={previewOpen} onClose={() => setPreviewOpen(false)} title="XML Önizleme" className="max-w-3xl">
        {previewBusy ? (
          <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
        ) : preview ? (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">
              Üretilmiş XML&apos;in ilk <strong>{preview.shown}</strong> ürünü gösteriliyor (toplam {preview.total.toLocaleString("tr-TR")} ürün). Alan eşlemesini dışarı açmadan doğrulayın.
            </p>
            <pre className="max-h-[26rem] overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs leading-relaxed">{preview.xml}</pre>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

// ————— Ürün seçici: sekmeli (Yayında / Manuel / Bekleme Havuzu / Dükkan) + marj + ekle —————
type PickTab = "feed" | "sold" | "manual" | "pool" | "shop";
interface PickItem { id: string; name: string | null; sku: string | null; brand: string | null; stock: number | null; converted?: boolean }
const PICK_TABS: { key: PickTab; label: string; hint: string; convertible: boolean }[] = [
  { key: "feed", label: "Feed'den Ekle", hint: "Bir tedarikçi feed'i seç → o feed'den türeyen TÜM satış kartlarını tek seferde ekle", convertible: false },
  { key: "sold", label: "Yayında Olanlar", hint: "Bir kanalda yayında olan satış kartları", convertible: false },
  { key: "manual", label: "Manuel Ürünler", hint: "Feed'siz, elle açılmış ürünler", convertible: false },
  { key: "pool", label: "Bekleme Havuzu", hint: "Feed'lerden gelen ham ürünler — eklendiğinde karta çevrilir", convertible: true },
  { key: "shop", label: "Dükkan Ürünleri", hint: "Dükkânların girdiği ürünler — eklendiğinde kataloğa alınır", convertible: true },
];

function ProductPicker({ open, onClose, exportId, onAdded }: {
  open: boolean; onClose: () => void; exportId: string; onAdded: () => void;
}) {
  const [tab, setTab] = React.useState<PickTab>("sold");
  const [search, setSearch] = React.useState("");
  const [rows, setRows] = React.useState<PickItem[]>([]);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(false);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [marginType, setMarginType] = React.useState<"percent" | "fixed">("percent");
  const [marginValue, setMarginValue] = React.useState("10");
  const [adding, setAdding] = React.useState(false);
  // Feed durumu: feedId = "Feed'den Ekle" sekmesi seçimi; feedFilter = Yayında/Havuz sekmelerindeki feed filtresi.
  const [feedOpts, setFeedOpts] = React.useState<ExportFeedPickOption[] | null>(null);
  const [feedId, setFeedId] = React.useState("");
  const [feedFilter, setFeedFilter] = React.useState("");
  const meta = PICK_TABS.find((t) => t.key === tab)!;
  const selectedFeed = feedOpts?.find((f) => f.id === feedId) ?? null;
  const hasFeedFilter = tab === "sold" || tab === "pool"; // yalnız feed'e bağlı sekmelerde filtre

  // Sekme değişince seçimi ve aramayı sıfırla (id uzayları farklı: msc/feed_product/supplier_product).
  React.useEffect(() => { if (open) { setSelected(new Set()); setSearch(""); setFeedId(""); setFeedFilter(""); } }, [open, tab]);
  // Modal kapanınca feed listesini boşalt → tekrar açılışta güncel ürün sayılarıyla yeniden yüklensin.
  React.useEffect(() => { if (!open) setFeedOpts(null); }, [open]);

  // Modal açılınca feed listesini (bir kez) yükle — hem "Feed'den Ekle" sekmesi hem feed filtresi kullanır.
  // ignore guard: fetch bitmeden kapanırsa geç gelen sonuç, kapanış temizliğini EZMESİN (bayat sayı olmasın).
  React.useEffect(() => {
    if (!open || feedOpts !== null) return;
    let ignore = false;
    listExportFeedSourcesAction().then((r) => { if (!ignore) setFeedOpts(r); }).catch(() => { if (!ignore) setFeedOpts([]); });
    return () => { ignore = true; };
  }, [open, feedOpts]);

  React.useEffect(() => {
    if (!open || tab === "feed") return; // feed sekmesi ürün araması yapmaz
    setLoading(true);
    const ff = hasFeedFilter ? (feedFilter || undefined) : undefined;
    const t = setTimeout(() => {
      const p = tab === "sold" ? searchMscAction(search, "sold", ff)
        : tab === "manual" ? searchMscAction(search, "manual")
        : tab === "pool" ? searchPoolAction(search, ff)
        : searchShopProductsAction(search);
      p.then((r) => { setRows(r.rows as PickItem[]); setTotal(r.total); }).finally(() => setLoading(false));
    }, 300);
    return () => clearTimeout(t);
  }, [open, search, tab, feedFilter, hasFeedFilter]);

  const toggle = (id: string) => setSelected((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });

  const add = async () => {
    if (selected.size === 0) { toast.error("Ürün seçin."); return; }
    setAdding(true);
    const mv = parseFloat(marginValue) || 0;
    const ids = [...selected];
    const r = tab === "pool" ? await addPoolItemsAction(exportId, ids, marginType, mv)
      : tab === "shop" ? await addShopItemsAction(exportId, ids, marginType, mv)
      : await addItemsAction(exportId, ids.map((mscId) => ({ mscId, marginType, marginValue: mv })));
    setAdding(false);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success(`${r.added} ürün eklendi${meta.convertible ? " (karta çevrildi)" : ""} — marj ${marginType === "percent" ? `%${mv}` : `₺${mv}`}`);
    setSelected(new Set());
    onAdded();
  };

  const addFeed = async () => {
    if (!feedId) { toast.error("Feed seçin."); return; }
    setAdding(true);
    const mv = parseFloat(marginValue) || 0;
    const r = await addFeedProductsAction(exportId, feedId, marginType, mv);
    setAdding(false);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success(`${r.added} ürün eklendi — marj ${marginType === "percent" ? `%${mv}` : `₺${mv}`}`);
    onAdded();
  };

  // Aktif filtreye (arama + feed) uyan TÜM ürünleri ekle — sayfadaki 20 ile sınırlı değil.
  const addAll = async () => {
    if (tab === "feed") return;
    setAdding(true);
    const mv = parseFloat(marginValue) || 0;
    const r = await addAllMatchingAction(exportId, tab, { search: search || undefined, feedId: hasFeedFilter ? (feedFilter || undefined) : undefined }, marginType, mv);
    setAdding(false);
    if (!r.ok) { toast.error(r.error); return; }
    if (r.capped) toast.warning("Eşleşme üst sınıra dayandı — bir kısmı eklendi. Filtreyi daraltıp tekrar deneyin.");
    toast.success(`${r.added} ürün eklendi${meta.convertible ? " (karta çevrildi)" : ""} — marj ${marginType === "percent" ? `%${mv}` : `₺${mv}`}`);
    setSelected(new Set());
    onAdded();
  };

  return (
    <Modal open={open} onClose={onClose} title="XML'e Ürün Ekle" className="max-w-4xl">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border bg-muted/30 p-1">
          {PICK_TABS.map((t) => (
            <button key={t.key} type="button" onClick={() => setTab(t.key)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${tab === t.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"}`}>
              {t.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{meta.hint}</p>

        {tab === "feed" ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-52 flex-1">
                <Label className="mb-1 block text-xs">Feed</Label>
                {feedOpts === null ? (
                  <div className="flex h-9 items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Feed&apos;ler yükleniyor…</div>
                ) : feedOpts.length === 0 ? (
                  <p className="py-2 text-sm text-muted-foreground">Hiç feed bulunamadı.</p>
                ) : (
                  <select className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm" value={feedId} onChange={(e) => setFeedId(e.target.value)}>
                    <option value="">Feed seçin…</option>
                    {feedOpts.map((f) => (
                      <option key={f.id} value={f.id}>{f.name}{f.supplierName ? ` · ${f.supplierName}` : ""} ({f.productCount.toLocaleString("tr-TR")} ürün)</option>
                    ))}
                  </select>
                )}
              </div>
              <div>
                <Label className="mb-1 block text-xs">Ekstra Kâr Marjı</Label>
                <div className="flex items-center gap-1.5">
                  <select className={selCls} value={marginType} onChange={(e) => setMarginType(e.target.value as "percent" | "fixed")}>
                    <option value="percent">Yüzde (%)</option>
                    <option value="fixed">Sabit (₺)</option>
                  </select>
                  <Input className="h-8 w-24 tabular-nums" type="number" step="0.01" value={marginValue} onChange={(e) => setMarginValue(e.target.value)} />
                </div>
              </div>
              <Button onClick={addFeed} disabled={adding || !feedId || (selectedFeed?.productCount ?? 0) === 0}>
                {adding ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                {selectedFeed && selectedFeed.productCount > 0 ? `${selectedFeed.productCount.toLocaleString("tr-TR")} Ürünü Ekle` : "Tüm Ürünleri Ekle"}
              </Button>
            </div>
            {selectedFeed && selectedFeed.productCount === 0 && (
              <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
                Bu feed&apos;den henüz satış kartı türememiş. Ham ürünler <strong>Bekleme Havuzu</strong> sekmesinden eklenebilir (eklenince karta çevrilir).
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              Seçilen feed&apos;den <strong>karta çevrilmiş</strong> tüm satış kartları XML&apos;e eklenir (belirtilen marjla). Aynı ürün tekrar eklenirse marjı güncellenir; stok bitince XML&apos;den otomatik düşer. Ham/çevrilmemiş ürünler için &quot;Bekleme Havuzu&quot; sekmesini kullanın.
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-52 flex-1">
                <Label className="mb-1 block text-xs">Ürün Ara</Label>
                <div className="relative">
                  <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                  <Input className="pl-8" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Ürün adı…" />
                </div>
              </div>
              {hasFeedFilter && (
                <div>
                  <Label className="mb-1 block text-xs">Feed</Label>
                  <select className={`${selCls} min-w-44`} value={feedFilter} onChange={(e) => setFeedFilter(e.target.value)} disabled={feedOpts === null}>
                    <option value="">Tüm feed&apos;ler</option>
                    {(feedOpts ?? []).map((f) => (
                      <option key={f.id} value={f.id}>{f.name}{f.supplierName ? ` · ${f.supplierName}` : ""}</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <Label className="mb-1 block text-xs">Ekstra Kâr Marjı</Label>
                <div className="flex items-center gap-1.5">
                  <select className={selCls} value={marginType} onChange={(e) => setMarginType(e.target.value as "percent" | "fixed")}>
                    <option value="percent">Yüzde (%)</option>
                    <option value="fixed">Sabit (₺)</option>
                  </select>
                  <Input className="h-8 w-24 tabular-nums" type="number" step="0.01" value={marginValue} onChange={(e) => setMarginValue(e.target.value)} />
                </div>
              </div>
              <Button onClick={add} disabled={adding || selected.size === 0}>
                {adding ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} {selected.size > 0 ? `${selected.size} Ürünü Ekle` : "Seç & Ekle"}
              </Button>
              <Button variant="outline" onClick={addAll} disabled={adding || total === 0} title="Aramaya + feed filtresine uyan TÜM ürünleri ekle (sayfadaki 20 ile sınırlı değil)">
                {adding ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Eşleşen tümünü ekle{total > 0 ? ` (${total.toLocaleString("tr-TR")})` : ""}
              </Button>
            </div>

            <div className="max-h-[26rem] overflow-y-auto rounded-lg border">
              {loading ? (
                <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
              ) : rows.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">Sonuç yok.</p>
              ) : (
                <div className="divide-y">
                  {rows.map((r) => (
                    <label key={r.id} className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-accent/40">
                      <input type="checkbox" className="size-4 accent-primary" checked={selected.has(r.id)} onChange={() => toggle(r.id)} />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{r.name ?? "—"}</span>
                      {meta.convertible && r.converted && <Badge variant="outline" className="shrink-0">kartta var</Badge>}
                      <span className="shrink-0 text-xs text-muted-foreground">{r.sku ?? "—"} · {r.brand ?? "—"} · stok {r.stock ?? 0}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {total.toLocaleString("tr-TR")} sonuç (ilk 20 gösterilir). Tek tek seçip <strong>Seç &amp; Ekle</strong> ya da{hasFeedFilter ? " feed/arama ile daraltıp" : " arama ile daraltıp"} <strong>Eşleşen tümünü ekle</strong> ile hepsini bir kerede ekleyin. Aynı ürünü tekrar eklerseniz marjı güncellenir.
              {meta.convertible && " Stok bitince ürün XML'den otomatik düşer."}
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}
