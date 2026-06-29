"use client";
import React, { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { saveSupplier } from "./formActions";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;
}

export function SupplierForm() {
  const [saving, setSaving] = useState(false);
  const [companyType, setCompanyType] = useState<"sahis" | "kurumsal">("kurumsal");
  const isSahis = companyType === "sahis";

  return (
    <form action={async (fd) => { setSaving(true); await saveSupplier(fd); }} className="space-y-6">
      <Tabs defaultValue="general">
        <TabsList className="flex-wrap">
          <TabsTrigger value="general">Genel</TabsTrigger>
          <TabsTrigger value="contact">Adres & İletişim</TabsTrigger>
          <TabsTrigger value="tech">Teknik & Ayarlar</TabsTrigger>
        </TabsList>

        <TabsContent value="general" className="pt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tedarikçi Adı"><Input name="name" required /></Field>
            <Field label="Şirket Türü">
              <select name="companyType" value={companyType} onChange={(e) => setCompanyType(e.target.value as "sahis" | "kurumsal")}
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none">
                <option value="kurumsal">Kurumsal</option>
                <option value="sahis">Şahıs</option>
              </select>
            </Field>
            <Field label="Resmi Ünvan"><Input name="legalTitle" /></Field>
            <Field label="Firma Sahibi"><Input name="ownerName" /></Field>
            <Field label="Vergi Dairesi"><Input name="taxOffice" /></Field>
            <Field label={isSahis ? "Vergi / TC No (11 hane)" : "Vergi Numarası (10 hane)"}>
              <Input name="taxNumber" inputMode="numeric" maxLength={isSahis ? 11 : 10}
                pattern={isSahis ? "\\d{11}" : "\\d{10}"} title={isSahis ? "Şahıs şirketi için 11 haneli TC No" : "Kurumsal için 10 haneli vergi no"} />
            </Field>
            <Field label="Web Sitesi"><Input name="website" /></Field>
            <Field label="Çalışan Sayısı"><Input name="employeeCount" type="number" min="0" /></Field>
          </div>
        </TabsContent>

        <TabsContent value="contact" className="pt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Şirket Adresi"><Input name="companyAddress" /></Field>
            <Field label="İade Depo Adresi"><Input name="returnWarehouseAddress" /></Field>
            <Field label="Telefon 1"><Input name="phone1" /></Field>
            <Field label="Telefon 2"><Input name="phone2" /></Field>
            <Field label="E-posta"><Input name="email" type="email" /></Field>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="about">Firma Hakkında</Label>
              <textarea id="about" name="about" rows={3} className="w-full rounded-md border border-input bg-transparent p-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none" />
            </div>
          </div>
        </TabsContent>

        <TabsContent value="tech" className="pt-4 space-y-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Teknik Yetkili Adı"><Input name="techContactName" /></Field>
            <Field label="Teknik Yetkili E-posta"><Input name="techContactEmail" type="email" /></Field>
            <Field label="Teknik Yetkili Telefon"><Input name="techContactPhone" /></Field>
            <Field label="Öncelik"><Input name="priority" type="number" defaultValue="0" /></Field>
            <Field label="Varsayılan Kâr Marjı (%)"><Input name="defaultProfitMargin" type="number" step="0.01" /></Field>
            <Field label="Ortalama Teslim Süresi (gün)"><Input name="avgDeliveryDays" type="number" min="0" /></Field>
          </div>
          <div className="flex items-center gap-3"><Switch id="status" name="status" defaultChecked /><Label htmlFor="status">Tedarikçi Durumu (Aktif)</Label></div>
          <div className="flex items-center gap-3"><Switch id="xmlIntegrationActive" name="xmlIntegrationActive" defaultChecked /><Label htmlFor="xmlIntegrationActive">XML Entegrasyonu Aktif</Label></div>
        </TabsContent>
      </Tabs>

      <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving ? "Kaydediliyor…" : "Kaydet"}</Button></div>
    </form>
  );
}
