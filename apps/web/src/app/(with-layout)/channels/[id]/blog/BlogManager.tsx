"use client";
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, ExternalLink, Loader2 } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { DataGrid, type DataGridQuery, type RowAction } from "@/components/Common/DataGrid";
import { confirmDialog } from "@/lib/confirm";
import { deleteWpPost, type WpPost } from "../blogActions";
import { CacheStamp, useCachedSiteList } from "../SiteCacheContext";

const STATUS_LABEL: Record<string, string> = { publish: "Yayında", draft: "Taslak", pending: "Beklemede", private: "Gizli", future: "Zamanlanmış" };
type PostFilters = { status: string; category: string; from: string; to: string };
const F0: PostFilters = { status: "", category: "", from: "", to: "" };

function PostsTab({ channelId }: { channelId: string }) {
  const router = useRouter();
  const { rows: all, loading, refreshing, reload, fetchedAt, cached } = useCachedSiteList(channelId, "posts");
  const { rows: cats } = useCachedSiteList(channelId, "postCategories");
  const loaded = !loading || all.length > 0;
  const [reloadKey, setReloadKey] = React.useState(0);
  const [filters, setFilters] = React.useState<PostFilters>(F0);
  const [df, setDf] = React.useState<PostFilters>(F0);
  const catName = React.useMemo(() => new Map(cats.map((c) => [c.id, c.name])), [cats]);

  React.useEffect(() => { setReloadKey((k) => k + 1); }, [all]);

  const compose = (postId?: number) => router.push(`/channels/${channelId}/blog/compose${postId ? `?post=${postId}` : ""}`);
  const del = async (p: WpPost) => {
    if (!(await confirmDialog({ text: `"${p.title}" yazısı WordPress sitesinden KALICI olarak silinecek (ve yazıya ait görseller medyadan temizlenecek). Emin misiniz?`, danger: true, confirmText: "Evet, siteden sil" }))) return;
    const r = await deleteWpPost(channelId, p.id);
    if (r.ok) { toast.success(r.mediaDeleted ? `Siteden silindi (${r.mediaDeleted} görsel de temizlendi)` : "Siteden silindi"); void reload(); } else toast.error(r.error ?? "Silinemedi");
  };

  const fetcher = React.useCallback(async (q: DataGridQuery): Promise<{ rows: WpPost[]; total: number }> => {
    let rows = all;
    const gf = q.globalFilter.trim().toLowerCase();
    if (gf) rows = rows.filter((p) => p.title.toLowerCase().includes(gf));
    if (filters.status) rows = rows.filter((p) => p.status === filters.status);
    if (filters.category) rows = rows.filter((p) => p.categoryIds.includes(Number(filters.category)));
    if (filters.from) rows = rows.filter((p) => p.date >= filters.from);
    if (filters.to) rows = rows.filter((p) => p.date <= filters.to + "T23:59:59");
    const s = q.sorting[0];
    if (s) rows = [...rows].sort((a, b) => { const av = String((a as any)[s.id] ?? ""); const bv = String((b as any)[s.id] ?? ""); return (av < bv ? -1 : av > bv ? 1 : 0) * (s.desc ? -1 : 1); });
    const start = q.pageIndex * q.pageSize;
    return { rows: rows.slice(start, start + q.pageSize), total: rows.length };
  }, [all, filters]);

  const columns = React.useMemo<ColumnDef<WpPost, unknown>[]>(() => [
    { accessorKey: "title", header: "Başlık", cell: ({ row }) => <button type="button" className="block max-w-[320px] truncate text-left font-medium text-primary hover:underline" onClick={() => compose(row.original.id)}>{row.original.title || "—"}</button> },
    { accessorKey: "status", header: "Durum", cell: ({ row }) => row.original.status === "publish" ? <Badge variant="success">Yayında</Badge> : <Badge variant="secondary">{STATUS_LABEL[row.original.status] ?? row.original.status}</Badge> },
    { id: "category", header: "Kategori", enableSorting: false, cell: ({ row }) => { const names = row.original.categoryIds.map((id) => catName.get(id)).filter(Boolean); return <span className="text-xs text-muted-foreground">{names.length ? names.join(", ") : "—"}</span>; } },
    { accessorKey: "date", header: "Tarih", cell: ({ row }) => <span className="whitespace-nowrap text-xs text-muted-foreground">{row.original.date ? new Date(row.original.date).toLocaleDateString("tr-TR") : "—"}</span> },
    { id: "site", header: "", enableSorting: false, cell: ({ row }) => row.original.link ? <a href={row.original.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline"><ExternalLink className="size-3.5" /> Sitede Gör</a> : null },
  ], [catName]);

  const rowActions = (p: WpPost): RowAction[] => [
    { label: "Düzenle", onClick: () => compose(p.id) },
    { label: "Sil", danger: true, onClick: () => del(p) },
  ];

  const filtersSlot = (
    <div className="space-y-3">
      <div className="space-y-1.5"><Label>Durum</Label><SearchSelect value={df.status} onChange={(v) => setDf((f) => ({ ...f, status: v }))} options={Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label }))} /></div>
      <div className="space-y-1.5"><Label>Kategori</Label><SearchSelect value={df.category} onChange={(v) => setDf((f) => ({ ...f, category: v }))} options={cats.map((c) => ({ value: String(c.id), label: c.name }))} /></div>
      <div className="space-y-1.5"><Label>Tarih Aralığı</Label><div className="flex items-center gap-2"><Input type="date" value={df.from} onChange={(e) => setDf((f) => ({ ...f, from: e.target.value }))} /><span className="text-muted-foreground">–</span><Input type="date" value={df.to} onChange={(e) => setDf((f) => ({ ...f, to: e.target.value }))} /></div></div>
    </div>
  );
  const activeCount = (filters.status ? 1 : 0) + (filters.category ? 1 : 0) + (filters.from || filters.to ? 1 : 0);

  if (!loaded) return <div className="flex items-center gap-2 py-8 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yazılar yükleniyor…</div>;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <CacheStamp at={fetchedAt} cached={cached} refreshing={refreshing} onRefresh={() => void reload(true)} />
        <Button size="sm" className="ml-auto" onClick={() => compose()}><Plus className="size-4" /> Yeni İçerik</Button>
      </div>
      <DataGrid
        columns={columns} fetcher={fetcher} getRowId={(p) => String(p.id)} reloadKey={reloadKey}
        rowActions={rowActions} searchPlaceholder="Başlıkta ara…" defaultSort={[{ id: "date", desc: true }]}
        filtersSlot={filtersSlot} activeFilterCount={activeCount}
        onApplyFilters={() => { setFilters(df); setReloadKey((k) => k + 1); }}
        onClearFilters={() => { setDf(F0); setFilters(F0); setReloadKey((k) => k + 1); }}
      />
    </div>
  );
}

export function BlogManager({ channelId }: { channelId: string }) {
  // Planlama sekmesi şimdilik kaldırıldı (otomasyon tasarımı netleşene kadar). PlanningPanel dosyası korunuyor.
  return <PostsTab channelId={channelId} />;
}
