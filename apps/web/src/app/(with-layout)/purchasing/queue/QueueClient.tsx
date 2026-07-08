"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ShoppingCart, Loader2, PackageCheck } from "lucide-react";
import type { ReorderSuggestion } from "@velocity/db";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { createPurchaseOrderAction } from "../actions";

export default function QueueClient({ groups }: { groups: ReorderSuggestion[] }) {
  if (groups.length === 0) {
    return (
      <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">
        <PackageCheck className="mx-auto mb-2 size-8 text-emerald-500" />
        Minimum stok seviyesinin altına düşen yayınlı ürün yok. 👍
        <p className="mt-2 text-xs">Ürün kartlarında <strong>minimum stok</strong> belirlerseniz kritik ürünler burada otomatik listelenir.</p>
      </CardContent></Card>
    );
  }
  return (
    <div className="space-y-4">
      {groups.map((g, idx) => <SupplierGroup key={g.supplierId ?? `none-${idx}`} group={g} />)}
    </div>
  );
}

function SupplierGroup({ group }: { group: ReorderSuggestion }) {
  const router = useRouter();
  const [qty, setQty] = React.useState<Record<string, number>>(() => Object.fromEntries(group.items.map((i) => [i.mscId, i.suggestQty])));
  const [sel, setSel] = React.useState<Record<string, boolean>>(() => Object.fromEntries(group.items.map((i) => [i.mscId, true])));
  const [saving, setSaving] = React.useState(false);

  const chosen = group.items.filter((i) => sel[i.mscId] && (qty[i.mscId] ?? 0) > 0);
  const total = chosen.reduce((s, i) => s + (qty[i.mscId] ?? 0) * i.unitCost, 0);

  const create = async () => {
    if (chosen.length === 0) { toast.error("En az bir ürün seçin."); return; }
    setSaving(true);
    const r = await createPurchaseOrderAction({
      supplierId: group.supplierId, currency: group.currency,
      note: "Tedarik kuyruğundan otomatik oluşturuldu (düşük stok).",
      items: chosen.map((i) => ({ mscId: i.mscId, name: i.name, sku: i.sku, qty: qty[i.mscId], unitCost: i.unitCost })),
    });
    setSaving(false);
    if (r.ok && r.id) { toast.success(`${r.code} oluşturuldu.`); router.push(`/purchasing/orders/${r.id}`); }
    else toast.error(r.error ?? "Oluşturulamadı.");
  };

  return (
    <Card><CardContent className="pt-6">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="flex items-center gap-2 font-semibold">{group.supplierName}
          <span className="text-xs font-normal text-muted-foreground">· {group.items.length} kritik ürün · {group.currency}</span>
        </h3>
        <Button size="sm" onClick={create} disabled={saving || chosen.length === 0}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : <ShoppingCart className="size-4" />} Sipariş Oluştur ({chosen.length})
        </Button>
      </div>
      <div className="rounded-lg border">
        <Table>
          <TableHeader><TableRow>
            <TableHead className="w-10" /><TableHead>Ürün</TableHead>
            <TableHead className="text-right">Elde</TableHead><TableHead className="text-right">Min.</TableHead>
            <TableHead className="text-right">Tedarikçi Stoğu</TableHead>
            <TableHead className="w-24 text-right">Sipariş Adedi</TableHead><TableHead className="text-right">Birim</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {group.items.map((i) => (
              <TableRow key={i.mscId} className={sel[i.mscId] ? "" : "opacity-50"}>
                <TableCell><input type="checkbox" checked={!!sel[i.mscId]} onChange={(e) => setSel((s) => ({ ...s, [i.mscId]: e.target.checked }))} className="size-4 rounded border-input accent-primary" /></TableCell>
                <TableCell className="max-w-[320px]"><span className="block truncate">{i.name}</span>{i.sku && <span className="text-xs text-muted-foreground">{i.sku}</span>}</TableCell>
                <TableCell className="text-right tabular-nums text-destructive">{i.stock}</TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">{i.minStock}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {i.supplierStock == null ? <span className="text-xs text-muted-foreground">—</span>
                    : <span className={i.supplierStock > 0 ? "font-medium text-emerald-600" : "text-destructive"}>{i.supplierStock}</span>}
                </TableCell>
                <TableCell className="text-right"><Input type="number" min="1" value={qty[i.mscId] ?? 0} onChange={(e) => setQty((q) => ({ ...q, [i.mscId]: Math.max(1, Number(e.target.value) || 1) }))} className="ml-auto h-8 w-20 text-right" /></TableCell>
                <TableCell className="text-right tabular-nums">{i.unitCost.toLocaleString("tr-TR", { maximumFractionDigits: 2 })}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="mt-3 flex justify-end border-t pt-3 text-sm">
        <span className="text-muted-foreground">Seçili tahmini tutar:&nbsp;</span>
        <span className="font-bold tabular-nums">{total.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} {group.currency}</span>
      </div>
    </CardContent></Card>
  );
}
