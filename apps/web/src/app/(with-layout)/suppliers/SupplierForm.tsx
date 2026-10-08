"use client";
import React, { useState } from "react";
import type { SupplierRow } from "@velocity/db";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { toast } from "sonner";
import { saveSupplier } from "./formActions";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;
}

export function SupplierForm({ supplier }: { supplier?: SupplierRow }) {
  const [saving, setSaving] = useState(false);
  const [companyType, setCompanyType] = useState<"sahis" | "kurumsal">(supplier?.companyType ?? "kurumsal");
  const isSahis = companyType === "sahis";
  const s = supplier;

  return (
    // onSubmit (form action DEĞİL): React 19 `action` formu kayıttan sonra sıfırlar → kontrollü <select>'ler DOM'da ilk
    // seçeneğe döner ve sonraki kayıt yanlış değeri gönderir (RuleForm "Ürünü Atla" hatasıyla aynı kök neden).
    <form onSubmit={async (e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); setSaving(true); const r = await saveSupplier(fd); if (r && !r.ok) { toast.error(r.error); setSaving(false); } }} className="space-y-6">
      {s && <input type="hidden" name="id" value={s.id} />}
      <Tabs defaultValue="general">
        <TabsList className="flex-wrap">
          <TabsTrigger value="general">Genel</TabsTrigger>
          <TabsTrigger value="contact">Adres & İletişim</TabsTrigger>
          <TabsTrigger value="tech">Teknik & Ayarlar</TabsTrigger>
        </TabsList>

        <TabsContent value="general" className="pt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tedarikçi Adı"><Input name="name" defaultValue={s?.name} required /></Field>
            <Field label="Şirket Türü">
              <select name="companyType" value={companyType} onChange={(e) => setCompanyType(e.target.value as "sahis" | "kurumsal")}
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none">
                <option value="kurumsal">Kurumsal</option>
                <option value="sahis">Şahıs</option>
              </select>
            </Field>
            <Field label="Resmi Ünvan"><Input name="legalTitle" defaultValue={s?.legalTitle ?? ""} /></Field>
            <Field label="Firma Sahibi"><Input name="ownerName" defaultValue={s?.ownerName ?? ""} /></Field>
            <Field label="Vergi Dairesi"><Input name="taxOffice" defaultValue={s?.taxOffice ?? ""} /></Field>
            <Field label={isSahis ? "Vergi / TC No (11 hane)" : "Vergi Numarası (10 hane)"}>
              <Input name="taxNumber" defaultValue={s?.taxNumber ?? ""} inputMode="numeric" maxLength={isSahis ? 11 : 10}
                pattern={isSahis ? "\\d{11}" : "\\d{10}"} title={isSahis ? "Şahıs şirketi için 11 haneli TC No" : "Kurumsal için 10 haneli vergi no"} />
            </Field>
            <Field label="Web Sitesi"><Input name="website" defaultValue={s?.website ?? ""} /></Field>
            <Field label="Çalışan Sayısı"><Input name="employeeCount" type="number" min="0" defaultValue={s?.employeeCount ?? ""} /></Field>
          </div>
        </TabsContent>

        <TabsContent value="contact" className="pt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Şirket Adresi"><Input name="companyAddress" defaultValue={s?.companyAddress ?? ""} /></Field>
            <Field label="İade Depo Adresi"><Input name="returnWarehouseAddress" defaultValue={s?.returnWarehouseAddress ?? ""} /></Field>
            <Field label="Telefon 1"><Input name="phone1" defaultValue={s?.phone1 ?? ""} /></Field>
            <Field label="Telefon 2"><Input name="phone2" defaultValue={s?.phone2 ?? ""} /></Field>
            <Field label="E-posta"><Input name="email" type="email" defaultValue={s?.email ?? ""} /></Field>
            <Field label="Sipariş Maili"><Input name="orderEmail" type="email" placeholder="Boşsa genel e-posta kullanılır" defaultValue={s?.orderEmail ?? ""} /></Field>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="about">Firma Hakkında</Label>
              <textarea id="about" name="about" rows={3} defaultValue={s?.about ?? ""} className="w-full rounded-md border border-input bg-transparent p-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none" />
            </div>
          </div>
        </TabsContent>

        <TabsContent value="tech" className="pt-4 space-y-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Teknik Yetkili Adı"><Input name="techContactName" defaultValue={s?.techContactName ?? ""} /></Field>
            <Field label="Teknik Yetkili E-posta"><Input name="techContactEmail" type="email" defaultValue={s?.techContactEmail ?? ""} /></Field>
            <Field label="Teknik Yetkili Telefon"><Input name="techContactPhone" defaultValue={s?.techContactPhone ?? ""} /></Field>
            <Field label="Öncelik"><Input name="priority" type="number" defaultValue={s?.priority ?? 0} /></Field>
            <Field label="Ortalama Teslim Süresi (gün)"><Input name="avgDeliveryDays" type="number" min="0" defaultValue={s?.avgDeliveryDays ?? ""} /></Field>
          </div>
          <div className="flex items-center gap-3"><Switch id="status" name="status" defaultChecked={s?.status ?? true} /><Label htmlFor="status">Tedarikçi Durumu (Aktif)</Label></div>
          <div className="flex items-center gap-3"><Switch id="xmlIntegrationActive" name="xmlIntegrationActive" defaultChecked={s?.xmlIntegrationActive ?? true} /><Label htmlFor="xmlIntegrationActive">XML Entegrasyonu Aktif</Label></div>
        </TabsContent>
      </Tabs>

      <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving ? "Kaydediliyor…" : "Kaydet"}</Button></div>
    </form>
  );
}
