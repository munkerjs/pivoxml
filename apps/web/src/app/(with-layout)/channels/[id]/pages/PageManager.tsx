"use client";
import React from "react";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import { ExternalLink, Search, Sparkles, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { DataGrid, type DataGridQuery, type RowAction } from "@/components/Common/DataGrid";
import { SeoEditor } from "../SeoEditor";
import { listSitePages, getSeo, saveSeo, generateSeo, type WpPageRow } from "../seoActions";

/* eslint-disable @typescript-eslint/no-explicit-any */
const STATUS_LABEL: Record<string, string> = { publish: "Yayında", draft: "Taslak", pending: "Beklemede", private: "Özel", future: "Zamanlı" };

/** Sayfalar sekmesi: WP sayfalarını listeler; her sayfanın SEO meta'sını (AI ile) düzenler + toplu doldurma. */
export function PageManager({ channelId }: { channelId: string }) {
  const [all, setAll] = React.useState<WpPageRow[]>([]);
  const [loaded, setLoaded] = React.useState(false);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [edit, setEdit] = React.useState<WpPageRow | null>(null);
  const [bulk, setBulk] = React.useState<{ running: boolean; done: number; total: number }>({ running: false, done: 0, total: 0 });

  const load = React.useCallback(async () => {
    const r = await listSitePages(channelId);
    if (r.ok) setAll(r.items ?? []); else { setAll([]); toast.error(r.error ?? "Sayfalar alınamadı"); }
    setLoaded(true); setReloadKey((k) => k + 1);
  }, [channelId]);
  React.useEffect(() => { load(); }, [load]);

  const fetcher = React.useCallback(async (q: DataGridQuery): Promise<{ rows: WpPageRow[]; total: number }> => {
    let rows = all;
    const gf = q.globalFilter.trim().toLowerCase();
    if (gf) rows = rows.filter((p) => p.title.toLowerCase().includes(gf) || p.slug.toLowerCase().includes(gf));
    const s = q.sorting[0];
    if (s) rows = [...rows].sort((a, b) => { const av = String((a as any)[s.id] ?? ""); const bv = String((b as any)[s.id] ?? ""); return (av < bv ? -1 : av > bv ? 1 : 0) * (s.desc ? -1 : 1); });
    const start = q.pageIndex * q.pageSize;
    return { rows: rows.slice(start, start + q.pageSize), total: rows.length };
  }, [all]);

  const columns = React.useMemo<ColumnDef<WpPageRow, unknown>[]>(() => [
    { accessorKey: "title", header: "Sayfa", cell: ({ row }) => <button type="button" className="block max-w-[360px] truncate text-left font-medium text-primary hover:underline" onClick={() => setEdit(row.original)}>{row.original.title || "—"}</button> },
    { accessorKey: "slug", header: "Slug", cell: ({ row }) => <span className="text-xs text-muted-foreground">{row.original.slug || "—"}</span> },
    { accessorKey: "status", header: "Durum", cell: ({ row }) => row.original.status === "publish" ? <Badge variant="secondary" className="bg-emerald-500/10 text-emerald-700">Yayında</Badge> : <Badge variant="outline">{STATUS_LABEL[row.original.status] ?? row.original.status}</Badge> },
    { id: "site", header: "", enableSorting: false, cell: ({ row }) => row.original.link ? <a href={row.original.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline"><ExternalLink className="size-3.5" /> Sitede Gör</a> : null },
  ], []);

  const rowActions = (p: WpPageRow): RowAction[] => [{ label: "SEO Düzenle", onClick: () => setEdit(p) }];

  /** Toplu: SEO'su boş sayfalar için AI üret + yaz (mevcut SEO'ya dokunma). */
  const fillAll = async () => {
    if (!all.length) return;
    if (!window.confirm(`${all.length} sayfa için SEO'su BOŞ olanlarda AI ile meta üretilip yazılacak (mevcut SEO korunur). Bu, AI kotanızı kullanır. Devam edilsin mi?`)) return;
    setBulk({ running: true, done: 0, total: all.length });
    let filled = 0, skipped = 0, failed = 0;
    for (let i = 0; i < all.length; i++) {
      const p = all[i];
      try {
        const cur = await getSeo(channelId, "post", p.id);
        if (cur.ok && cur.plugin === "") { setBulk({ running: false, done: 0, total: 0 }); toast.error("Bu sitede Rank Math / SeoPress yok — Site → İzinler'den SEO eklentisi seçin/kurun."); return; }
        if (cur.ok && cur.seo && cur.seo.title.trim()) { skipped++; }
        else {
          const g = await generateSeo(channelId, { kind: "page", name: p.title });
          if (g.ok && g.seo) { const s = await saveSeo(channelId, "post", p.id, g.seo); if (s.ok) filled++; else failed++; }
          else failed++;
        }
      } catch { failed++; }
      setBulk({ running: true, done: i + 1, total: all.length });
    }
    setBulk({ running: false, done: all.length, total: all.length });
    toast.success(`Tamam — ${filled} sayfa dolduruldu, ${skipped} zaten doluydu${failed ? `, ${failed} başarısız` : ""}.`);
  };

  if (!loaded) return <div className="flex items-center gap-2 py-8 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Sayfalar yükleniyor…</div>;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground">Sitenin sayfalarının <strong>SEO meta</strong> ayarlarını (başlık, açıklama, odak kelime, robots, OG) buradan yönet. AI ile tek tık doldur.</p>
        <Button variant="outline" size="sm" className="ml-auto" onClick={fillAll} disabled={bulk.running || all.length === 0}>
          {bulk.running ? <><Loader2 className="size-4 animate-spin" /> Dolduruluyor {bulk.done}/{bulk.total}</> : <><Sparkles className="size-4" /> Tümünü AI ile Doldur</>}
        </Button>
      </div>
      <DataGrid<WpPageRow>
        columns={columns}
        fetcher={fetcher}
        getRowId={(r) => String(r.id)}
        rowActions={rowActions}
        reloadKey={reloadKey}
        searchPlaceholder="Sayfa ara…"
      />
      <Modal open={!!edit} onClose={() => setEdit(null)} title={<span className="flex items-center gap-2"><Search className="size-4" /> SEO — {edit?.title}</span>}>
        {edit && <SeoEditor channelId={channelId} type="post" id={edit.id} name={edit.title} kind="page" />}
      </Modal>
    </div>
  );
}
