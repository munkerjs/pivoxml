"use client";
import React, { useState } from "react";
import type { PackageRow, ModuleKey, LimitKey } from "@velocity/db";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { savePackage } from "./formActions";

interface PackageFormProps {
  pkg?: PackageRow;
  modules: readonly { key: ModuleKey; label: string }[];
  limits: readonly { key: LimitKey; label: string }[];
}

export function PackageForm({ pkg, modules, limits }: PackageFormProps) {
  const [saving, setSaving] = useState(false);
  return (
    <form action={async (fd) => { setSaving(true); await savePackage(fd); }} className="space-y-6">
      {pkg && <input type="hidden" name="id" value={pkg.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="name">Ad</Label><Input id="name" name="name" defaultValue={pkg?.name} required /></div>
        <div className="flex items-center gap-3 pt-6"><Switch id="isActive" name="isActive" defaultChecked={pkg?.isActive ?? true} /><Label htmlFor="isActive">Aktif</Label></div>
        <div className="space-y-1.5"><Label htmlFor="priceMonthlyUsd">Aylık (USD)</Label><Input id="priceMonthlyUsd" name="priceMonthlyUsd" type="number" step="0.01" defaultValue={pkg?.priceMonthlyUsd ?? "0"} /></div>
        <div className="space-y-1.5"><Label htmlFor="priceYearlyUsd">Yıllık (USD)</Label><Input id="priceYearlyUsd" name="priceYearlyUsd" type="number" step="0.01" defaultValue={pkg?.priceYearlyUsd ?? "0"} /></div>
        <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="description">Açıklama</Label><Input id="description" name="description" defaultValue={pkg?.description ?? ""} /></div>
      </div>

      <Tabs defaultValue="modules">
        <TabsList>
          <TabsTrigger value="modules">Modüller</TabsTrigger>
          <TabsTrigger value="limits">Limitler</TabsTrigger>
        </TabsList>

        <TabsContent value="modules" className="pt-4">
          <div className="grid gap-2 sm:grid-cols-3">
            {modules.map((m) => (
              <label key={m.key} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name={`mod_${m.key}`} defaultChecked={pkg?.modules.includes(m.key)} className="size-4 rounded border-input accent-primary" />
                {m.label}
              </label>
            ))}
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
      </Tabs>

      <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving ? "Kaydediliyor…" : "Kaydet"}</Button></div>
    </form>
  );
}
