"use client";
// Kural sayaç rozetine tıklanınca: o kurala uyan / uymayan ürünler (filtrelerden geçenler içinde), arama + sıralama + sayfalama.
import React from "react";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, ChevronDown, ChevronUp, ChevronsUpDown, ExternalLink, Loader2, Search } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { RuleMatchItem } from "@/lib/siteFeeds/build";
import type { FeedFilters, FeedRule, FeedSettings } from "@/lib/siteFeeds/platform";
import { ruleMatchesAction } from "../actions";

type SortKey = "title" | "id" | "price" | "quantity" | "orderStep" | "weight";
const PAGE = 50;
const tl = (n: number) => n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function RuleMatchesModal({ open, onClose, feedId, draft, rule, matched }: {
  open: boolean; onClose: () => void; feedId: string;
  draft: { settings: FeedSettings; filters: FeedFilters; rules: FeedRule[] };
  rule: FeedRule | null; matched: boolean;
}) {
  const [rows, setRows] = React.useState<RuleMatchItem[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(0);
  const [search, setSearch] = React.useState("");
  const [q, setQ] = React.useState("");
  const [sort, setSort] = React.useState<{ k: SortKey; desc: boolean }>({ k: "title", desc: false });
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => { if (open) { setPage(0); setSearch(""); setQ(""); } }, [open, rule?.id, matched]);
  React.useEffect(() => { const t = setTimeout(() => { setQ(search); setPage(0); }, 400); return () => clearTimeout(t); }, [search]);
  React.useEffect(() => {
    if (!open || !rule) return;
    let live = true;
    setLoading(true);
    ruleMatchesAction(feedId, draft, { ruleId: rule.id, matched, search: q, page, pageSize: PAGE, sort: sort.k, desc: sort.desc })
      .then((r) => { if (!live) return; if (!r.ok) { toast.error(r.error); return; } setRows(r.rows); setTotal(r.total); })
      .catch((e) => toast.error((e as Error).message || "Liste alınamadı"))
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, rule?.id, matched, q, page, sort.k, sort.desc, feedId]);

  const pages = Math.max(1, Math.ceil(total / PAGE));
  const th = (k: SortKey, label: string, right = false) => (
    <th className={`px-3 py-2 ${right ? "text-right" : "text-left"}`}>
      <button type="button" className={`inline-flex items-center gap-1 hover:text-foreground ${right ? "flex-row-reverse" : ""}`} onClick={() => { setSort((s) => ({ k, desc: s.k === k ? !s.desc : false })); setPage(0); }}>
        {label}{sort.k === k ? (sort.desc ? <ChevronDown className="size-3" /> : <ChevronUp className="size-3" />) : <ChevronsUpDown className="size-3 opacity-40" />}
      </button>
    </th>
  );
  return (
    <Modal open={open} onClose={onClose} className="max-w-5xl"
      title={rule ? <>“{rule.name}” kuralına {matched ? "uyan" : "uymayan"} ürünler <span className="font-normal text-muted-foreground">({total.toLocaleString("tr-TR")})</span></> : ""}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Ürün adı, SKU, marka veya Woo ID ara…" className="pl-8" />
          </div>
          {loading && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
        </div>
        <p className="text-xs text-muted-foreground">Feed filtrelerinden geçen ürünler içinde, ekrandaki (kaydedilmemiş dahil) kural koşuluna göre. Adet artışı ve ağırlık pivoxml kartından gelir.</p>
        <div className="max-h-[60vh] overflow-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted/80 text-xs text-muted-foreground backdrop-blur"><tr>
              {th("id", "SKU / ID")}{th("title", "Ürün")}{th("price", "Fiyat (₺)", true)}{th("quantity", "Stok", true)}{th("orderStep", "Adet artışı", true)}{th("weight", "Ağırlık (kg)", true)}<th className="px-3 py-2" />
            </tr></thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.wooId} className="border-t">
                  <td className="px-3 py-1.5 font-mono text-xs">{d.id}</td>
                  <td className="px-3 py-1.5"><div className="line-clamp-2 max-w-md" title={d.title}>{d.title}</div><div className="text-[11px] text-muted-foreground">{d.brand}{d.source === "site" ? " · pivoxml'de yok" : ""}</div></td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{tl(d.price)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{d.quantity}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{d.orderStep ?? "—"}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{d.weight ?? "—"}</td>
                  <td className="px-3 py-1.5 text-right">{d.link && <a href={d.link} target="_blank" rel="noreferrer" className="inline-flex text-muted-foreground hover:text-foreground" title="Sitede aç"><ExternalLink className="size-4" /></a>}</td>
                </tr>
              ))}
              {!rows.length && !loading && <tr><td colSpan={7} className="px-3 py-8 text-center text-xs text-muted-foreground">Ürün yok.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>{total ? `${(page * PAGE + 1).toLocaleString("tr-TR")}–${Math.min(total, (page + 1) * PAGE).toLocaleString("tr-TR")} / ${total.toLocaleString("tr-TR")}` : "0 ürün"}</span>
          <div className="flex items-center gap-1">
            <Button type="button" variant="outline" size="icon" className="size-8" disabled={page === 0 || loading} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="size-4" /></Button>
            <span className="px-2 tabular-nums">{page + 1} / {pages}</span>
            <Button type="button" variant="outline" size="icon" className="size-8" disabled={page + 1 >= pages || loading} onClick={() => setPage((p) => p + 1)}><ChevronRight className="size-4" /></Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
