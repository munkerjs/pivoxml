"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Check, X, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { reviewQueueAction, approveAction, rejectAction, bulkReviewAction, type ReviewRow } from "./actions";

const PAGE = 20;

export function ReviewClient() {
  const [rows, setRows] = React.useState<ReviewRow[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [sel, setSel] = React.useState<Set<string>>(new Set());

  const load = React.useCallback(async (p: number) => {
    setLoading(true); setSel(new Set());
    const r = await reviewQueueAction(p, PAGE);
    setRows(r.rows); setTotal(r.total); setPage(p); setLoading(false);
  }, []);
  React.useEffect(() => { void load(0); }, [load]);

  const allSel = rows.length > 0 && rows.every((r) => sel.has(r.id));
  const toggleAll = () => setSel(allSel ? new Set() : new Set(rows.map((r) => r.id)));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const one = async (id: string, op: "approve" | "reject") => {
    setBusy(true);
    const r = op === "approve" ? await approveAction(id) : await rejectAction(id);
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "İşlem başarısız"); return; }
    toast.success(op === "approve" ? "Onaylandı ve yayına alındı" : "Reddedildi");
    void load(page);
  };

  const bulk = async (op: "approve" | "reject") => {
    if (sel.size === 0) { toast.error("Ürün seçin"); return; }
    setBusy(true);
    const r = await bulkReviewAction([...sel], op);
    setBusy(false);
    if (!r.ok) { toast.error(`${r.done} işlendi, sonra hata: ${r.error}`); void load(page); return; }
    toast.success(`${r.done} ürün ${op === "approve" ? "onaylandı" : "reddedildi"}`);
    void load(page);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground">Dükkânların girdiği, kataloğunuzla eşleşmeyen yeni ürünler. Onaylarsanız satış kartı oluşturulur.</p>
        <div className="ml-auto flex items-center gap-2">
          <Badge variant="secondary">{sel.size} seçili</Badge>
          <Button size="sm" variant="outline" onClick={() => bulk("reject")} disabled={busy || sel.size === 0}><X className="size-4" /> Reddet</Button>
          <Button size="sm" onClick={() => bulk("approve")} disabled={busy || sel.size === 0}><Check className="size-4" /> Onayla</Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40"><tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="w-10 px-3 py-2"><input type="checkbox" checked={allSel} onChange={toggleAll} disabled={!rows.length} /></th>
            <th className="px-3 py-2">Dükkân</th><th className="px-3 py-2">Ürün</th><th className="px-3 py-2">Barkod</th>
            <th className="px-3 py-2 text-right">Fiyat</th><th className="px-3 py-2 text-right">Stok</th><th className="px-3 py-2 text-right">İşlem</th>
          </tr></thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} className="px-3 py-10 text-center text-muted-foreground"><Loader2 className="mx-auto size-5 animate-spin" /></td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">İnceleme bekleyen ürün yok.</td></tr>
            ) : rows.map((r) => (
              <tr key={r.id} className="border-b last:border-0 hover:bg-accent/40">
                <td className="px-3 py-2"><input type="checkbox" checked={sel.has(r.id)} onChange={() => toggle(r.id)} /></td>
                <td className="px-3 py-2">{r.shopName}</td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    {r.images?.[0] ? <img src={r.images[0]} alt="" className="size-8 shrink-0 rounded border object-cover" /> : <div className="size-8 shrink-0 rounded border bg-muted" />}
                    <span className="font-medium">{r.name}</span>
                  </div>
                </td>
                <td className="px-3 py-2 font-mono text-xs">{r.barcode ?? "—"}</td>
                <td className="px-3 py-2 text-right">{r.price ? `${r.price} ₺` : "—"}</td>
                <td className="px-3 py-2 text-right">{r.stock}</td>
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-1">
                    <Button variant="ghost" size="sm" onClick={() => one(r.id, "reject")} disabled={busy}><X className="size-4" /></Button>
                    <Button variant="ghost" size="sm" onClick={() => one(r.id, "approve")} disabled={busy}><Check className="size-4" /> Onayla</Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between">
        <Button variant="outline" size="sm" onClick={() => load(Math.max(0, page - 1))} disabled={loading || page === 0}><ChevronLeft className="size-4" /> Önceki</Button>
        <span className="text-sm text-muted-foreground">Toplam {total} · Sayfa {page + 1}</span>
        <Button variant="outline" size="sm" onClick={() => load(page + 1)} disabled={loading || (page + 1) * PAGE >= total}>Sonraki <ChevronRight className="size-4" /></Button>
      </div>
    </div>
  );
}
