"use client";
import React, { useState } from "react";
import { toast } from "sonner";
import type { PackageRow, ModuleKey, LimitKey, ModuleGroupKey } from "@velocity/db";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { savePackage } from "./formActions";

interface PackageFormProps {
  pkg?: PackageRow;
  modules: readonly { key: ModuleKey; label: string; group: ModuleGroupKey }[];
  moduleGroups: readonly { key: ModuleGroupKey; label: string }[];
  limits: readonly { key: LimitKey; label: string }[];
}

const dtLocal = (d: Date | string | null | undefined) =>
  d ? new Date(d).toISOString().slice(0, 16) : "";

export function PackageForm({ pkg, modules, moduleGroups, limits }: PackageFormProps) {
  const [saving, setSaving] = useState(false);
  const submit = async (fd: FormData) => {
    if (Number(fd.get("priceMonthlyUsd") || 0) <= 0) { toast.error("Aylık fiyat 0'dan büyük olmalı — bu sistemde ücretsiz paket yoktur."); return; }
    if (Number(fd.get("priceYearlyUsd") || 0) <= 0) { toast.error("Yıllık fiyat 0'dan büyük olmalı — yıllık döngü bedava satın alınamaz."); return; }
    setSaving(true);
    const r = await savePackage(fd);
    setSaving(false);
    if (r && !r.ok) toast.error(r.error ?? "Kaydedilemedi");
  };
  return (
    <form action={submit} className="space-y-6">
      {pkg && <input type="hidden" name="id" value={pkg.id} />}

      <Tabs defaultValue="general">
        <TabsList className="flex-wrap">
          <TabsTrigger value="general">Genel Bilgiler</TabsTrigger>
          <TabsTrigger value="limits">Limitler</TabsTrigger>
          <TabsTrigger value="features">Özellikler</TabsTrigger>
          <TabsTrigger value="discounts">İndirimler</TabsTrigger>
        </TabsList>

        <TabsContent value="general" className="pt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="name">Ad</Label><Input id="name" name="name" defaultValue={pkg?.name} required /></div>
            <div className="flex items-center gap-3 pt-6"><Switch id="isActive" name="isActive" defaultChecked={pkg?.isActive ?? true} /><Label htmlFor="isActive">Aktif</Label></div>
            <div className="space-y-1.5"><Label htmlFor="priceMonthlyUsd">Aylık (USD) <span className="text-destructive">*</span></Label><Input id="priceMonthlyUsd" name="priceMonthlyUsd" type="number" step="0.01" min="0.01" required defaultValue={pkg?.priceMonthlyUsd ?? ""} placeholder="0'dan büyük" /></div>
            <div className="space-y-1.5"><Label htmlFor="priceYearlyUsd">Yıllık (USD) <span className="text-destructive">*</span></Label><Input id="priceYearlyUsd" name="priceYearlyUsd" type="number" step="0.01" min="0.01" required defaultValue={pkg?.priceYearlyUsd ?? ""} placeholder="0'dan büyük" /></div>
            <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="description">Açıklama</Label><Input id="description" name="description" defaultValue={pkg?.description ?? ""} /></div>
            <div className="sm:col-span-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
              <div className="flex items-center gap-3"><Switch id="isHidden" name="isHidden" defaultChecked={pkg?.isHidden ?? false} /><Label htmlFor="isHidden">Gizli paket</Label></div>
              <p className="mt-1.5 text-xs text-muted-foreground">Açıkken bu paket public fiyatlandırmada, kayıt/ödeme adımında ve yükseltme ekranında GÖRÜNMEZ. Admin panelinden oluşturulur ve müşterilere elle atanır; atanmış müşteri paketi yenileyebilir.</p>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="limits" className="pt-4">
          <p className="mb-3 text-sm text-muted-foreground">Boş bırakılan limit sınırsız kabul edilir.</p>
          <div className="grid gap-4 sm:grid-cols-3">
            {limits.map((l) => (
              <div key={l.key} className="space-y-1.5">
                <Label htmlFor={`lim_${l.key}`}>{l.label}</Label>
                <Input id={`lim_${l.key}`} name={`lim_${l.key}`} type="number" min="0" defaultValue={pkg?.limits[l.key] ?? ""} />
              </div>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="features" className="pt-4">
          <p className="mb-3 text-sm text-muted-foreground">Pakete dahil olan modüller (müşteriye özellik olarak gösterilir).</p>
          <div className="space-y-5">
            {moduleGroups.map((g) => {
              const mods = modules.filter((m) => m.group === g.key);
              if (mods.length === 0) return null;
              return (
                <div key={g.key}>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.label}</h4>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {mods.map((m) => (
                      <label key={m.key} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" name={`mod_${m.key}`} defaultChecked={pkg?.modules.includes(m.key)} className="size-4 rounded border-input accent-primary" />
                        {m.label}
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </TabsContent>

        <TabsContent value="discounts" className="pt-4">
          <p className="mb-3 text-sm text-muted-foreground">Süreli indirim: aylık ve/veya yıllık için yüzde girin; geçerlilik aralığı boşsa indirim uygulanmaz.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="discountMonthlyPct">Aylık İndirim (%)</Label><Input id="discountMonthlyPct" name="discountMonthlyPct" type="number" min="0" max="100" step="0.01" defaultValue={pkg?.discountMonthlyPct ?? ""} /></div>
            <div className="space-y-1.5"><Label htmlFor="discountYearlyPct">Yıllık İndirim (%)</Label><Input id="discountYearlyPct" name="discountYearlyPct" type="number" min="0" max="100" step="0.01" defaultValue={pkg?.discountYearlyPct ?? ""} /></div>
            <div className="space-y-1.5"><Label htmlFor="discountStartsAt">Başlangıç</Label><Input id="discountStartsAt" name="discountStartsAt" type="datetime-local" defaultValue={dtLocal(pkg?.discountStartsAt)} /></div>
            <div className="space-y-1.5"><Label htmlFor="discountEndsAt">Bitiş</Label><Input id="discountEndsAt" name="discountEndsAt" type="datetime-local" defaultValue={dtLocal(pkg?.discountEndsAt)} /></div>
          </div>
        </TabsContent>
      </Tabs>

      <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving ? "Kaydediliyor…" : "Kaydet"}</Button></div>
    </form>
  );
}
