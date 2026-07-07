"use client";
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Loader2, PlugZap, RefreshCw, Save, Trash2, ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Modal } from "@/components/ui/Modal";
import type { MpProduct, MpOrder } from "@/lib/marketplace/types";
import { testMarketplace, updateMarketplace, deleteMarketplaces, fetchMpProducts, fetchMpOrders, fetchSyncLogs } from "../actions";
import type { SyncLogRow } from "@velocity/db";
import { ReconcileTab } from "../../channels/[id]/ReconcileTab";

export interface MpChannelView { id: string; name: string; type: string; sellerId: string | null; testMode: boolean; status: boolean; hasSecret: boolean; apiKey: string | null }

const money = (n: number, cur = "TRY") => n.toLocaleString("tr-TR", { maximumFractionDigits: 2 }) + (cur === "TRY" ? " ₺" : ` ${cur}`);
const MP_TYPE_LABEL: Record<string, string> = { trendyol: "Trendyol", hepsiburada: "Hepsiburada", n11: "N11" };

const STATUS_OPTS = [
  { value: "Created", label: "Yeni" }, { value: "Picking", label: "Hazırlanıyor" }, { value: "Invoiced", label: "Faturalandı" },
  { value: "Shipped", label: "Kargoda" }, { value: "Delivered", label: "Teslim Edildi" }, { value: "Cancelled", label: "İptal" },
];
const statusTone = (s: string): "success" | "secondary" | "destructive" | "outline" =>
  s === "Delivered" ? "success" : ["Cancelled", "UnDelivered", "Returned", "UnSupplied"].includes(s) ? "destructive" : ["Created", "Picking"].includes(s) ? "outline" : "secondary";
const statusLabel = (s: string) => STATUS_OPTS.find((o) => o.value === s)?.label ?? s;

export function MarketplaceDetail({ channel }: { channel: MpChannelView }) {
  return (
    <div className="mx-auto max-w-6xl">
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2 text-muted-foreground">
        <Link href="/marketplaces"><ArrowLeft className="size-4" /> Pazaryerlerim&apos;e Dön</Link>
      </Button>
      <div className="mb-4">
        <h1 className="text-2xl font-bold tracking-tight">{channel.name}</h1>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm">
          <Badge variant="secondary">{MP_TYPE_LABEL[channel.type] ?? channel.type}</Badge>
          {channel.testMode && <Badge variant="outline">Test</Badge>}
          {channel.status ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge>}
          <span className="font-mono text-xs text-muted-foreground">Satıcı ID: {channel.sellerId ?? "—"}</span>
        </div>
      </div>

      <Tabs defaultValue="products">
        <TabsList>
          <TabsTrigger value="products">Ürünler</TabsTrigger>
          <TabsTrigger value="orders">Siparişler</TabsTrigger>
          <TabsTrigger value="reconcile">Devralma</TabsTrigger>
          <TabsTrigger value="history">Geçmiş</TabsTrigger>
          <TabsTrigger value="settings">Ayarlar</TabsTrigger>
        </TabsList>
        <TabsContent value="products" className="pt-4"><ProductsTab channelId={channel.id} /></TabsContent>
        <TabsContent value="orders" className="pt-4"><OrdersTab channelId={channel.id} /></TabsContent>
        <TabsContent value="reconcile" className="pt-4"><ReconcileTab channelId={channel.id} /></TabsContent>
        <TabsContent value="history" className="pt-4"><HistoryTab channelId={channel.id} /></TabsContent>
        <TabsContent value="settings" className="pt-4"><SettingsTab channel={channel} /></TabsContent>
      </Tabs>
    </div>
  );
}

// ————————————————————————— Ürünler —————————————————————————
function ProductsTab({ channelId }: { channelId: string }) {
  const [items, setItems] = React.useState<MpProduct[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(0);
  const [q, setQ] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const size = 25;

  const load = React.useCallback(async (p: number, query: string) => {
    setLoading(true);
    const r = await fetchMpProducts(channelId, p, size, query || undefined);
    setLoading(false);
    if (!r.ok) { toast.error(r.error ?? "Ürünler alınamadı"); return; }
    setItems(r.items ?? []); setTotal(r.total ?? 0);
  }, [channelId]);

  React.useEffect(() => { load(0, ""); }, [load]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { setPage(0); load(0, q); } }} placeholder="Barkod ile ara…" className="w-64" />
        <Button variant="outline" size="sm" onClick={() => { setPage(0); load(0, q); }} disabled={loading}>
          {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yenile
        </Button>
        <span className="ml-auto text-sm text-muted-foreground">{total.toLocaleString("tr-TR")} ürün</span>
      </div>
      <Card><CardContent className="p-0">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-xs text-muted-foreground">
            <th className="p-3">Görsel</th><th className="p-3">Ürün</th><th className="p-3">Barkod</th><th className="p-3">Stok Kodu</th>
            <th className="p-3 text-right">Satış Fiyatı</th><th className="p-3 text-right">Stok</th><th className="p-3">Durum</th>
          </tr></thead>
          <tbody>
            {items.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">{loading ? "Yükleniyor…" : "Ürün yok."}</td></tr>}
            {items.map((p) => (
              <tr key={p.barcode + (p.stockCode ?? "")} className="border-b last:border-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <td className="p-3">{p.imageUrl ? <img src={p.imageUrl} alt="" className="size-10 rounded object-cover" /> : <div className="size-10 rounded bg-muted" />}</td>
                <td className="max-w-[280px] truncate p-3 font-medium" title={p.title}>
                  {p.productUrl ? <a href={p.productUrl} target="_blank" rel="noreferrer" className="hover:underline">{p.title} <ExternalLink className="inline size-3 text-muted-foreground" /></a> : p.title}
                </td>
                <td className="p-3 font-mono text-xs">{p.barcode}</td>
                <td className="p-3 font-mono text-xs">{p.stockCode ?? "—"}</td>
                <td className="p-3 text-right tabular-nums">{p.salePrice != null ? money(p.salePrice) : "—"}</td>
                <td className="p-3 text-right tabular-nums">{p.quantity}</td>
                <td className="p-3">{p.approved ? <Badge variant="success">Onaylı</Badge> : <Badge variant="outline">Onay Bekliyor</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent></Card>
      <div className="flex items-center justify-end gap-2">
        <Button variant="outline" size="sm" disabled={page === 0 || loading} onClick={() => { const p = page - 1; setPage(p); load(p, q); }}><ChevronLeft className="size-4" /> Önceki</Button>
        <span className="text-sm text-muted-foreground">Sayfa {page + 1} / {Math.max(1, Math.ceil(total / size))}</span>
        <Button variant="outline" size="sm" disabled={(page + 1) * size >= total || loading} onClick={() => { const p = page + 1; setPage(p); load(p, q); }}>Sonraki <ChevronRight className="size-4" /></Button>
      </div>
    </div>
  );
}

// ————————————————————————— Siparişler —————————————————————————
function OrdersTab({ channelId }: { channelId: string }) {
  const [items, setItems] = React.useState<MpOrder[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(0);
  const [days, setDays] = React.useState("14");
  const [status, setStatus] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  const load = React.useCallback(async (p: number, d: string, st: string) => {
    setLoading(true);
    const r = await fetchMpOrders(channelId, { days: parseInt(d, 10) || 14, status: st || undefined, page: p });
    setLoading(false);
    if (!r.ok) { toast.error(r.error ?? "Siparişler alınamadı"); return; }
    setItems(r.items ?? []); setTotal(r.total ?? 0);
  }, [channelId]);

  React.useEffect(() => { load(0, "14", ""); }, [load]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchSelect value={days} onChange={(v) => { setDays(v || "14"); setPage(0); load(0, v || "14", status); }} allLabel="Son 14 gün"
          options={[{ value: "7", label: "Son 7 gün" }, { value: "14", label: "Son 14 gün" }, { value: "30", label: "Son 30 gün" }, { value: "90", label: "Son 90 gün" }]} />
        <div className="w-44"><SearchSelect value={status} onChange={(v) => { setStatus(v); setPage(0); load(0, days, v); }} allLabel="Tüm durumlar" options={STATUS_OPTS} /></div>
        <Button variant="outline" size="sm" onClick={() => load(page, days, status)} disabled={loading}>
          {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yenile
        </Button>
        <span className="ml-auto text-sm text-muted-foreground">{total.toLocaleString("tr-TR")} sipariş</span>
      </div>
      <Card><CardContent className="p-0">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-xs text-muted-foreground">
            <th className="p-3">Sipariş No</th><th className="p-3">Tarih</th><th className="p-3">Müşteri</th><th className="p-3">Ürünler</th>
            <th className="p-3 text-right">Tutar</th><th className="p-3">Kargo Takip</th><th className="p-3">Durum</th>
          </tr></thead>
          <tbody>
            {items.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">{loading ? "Yükleniyor…" : "Sipariş yok."}</td></tr>}
            {items.map((o) => (
              <tr key={o.id} className="border-b align-top last:border-0">
                <td className="p-3 font-mono text-xs">{o.orderNumber}</td>
                <td className="whitespace-nowrap p-3">{o.orderDate ? o.orderDate instanceof Date ? o.orderDate.toLocaleString("tr-TR") : new Date(o.orderDate).toLocaleString("tr-TR") : "—"}</td>
                <td className="p-3">{o.customer}</td>
                <td className="max-w-[280px] p-3">
                  {o.lines.map((l, i) => <div key={i} className="truncate text-xs" title={l.productName}>{l.quantity}× {l.productName}</div>)}
                </td>
                <td className="p-3 text-right font-semibold tabular-nums">{money(o.totalPrice, o.currency)}</td>
                <td className="p-3 font-mono text-xs">{o.cargoTrackingNumber ?? "—"}{o.cargoProvider && <div className="text-muted-foreground">{o.cargoProvider}</div>}</td>
                <td className="p-3"><Badge variant={statusTone(o.status)}>{statusLabel(o.status)}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent></Card>
      <div className="flex items-center justify-end gap-2">
        <Button variant="outline" size="sm" disabled={page === 0 || loading} onClick={() => { const p = page - 1; setPage(p); load(p, days, status); }}><ChevronLeft className="size-4" /> Önceki</Button>
        <span className="text-sm text-muted-foreground">Sayfa {page + 1}</span>
        <Button variant="outline" size="sm" disabled={(page + 1) * 50 >= total || loading} onClick={() => { const p = page + 1; setPage(p); load(p, days, status); }}>Sonraki <ChevronRight className="size-4" /></Button>
      </div>
    </div>
  );
}

// ————————————————————————— Geçmiş (senkron kayıtları) —————————————————————————
const ACTION_LABEL: Record<string, string> = {
  "price-stock": "Fiyat/Stok", publish: "Yayınlama", "stock-zero": "Stok Sıfırlama", unpublish: "Yayından Kaldırma", link: "Ürüne Bağlama",
};
const SOURCE_LABEL: Record<string, string> = { "feed-sync": "XML Senkronu", manual: "Manuel", publish: "Yayınlama", adopt: "Devralma" };

function HistoryTab({ channelId }: { channelId: string }) {
  const [rows, setRows] = React.useState<SyncLogRow[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(0);
  const [loading, setLoading] = React.useState(false);

  const load = React.useCallback(async (p: number) => {
    setLoading(true);
    const r = await fetchSyncLogs(channelId, p);
    setLoading(false);
    if (!r.ok) { toast.error(r.error ?? "Geçmiş alınamadı"); return; }
    setRows(r.rows ?? []); setTotal(r.total ?? 0);
  }, [channelId]);
  React.useEffect(() => { load(0); }, [load]);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => load(page)} disabled={loading}>{loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yenile</Button>
        <span className="ml-auto text-sm text-muted-foreground">{total.toLocaleString("tr-TR")} kayıt</span>
      </div>
      <Card><CardContent className="p-0">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-xs text-muted-foreground">
            <th className="p-3">Tarih</th><th className="p-3">İşlem</th><th className="p-3">Barkod</th>
            <th className="p-3 text-right">Fiyat</th><th className="p-3 text-right">Stok</th><th className="p-3">Kaynak</th><th className="p-3">Not / Batch</th>
          </tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">{loading ? "Yükleniyor…" : "Henüz kayıt yok — ilk fiyat/stok senkronunda dolar."}</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="whitespace-nowrap p-3">{new Date(r.createdAt).toLocaleString("tr-TR")}</td>
                <td className="p-3"><Badge variant={r.action === "stock-zero" || r.action === "unpublish" ? "destructive" : r.action === "publish" || r.action === "link" ? "success" : "secondary"}>{ACTION_LABEL[r.action] ?? r.action}</Badge></td>
                <td className="p-3 font-mono text-xs">{r.sku}</td>
                <td className="p-3 text-right tabular-nums">{r.salePrice != null ? money(Number(r.salePrice)) : "—"}</td>
                <td className="p-3 text-right tabular-nums">{r.quantity ?? "—"}</td>
                <td className="p-3 text-xs">{SOURCE_LABEL[r.source] ?? r.source}</td>
                <td className="max-w-[220px] truncate p-3 text-xs text-muted-foreground" title={r.note ?? r.batchId ?? undefined}>{r.note ?? (r.batchId ? `batch: ${r.batchId.slice(0, 12)}…` : "—")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent></Card>
      <div className="flex items-center justify-end gap-2">
        <Button variant="outline" size="sm" disabled={page === 0 || loading} onClick={() => { const p = page - 1; setPage(p); load(p); }}><ChevronLeft className="size-4" /> Önceki</Button>
        <span className="text-sm text-muted-foreground">Sayfa {page + 1}</span>
        <Button variant="outline" size="sm" disabled={(page + 1) * 50 >= total || loading} onClick={() => { const p = page + 1; setPage(p); load(p); }}>Sonraki <ChevronRight className="size-4" /></Button>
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
    const r = await updateMarketplace(channel.id, {
      name: f.name, sellerId: f.sellerId, testMode: f.testMode, status: f.status,
      ...(f.apiKey ? { apiKey: f.apiKey } : {}), ...(f.apiSecret ? { apiSecret: f.apiSecret } : {}),
    });
    setBusy(null);
    if (r.ok) { toast.success("Kaydedildi"); router.refresh(); } else toast.error(r.error ?? "Kaydedilemedi");
  };
  const test = async () => {
    setBusy("test");
    const r = await testMarketplace(channel.id);
    setBusy(null);
    if (r.ok) toast.success("Bağlantı başarılı ✅"); else toast.error(r.error ?? "Bağlantı hatası");
  };
  const del = async () => {
    setBusy("del");
    const r = await deleteMarketplaces([channel.id]);
    setBusy(null);
    if (r.ok) { toast.success("Pazaryeri bağlantısı silindi"); router.push("/marketplaces"); } else toast.error(r.error ?? "Silinemedi");
  };

  return (
    <Card><CardContent className="max-w-xl space-y-4 pt-6">
      <div className="space-y-1.5"><Label>Hesap Adı</Label><Input value={f.name} onChange={(e) => setF((s) => ({ ...s, name: e.target.value }))} /></div>
      <div className="space-y-1.5"><Label>Satıcı ID (Cari ID)</Label><Input value={f.sellerId} onChange={(e) => setF((s) => ({ ...s, sellerId: e.target.value }))} className="font-mono" /></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label>API Key</Label><Input value={f.apiKey} onChange={(e) => setF((s) => ({ ...s, apiKey: e.target.value }))} placeholder={channel.apiKey ? "•••• (değiştirmek için yazın)" : ""} className="font-mono" autoComplete="off" /></div>
        <div className="space-y-1.5"><Label>API Secret</Label><Input type="password" value={f.apiSecret} onChange={(e) => setF((s) => ({ ...s, apiSecret: e.target.value }))} placeholder={channel.hasSecret ? "•••• (değiştirmek için yazın)" : ""} className="font-mono" autoComplete="new-password" /></div>
      </div>
      <div className="flex items-center justify-between rounded-lg border p-3">
        <div className="text-sm font-medium">Stage (Test) Ortamı</div>
        <Switch checked={f.testMode} onCheckedChange={(v) => setF((s) => ({ ...s, testMode: v }))} />
      </div>
      <div className="flex items-center justify-between rounded-lg border p-3">
        <div className="text-sm font-medium">Aktif</div>
        <Switch checked={f.status} onCheckedChange={(v) => setF((s) => ({ ...s, status: v }))} />
      </div>
      <div className="flex justify-between gap-2 pt-2">
        <Button variant="destructive" onClick={() => setDelOpen(true)} disabled={busy !== null}><Trash2 className="size-4" /> Bağlantıyı Sil</Button>
        <div className="flex gap-2">
          <Button variant="outline" onClick={test} disabled={busy !== null}>{busy === "test" ? <Loader2 className="size-4 animate-spin" /> : <PlugZap className="size-4" />} Test Et</Button>
          <Button onClick={save} disabled={busy !== null}>{busy === "save" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet</Button>
        </div>
      </div>
      <Modal open={delOpen} onClose={() => setDelOpen(false)} title="Pazaryeri Bağlantısını Sil">
        <div className="space-y-3">
          <p className="text-sm">Bu pazaryeri bağlantısı ve buna bağlı yayın kayıtları silinir. <strong>Pazaryerindeki ürünlerinize dokunulmaz.</strong></p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDelOpen(false)}>Vazgeç</Button>
            <Button variant="destructive" onClick={del} disabled={busy === "del"}>Sil</Button>
          </div>
        </div>
      </Modal>
    </CardContent></Card>
  );
}
