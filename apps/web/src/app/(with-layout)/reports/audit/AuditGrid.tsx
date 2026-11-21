"use client";
import React from "react";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import { History, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AuditRow } from "@velocity/db";
import { DataGrid } from "@/components/Common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { fetchAuditPage, deleteAuditAction, undoAuditEntries, type AuditQuery } from "./actions";

const ACTION_LABEL: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" | "success" }> = {
  "msc.update": { label: "Ürün Güncelleme", variant: "secondary" },
  "msc.create": { label: "Ürün Oluşturma", variant: "success" },
  "msc.delete": { label: "Ürün Silme", variant: "destructive" },
  "msc.restore": { label: "Geri Alma", variant: "outline" },
  "msc.margin-bulk": { label: "Toplu Marj", variant: "secondary" },
  "msc.manual-stock": { label: "Manuel Ek Stok", variant: "secondary" },
  "msc.site-price": { label: "Siteye Özel Fiyat", variant: "secondary" },
  "account.delete-request": { label: "Hesap Silme Talebi", variant: "destructive" },
};

/** Geri alınabilen kayıt türleri (ürün güncelleme + manuel ek stok). */
const UNDOABLE = new Set(["msc.update", "msc.manual-stock"]);

type UndoRes = Awaited<ReturnType<typeof undoAuditEntries>>;
function undoToast(r: UndoRes) {
  if (!r.ok) { toast.error(r.error ?? "Geri alınamadı"); return; }
  const parts = [r.undone ? `${r.undone} kayıt geri alındı` : "", r.partial ? `${r.partial} kayıt kısmen geri alındı` : "", r.skipped ? `${r.skipped} kayıt atlandı` : ""].filter(Boolean);
  const msg = parts.join(", ") || "Geri alınacak değişiklik yok.";
  const desc = r.details.length ? r.details.slice(0, 6).join("\n") + (r.details.length > 6 ? `\n+${r.details.length - 6} not daha` : "") : undefined;
  if (r.undone || r.partial) toast.success(msg, { description: desc, duration: 9000 }); else toast.warning(msg, { description: desc, duration: 9000 });
}

export function AuditGrid({ actionOptions }: { actionOptions: string[] }) {
  const [reloadKey, setReloadKey] = React.useState(0);
  const [action, setAction] = React.useState("");
  const [dateFrom, setDateFrom] = React.useState("");
  const [dateTo, setDateTo] = React.useState("");
  const applied = React.useRef({ action: "", dateFrom: "", dateTo: "" });

  const fetcher = React.useCallback(
    (q: { pageIndex: number; pageSize: number; sorting: { id: string; desc: boolean }[]; globalFilter: string }) =>
      fetchAuditPage({ ...q, ...applied.current } as AuditQuery),
    [],
  );
  const reload = () => setReloadKey((k) => k + 1);
  const apply = () => { applied.current = { action, dateFrom, dateTo }; reload(); };
  const clear = () => { setAction(""); setDateFrom(""); setDateTo(""); applied.current = { action: "", dateFrom: "", dateTo: "" }; reload(); };

  const [busy, setBusy] = React.useState<string | null>(null);
  const undoOne = React.useCallback(async (id: string) => {
    if (!window.confirm("Bu değişiklik geri alınsın mı? Sonradan değişmiş alanlar atlanır.")) return;
    setBusy(id);
    try { undoToast(await undoAuditEntries([id])); setReloadKey((k) => k + 1); }
    catch { toast.error("Geri alınamadı (bağlantı hatası). Sayfayı yenileyip tekrar deneyin."); }
    finally { setBusy(null); }
  }, []);

  const columns = React.useMemo<ColumnDef<AuditRow, unknown>[]>(() => [
    { accessorKey: "createdAt", header: "Tarih", cell: ({ getValue }) => <span className="whitespace-nowrap text-xs">{new Date(getValue() as string).toLocaleString("tr-TR")}</span> },
    { accessorKey: "userEmail", header: "Kullanıcı", cell: ({ getValue }) => <span className="text-xs">{(getValue() as string) ?? "sistem"}</span> },
    {
      accessorKey: "action", header: "İşlem", cell: ({ getValue, row }) => {
        const a = ACTION_LABEL[getValue() as string] ?? { label: getValue() as string, variant: "outline" as const };
        return <span className="flex flex-wrap items-center gap-1"><Badge variant={a.variant}>{a.label}</Badge>
          {row.original.meta?.undoneAt && <Badge variant="outline" className="text-[10px]">Geri alındı</Badge>}</span>;
      },
    },
    { id: "name", header: "Ürün / Varlık", cell: ({ row }) => {
      const label = row.original.meta?.name ?? row.original.entityId?.slice(0, 8) ?? "—";
      // MSC kaydıysa ürün detayına YENİ SEKMEDE git (raporda gezinme kaybolmasın).
      if (row.original.entity === "msc" && row.original.entityId) {
        return (
          <a href={`/msc/${row.original.entityId}`} target="_blank" rel="noreferrer"
             className="block min-w-[180px] max-w-xs whitespace-normal break-words text-sm font-medium text-primary hover:underline">{label}</a>
        );
      }
      return <span className="block min-w-[180px] max-w-xs whitespace-normal break-words text-sm font-medium">{label}</span>;
    } },
    {
      id: "detail", header: "Detay", cell: ({ row }) => {
        const m = row.original.meta;
        const changes = m?.changes ?? [];
        if (!changes.length) return <span className="whitespace-normal break-words text-xs text-muted-foreground">{m?.note ?? "—"}</span>;
        return (
          <div className="min-w-[320px] max-w-xl space-y-0.5 whitespace-normal break-words">
            {changes.slice(0, 4).map((c, i) => (
              <div key={i} className="text-xs">
                <span className="font-medium">{c.label}:</span>{" "}
                <span className="text-muted-foreground">{c.from ?? "—"}</span>
                <span className="mx-1 text-muted-foreground">→</span>
                <span className={c.to === "KİLİTLENDİ" ? "font-semibold text-amber-600" : "font-medium"}>{c.to ?? "—"}</span>
              </div>
            ))}
            {changes.length > 4 && <div className="text-[11px] text-muted-foreground">+{changes.length - 4} değişiklik daha</div>}
          </div>
        );
      },
    },
    {
      id: "undo", header: "", enableSorting: false, size: 96, cell: ({ row }) => {
        if (!UNDOABLE.has(row.original.action) || row.original.meta?.undoneAt) return null;
        return (
          <Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" disabled={busy === row.original.id}
            onClick={() => undoOne(row.original.id)}><Undo2 className="size-3.5" /> Geri al</Button>
        );
      },
    },
  ], [busy, undoOne]);

  return (
    <DataGrid<AuditRow>
      columns={columns}
      fetcher={fetcher}
      getRowId={(r) => r.id}
      enableSelection
      reloadKey={reloadKey}
      searchPlaceholder="Ürün adı / işlem ara…"
      defaultSort={[{ id: "createdAt", desc: true }]}
      bulkActions={[{
        label: "Seçilenleri geri al",
        confirm: "Seçili değişiklikler geri alınsın mı? Yalnız ürün güncelleme ve manuel stok kayıtları geri alınır; sonradan değişmiş alanlar atlanır.",
        run: async (ids) => {
          try { undoToast(await undoAuditEntries(ids)); }
          catch { toast.error("Geri alınamadı (bağlantı hatası). Sayfayı yenileyip tekrar deneyin."); }
        },
      }, {
        label: "Seçilenleri sil",
        confirm: "Seçili değişiklik kayıtları kalıcı olarak silinsin mi?",
        run: async (ids) => {
          const r = await deleteAuditAction(ids);
          if (!r.ok) { toast.error(r.error ?? "Silinemedi"); return; }
          toast.success(`${r.deleted ?? 0} kayıt silindi.`);
        },
      }]}
      onApplyFilters={apply}
      onClearFilters={clear}
      activeFilterCount={[applied.current.action, applied.current.dateFrom, applied.current.dateTo].filter(Boolean).length}
      filtersSlot={
        <div className="space-y-3">
          <div><Label className="mb-1 block text-xs">İşlem Türü</Label>
            <SearchSelect value={action} onChange={setAction} allLabel="Tümü"
              options={actionOptions.map((a) => ({ value: a, label: ACTION_LABEL[a]?.label ?? a }))} />
          </div>
          <div><Label className="mb-1 block text-xs">Başlangıç</Label><Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} /></div>
          <div><Label className="mb-1 block text-xs">Bitiş</Label><Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} /></div>
        </div>
      }
      toolbarLeft={<span className="flex items-center gap-1.5 text-sm text-muted-foreground"><History className="size-4" /> Tüm ürün/hesap işlemleri kayıt altındadır</span>}
    />
  );
}
