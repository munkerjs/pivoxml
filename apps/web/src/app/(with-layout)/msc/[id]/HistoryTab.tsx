"use client";
// Ürün detayı > Değişiklik Geçmişi: yalnız bu ürünün audit kayıtları (sayfalı liste).
import React from "react";
import Link from "next/link";
import { Loader2, History, ChevronLeft, ChevronRight } from "lucide-react";
import type { AuditRow } from "@velocity/db";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fetchMscHistory } from "./historyActions";

const ACTION_LABEL: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" | "success" }> = {
  "msc.update": { label: "Güncelleme", variant: "secondary" },
  "msc.source.link": { label: "Tedarikçi Kaynağı Bağlandı", variant: "secondary" },
  "msc.source.merge": { label: "Kart Birleştirme ve Kaynak Bağlama", variant: "secondary" },
  "msc.source.merged-away": { label: "Birleştirme ile Arşivlendi", variant: "outline" },
  "msc.create": { label: "Oluşturma", variant: "success" },
  "msc.delete": { label: "Silme", variant: "destructive" },
  "msc.restore": { label: "Geri Alma", variant: "outline" },
  "msc.margin-bulk": { label: "Toplu Marj", variant: "secondary" },
  "msc.manual-stock": { label: "Manuel Stok", variant: "secondary" },
  "msc.manual-stock.order": { label: "Siparişle Stok Düşümü", variant: "outline" },
};

const PAGE_SIZE = 20;

export function HistoryTab({ mscId }: { mscId: string }) {
  const [rows, setRows] = React.useState<AuditRow[] | null>(null);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(0);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let alive = true;
    setLoading(true);
    fetchMscHistory(mscId, page, PAGE_SIZE).then((r) => {
      if (!alive) return;
      setRows(r.rows); setTotal(r.total); setLoading(false);
    });
    return () => { alive = false; };
  }, [mscId, page]);

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  if (rows === null) return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  if (total === 0) {
    return (
      <div className="rounded-lg border border-dashed py-10 text-center">
        <History className="mx-auto mb-2 size-6 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Bu ürün için henüz değişiklik kaydı yok.</p>
        <p className="mt-1 text-xs text-muted-foreground">Fiyat, marj, iskonto ve alan kilidi değişiklikleri burada listelenir.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><History className="size-4" /> Bu ürüne ait {total} kayıt</p>
        <Link href="/reports/audit" className="text-xs text-primary hover:underline">Tüm Değişiklik Geçmişi →</Link>
      </div>

      <div className={`divide-y rounded-lg border ${loading ? "opacity-60" : ""}`}>
        {rows.map((r) => {
          const a = ACTION_LABEL[r.action] ?? { label: r.action, variant: "outline" as const };
          const changes = r.meta?.changes ?? [];
          return (
            <div key={r.id} className="flex flex-wrap items-start gap-3 px-3 py-2.5">
              <div className="w-36 shrink-0">
                <div className="whitespace-nowrap text-xs">{new Date(r.createdAt).toLocaleString("tr-TR")}</div>
                <div className="truncate text-[11px] text-muted-foreground">{r.userEmail ?? "sistem"}</div>
              </div>
              <Badge variant={a.variant} className="mt-0.5 shrink-0">{a.label}</Badge>
              <div className="min-w-0 flex-1 space-y-0.5">
                {changes.length === 0 && <span className="text-xs text-muted-foreground">{r.meta?.note ?? "—"}</span>}
                {changes.map((c, i) => (
                  <div key={i} className="text-xs">
                    <span className="font-medium">{c.label}:</span>{" "}
                    <span className="text-muted-foreground">{c.from ?? "—"}</span>
                    <span className="mx-1 text-muted-foreground">→</span>
                    <span className={c.to === "KİLİTLENDİ" ? "font-semibold text-amber-600" : "font-medium"}>{c.to ?? "—"}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {pageCount > 1 && (
        <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
          <span>Sayfa {page + 1} / {pageCount}</span>
          <Button type="button" variant="outline" size="sm" disabled={page === 0 || loading} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="size-4" /></Button>
          <Button type="button" variant="outline" size="sm" disabled={page + 1 >= pageCount || loading} onClick={() => setPage((p) => p + 1)}><ChevronRight className="size-4" /></Button>
        </div>
      )}
    </div>
  );
}
