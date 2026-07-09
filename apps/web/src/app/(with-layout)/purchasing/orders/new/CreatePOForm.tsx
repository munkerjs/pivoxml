"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Search, Trash2, Plus, Loader2, Save } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { createPurchaseOrderAction, searchPurchaseProducts } from "../../actions";

interface Item { key: string; mscId: string | null; name: string; sku: string | null; qty: number; unitCost: number }
type Supplier = { id: string; name: string; email: string | null };

let seq = 0;
const nk = () => `k${++seq}`;

export default function CreatePOForm({ suppliers }: { suppliers: Supplier[] }) {
  const router = useRouter();
  const [supplierId, setSupplierId] = React.useState("");
  const [currency, setCurrency] = React.useState("TRY");
  const [note, setNote] = React.useState("");
  const [items, setItems] = React.useState<Item[]>([]);
  const [q, setQ] = React.useState("");
  const [results, setResults] = React.useState<{ id: string; name: string; sku: string | null; unitCost: number; currency: string; stock: number; supplierStock: number | null; image: string | null }[]>([]);
  const [searching, setSearching] = React.useState(false);
  const [searched, setSearched] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const total = items.reduce((s, i) => s + i.qty * i.unitCost, 0);
  const supplierEmail = suppliers.find((s) => s.id === supplierId)?.email ?? null;

  const doSearch = React.useCallback(async (term: string, sup: string) => {
    setSearching(true);
    try { setResults(await searchPurchaseProducts(term, sup || null)); setSearched(true); }
    catch { setResults([]); setSearched(true); }
    finally { setSearching(false); }
  }, []);

  // Yazdıkça canlı arama (debounce 300ms). Boşsa temizle.
  React.useEffect(() => {
    if (q.trim() === "") { setResults([]); setSearched(false); return; }
    const h = setTimeout(() => { doSearch(q, supplierId); }, 300);
    return () => clearTimeout(h);
  }, [q, supplierId, doSearch]);

  const addFromResult = (r: { id: string; name: string; sku: string | null; unitCost: number }) => {
    setItems((cur) => cur.some((i) => i.mscId === r.id) ? cur : [...cur, { key: nk(), mscId: r.id, name: r.name, sku: r.sku, qty: 1, unitCost: r.unitCost }]);
  };
  const addFree = () => setItems((cur) => [...cur, { key: nk(), mscId: null, name: "", sku: null, qty: 1, unitCost: 0 }]);
  const patch = (key: string, p: Partial<Item>) => setItems((cur) => cur.map((i) => (i.key === key ? { ...i, ...p } : i)));
  const remove = (key: string) => setItems((cur) => cur.filter((i) => i.key !== key));

  const save = async () => {
    const valid = items.filter((i) => i.name.trim() && i.qty > 0);
    if (valid.length === 0) { toast.error("En az bir geçerli kalem ekleyin."); return; }
    setSaving(true);
    const r = await createPurchaseOrderAction({
      supplierId: supplierId || null, currency, note: note || null,
      items: valid.map((i) => ({ mscId: i.mscId, name: i.name.trim(), sku: i.sku, qty: i.qty, unitCost: i.unitCost })),
    });
    setSaving(false);
    if (r.ok && r.id) { toast.success(`${r.code} oluşturuldu.`); router.push(`/purchasing/orders/${r.id}`); }
    else toast.error(r.error ?? "Kaydedilemedi.");
  };

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {/* Sol: sipariş bilgileri + kalemler */}
      <div className="space-y-4 lg:col-span-2">
        <Card><CardContent className="space-y-4 pt-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2 space-y-1.5">
              <label className="text-sm font-medium">Tedarikçi</label>
              <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm">
                <option value="">Tedarikçisiz</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}{s.email ? "" : " (e-posta yok)"}</option>)}
              </select>
              {supplierId && !supplierEmail && <p className="text-xs text-amber-600">Bu tedarikçinin e-postası yok — sipariş e-postayla gönderilemez.</p>}
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Para Birimi</label>
              <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm">
                {["TRY", "USD", "EUR"].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Not (opsiyonel)</label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Teslimat/ödeme notu…" />
          </div>
        </CardContent></Card>

        <Card><CardContent className="pt-6">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Kalemler</h3>
            <Button size="sm" variant="outline" onClick={addFree}><Plus className="size-4" /> Serbest Kalem</Button>
          </div>
          <div className="rounded-lg border">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Ürün</TableHead><TableHead className="w-20 text-right">Adet</TableHead>
                <TableHead className="w-28 text-right">Birim</TableHead><TableHead className="w-28 text-right">Tutar</TableHead><TableHead className="w-10" />
              </TableRow></TableHeader>
              <TableBody>
                {items.length === 0 ? (
                  <TableRow><TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">Henüz kalem yok. Sağdan ürün arayın veya serbest kalem ekleyin.</TableCell></TableRow>
                ) : items.map((i) => (
                  <TableRow key={i.key}>
                    <TableCell>
                      <Input value={i.name} onChange={(e) => patch(i.key, { name: e.target.value })} placeholder="Ürün adı" className="h-8" />
                      {i.sku && <span className="text-xs text-muted-foreground">{i.sku}</span>}
                    </TableCell>
                    <TableCell className="text-right"><Input type="number" min="1" value={i.qty} onChange={(e) => patch(i.key, { qty: Math.max(1, Number(e.target.value) || 1) })} className="h-8 text-right" /></TableCell>
                    <TableCell className="text-right"><Input type="number" min="0" step="0.01" value={i.unitCost} onChange={(e) => patch(i.key, { unitCost: Number(e.target.value) || 0 })} className="h-8 text-right" /></TableCell>
                    <TableCell className="text-right tabular-nums">{(i.qty * i.unitCost).toLocaleString("tr-TR", { maximumFractionDigits: 2 })}</TableCell>
                    <TableCell><button onClick={() => remove(i.key)} className="text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></button></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="mt-3 flex items-center justify-between border-t pt-3">
            <span className="text-sm text-muted-foreground">{items.length} kalem</span>
            <span className="text-lg font-bold tabular-nums">{total.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} {currency}</span>
          </div>
        </CardContent></Card>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => router.push("/purchasing/orders")}>Vazgeç</Button>
          <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Taslağı Kaydet</Button>
        </div>
      </div>

      {/* Sağ: ürün arama */}
      <div>
        <Card><CardContent className="space-y-3 pt-6">
          <h3 className="text-sm font-semibold">Ürün Ekle</h3>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ad / SKU yazın…" className="h-9 pl-8" />
            {searching && <Loader2 className="absolute right-2.5 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
          </div>
          <p className="text-xs text-muted-foreground">Ürün kartlarınızda (MSC) arar. <span className="text-emerald-600">Yeşil</span> = tedarikçideki stok.</p>
          <div className="max-h-[420px] space-y-1 overflow-auto">
            {q.trim() === "" ? <p className="py-4 text-center text-xs text-muted-foreground">Aramak için yazmaya başlayın.</p>
              : searched && results.length === 0 ? <p className="py-4 text-center text-xs text-muted-foreground">&ldquo;{q}&rdquo; için sonuç yok.</p>
              : results.map((r) => {
                const added = items.some((i) => i.mscId === r.id);
                return (
                  <button key={r.id} onClick={() => addFromResult(r)} disabled={added}
                    className={`flex w-full items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-left text-sm ${added ? "opacity-50" : "hover:border-primary/40"}`}>
                    <span className="flex min-w-0 items-center gap-2">
                      {r.image
                        ? <img src={r.image} alt="" className="size-9 shrink-0 rounded border object-cover" />
                        : <span className="size-9 shrink-0 rounded border bg-muted" />}
                      <span className="min-w-0">
                        <span className="block truncate">{r.name}</span>
                        <span className="text-xs text-muted-foreground">{r.sku || "—"} · elde {r.stock}{r.supplierStock != null && <span className="text-emerald-600"> · ted. {r.supplierStock}</span>}</span>
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block tabular-nums text-xs text-muted-foreground">{r.unitCost.toLocaleString("tr-TR")} {r.currency}</span>
                      {added ? <span className="text-[10px] text-primary">eklendi</span> : <Plus className="ml-auto size-4 text-primary" />}
                    </span>
                  </button>
                );
              })}
          </div>
        </CardContent></Card>
      </div>
    </div>
  );
}
