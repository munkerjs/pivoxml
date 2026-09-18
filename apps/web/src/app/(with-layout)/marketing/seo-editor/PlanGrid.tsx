"use client";
import { useEffect, useState } from "react";
import { seoPlanTiming } from "./planTiming";
import { Plus, Pencil, Eye, Trash2, Search, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import type { SeoPage, SeoPlanRecord } from "@velocity/db";
const status: Record<string, string> = {
  draft: "Taslak",
  running: "Çalışıyor",
  paused: "Duraklatıldı",
  budget_paused: "Bütçe bekliyor",
  cancelled: "İptal edildi",
  completed: "Tamamlandı",
};
export function PlanGrid({
  plans,
  search,
  sort,
  onSearch,
  onSort,
  onNew,
  onOpen,
  onDelete,
  onPage,
}: {
  plans: SeoPage<SeoPlanRecord>;
  search: string;
  sort: string;
  onSearch: (v: string) => void;
  onSort: (v: "updatedAt" | "name") => void;
  onNew: () => void;
  onOpen: (p: SeoPlanRecord) => void;
  onDelete: (p: SeoPlanRecord) => void;
  onPage: (p: number) => void;
}) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">SEO planları</h2>
          <p className="text-sm text-muted-foreground">
            İçerik planlarınızı ve ürünlerin ilerlemesini buradan yönetin.
          </p>
        </div>
        <Button onClick={onNew}>
          <Plus className="mr-2 size-4" />
          Yeni ekle
        </Button>
      </div>
      <div className="rounded-lg border bg-card">
        <div className="flex flex-wrap items-center gap-3 border-b p-4">
          <div className="relative min-w-48 flex-1 max-w-sm">
            <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
            <Input
              aria-label="Planlarda ara"
              placeholder="Plan adıyla ara…"
              className="pl-10"
              value={search}
              onChange={e => onSearch(e.target.value)}
            />
          </div>
          <select
            aria-label="Planları sırala"
            className="h-9 rounded-md border bg-background px-3 text-sm"
            value={sort}
            onChange={e => onSort(e.target.value as "name" | "updatedAt")}
          >
            <option value="updatedAt">Son güncellenen</option>
            <option value="name">Plan adı A–Z</option>
          </select>
          <span className="ml-auto text-sm text-muted-foreground">
            {plans.total} plan
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left text-muted-foreground">
              <tr>
                {[
                  "Plan",
                  "Durum",
                  "Ürün / ilerleme",
                  "AI maliyeti",
                  "Zamanlama",
                  "İşlemler",
                ].map(t => (
                  <th
                    key={t}
                    className="whitespace-nowrap px-4 py-3 font-medium"
                  >
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {!plans.rows.length ? (
                <tr>
                  <td colSpan={6} className="p-12 text-center">
                    <Sparkles className="mx-auto mb-3 size-8 text-muted-foreground" />
                    <p className="font-medium">
                      {search
                        ? "Eşleşen plan bulunamadı"
                        : "Henüz SEO planınız yok"}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {search
                        ? "Farklı bir adla aramayı deneyin."
                        : "Yeni ekle ile ürünlerinizi seçip ilk planınızı hazırlayın."}
                    </p>
                  </td>
                </tr>
              ) : (
                plans.rows.map(p => {
                  const g = p.progress;
                  const total = g?.total || p.selection.total;
                  const done = g
                    ? g.completed + g.failed + g.skipped + g.review + g.unknown
                    : 0;
                  const pct = total ? Math.round((done / total) * 100) : 0;
                  return (
                    <tr
                      key={p.id}
                      className="border-b last:border-0 hover:bg-muted/30"
                    >
                      <td className="px-4 py-4">
                        <button
                          className="font-medium text-left hover:text-primary"
                          onClick={() => onOpen(p)}
                        >
                          {p.name}
                        </button>
                        <div className="mt-1 text-xs text-muted-foreground">
                          {Object.keys(p.config.fields).length} içerik alanı ·
                          sürüm {p.version}
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <Badge
                          variant={
                            p.status === "running" ? "default" : "secondary"
                          }
                        >
                          {status[p.status]}
                        </Badge>
                      </td>
                      <td className="min-w-44 px-4 py-4">
                        <div className="mb-2 flex justify-between gap-4 text-xs">
                          <span>
                            {done} / {total} ürün
                          </span>
                          <span>%{pct}</span>
                        </div>
                        <div
                          className="h-1.5 rounded-full bg-muted"
                          role="progressbar"
                          aria-valuenow={pct}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`${p.name} ilerleme`}
                        >
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        {!!g && g.failed + g.review + g.unknown > 0 && (
                          <p className="mt-1 text-xs text-amber-700">
                            {g.failed + g.review + g.unknown} ürün dikkat
                            gerektiriyor
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-4 tabular-nums">
                        ${Number(p.knownCostUsd).toFixed(4)}
                        <p className="text-xs text-muted-foreground">
                          Bütçe ${p.config.budgetUsd}
                        </p>
                        {Number(p.reservedCostUsd) > 0 && (
                          <p className="text-xs text-muted-foreground">
                            Rezerve ${Number(p.reservedCostUsd).toFixed(4)}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-xs">
                        <p className="mb-1 font-medium">
                          {seoPlanTiming(
                            p.status,
                            p.config.schedule,
                            p.progress,
                            now
                          )}
                        </p>
                        Hedef:
                        {new Date(p.config.schedule.startAt).toLocaleDateString(
                          "tr-TR",
                          { timeZone: p.config.schedule.timezone }
                        )}{" "}
                        –{" "}
                        {new Date(p.config.schedule.endAt).toLocaleDateString(
                          "tr-TR",
                          { timeZone: p.config.schedule.timezone }
                        )}
                        <p className="mt-1 text-muted-foreground">
                          {p.config.schedule.workStartHour}:00 –{" "}
                          {p.config.schedule.workEndHour}:00 ·{" "}
                          {p.config.schedule.timezone}
                        </p>
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => onOpen(p)}
                          >
                            {p.status === "draft" ? (
                              <Pencil className="mr-1 size-3.5" />
                            ) : (
                              <Eye className="mr-1 size-3.5" />
                            )}
                            {p.status === "draft" ? "Düzenle" : "İncele"}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`${p.name} planını sil`}
                            title={
                              ["draft", "cancelled", "completed"].includes(
                                p.status
                              )
                                ? "Planı sil"
                                : "Önce planı iptal edin"
                            }
                            disabled={
                              !["draft", "cancelled", "completed"].includes(
                                p.status
                              )
                            }
                            onClick={() => onDelete(p)}
                          >
                            <Trash2 className="size-4 text-destructive" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t px-4 py-3 text-sm text-muted-foreground">
          <span>
            Sayfa {plans.page} /{" "}
            {Math.max(1, Math.ceil(plans.total / plans.pageSize))}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={plans.page <= 1}
              onClick={() => onPage(plans.page - 1)}
            >
              Önceki
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={plans.page * plans.pageSize >= plans.total}
              onClick={() => onPage(plans.page + 1)}
            >
              Sonraki
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
