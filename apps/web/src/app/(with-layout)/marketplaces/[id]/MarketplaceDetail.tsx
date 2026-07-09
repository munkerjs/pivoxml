"use client";
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Loader2, PlugZap, RefreshCw, Save, Trash2, ChevronLeft, ChevronRight, ExternalLink, Boxes, GitMerge, Calculator, ClipboardList, History as HistoryIcon, Settings as SettingsIcon, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { Modal } from "@/components/ui/Modal";
import { Offcanvas } from "@/components/ui/Offcanvas";
import { RangeSlider } from "@/components/ui/RangeSlider";
import { Plus, PackageSearch, SlidersHorizontal, Upload, FileText, Sparkles, Coins } from "lucide-react";
import type { MpProduct, MpOrder, MpCategory } from "@/lib/marketplace/types";
import { testMarketplace, updateMarketplace, deleteMarketplaces, fetchMpProducts, fetchMpOrders, fetchSyncLogsGrid, deleteSyncLogsAction, clearSyncLogsAction, listPublishTargets, getPublishFacets, listCommissionsAction, saveCommissionAction, deleteCommissionAction, deleteCommissionsAction, setCommissionRateForIdsAction, bulkSaveCommissionsAction, importCommissionsFromText, importCommissionsFromPdf, importAllCategoriesAction, searchMpCategories, getMpProductProfit, updateMpProductMarkup, bulkUnpublishMp, type MpProductProfit } from "../actions";
import { BulkMargin } from "./BulkMargin";
import type { SyncLogRow, SyncLogFilter, MscPublishTarget, PublishTargetFilter, PublishFilterFacets, CommissionRow } from "@velocity/db";
import { confirmDialog } from "@/lib/confirm";
import type { ParsedCommission } from "@/lib/marketplace/commissionImport";
import { DataGrid, type DataGridQuery } from "@/components/common/DataGrid";
import type { ColumnDef } from "@tanstack/react-table";
import { ReconcileTab } from "../../channels/[id]/ReconcileTab";
import { TrendyolPublish } from "../../msc/[id]/TrendyolPublish";

export interface MpChannelView { id: string; name: string; type: string; sellerId: string | null; testMode: boolean; status: boolean; hasSecret: boolean; apiKey: string | null }

const money = (n: number, cur = "TRY") => n.toLocaleString("tr-TR", { maximumFractionDigits: 2 }) + (cur === "TRY" ? " ₺" : ` ${cur}`);
const MP_TYPE_LABEL: Record<string, string> = { trendyol: "Trendyol", hepsiburada: "Hepsiburada", n11: "N11" };
// Ayarlar formundaki kimlik alan etiketleri (registry'yi client'a bundle etmemek için burada tekrar).
const MP_CRED_META: Record<string, { sellerIdLabel: string; keyLabel: string; secretLabel: string; singleKey: boolean }> = {
  trendyol: { sellerIdLabel: "Satıcı ID (Cari ID)", keyLabel: "API Key", secretLabel: "API Secret", singleKey: false },
  hepsiburada: { sellerIdLabel: "Mağaza ID (Merchant ID)", keyLabel: "User-Agent (Geliştirici Kullanıcı Adı · ör. liderkirtasiye_dev)", secretLabel: "Secret Key (Şifre)", singleKey: false },
  n11: { sellerIdLabel: "Mağaza ID", keyLabel: "App Key", secretLabel: "App Secret", singleKey: false },
};

const STATUS_OPTS = [
  { value: "Created", label: "Yeni" }, { value: "Picking", label: "Hazırlanıyor" }, { value: "Invoiced", label: "Faturalandı" },
  { value: "Shipped", label: "Kargoda" }, { value: "Delivered", label: "Teslim Edildi" }, { value: "Cancelled", label: "İptal" },
];
const statusTone = (s: string): "success" | "secondary" | "destructive" | "outline" =>
  s === "Delivered" ? "success" : ["Cancelled", "UnDelivered", "Returned", "UnSupplied"].includes(s) ? "destructive" : ["Created", "Picking"].includes(s) ? "outline" : "secondary";
const statusLabel = (s: string) => STATUS_OPTS.find((o) => o.value === s)?.label ?? s;

type SectionId = "products" | "orders" | "reconcile" | "commission" | "history" | "settings";
const NAV: { group: string; items: { id: SectionId; label: string; icon: typeof Boxes }[] }[] = [
  { group: "Katalog", items: [
    { id: "products", label: "Ürünler", icon: Boxes },
    { id: "reconcile", label: "Devralma", icon: GitMerge },
    { id: "commission", label: "Komisyon Hesabı", icon: Calculator },
  ] },
  { group: "Sipariş & Kayıt", items: [
    { id: "orders", label: "Siparişler", icon: ClipboardList },
    { id: "history", label: "Geçmiş", icon: HistoryIcon },
  ] },
  { group: "Yönetim", items: [
    { id: "settings", label: "Ayarlar", icon: SettingsIcon },
  ] },
];

export function MarketplaceDetail({ channel }: { channel: MpChannelView }) {
  const [active, setActive] = React.useState<SectionId>("products");
  const mpLabel = MP_TYPE_LABEL[channel.type] ?? channel.type;
  return (
    <div className="mx-auto max-w-7xl">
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

      {/* Mobil: yatay kaydırmalı sekme şeridi (accordion dikeyde çok yer kaplıyor) */}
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
        {/* Masaüstü: sol accordion menü */}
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

        {/* Sağ içerik */}
        <div className="min-w-0">
          {active === "products" && <ProductsTab channelId={channel.id} mpType={channel.type} mpLabel={mpLabel} />}
          {active === "orders" && <OrdersTab channelId={channel.id} />}
          {active === "reconcile" && <ReconcileTab channelId={channel.id} />}
          {active === "commission" && <CommissionTab channelId={channel.id} mpType={channel.type} mpLabel={mpLabel} />}
          {active === "history" && <HistoryTab channelId={channel.id} />}
          {active === "settings" && <SettingsTab channel={channel} />}
        </div>
      </div>
    </div>
  );
}

// ————————————————————————— Komisyon Hesabı + Oranları —————————————————————————
export function CommissionTab({ channelId, mpType, mpLabel }: { channelId: string; mpType: string; mpLabel: string }) {
  const [category, setCategory] = React.useState("");
  const [salePrice, setSalePrice] = React.useState("100");
  const [commission, setCommission] = React.useState("15");
  const [autoRate, setAutoRate] = React.useState<number | null>(null);
  const [cargo, setCargo] = React.useState("0");
  const [service, setService] = React.useState("0");
  const [cost, setCost] = React.useState("0");
  const [cats, setCats] = React.useState<CommissionRow[]>([]);

  // Kayıtlı kategori komisyonlarını yükle (selectbox + otomatik oran) — pazaryeri türüne göre.
  React.useEffect(() => { listCommissionsAction(mpType).then((r) => { if (r.ok) setCats(r.rows ?? []); }); }, [mpType]);

  // Kategori seçilince o kategorinin kayıtlı komisyon oranını uygula.
  const pickCategory = (v: string) => {
    setCategory(v);
    const row = cats.find((c) => c.category === v);
    if (row) { setAutoRate(row.rate); setCommission(String(row.rate)); } else setAutoRate(null);
  };

  const n = (v: string) => parseFloat(v.replace(",", ".")) || 0;
  const sale = n(salePrice), comPct = n(commission), cargoC = n(cargo), svc = n(service), c = n(cost);
  const comAmt = sale * comPct / 100;
  const payout = sale - (comAmt + cargoC + svc);
  const profit = payout - c;
  const margin = sale > 0 ? (profit / sale) * 100 : 0;

  const Row = ({ label, val, tone }: { label: string; val: number; tone?: "neg" | "pos" }) => (
    <div className="flex items-center justify-between border-b py-2 text-sm last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className={`tabular-nums font-medium ${tone === "neg" ? "text-destructive" : tone === "pos" ? "text-emerald-600" : ""}`}>{money(val)}</span>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardContent className="space-y-3 pt-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold"><Calculator className="size-4 text-primary" /> Komisyon & Net Kazanç Hesabı</h3>
          <div className="space-y-1.5">
            <Label className="text-xs">Kategori <span className="font-normal text-muted-foreground">(seçilince kayıtlı oran uygulanır)</span></Label>
            <SearchSelect value={category} onChange={pickCategory} allLabel="Kategori seçin…"
              options={cats.map((c) => ({ value: c.category, label: `${c.category} · %${c.rate}` }))} />
            {cats.length === 0 && <p className="text-[11px] text-amber-600">⚠ Henüz kayıtlı kategori yok — aşağıdaki &quot;Kategori Komisyon Oranları&quot; bölümünden ekleyin.</p>}
            {autoRate != null && <p className="text-[11px] text-emerald-600">Kayıtlı komisyon oranı uygulandı: %{autoRate}</p>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Satış Fiyatı (KDV dahil ₺)"><Input type="number" min="0" step="0.01" value={salePrice} onChange={(e) => setSalePrice(e.target.value)} /></Field>
            <Field label="Komisyon Oranı (%)"><Input type="number" min="0" step="0.1" value={commission} onChange={(e) => { setCommission(e.target.value); setAutoRate(null); }} /></Field>
            <Field label="Kargo / Desi Bedeli (₺)"><Input type="number" min="0" step="0.01" value={cargo} onChange={(e) => setCargo(e.target.value)} /></Field>
            <Field label="Hizmet / İşlem Bedeli (₺)"><Input type="number" min="0" step="0.01" value={service} onChange={(e) => setService(e.target.value)} /></Field>
            <Field label="Ürün Maliyeti (₺, opsiyonel)"><Input type="number" min="0" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} /></Field>
          </div>
        </CardContent></Card>

        <Card><CardContent className="pt-6">
          <h3 className="mb-3 text-sm font-semibold">Sonuç</h3>
          <Row label="Satış Fiyatı" val={sale} />
          <Row label={`Komisyon (%${comPct})`} val={-comAmt} tone="neg" />
          <Row label="Kargo / Desi" val={-cargoC} tone="neg" />
          <Row label="Hizmet Bedeli" val={-svc} tone="neg" />
          <div className="flex items-center justify-between border-y-2 py-2 text-sm font-semibold">
            <span>Eline Geçen</span><span className="tabular-nums">{money(payout)}</span>
          </div>
          {c > 0 && <Row label="Ürün Maliyeti" val={-c} tone="neg" />}
          <div className="mt-2 flex items-center justify-between rounded-lg bg-muted/50 px-3 py-3">
            <span className="text-sm font-medium">Net Kâr</span>
            <span className={`text-lg font-bold tabular-nums ${profit >= 0 ? "text-emerald-600" : "text-destructive"}`}>{money(profit)} · %{margin.toFixed(1)}</span>
          </div>
        </CardContent></Card>
      </div>

      <CommissionRates channelId={channelId} mpType={mpType} mpLabel={mpLabel} />
    </div>
  );
}

// ————————————————————————— Kategori Komisyon Oranları (yönetim + Trendyol çek + PDF/AI içe aktarma) —————————————————————————
function CommissionRates({ channelId, mpType, mpLabel }: { channelId: string; mpType: string; mpLabel: string }) {
  const [rows, setRows] = React.useState<CommissionRow[]>([]);
  const [newCat, setNewCat] = React.useState("");
  const [newRate, setNewRate] = React.useState("");
  const [catHits, setCatHits] = React.useState<MpCategory[]>([]);
  const [importOpen, setImportOpen] = React.useState(false);
  const [pulling, setPulling] = React.useState(false);
  const [q, setQ] = React.useState("");
  const [editing, setEditing] = React.useState<{ id: string; value: string } | null>(null);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [bulkRate, setBulkRate] = React.useState("");
  const [bulkBusy, setBulkBusy] = React.useState(false);

  const load = React.useCallback(async () => { const r = await listCommissionsAction(mpType); if (r.ok) setRows(r.rows ?? []); }, [mpType]);
  React.useEffect(() => { load(); }, [load]);

  const toggleOne = (id: string) => setSelected((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const bulkDelete = async () => {
    const ids = [...selected];
    if (ids.length === 0) return;
    if (!(await confirmDialog({ text: `${ids.length} komisyon kaydı silinsin mi?`, danger: true, confirmText: "Sil" }))) return;
    setRows((c) => c.filter((r) => !selected.has(r.id)));
    setSelected(new Set());
    const r = await deleteCommissionsAction(ids);
    if (!r.ok) { toast.error(r.error ?? "Silinemedi"); load(); } else toast.success(`${r.deleted} kayıt silindi.`);
  };

  const bulkAssign = async () => {
    const ids = [...selected];
    const val = parseFloat(bulkRate.replace(",", ".")) || 0;
    if (ids.length === 0) return;
    setBulkBusy(true);
    const r = await setCommissionRateForIdsAction(ids, val);
    setBulkBusy(false);
    if (!r.ok) { toast.error(r.error ?? "Atanamadı"); return; }
    setRows((c) => c.map((row) => (selected.has(row.id) ? { ...row, rate: val } : row)));
    toast.success(`${r.updated} kayda %${val} komisyon atandı.`);
    setBulkOpen(false); setBulkRate(""); setSelected(new Set());
  };

  // Komisyon oranını satır içinde düzenle (çift tık) → aynı kategoriyi yeni oranla kaydet (upsert).
  const commitEdit = async () => {
    if (!editing) return;
    const row = rows.find((r) => r.id === editing.id);
    const val = parseFloat(editing.value.replace(",", ".")) || 0;
    setEditing(null);
    if (!row || val === row.rate) return;
    setRows((c) => c.map((r) => (r.id === editing.id ? { ...r, rate: val } : r)));
    const r = await saveCommissionAction(row.category, val, mpType);
    if (!r.ok) { toast.error(r.error ?? "Güncellenemedi"); load(); } else toast.success("Komisyon güncellendi.");
  };

  // Kategori adı yazınca Trendyol'dan öner (debounce).
  React.useEffect(() => {
    if (newCat.trim().length < 2) { setCatHits([]); return; }
    const h = setTimeout(async () => { const r = await searchMpCategories(channelId, newCat); if (r.ok) setCatHits((r.items ?? []).slice(0, 8)); }, 350);
    return () => clearTimeout(h);
  }, [newCat, channelId]);

  const add = async () => {
    if (!newCat.trim()) return;
    const r = await saveCommissionAction(newCat, parseFloat(newRate.replace(",", ".")) || 0, mpType);
    if (r.ok) { setNewCat(""); setNewRate(""); setCatHits([]); toast.success("Eklendi."); load(); } else toast.error(r.error ?? "Eklenemedi");
  };
  const del = async (id: string) => { setRows((c) => c.filter((x) => x.id !== id)); await deleteCommissionAction(id); };
  const pullAll = async () => {
    setPulling(true);
    const r = await importAllCategoriesAction(channelId);
    setPulling(false);
    if (r.ok) { toast.success(`${r.added} yeni kategori eklendi (toplam ${r.total}). Komisyonlarını yanlarına yazın.`); load(); }
    else toast.error(r.error ?? "Kategoriler çekilemedi");
  };

  const matched = q.trim() ? rows.filter((r) => r.category.toLocaleLowerCase("tr").includes(q.trim().toLocaleLowerCase("tr"))) : rows;
  const filtered = matched.slice(0, 200); // binlerce kategori çekilince render'ı sınırla (donmasın); fazlası için arayın

  // Seçim (görünen/filtrelenmiş satırlar üzerinden).
  const allSelected = filtered.length > 0 && filtered.every((r) => selected.has(r.id));
  const someSelected = filtered.some((r) => selected.has(r.id));
  const toggleAll = () => setSelected((p) => {
    const n = new Set(p);
    if (allSelected) filtered.forEach((r) => n.delete(r.id)); else filtered.forEach((r) => n.add(r.id));
    return n;
  });

  return (
    <Card><CardContent className="space-y-3 pt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><FileText className="size-4 text-primary" /> Kategori Komisyon Oranları <Badge variant="secondary">{rows.length}</Badge></h3>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={pullAll} disabled={pulling}>{pulling ? <Loader2 className="size-4 animate-spin" /> : <PackageSearch className="size-4" />} {mpLabel} Kategorilerini Çek</Button>
          <Button size="sm" variant="outline" onClick={() => setImportOpen(true)}><Upload className="size-4" /> PDF / Metinden İçe Aktar (AI)</Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{mpLabel} kategori komisyon oranlarını kaydedin; hesaplayıcı kategoriye göre otomatik kullanır. &quot;{mpLabel} Kategorilerini Çek&quot; tüm kategorileri boş komisyonla ekler — siz yalnız oranları yazarsınız.</p>

      <div className="relative flex flex-wrap items-end gap-2 rounded-lg border p-2">
        <div className="relative flex-1 space-y-1">
          <Label className="text-xs">Kategori</Label>
          <Input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder={`Kategori adı (${mpLabel}'dan önerilir)`} className="h-8" />
          {catHits.length > 0 && (
            <div className="absolute z-10 mt-1 max-h-40 w-full overflow-auto rounded-md border bg-popover shadow-md">
              {catHits.map((h) => (
                <button key={h.id} type="button" onClick={() => { setNewCat(h.path); setCatHits([]); }} className="block w-full border-b px-2 py-1.5 text-left text-xs last:border-0 hover:bg-accent">{h.path}</button>
              ))}
            </div>
          )}
        </div>
        <div className="w-24 space-y-1"><Label className="text-xs">Komisyon %</Label><Input type="number" min="0" step="0.1" value={newRate} onChange={(e) => setNewRate(e.target.value)} className="h-8" /></div>
        <Button size="sm" onClick={add}><Plus className="size-4" /> Ekle</Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Kayıtlı kategorilerde ara…" className="h-8 flex-1" />
        {selected.size > 0 && (
          <>
            <span className="text-xs text-muted-foreground">{selected.size} seçili</span>
            <Button size="sm" variant="outline" onClick={() => { setBulkRate(""); setBulkOpen(true); }}><Calculator className="size-4" /> Toplu Komisyon Ata</Button>
            <Button size="sm" variant="outline" className="text-destructive" onClick={bulkDelete}><Trash2 className="size-4" /> Seçilenleri Sil</Button>
          </>
        )}
      </div>

      <div className="max-h-72 overflow-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-background shadow-[inset_0_-1px_0_var(--border)]"><tr className="text-left text-xs text-muted-foreground">
            <th className="w-9 p-2"><input type="checkbox" aria-label="Tümünü seç" className="size-4 cursor-pointer rounded border-input accent-primary" checked={allSelected} ref={(el) => { if (el) el.indeterminate = someSelected && !allSelected; }} onChange={toggleAll} /></th>
            <th className="p-2">Kategori</th><th className="p-2 text-right">Komisyon</th><th className="w-10 p-2" />
          </tr></thead>
          <tbody>
            {filtered.length === 0 && <tr><td colSpan={4} className="p-4 text-center text-muted-foreground">{rows.length === 0 ? `Henüz oran yok. ${mpLabel}'dan çekin, manuel ekleyin veya PDF/metinden içe aktarın.` : "Aramayla eşleşen yok."}</td></tr>}
            {filtered.map((r) => (
              <tr key={r.id} className={`border-t ${selected.has(r.id) ? "bg-primary/5" : ""}`}>
                <td className="p-2"><input type="checkbox" aria-label="Satırı seç" className="size-4 cursor-pointer rounded border-input accent-primary" checked={selected.has(r.id)} onChange={() => toggleOne(r.id)} /></td>
                <td className="break-words p-2">{r.category}</td>
                <td className="p-2 text-right" onDoubleClick={() => setEditing({ id: r.id, value: String(r.rate) })} title="Düzenlemek için çift tıklayın">
                  {editing?.id === r.id ? (
                    <input autoFocus type="number" step="0.1" min="0" value={editing.value}
                      onChange={(e) => setEditing({ id: r.id, value: e.target.value })}
                      onBlur={commitEdit}
                      onKeyDown={(e) => { if (e.key === "Enter") commitEdit(); else if (e.key === "Escape") setEditing(null); }}
                      className="h-7 w-20 rounded border border-input bg-background px-1.5 text-right text-sm tabular-nums" />
                  ) : (
                    <span className="cursor-pointer rounded px-1 tabular-nums font-medium hover:bg-accent">%{r.rate}</span>
                  )}
                </td>
                <td className="p-2"><button onClick={() => del(r.id)} className="text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {matched.length > filtered.length && <p className="text-xs text-muted-foreground">{filtered.length} / {matched.length.toLocaleString("tr-TR")} gösteriliyor — daha fazlası için yukarıdan arayın.</p>}

      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Komisyon Oranlarını İçe Aktar (AI)" className="max-w-2xl">
        <ImportCommissions mpType={mpType} mpLabel={mpLabel} onDone={() => { setImportOpen(false); load(); }} />
      </Modal>

      <Modal open={bulkOpen} onClose={() => setBulkOpen(false)} title="Toplu Komisyon Ata" className="max-w-sm">
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Seçili <strong>{selected.size}</strong> kategoriye aynı komisyon oranı atanacak.</p>
          <div className="space-y-1.5">
            <Label className="text-xs">Komisyon Oranı (%)</Label>
            <Input autoFocus type="number" min="0" step="0.1" value={bulkRate} onChange={(e) => setBulkRate(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") bulkAssign(); }} placeholder="Ör. 15" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setBulkOpen(false)}>Vazgeç</Button>
            <Button size="sm" onClick={bulkAssign} disabled={bulkBusy || bulkRate.trim() === ""}>{bulkBusy ? <Loader2 className="size-4 animate-spin" /> : <Calculator className="size-4" />} Ata</Button>
          </div>
        </div>
      </Modal>
    </CardContent></Card>
  );
}

function ImportCommissions({ onDone, mpType, mpLabel }: { onDone: () => void; mpType: string; mpLabel: string }) {
  const [text, setText] = React.useState("");
  const [rows, setRows] = React.useState<ParsedCommission[] | null>(null);
  const [busy, setBusy] = React.useState<"text" | "pdf" | "save" | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const fromText = async () => {
    setBusy("text");
    const r = await importCommissionsFromText(text);
    setBusy(null);
    if (r.ok) { setRows(r.rows ?? []); if ((r.rows ?? []).length === 0) toast.info("Satır bulunamadı."); } else toast.error(r.error ?? "Hata");
  };
  const fromPdf = async (file: File) => {
    setBusy("pdf");
    const fd = new FormData(); fd.append("pdf", file);
    const r = await importCommissionsFromPdf(fd);
    setBusy(null);
    if (r.ok) { setRows(r.rows ?? []); if ((r.rows ?? []).length === 0) toast.info("Satır bulunamadı."); } else toast.error(r.error ?? "Hata");
  };
  const save = async () => {
    if (!rows?.length) return;
    setBusy("save");
    const r = await bulkSaveCommissionsAction(rows, mpType);
    setBusy(null);
    if (r.ok) { toast.success(`${r.saved} komisyon oranı kaydedildi.`); onDone(); } else toast.error(r.error ?? "Kaydedilemedi");
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">{mpLabel}&apos;un komisyon <strong>PDF</strong>&apos;ini yükleyin ya da tabloyu kopyalayıp aşağıya <strong>yapıştırın</strong>. AI kategori→komisyon çiftlerini çıkarır; onaylayınca kaydedilir.</p>
      <div className="flex flex-wrap gap-2">
        <input ref={fileRef} type="file" accept="application/pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) fromPdf(f); e.currentTarget.value = ""; }} />
        <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={busy !== null}>{busy === "pdf" ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} PDF Yükle</Button>
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} placeholder="…veya komisyon tablosunu buraya yapıştırın" className="w-full rounded-md border border-input bg-background p-2 text-sm" />
      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={fromText} disabled={busy !== null || !text.trim()}>{busy === "text" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Metinden Çıkar</Button>
      </div>

      {rows && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">{rows.length} satır bulundu</span>
            <Button size="sm" onClick={save} disabled={busy !== null || rows.length === 0}>{busy === "save" ? <Loader2 className="size-4 animate-spin" /> : null} Tümünü Kaydet</Button>
          </div>
          <div className="max-h-64 overflow-auto rounded-lg border">
            <table className="w-full text-sm">
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className="border-t first:border-0"><td className="p-2">{r.category}</td><td className="p-2 text-right tabular-nums font-medium">%{r.rate}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label className="text-xs">{label}</Label>{children}</div>;
}

// ————————————————————————— Ürünler —————————————————————————
function ProductsTab({ channelId, mpType, mpLabel }: { channelId: string; mpType: string; mpLabel: string }) {
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [sendMsc, setSendMsc] = React.useState<string | null>(null);
  const [profitFor, setProfitFor] = React.useState<MpProduct | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [rowsRef, setRowsRef] = React.useState<Record<string, MpProduct>>({});
  const [selBarcodes, setSelBarcodes] = React.useState<string[]>([]);
  const [marginOpen, setMarginOpen] = React.useState(false);

  const bulkRemove = async () => {
    if (!(await confirmDialog({ text: `${selBarcodes.length} ürün satıştan kaldırılsın mı (stok 0)?`, danger: true, confirmText: "Kaldır" }))) return;
    const r = await bulkUnpublishMp(channelId, selBarcodes);
    if (r.ok) { toast.success(`${r.removed} ürün satıştan kaldırıldı${r.failed ? `, ${r.failed} başarısız` : ""}.`); setReloadKey((k) => k + 1); } else toast.error(r.error ?? "Başarısız");
  };

  const fetcher = React.useCallback(async (q: DataGridQuery) => {
    const r = await fetchMpProducts(channelId, q.pageIndex, q.pageSize, q.globalFilter || undefined);
    if (!r.ok) { toast.error(r.error ?? "Ürünler alınamadı"); return { rows: [], total: 0 }; }
    const items = r.items ?? [];
    setRowsRef(Object.fromEntries(items.map((p) => [p.barcode + (p.stockCode ?? ""), p])));
    return { rows: items, total: r.total ?? 0 };
  }, [channelId]);

  const columns = React.useMemo<ColumnDef<MpProduct, unknown>[]>(() => [
    { id: "image", header: "Görsel", enableSorting: false, cell: ({ row }) => row.original.imageUrl
      // eslint-disable-next-line @next/next/no-img-element
      ? <img src={row.original.imageUrl} alt="" className="size-10 rounded border object-cover" /> : <div className="size-10 rounded border bg-muted" /> },
    { accessorKey: "title", header: "Ürün", enableSorting: false, cell: ({ row }) => { const p = row.original; return <span className="block max-w-[280px] truncate font-medium" title={p.title}>{p.productUrl ? <a href={p.productUrl} target="_blank" rel="noreferrer" className="hover:underline">{p.title} <ExternalLink className="inline size-3 text-muted-foreground" /></a> : p.title}</span>; } },
    { accessorKey: "barcode", header: "Barkod", enableSorting: false, cell: ({ row }) => <span className="font-mono text-xs">{row.original.barcode}</span> },
    { accessorKey: "stockCode", header: "Stok Kodu", enableSorting: false, cell: ({ row }) => <span className="font-mono text-xs">{row.original.stockCode ?? "—"}</span> },
    { accessorKey: "salePrice", header: "Satış Fiyatı", enableSorting: false, cell: ({ row }) => <span className="tabular-nums">{row.original.salePrice != null ? money(row.original.salePrice) : "—"}</span> },
    { accessorKey: "quantity", header: "Stok", enableSorting: false, cell: ({ row }) => <span className="tabular-nums">{row.original.quantity}</span> },
    { accessorKey: "approved", header: "Durum", enableSorting: false, cell: ({ row }) => row.original.approved ? <Badge variant="success">Onaylı</Badge> : <Badge variant="outline">Onay Bekliyor</Badge> },
    { id: "profit", header: "Kâr", enableSorting: false, cell: ({ row }) => <Button size="sm" variant="outline" onClick={() => setProfitFor(row.original)}><Coins className="size-4" /> Kâr Hesapla</Button> },
  ], []);

  return (
    <div className="space-y-3">
      {/* Ürün seçici */}
      <Modal open={pickerOpen} onClose={() => setPickerOpen(false)} title={`Gönderilecek Ürünü Seç (${mpLabel})`} className="max-w-3xl">
        <ProductPicker channelId={channelId} onPick={(id) => { setPickerOpen(false); setSendMsc(id); }} />
      </Modal>
      {/* Yayın modalı */}
      <Modal open={!!sendMsc} onClose={() => setSendMsc(null)} title={`Pazaryerine Yayınla (${mpLabel})`} className="max-w-4xl">
        {sendMsc && <TrendyolPublish mscId={sendMsc} channelId={channelId} mpType={mpType} providerLabel={mpLabel} onDone={() => { setSendMsc(null); setReloadKey((k) => k + 1); }} onBack={() => { setSendMsc(null); setPickerOpen(true); }} />}
      </Modal>
      {/* Kâr hesabı modalı */}
      <Modal open={!!profitFor} onClose={() => setProfitFor(null)} title={profitFor ? `Kâr Hesabı — ${profitFor.title}` : ""} className="max-w-lg">
        {profitFor && <ProfitCalc channelId={channelId} product={profitFor} onSaved={() => { setProfitFor(null); setReloadKey((k) => k + 1); }} />}
      </Modal>
      {/* Toplu kâr marjı */}
      <Modal open={marginOpen} onClose={() => setMarginOpen(false)} title="Toplu Kâr Marjı Ata" className="max-w-sm">
        <BulkMargin channelId={channelId} skus={selBarcodes} onDone={() => { setMarginOpen(false); setReloadKey((k) => k + 1); }} />
      </Modal>

      <DataGrid<MpProduct>
        columns={columns}
        fetcher={fetcher}
        getRowId={(p) => p.barcode + (p.stockCode ?? "")}
        searchPlaceholder="Barkod ile ara…"
        reloadKey={reloadKey}
        enableColumnToggle
        enableSelection
        onSelectionChange={(ids) => setSelBarcodes(ids.map((id) => rowsRef[id]?.barcode ?? "").filter(Boolean))}
        toolbarLeft={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setPickerOpen(true)}><Plus className="size-4" /> Yeni Ürün Ekle</Button>
            {selBarcodes.length > 0 && <>
              <Button size="sm" variant="outline" onClick={() => setMarginOpen(true)}><Coins className="size-4" /> Toplu Kâr Marjı ({selBarcodes.length})</Button>
              <Button size="sm" variant="outline" className="text-destructive" onClick={bulkRemove}>Satıştan Kaldır</Button>
            </>}
          </div>
        }
      />
    </div>
  );
}

// ————————————————————————— Yayınlanan ürün kâr hesabı —————————————————————————
function ProfitCalc({ channelId, product, onSaved }: { channelId: string; product: MpProduct; onSaved: () => void }) {
  const [profit, setProfit] = React.useState<MpProductProfit | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [markup, setMarkup] = React.useState("0");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    setLoading(true); setError(null);
    getMpProductProfit(channelId, product.barcode).then((r) => {
      if (!alive) return;
      setLoading(false);
      if (!r.ok || !r.profit) { setError(r.error ?? "Kâr hesabı alınamadı."); return; }
      setProfit(r.profit); setMarkup(String(r.profit.markupPct));
    });
    return () => { alive = false; };
  }, [channelId, product.barcode]);

  const fmt = (n: number) => "₺" + n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  if (loading) return <div className="py-8 text-center text-sm text-muted-foreground"><Loader2 className="inline size-4 animate-spin" /> Yükleniyor…</div>;
  if (error || !profit) return <div className="py-6 text-center text-sm text-destructive">{error ?? "Kâr hesabı yapılamadı."}</div>;

  const mk = parseFloat(markup.replace(",", ".")) || 0;
  const listing = profit.cardPrice * (1 + mk / 100);
  const rate = profit.commissionRate ?? 0;
  const comAmt = listing * rate / 100;
  const net = listing - comAmt - profit.netCost;
  const margin = listing > 0 ? (net / listing) * 100 : 0;

  const save = async () => {
    setSaving(true);
    const r = await updateMpProductMarkup(channelId, product.barcode, mk);
    setSaving(false);
    if (!r.ok) { toast.error(r.error ?? "Güncellenemedi"); return; }
    toast.success(`Yeni fiyat ${fmt(r.salePrice ?? listing)} olarak pazaryerine gönderildi.`);
    onSaved();
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div><div className="text-xs text-muted-foreground">Kategori</div><div>{profit.category ?? "—"}</div></div>
        <div><div className="text-xs text-muted-foreground">Net Maliyet</div><div className="tabular-nums">{fmt(profit.netCost)}</div></div>
        <div><div className="text-xs text-muted-foreground">Kart Fiyatı (KDV dahil, marj hariç)</div><div className="tabular-nums">{fmt(profit.cardPrice)}</div></div>
        <div><div className="text-xs text-muted-foreground">Pazaryeri Güncel Fiyat</div><div className="tabular-nums">{product.salePrice != null ? fmt(product.salePrice) : "—"}</div></div>
      </div>

      <div className="space-y-1.5">
        <Label>Pazaryeri Kâr Marjı (%)</Label>
        <Input type="number" step="0.5" value={markup} onChange={(e) => setMarkup(e.target.value)} />
        <p className="text-[11px] text-muted-foreground">Kart fiyatı {fmt(profit.cardPrice)} → yeni liste <strong>{fmt(listing)}</strong></p>
      </div>

      <div className="space-y-1 rounded-md border p-3">
        <div className="flex items-center justify-between border-b py-1 text-sm"><span className="text-muted-foreground">Liste Fiyatı (KDV dahil)</span><span className="font-medium tabular-nums">{fmt(listing)}</span></div>
        <div className="flex items-center justify-between border-b py-1 text-sm">
          <span className="text-muted-foreground">Komisyon {profit.commissionRate != null ? `(%${rate})` : ""}</span>
          {profit.commissionRate != null ? <span className="tabular-nums text-destructive">-{fmt(comAmt)}</span> : <span className="text-[11px] text-amber-600">kategori komisyonu girilmedi</span>}
        </div>
        <div className="flex items-center justify-between border-b py-1 text-sm"><span className="text-muted-foreground">Net Maliyet</span><span className="tabular-nums text-destructive">-{fmt(profit.netCost)}</span></div>
        <div className="flex items-center justify-between rounded-md bg-muted/50 px-2 py-1.5 text-sm">
          <span className="font-medium">Tahmini Net Kâr</span>
          <span className={`font-bold tabular-nums ${net >= 0 ? "text-emerald-600" : "text-destructive"}`}>{fmt(net)} · %{margin.toFixed(1)}</span>
        </div>
      </div>

      <div className="flex justify-end gap-2">
        <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Marjı Uygula & Gönder</Button>
      </div>
    </div>
  );
}

// ————————————————————————— Ürün Seçici (yayınlanan/işlem bekleyenlerden) —————————————————————————
export function ProductPicker({ channelId, onPick }: { channelId: string; onPick: (mscId: string) => void }) {
  const [q, setQ] = React.useState("");
  const [applied, setApplied] = React.useState<PublishTargetFilter>({});     // uygulanmış offcanvas filtreleri
  const [draft, setDraft] = React.useState<PublishTargetFilter>({});          // offcanvas taslak
  const [items, setItems] = React.useState<MscPublishTarget[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [hasMore, setHasMore] = React.useState(true);
  const [facets, setFacets] = React.useState<PublishFilterFacets | null>(null);
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const loadingRef = React.useRef(false);

  const effFilter = React.useMemo<PublishTargetFilter>(() => ({ ...applied, q: q.trim() || undefined }), [applied, q]);

  const load = React.useCallback(async (reset: boolean, filter: PublishTargetFilter) => {
    if (loadingRef.current) return;
    loadingRef.current = true; setLoading(true);
    const offset = reset ? 0 : items.length;
    const r = await listPublishTargets(channelId, filter, offset);
    loadingRef.current = false; setLoading(false);
    if (!r.ok) { toast.error(r.error ?? "Ürünler alınamadı"); return; }
    const got = r.items ?? [];
    setItems((cur) => (reset ? got : [...cur, ...got]));
    setHasMore(got.length === 30);
  }, [channelId, items.length]);

  React.useEffect(() => { getPublishFacets().then((r) => { if (r.ok) setFacets(r.facets ?? null); }); }, []);
  // Arama/filtre değişince baştan yükle (debounce).
  React.useEffect(() => {
    const h = setTimeout(() => load(true, effFilter), 300);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effFilter]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el || loadingRef.current || !hasMore) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 120) load(false, effFilter);
  };

  const activeCount = Object.entries(applied).filter(([, v]) => v != null && v !== "").length;
  const facetOpts = (arr: string[]) => arr.map((v) => ({ value: v, label: v }));

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <PackageSearch className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ürün adı / SKU / barkod ara…" className="pl-8" />
        </div>
        <Button variant="outline" onClick={() => { setDraft(applied); setFiltersOpen(true); }}>
          <SlidersHorizontal className="size-4" /> Filtreler{activeCount > 0 && <Badge variant="secondary" className="ml-1">{activeCount}</Badge>}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Bu kanalda zaten yayında olanlar listelenmez. <strong>Konum</strong> = ürünün yayında olduğu diğer kanallar.</p>

      <div ref={scrollRef} onScroll={onScroll} className="max-h-[55vh] space-y-1.5 overflow-auto pr-1">
        {items.map((it) => (
          <div key={it.id} className="flex items-center gap-3 rounded-lg border p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {it.image ? <img src={it.image} alt="" className="size-12 shrink-0 rounded border object-cover" /> : <div className="size-12 shrink-0 rounded border bg-muted" />}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{it.name}</p>
              <p className="text-xs text-muted-foreground">{it.sku || "SKU yok"}{it.barcode && ` · ${it.barcode}`} · stok {it.stock}{it.brand && ` · ${it.brand}`}</p>
              <div className="mt-1 flex flex-wrap items-center gap-1">
                {it.category && <Badge variant="outline" className="text-[10px]">{it.category}</Badge>}
                {it.locations.length > 0
                  ? it.locations.map((loc) => <Badge key={loc} variant="secondary" className="text-[10px]">📍 {loc}</Badge>)
                  : <span className="text-[10px] text-muted-foreground">Havuzda / işlem bekliyor</span>}
              </div>
            </div>
            <Button size="sm" onClick={() => onPick(it.id)}>Seç & Gönder</Button>
          </div>
        ))}
        {loading && <div className="py-4 text-center text-sm text-muted-foreground"><Loader2 className="inline size-4 animate-spin" /> Yükleniyor…</div>}
        {!loading && items.length === 0 && <div className="py-6 text-center text-sm text-muted-foreground">Ürün bulunamadı.</div>}
        {!loading && !hasMore && items.length > 0 && <div className="py-3 text-center text-xs text-muted-foreground">Tüm sonuçlar yüklendi.</div>}
      </div>

      {/* Filtre offcanvas */}
      <Offcanvas open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Ürün Filtreleri"
        footer={
          <div className="flex justify-between gap-2">
            <Button variant="outline" onClick={() => { setDraft({}); setApplied({}); setFiltersOpen(false); }}>Temizle</Button>
            <Button onClick={() => { setApplied(draft); setFiltersOpen(false); }}>Uygula</Button>
          </div>
        }>
        <div className="space-y-4">
          <FilterField label="Marka">
            <SearchSelect value={draft.brand ?? ""} onChange={(v) => setDraft((d) => ({ ...d, brand: v || undefined }))} allLabel="Tümü" options={facetOpts(facets?.brands ?? [])} />
          </FilterField>
          <FilterField label="Kategori">
            <SearchSelect value={draft.category ?? ""} onChange={(v) => setDraft((d) => ({ ...d, category: v || undefined }))} allLabel="Tümü" options={facetOpts(facets?.categories ?? [])} />
          </FilterField>
          <FilterField label="Tedarikçi">
            <SearchSelect value={draft.supplierId ?? ""} onChange={(v) => setDraft((d) => ({ ...d, supplierId: v || undefined, feedId: undefined }))} allLabel="Tümü" options={(facets?.suppliers ?? []).map((s) => ({ value: s.id, label: s.name }))} />
          </FilterField>
          <FilterField label="Feed">
            <SearchSelect value={draft.feedId ?? ""} onChange={(v) => setDraft((d) => ({ ...d, feedId: v || undefined }))} allLabel="Tümü"
              options={(facets?.feeds ?? []).filter((f) => !draft.supplierId || f.supplierId === draft.supplierId).map((f) => ({ value: f.id, label: f.name }))} />
          </FilterField>
          <FilterField label="Site (üründe yayında)">
            <SearchSelect value={draft.siteChannelId ?? ""} onChange={(v) => setDraft((d) => ({ ...d, siteChannelId: v || undefined }))} allLabel="Tümü" options={(facets?.sites ?? []).map((s) => ({ value: s.id, label: s.name }))} />
          </FilterField>
          <div className="grid grid-cols-2 gap-3">
            <FilterField label="Para Birimi">
              <SearchSelect value={draft.currency ?? ""} onChange={(v) => setDraft((d) => ({ ...d, currency: v || undefined }))} allLabel="Tümü" options={facetOpts(facets?.currencies ?? [])} />
            </FilterField>
            <FilterField label="KDV Oranı">
              <SearchSelect value={draft.vat ?? ""} onChange={(v) => setDraft((d) => ({ ...d, vat: v || undefined }))} allLabel="Tümü" options={(facets?.vats ?? []).map((v) => ({ value: v, label: `%${v}` }))} />
            </FilterField>
          </div>
          {facets && facets.priceBounds.max > facets.priceBounds.min && (
            <FilterField label={`Fiyat Aralığı (₺${(draft.minPrice ?? facets.priceBounds.min).toLocaleString("tr-TR")} – ₺${(draft.maxPrice ?? facets.priceBounds.max).toLocaleString("tr-TR")})`}>
              <div className="px-1 pt-2">
                <RangeSlider min={facets.priceBounds.min} max={facets.priceBounds.max}
                  value={[draft.minPrice ?? facets.priceBounds.min, draft.maxPrice ?? facets.priceBounds.max]}
                  onChange={([lo, hi]) => setDraft((d) => ({ ...d, minPrice: lo <= facets.priceBounds.min ? undefined : lo, maxPrice: hi >= facets.priceBounds.max ? undefined : hi }))} />
              </div>
            </FilterField>
          )}
          <div className="grid grid-cols-3 gap-3">
            <FilterField label="Min. Stok"><Input type="number" min="0" value={draft.minStock ?? ""} onChange={(e) => setDraft((d) => ({ ...d, minStock: e.target.value === "" ? undefined : Number(e.target.value) }))} /></FilterField>
            <FilterField label="Maks. Stok"><Input type="number" min="0" value={draft.maxStock ?? ""} onChange={(e) => setDraft((d) => ({ ...d, maxStock: e.target.value === "" ? undefined : Number(e.target.value) }))} /></FilterField>
            <FilterField label="Min. Sipariş"><Input type="number" min="0" value={draft.minOrder ?? ""} onChange={(e) => setDraft((d) => ({ ...d, minOrder: e.target.value === "" ? undefined : Number(e.target.value) }))} /></FilterField>
          </div>
        </div>
      </Offcanvas>
    </div>
  );
}

function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label className="text-xs">{label}</Label>{children}</div>;
}

// ————————————————————————— Siparişler —————————————————————————
function OrdersTab({ channelId }: { channelId: string }) {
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

      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail ? `Sipariş ${detail.orderNumber}` : ""} className="max-w-2xl">
        {detail && <OrderDetail order={detail} />}
      </Modal>
    </div>
  );
}

function OrderDetail({ order }: { order: MpOrder }) {
  const date = order.orderDate ? (order.orderDate instanceof Date ? order.orderDate : new Date(order.orderDate)).toLocaleString("tr-TR") : "—";
  const itemsTotal = order.lines.reduce((s, l) => s + l.price * l.quantity, 0);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
        <div><div className="text-xs text-muted-foreground">Durum</div><Badge variant={statusTone(order.status)}>{statusLabel(order.status)}</Badge></div>
        <div><div className="text-xs text-muted-foreground">Tarih</div><div>{date}</div></div>
        <div><div className="text-xs text-muted-foreground">Müşteri</div><div>{order.customer || "—"}</div></div>
        <div><div className="text-xs text-muted-foreground">Kargo Takip No</div><div className="font-mono text-xs">{order.cargoTrackingNumber ?? "—"}</div></div>
        <div><div className="text-xs text-muted-foreground">Kargo Firması</div><div>{order.cargoProvider ?? "—"}</div></div>
        <div><div className="text-xs text-muted-foreground">Toplam Tutar</div><div className="font-semibold">{money(order.totalPrice, order.currency)}</div></div>
      </div>
      <div>
        <div className="mb-2 text-sm font-medium">Ürünler</div>
        <Card><CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[520px] text-sm">
            <thead><tr className="border-b text-left text-xs text-muted-foreground">
              <th className="p-2.5">Ürün</th><th className="p-2.5">Barkod</th><th className="p-2.5 text-right">Adet</th>
              <th className="p-2.5 text-right">Birim Fiyat</th><th className="p-2.5 text-right">Tutar</th>
            </tr></thead>
            <tbody>
              {order.lines.map((l, i) => (
                <tr key={i} className="border-b last:border-0">
                  <td className="p-2.5" title={l.productName}>{l.productName}</td>
                  <td className="p-2.5 font-mono text-xs">{l.barcode ?? "—"}</td>
                  <td className="p-2.5 text-right tabular-nums">{l.quantity}</td>
                  <td className="p-2.5 text-right tabular-nums">{money(l.price, order.currency)}</td>
                  <td className="p-2.5 text-right font-medium tabular-nums">{money(l.price * l.quantity, order.currency)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="border-t"><td className="p-2.5 text-right font-medium" colSpan={4}>Ürünler Toplamı</td><td className="p-2.5 text-right font-semibold tabular-nums">{money(itemsTotal, order.currency)}</td></tr></tfoot>
          </table>
        </CardContent></Card>
      </div>
    </div>
  );
}

// ————————————————————————— Geçmiş (senkron kayıtları — DataGrid) —————————————————————————
const ACTION_LABEL: Record<string, string> = {
  "price-stock": "Fiyat/Stok", publish: "Yayınlama", "stock-zero": "Stok Sıfırlama", unpublish: "Yayından Kaldırma", link: "Ürüne Bağlama", error: "Hata",
};
const SOURCE_LABEL: Record<string, string> = { "feed-sync": "XML Senkronu", manual: "Manuel", publish: "Yayınlama", adopt: "Devralma", reprice: "Repricing" };
const ACTION_OPTS = Object.entries(ACTION_LABEL).map(([value, label]) => ({ value, label }));
const SOURCE_OPTS = Object.entries(SOURCE_LABEL).map(([value, label]) => ({ value, label }));

function HistoryTab({ channelId }: { channelId: string }) {
  const [actionDraft, setActionDraft] = React.useState("");
  const [sourceDraft, setSourceDraft] = React.useState("");
  const [filter, setFilter] = React.useState<SyncLogFilter>({});
  const [reloadKey, setReloadKey] = React.useState(0);

  const fetcher = React.useCallback((q: DataGridQuery) => fetchSyncLogsGrid(channelId, q, filter), [channelId, filter]);

  const columns = React.useMemo<ColumnDef<SyncLogRow, unknown>[]>(() => [
    { accessorKey: "createdAt", header: "Tarih", cell: ({ row }) => <span className="whitespace-nowrap text-muted-foreground">{new Date(row.original.createdAt).toLocaleString("tr-TR")}</span> },
    { accessorKey: "action", header: "İşlem", enableSorting: false, cell: ({ row }) => { const a = row.original.action; return <Badge variant={a === "stock-zero" || a === "unpublish" || a === "error" ? "destructive" : a === "publish" || a === "link" ? "success" : "secondary"}>{ACTION_LABEL[a] ?? a}</Badge>; } },
    { accessorKey: "sku", header: "Barkod", enableSorting: false, cell: ({ row }) => <span className="font-mono text-xs">{row.original.sku}</span> },
    { accessorKey: "salePrice", header: "Fiyat", enableSorting: false, cell: ({ row }) => <span className="tabular-nums">{row.original.salePrice != null ? money(Number(row.original.salePrice)) : "—"}</span> },
    { accessorKey: "quantity", header: "Stok", enableSorting: false, cell: ({ row }) => <span className="tabular-nums">{row.original.quantity ?? "—"}</span> },
    { accessorKey: "source", header: "Kaynak", enableSorting: false, cell: ({ row }) => <span className="text-xs">{SOURCE_LABEL[row.original.source] ?? row.original.source}</span> },
    { accessorKey: "note", header: "Not / Batch", enableSorting: false, cell: ({ row }) => { const r = row.original; return <span className="block max-w-[240px] truncate text-xs text-muted-foreground" title={r.note ?? r.batchId ?? undefined}>{r.note ?? (r.batchId ? `batch: ${r.batchId.slice(0, 12)}…` : "—")}</span>; } },
  ], []);

  const clearAll = async () => {
    if (!window.confirm("Bu kanalın TÜM senkron geçmişini silmek istiyor musunuz?")) return;
    const r = await clearSyncLogsAction(channelId);
    if (r.ok) { toast.success(`${r.cleared} kayıt silindi.`); setReloadKey((k) => k + 1); } else toast.error(r.error ?? "Silinemedi");
  };

  const filtersSlot = (
    <div className="space-y-3">
      <div className="space-y-1.5"><Label className="text-xs">İşlem</Label><SearchSelect value={actionDraft} onChange={setActionDraft} allLabel="Tümü" options={ACTION_OPTS} /></div>
      <div className="space-y-1.5"><Label className="text-xs">Kaynak</Label><SearchSelect value={sourceDraft} onChange={setSourceDraft} allLabel="Tümü" options={SOURCE_OPTS} /></div>
    </div>
  );

  return (
    <DataGrid<SyncLogRow>
      columns={columns}
      fetcher={fetcher}
      getRowId={(r) => r.id}
      searchPlaceholder="Barkod / not ara…"
      reloadKey={reloadKey}
      enableSelection
      enableColumnToggle
      bulkActions={[{ label: "Seçilenleri Sil", confirm: "Seçili kayıtlar silinsin mi?", run: async (ids) => { const r = await deleteSyncLogsAction(ids); if (r.ok) { toast.success("Silindi."); setReloadKey((k) => k + 1); } else toast.error(r.error ?? "Silinemedi"); } }]}
      toolbarLeft={<Button variant="outline" size="sm" className="text-destructive" onClick={clearAll}><Trash2 className="size-4" /> Tümünü Temizle</Button>}
      filtersSlot={filtersSlot}
      activeFilterCount={(filter.action ? 1 : 0) + (filter.source ? 1 : 0)}
      onApplyFilters={() => setFilter({ action: actionDraft || undefined, source: sourceDraft || undefined })}
      onClearFilters={() => { setActionDraft(""); setSourceDraft(""); setFilter({}); }}
    />
  );
}

// ————————————————————————— Ayarlar —————————————————————————
function SettingsTab({ channel }: { channel: MpChannelView }) {
  const router = useRouter();
  const [f, setF] = React.useState({ name: channel.name, sellerId: channel.sellerId ?? "", apiKey: "", apiSecret: "", testMode: channel.testMode, status: channel.status });
  const [busy, setBusy] = React.useState<"save" | "test" | "del" | null>(null);
  const [delOpen, setDelOpen] = React.useState(false);
  const cm = MP_CRED_META[channel.type] ?? { sellerIdLabel: "Satıcı ID", keyLabel: "API Key", secretLabel: "API Secret", singleKey: false };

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
      <div className="space-y-1.5"><Label>{cm.sellerIdLabel}</Label><Input value={f.sellerId} onChange={(e) => setF((s) => ({ ...s, sellerId: e.target.value }))} className="font-mono" /></div>
      {cm.singleKey ? (
        <div className="space-y-1.5"><Label>{cm.secretLabel}</Label><Input type="password" value={f.apiSecret} onChange={(e) => setF((s) => ({ ...s, apiSecret: e.target.value }))} placeholder={channel.hasSecret ? "•••• (değiştirmek için yazın)" : ""} className="font-mono" autoComplete="new-password" /></div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5"><Label>{cm.keyLabel}</Label><Input value={f.apiKey} onChange={(e) => setF((s) => ({ ...s, apiKey: e.target.value }))} placeholder={channel.apiKey ? "•••• (değiştirmek için yazın)" : ""} className="font-mono" autoComplete="off" /></div>
          <div className="space-y-1.5"><Label>{cm.secretLabel}</Label><Input type="password" value={f.apiSecret} onChange={(e) => setF((s) => ({ ...s, apiSecret: e.target.value }))} placeholder={channel.hasSecret ? "•••• (değiştirmek için yazın)" : ""} className="font-mono" autoComplete="new-password" /></div>
        </div>
      )}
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
