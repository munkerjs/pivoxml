"use client";
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, RefreshCw, ChevronLeft, ChevronRight, Loader2, ExternalLink } from "lucide-react";
import type { ChannelRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ChannelForm } from "../ChannelForm";
import { channelOrdersEnabled } from "@/lib/channels/ordersEnabled";
import { CategoryManager, BrandManager, AttributeManager } from "./taxonomy/TaxonomyManagers";
import { fetchSiteProducts, fetchSiteOrders, updateSiteProduct, setSiteOrdersEnabled, setSiteSeoPlugin, type WooProduct, type WooOrder } from "./actions";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";

export function SiteDetail({ channel }: { channel: ChannelRow }) {
  return (
    <div className="mx-auto max-w-7xl">
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2 text-muted-foreground">
        <Link href="/channels"><ArrowLeft className="size-4" /> Siteler&apos;e Dön</Link>
      </Button>
      <div className="mb-4">
        <h1 className="text-2xl font-bold tracking-tight">{channel.name}</h1>
        <div className="mt-1.5 flex flex-wrap items-center gap-3 text-sm">
          <Badge variant="secondary">{channel.type === "smartstore" ? "SmartStore" : "WooCommerce"}</Badge>
          {channel.status ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge>}
          <a href={channel.storeUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-muted-foreground hover:underline">{channel.storeUrl} <ExternalLink className="size-3" /></a>
        </div>
      </div>

      <Tabs defaultValue="products">
        <TabsList className="flex-wrap">
          <TabsTrigger value="products">Ürünler</TabsTrigger>
          <TabsTrigger value="orders">Siparişler</TabsTrigger>
          {channel.type === "woocommerce" && <>
            <TabsTrigger value="categories">Kategoriler</TabsTrigger>
            <TabsTrigger value="brands">Markalar</TabsTrigger>
            <TabsTrigger value="attributes">Nitelikler</TabsTrigger>
          </>}
          <TabsTrigger value="settings">Ayarlar</TabsTrigger>
          <TabsTrigger value="permissions">İzinler</TabsTrigger>
        </TabsList>
        <TabsContent value="products" className="pt-4"><ProductsTab channelId={channel.id} /></TabsContent>
        <TabsContent value="orders" className="pt-4"><OrdersTab channelId={channel.id} /></TabsContent>
        {channel.type === "woocommerce" && <>
          <TabsContent value="categories" className="pt-4"><CategoryManager channelId={channel.id} /></TabsContent>
          <TabsContent value="brands" className="pt-4"><BrandManager channelId={channel.id} /></TabsContent>
          <TabsContent value="attributes" className="pt-4"><AttributeManager channelId={channel.id} /></TabsContent>
        </>}
        <TabsContent value="settings" className="pt-4"><SettingsTab channel={channel} /></TabsContent>
        <TabsContent value="permissions" className="pt-4"><PermissionsTab channel={channel} /></TabsContent>
      </Tabs>
    </div>
  );
}

function ProductsTab({ channelId }: { channelId: string }) {
  const [items, setItems] = React.useState<WooProduct[]>([]);
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [edit, setEdit] = React.useState<WooProduct | null>(null);

  const load = React.useCallback(async (p: number, q: string) => {
    setLoading(true); setErr(null);
    const r = await fetchSiteProducts(channelId, p, q || undefined);
    if (r.ok) setItems(r.products ?? []); else { setErr(r.error ?? "Hata"); setItems([]); }
    setLoading(false);
  }, [channelId]);
  React.useEffect(() => { load(page, search); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [page]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input className="max-w-xs" placeholder="Üründe ara…" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { setPage(1); load(1, search); } }} />
        <Button variant="outline" size="sm" disabled={loading} onClick={() => { setPage(1); load(1, search); }}><RefreshCw className="size-4" /> Yenile</Button>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="size-4" /></Button>
          <span className="text-sm text-muted-foreground">Sayfa {page}</span>
          <Button variant="outline" size="sm" disabled={items.length < 20 || loading} onClick={() => setPage((p) => p + 1)}><ChevronRight className="size-4" /></Button>
        </div>
      </div>
      {err && <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{err}</p>}
      <Card><CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr><th className="px-3 py-2">Görsel</th><th className="px-3 py-2">Ürün</th><th className="px-3 py-2">SKU</th><th className="px-3 py-2">Fiyat</th><th className="px-3 py-2">Stok</th><th className="px-3 py-2">Durum</th><th className="px-3 py-2 text-right">İşlem</th></tr>
            </thead>
            <tbody className="divide-y">
              {loading && <tr><td colSpan={7} className="px-3 py-8 text-center text-muted-foreground"><Loader2 className="mx-auto size-5 animate-spin" /></td></tr>}
              {!loading && items.length === 0 && !err && <tr><td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">Ürün bulunamadı.</td></tr>}
              {!loading && items.map((p) => (
                <tr key={p.id} className="hover:bg-muted/30">
                  <td className="px-3 py-2">{/* eslint-disable-next-line @next/next/no-img-element */}{p.image ? <img src={p.image} alt="" className="size-10 rounded object-cover" /> : <div className="size-10 rounded bg-muted" />}</td>
                  <td className="max-w-[280px] truncate px-3 py-2 font-medium">{p.name}</td>
                  <td className="px-3 py-2 font-mono text-xs">{p.sku || "—"}</td>
                  <td className="px-3 py-2 tabular-nums">{p.regularPrice || p.price || "—"}</td>
                  <td className="px-3 py-2 tabular-nums">{p.stock ?? <span className="text-muted-foreground">{p.stockStatus === "instock" ? "Var" : "Yok"}</span>}</td>
                  <td className="px-3 py-2">{p.status === "publish" ? <Badge variant="success">Yayında</Badge> : <Badge variant="secondary">{p.status}</Badge>}</td>
                  <td className="px-3 py-2 text-right"><Button variant="ghost" size="sm" onClick={() => setEdit(p)}>Düzenle</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent></Card>
      <Modal open={!!edit} onClose={() => setEdit(null)} title="Ürünü Düzenle (WooCommerce)" className="max-w-lg">
        {edit && <EditProduct channelId={channelId} product={edit} onDone={() => { setEdit(null); load(page, search); }} />}
      </Modal>
    </div>
  );
}

function EditProduct({ channelId, product, onDone }: { channelId: string; product: WooProduct; onDone: () => void }) {
  const [name, setName] = React.useState(product.name);
  const [price, setPrice] = React.useState(product.regularPrice || product.price);
  const [stock, setStock] = React.useState(product.stock == null ? "" : String(product.stock));
  const [status, setStatus] = React.useState(product.status);
  const [saving, setSaving] = React.useState(false);

  const save = async () => {
    setSaving(true);
    const r = await updateSiteProduct(channelId, product.id, {
      name, regular_price: price, status,
      stock_quantity: stock.trim() === "" ? undefined : Number(stock),
    });
    setSaving(false);
    if (r.ok) { toast.success("Ürün güncellendi"); onDone(); } else toast.error(r.error ?? "Güncellenemedi");
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1.5"><Label>Ürün Adı</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5"><Label>Fiyat</Label><Input type="number" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
        <div className="space-y-1.5"><Label>Stok Adedi</Label><Input type="number" value={stock} onChange={(e) => setStock(e.target.value)} placeholder="Yönetilmiyorsa boş" /></div>
      </div>
      <div className="space-y-1.5"><Label>Durum</Label>
        <select className={sel} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="publish">Yayında</option><option value="draft">Taslak</option><option value="pending">Beklemede</option><option value="private">Gizli</option>
        </select>
      </div>
      <div className="flex justify-end gap-2 border-t pt-4">
        <Button variant="outline" onClick={onDone}>Vazgeç</Button>
        <Button disabled={saving} onClick={save}>{saving ? "Kaydediliyor…" : "Kaydet"}</Button>
      </div>
    </div>
  );
}

const ORDER_STATUS: Record<string, string> = { pending: "Bekliyor", processing: "Hazırlanıyor", "on-hold": "Beklemede", completed: "Tamamlandı", cancelled: "İptal", refunded: "İade", failed: "Başarısız" };
function OrdersTab({ channelId }: { channelId: string }) {
  const [items, setItems] = React.useState<WooOrder[]>([]);
  const [page, setPage] = React.useState(1);
  const [loading, setLoading] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  const load = React.useCallback(async (p: number) => {
    setLoading(true); setErr(null);
    const r = await fetchSiteOrders(channelId, p);
    if (r.ok) setItems(r.orders ?? []); else { setErr(r.error ?? "Hata"); setItems([]); }
    setLoading(false);
  }, [channelId]);
  React.useEffect(() => { load(page); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [page]);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={loading} onClick={() => load(page)}><RefreshCw className="size-4" /> Yenile</Button>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="size-4" /></Button>
          <span className="text-sm text-muted-foreground">Sayfa {page}</span>
          <Button variant="outline" size="sm" disabled={items.length < 20 || loading} onClick={() => setPage((p) => p + 1)}><ChevronRight className="size-4" /></Button>
        </div>
      </div>
      {err && <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{err}</p>}
      <Card><CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr><th className="px-3 py-2">Sipariş</th><th className="px-3 py-2">Müşteri</th><th className="px-3 py-2">Durum</th><th className="px-3 py-2">Tutar</th><th className="px-3 py-2">Tarih</th></tr>
            </thead>
            <tbody className="divide-y">
              {loading && <tr><td colSpan={5} className="px-3 py-8 text-center text-muted-foreground"><Loader2 className="mx-auto size-5 animate-spin" /></td></tr>}
              {!loading && items.length === 0 && !err && <tr><td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">Sipariş bulunamadı.</td></tr>}
              {!loading && items.map((o) => (
                <tr key={o.id} className="hover:bg-muted/30">
                  <td className="px-3 py-2 font-medium">{o.origin === "SmartStore" ? <span>#{o.number}</span> : <Link href={`/channels/${channelId}/orders/${o.id}`} className="text-foreground hover:underline">#{o.number}</Link>}</td>
                  <td className="px-3 py-2">{o.customer}</td>
                  <td className="px-3 py-2"><Badge variant="secondary">{ORDER_STATUS[o.status] ?? o.status}</Badge></td>
                  <td className="px-3 py-2 tabular-nums">{o.total} {o.currency}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{o.date ? new Date(o.date).toLocaleString("tr-TR") : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent></Card>
    </div>
  );
}

function SettingsTab({ channel }: { channel: ChannelRow }) {
  const router = useRouter();
  return (
    <Card>
      <CardContent className="max-w-2xl pt-6">
        <ChannelForm channel={channel} onDone={() => router.refresh()} />
      </CardContent>
    </Card>
  );
}

function PermissionsTab({ channel }: { channel: ChannelRow }) {
  const router = useRouter();
  const [enabled, setEnabled] = React.useState(channelOrdersEnabled(channel));
  const [saving, setSaving] = React.useState(false);
  const [seo, setSeo] = React.useState<"rankmath" | "seopress" | "none">(channel.settings?.seo?.plugin ?? "none");
  const [seoSaving, setSeoSaving] = React.useState(false);

  const toggle = async (v: boolean) => {
    setEnabled(v); setSaving(true);
    const r = await setSiteOrdersEnabled(channel.id, v);
    setSaving(false);
    if (r.ok) { toast.success(v ? "Siparişler bu site için açıldı" : "Siparişler bu site için kapatıldı"); router.refresh(); }
    else { setEnabled(!v); toast.error(r.error ?? "Kaydedilemedi"); }
  };

  const changeSeo = async (v: "rankmath" | "seopress" | "none") => {
    const prev = seo; setSeo(v); setSeoSaving(true);
    const r = await setSiteSeoPlugin(channel.id, v);
    setSeoSaving(false);
    if (r.ok) { toast.success("SEO eklentisi kaydedildi"); router.refresh(); }
    else { setSeo(prev); toast.error(r.error ?? "Kaydedilemedi"); }
  };

  return (
    <Card>
      <CardContent className="max-w-2xl divide-y pt-2">
        <div className="flex items-center justify-between gap-4 py-4">
          <div>
            <p className="text-sm font-medium">Siparişleri çek</p>
            <p className="text-xs text-muted-foreground">Kapalıysa bu site, toplu Siparişler ekranında çekilmez.</p>
          </div>
          <Switch checked={enabled} disabled={saving} onCheckedChange={toggle} />
        </div>
        {channel.type === "woocommerce" && (
          <div className="flex items-center justify-between gap-4 py-4">
            <div>
              <p className="text-sm font-medium">SEO Eklentisi</p>
              <p className="text-xs text-muted-foreground">Seçiliyse ürün yayınlarken meta başlık/açıklama/odak kelime bu eklentiye yazılır.</p>
            </div>
            <select className={sel} style={{ maxWidth: 200 }} value={seo} disabled={seoSaving}
              onChange={(e) => changeSeo(e.target.value as "rankmath" | "seopress" | "none")}>
              <option value="none">Yok</option>
              <option value="rankmath">Rank Math</option>
              <option value="seopress">SEOPress</option>
            </select>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
