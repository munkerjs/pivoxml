"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, X, ChevronLeft, ChevronRight, PackagePlus, Compass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { shopProductsPool, poolShopsAction, takeIntoCatalogAction, rejectAction, setDiscoverableAction, type PoolRow } from "./actions";

const PAGE = 20;
const STATUS: Record<string, { label: string; variant: "success" | "secondary" | "destructive" | "outline" }> = {
  pending: { label: "Beklemede", variant: "outline" },
  linked: { label: "Satışta", variant: "success" },
  rejected: { label: "Reddedildi", variant: "destructive" },
};
const STATUS_FILTER = [
  { value: "pending", label: "Beklemede" }, { value: "linked", label: "Satışta" },
  { value: "rejected", label: "Reddedildi" }, { value: "", label: "Tümü" },
];

export function PoolClient() {
  const [rows, setRows] = React.useState<PoolRow[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(0);
  const [status, setStatus] = React.useState("pending");
  const [shopId, setShopId] = React.useState("");
  const [shops, setShops] = React.useState<{ supplierId: string; name: string }[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState<string | null>(null);

  const load = React.useCallback(async (p: number, st: string, sh: string) => {
    setLoading(true);
    const r = await shopProductsPool(p, PAGE, { status: st || undefined, supplierId: sh || undefined });
    setRows(r.rows); setTotal(r.total); setPage(p); setStatus(st); setShopId(sh); setLoading(false);
  }, []);
  React.useEffect(() => { void load(0, "pending", ""); void poolShopsAction().then(setShops); }, [load]);

  const take = async (r: PoolRow) => {
    setBusy(r.id);
    const res = await takeIntoCatalogAction(r.id);
    setBusy(null);
    if (!res.ok) { toast.error(res.error ?? "İşlem başarısız"); return; }
    toast.success(res.linkedExisting ? "Mevcut katalog kartına bağlandı — satışta." : "Kataloğa alındı — satışta.");
    void load(page, status, shopId);
  };
  const reject = async (r: PoolRow) => {
    setBusy(r.id);
    const res = await rejectAction(r.id);
    setBusy(null);
    if (!res.ok) { toast.error(res.error ?? "İşlem başarısız"); return; }
    toast.success("Reddedildi"); void load(page, status, shopId);
  };

  // Keşfet
  const [disc, setDisc] = React.useState<PoolRow | null>(null);
  const [dEnabled, setDEnabled] = React.useState(false);
  const [dMarkup, setDMarkup] = React.useState("20");
  const openDiscover = (r: PoolRow) => { setDisc(r); setDEnabled(r.discoverable); setDMarkup(r.discoverMarkupPct ?? "20"); };
  const saveDiscover = async () => {
    if (!disc) return;
    setBusy(disc.id);
    const res = await setDiscoverableAction(disc.id, dEnabled, dEnabled ? (parseFloat(dMarkup) || 0) : null);
    setBusy(null);
    if (!res.ok) { toast.error(res.error ?? "İşlem başarısız"); return; }
    toast.success(dEnabled ? `Keşfet'e açıldı (%${dMarkup} komisyon).` : "Keşfet'ten kaldırıldı.");
    setDisc(null); void load(page, status, shopId);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground">Dükkânların girdiği ürünler burada tutulur. Satmak istediğinizi <strong>Kataloğa Al</strong> ile satış kartına dönüştürün.</p>
        <div className="ml-auto flex items-center gap-2">
          <div className="w-40"><SearchSelect value={status} onChange={(v) => load(0, v, shopId)} allLabel="Tümü" options={STATUS_FILTER} /></div>
          <div className="w-48"><SearchSelect value={shopId} onChange={(v) => load(0, status, v)} allLabel="Tüm dükkânlar" options={shops.map((s) => ({ value: s.supplierId, label: s.name }))} /></div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40"><tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="px-3 py-2">Dükkân</th><th className="px-3 py-2">Ürün</th><th className="px-3 py-2">Barkod</th>
            <th className="px-3 py-2 text-right">Fiyat</th><th className="px-3 py-2 text-right">Stok</th><th className="px-3 py-2">Durum</th><th className="px-3 py-2 text-right">İşlem</th>
          </tr></thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} className="px-3 py-10 text-center text-muted-foreground"><Loader2 className="mx-auto size-5 animate-spin" /></td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">Ürün yok.</td></tr>
            ) : rows.map((r) => {
              const st = STATUS[r.status] ?? { label: r.status, variant: "secondary" as const };
              return (
                <tr key={r.id} className="border-b last:border-0 hover:bg-accent/40">
                  <td className="px-3 py-2">{r.shopName}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      {r.images?.[0] ? <img src={r.images[0]} alt="" className="size-8 shrink-0 rounded border object-cover" /> : <div className="size-8 shrink-0 rounded border bg-muted" />}
                      <span className="font-medium">{r.name}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2 font-mono text-xs">{r.barcode ?? "—"}{r.catalogMscId && r.status !== "linked" ? <div><Badge variant="secondary">Katalogda var</Badge></div> : null}</td>
                  <td className="px-3 py-2 text-right">{r.price ? `${r.price} ₺` : "—"}</td>
                  <td className="px-3 py-2 text-right">{r.stock}</td>
                  <td className="px-3 py-2"><Badge variant={st.variant}>{st.label}</Badge></td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1">
                      {r.status !== "linked" && <Button variant="ghost" size="sm" onClick={() => take(r)} disabled={busy === r.id}><PackagePlus className="size-4" /> Kataloğa Al</Button>}
                      {r.status === "linked" && <Button variant="ghost" size="sm" onClick={() => openDiscover(r)} disabled={busy === r.id}><Compass className="size-4" /> {r.discoverable ? `Keşfet %${r.discoverMarkupPct ?? 0}` : "Keşfet"}</Button>}
                      {r.status === "pending" && <Button variant="ghost" size="sm" onClick={() => reject(r)} disabled={busy === r.id}><X className="size-4" /></Button>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between">
        <Button variant="outline" size="sm" onClick={() => load(Math.max(0, page - 1), status, shopId)} disabled={loading || page === 0}><ChevronLeft className="size-4" /> Önceki</Button>
        <span className="text-sm text-muted-foreground">Toplam {total} · Sayfa {page + 1}</span>
        <Button variant="outline" size="sm" onClick={() => load(page + 1, status, shopId)} disabled={loading || (page + 1) * PAGE >= total}>Sonraki <ChevronRight className="size-4" /></Button>
      </div>

      <Modal open={!!disc} onClose={() => setDisc(null)} title="Keşfet'te Yayınla" className="max-w-sm">
        {disc && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{disc.name} · dükkân fiyatı {disc.price ?? "—"} ₺</p>
            <label className="flex items-center gap-2 rounded-md border p-2 text-sm">
              <input type="checkbox" checked={dEnabled} onChange={(e) => setDEnabled(e.target.checked)} />
              <span>Bu ürünü diğer mağazalarda (Keşfet) göster</span>
            </label>
            <div>
              <Label>Komisyon (%)</Label>
              <Input value={dMarkup} onChange={(e) => setDMarkup(e.target.value.replace(/[^\d.,]/g, ""))} inputMode="decimal" disabled={!dEnabled} placeholder="20" />
              {dEnabled && disc.price && <p className="mt-1 text-xs text-muted-foreground">Keşfet satış fiyatı ≈ {(parseFloat(String(disc.price)) * (1 + (parseFloat(dMarkup) || 0) / 100)).toLocaleString("tr-TR", { maximumFractionDigits: 2 })} ₺ (satıcı: Platform)</p>}
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" onClick={() => setDisc(null)}>Vazgeç</Button>
              <Button onClick={saveDiscover} disabled={busy === disc.id}>{busy === disc.id ? <Loader2 className="size-4 animate-spin" /> : <Compass className="size-4" />} Kaydet</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
