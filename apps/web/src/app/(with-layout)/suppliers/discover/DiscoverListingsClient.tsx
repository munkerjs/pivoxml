"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Plus, Trash2, Search, Compass } from "lucide-react";
import type { DiscoverListingRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { confirmDialog } from "@/lib/confirm";
import { myListingsAction, searchMscAction, mscBaseAction, publishAction, removeListingAction } from "./actions";

const money = (n: number) => n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function DiscoverListingsClient() {
  const [rows, setRows] = React.useState<DiscoverListingRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState(false);
  // yayınlama formu
  const [q, setQ] = React.useState("");
  const [results, setResults] = React.useState<{ id: string; name: string; sku: string }[]>([]);
  const [picked, setPicked] = React.useState<{ id: string; name: string; basePrice: number } | null>(null);
  const [markup, setMarkup] = React.useState("20");
  const [stock, setStock] = React.useState("0");
  const [delivery, setDelivery] = React.useState("3");

  const load = React.useCallback(() => { setLoading(true); void myListingsAction().then((r) => { setRows(r); setLoading(false); }); }, []);
  React.useEffect(() => { load(); }, [load]);

  const doSearch = async () => { if (!q.trim()) return; setResults(await searchMscAction(q)); };
  const pick = async (id: string) => { const b = await mscBaseAction(id); if (b) { setPicked({ id, name: b.name, basePrice: b.basePrice }); setResults([]); setQ(b.name); } };
  const openNew = () => { setPicked(null); setQ(""); setResults([]); setMarkup("20"); setStock("0"); setDelivery("3"); setOpen(true); };

  const preview = picked ? picked.basePrice * (1 + (parseFloat(markup) || 0) / 100) : 0;

  const publish = async () => {
    if (!picked) { toast.error("Ürün seçin."); return; }
    if (!delivery || parseInt(delivery, 10) < 1) { toast.error("Tahmini teslimat süresini (gün) girin."); return; }
    setBusy("publish");
    const r = await publishAction(picked.id, parseFloat(markup) || 0, parseInt(stock, 10) || 0, parseInt(delivery, 10) || null);
    setBusy(null);
    if (!r.ok) { toast.error(r.error ?? "İşlem başarısız"); return; }
    toast.success(`Keşfet'e eklendi — ${money(r.price ?? preview)} ₺`);
    setOpen(false); load();
  };
  const remove = async (r: DiscoverListingRow) => {
    if (!(await confirmDialog({ text: `${r.name} Keşfet'ten kaldırılsın mı?`, danger: true, confirmText: "Evet, kaldır" }))) return;
    setBusy(r.id);
    const res = await removeListingAction(r.id);
    setBusy(null);
    if (!res.ok) { toast.error(res.error ?? "İşlem başarısız"); return; }
    toast.success("Kaldırıldı"); load();
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground">Kendi yayınlanmış ürünlerinizi Keşfet'e koyun — Keşfet'e özel kâr marjı + stok. Dükkânlar bunları "Platform" olarak görüp sipariş verir; siz karşılarsınız.</p>
        <Button size="sm" className="ml-auto" onClick={openNew}><Plus className="size-4" /> Ürün Ekle</Button>
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40"><tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="px-3 py-2">Ürün</th><th className="px-3 py-2">Barkod</th><th className="px-3 py-2 text-right">Kâr %</th>
            <th className="px-3 py-2 text-right">Keşfet Fiyatı</th><th className="px-3 py-2 text-right">Stok</th><th className="px-3 py-2 text-right">Teslimat</th><th className="px-3 py-2 text-right">İşlem</th>
          </tr></thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} className="px-3 py-10 text-center text-muted-foreground"><Loader2 className="mx-auto size-5 animate-spin" /></td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={6} className="px-3 py-10 text-center text-muted-foreground">Henüz Keşfet'e ürün eklemediniz.</td></tr>
            ) : rows.map((r) => (
              <tr key={r.id} className="border-b last:border-0 hover:bg-accent/40">
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    {r.images?.[0] ? <img src={r.images[0]} alt="" className="size-8 shrink-0 rounded border object-cover" /> : <div className="size-8 shrink-0 rounded border bg-muted" />}
                    <span className="font-medium">{r.name}</span>
                  </div>
                </td>
                <td className="px-3 py-2 font-mono text-xs">{r.barcode ?? "—"}</td>
                <td className="px-3 py-2 text-right">%{r.markupPct}</td>
                <td className="px-3 py-2 text-right font-semibold">{money(parseFloat(r.price))} ₺</td>
                <td className="px-3 py-2 text-right">{r.stock}</td>
                <td className="px-3 py-2 text-right">{r.deliveryDays != null ? `${r.deliveryDays} gün` : "—"}</td>
                <td className="px-3 py-2 text-right"><Button variant="ghost" size="sm" onClick={() => remove(r)} disabled={busy === r.id}><Trash2 className="size-4" /></Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Keşfet'e Ürün Ekle" className="max-w-md">
        <div className="space-y-3">
          <div>
            <Label>Ürün ara (yayınlanmış ürünlerim)</Label>
            <div className="flex gap-2">
              <div className="relative flex-1"><Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); doSearch(); } }} placeholder="Ad / SKU…" className="pl-8" /></div>
              <Button type="button" variant="outline" onClick={doSearch}>Ara</Button>
            </div>
            {results.length > 0 && (
              <div className="mt-1 max-h-40 overflow-auto rounded-md border">
                {results.map((m) => <button key={m.id} type="button" onClick={() => pick(m.id)} className="block w-full border-b px-3 py-1.5 text-left text-sm last:border-0 hover:bg-accent">{m.name} <span className="font-mono text-xs text-muted-foreground">{m.sku}</span></button>)}
              </div>
            )}
          </div>

          {picked && (
            <>
              <div className="rounded-md border bg-muted/30 p-2 text-sm"><strong>{picked.name}</strong><div className="text-muted-foreground">Nihai satış fiyatı (KDV dahil): {money(picked.basePrice)} ₺</div></div>
              <div className="grid grid-cols-3 gap-3">
                <div><Label>Kâr Marjı (%)</Label><Input value={markup} onChange={(e) => setMarkup(e.target.value.replace(/[^\d.,]/g, ""))} inputMode="decimal" /></div>
                <div><Label>Keşfet Stok</Label><Input value={stock} onChange={(e) => setStock(e.target.value.replace(/\D/g, ""))} inputMode="numeric" /></div>
                <div><Label>Teslimat (gün) *</Label><Input value={delivery} onChange={(e) => setDelivery(e.target.value.replace(/\D/g, ""))} inputMode="numeric" /></div>
              </div>
              <div className="flex items-center justify-between rounded-md border p-2 text-sm">
                <span className="text-muted-foreground">Keşfet satış fiyatı (KDV dahil)</span>
                <span className="font-semibold">{money(preview)} ₺</span>
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" onClick={() => setOpen(false)}>Vazgeç</Button>
            <Button onClick={publish} disabled={!picked || busy === "publish"}>{busy === "publish" ? <Loader2 className="size-4 animate-spin" /> : <Compass className="size-4" />} Keşfet'e Ekle</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
