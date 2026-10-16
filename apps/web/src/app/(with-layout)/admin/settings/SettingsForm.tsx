"use client";
import React, { useState } from "react";
import { toast } from "sonner";
import type { PlatformSettingsView, AiModelRow } from "@velocity/db";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { saveSettings } from "./actions";
import { ThemeV2Editor } from "./ThemeV2Editor";

const secretBadge = (set: boolean) =>
  set ? <Badge variant="success">kayıtlı</Badge> : <Badge variant="secondary">boş</Badge>;

function Field({ label, children, badge }: { label: string; children: React.ReactNode; badge?: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="flex items-center gap-1.5">{label}{badge}</Label>
      {children}
    </div>
  );
}

function Select({ name, defaultValue, options }: { name: string; defaultValue: string; options: [string, string][] }) {
  return (
    <select
      name={name}
      defaultValue={defaultValue}
      className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

export default function SettingsForm({ settings: s, aiModels }: { settings: PlatformSettingsView; aiModels: AiModelRow[] }) {
  const [saving, setSaving] = useState(false);
  const [activeModelId, setActiveModelId] = useState(s.activeAiModelId ?? "");

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    const fd = new FormData(e.currentTarget);
    try {
      await saveSettings(fd);
      toast.success("Ayarlar kaydedildi");
    } catch {
      toast.error("Kaydedilemedi");
    } finally {
      setSaving(false);
    }
  };

  const tabs = [
    ["site", "Site Ayarları"],
    ["membership", "Üyelik Ayarları"],
    ["google", "Google Ayarları"],
    ["mail", "Mail Ayarları"],
    ["ai", "Yapay Zeka Ayarları"],
    ["payment", "Ödeme Ayarları"],
    ["theme", "Tema Ayarları"],
  ] as const;

  return (
    <Card>
      <CardContent>
        <form onSubmit={onSubmit}>
          <Tabs defaultValue="site">
            <TabsList className="mb-4 flex-wrap">
              {tabs.map(([id, label]) => <TabsTrigger key={id} value={id}>{label}</TabsTrigger>)}
            </TabsList>

            <TabsContent value="site" className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Site Adı"><Input name="siteName" defaultValue={s.siteName} /></Field>
                <Field label="İletişim E-postası"><Input name="contactEmail" defaultValue={s.contactEmail ?? ""} /></Field>
                <Field label="WhatsApp Destek No"><Input name="whatsappNumber" defaultValue={s.whatsappNumber ?? ""} placeholder="+905551112233" /></Field>
                <Field label="Logo">
                  <input type="file" name="logoFile" accept="image/*" className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-1.5 file:text-sm hover:file:bg-accent" />
                  {s.logoUrl && <img src={s.logoUrl} alt="logo" className="mt-2 h-10 rounded border bg-white object-contain p-1" />}
                </Field>
                <Field label="Favicon">
                  <input type="file" name="faviconFile" accept="image/png,image/x-icon,image/svg+xml" className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-1.5 file:text-sm hover:file:bg-accent" />
                  {s.faviconUrl && <img src={s.faviconUrl} alt="favicon" className="mt-2 size-8 rounded border bg-white object-contain p-1" />}
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Dil"><Input name="defaultLocale" defaultValue={s.defaultLocale} /></Field>
                <Field label="Para Birimi"><Input name="defaultCurrency" defaultValue={s.defaultCurrency} /></Field>
                <Field label="Kur Kaynağı">
                  <Select name="exchangeRateSource" defaultValue={s.exchangeRateSource} options={[["tcmb", "TCMB"], ["manuel", "Manuel"]]} />
                </Field>
              </div>

              <h3 className="mt-6 mb-1 font-medium">Şirket Bilgileri</h3>
              <p className="mb-3 text-xs text-muted-foreground">KVKK, Gizlilik gibi yasal metinlerin altında &quot;veri sorumlusu&quot; bloğu olarak gösterilir.</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Ticari Unvan"><Input name="companyLegalName" defaultValue={s.companyInfo?.legalName ?? ""} placeholder="ör. Velocity Yazılım A.Ş." /></Field>
                <Field label="Telefon"><Input name="companyPhone" defaultValue={s.companyInfo?.phone ?? ""} /></Field>
                <div className="sm:col-span-2"><Field label="Adres"><Input name="companyAddress" defaultValue={s.companyInfo?.address ?? ""} /></Field></div>
                <Field label="Vergi Dairesi"><Input name="companyTaxOffice" defaultValue={s.companyInfo?.taxOffice ?? ""} /></Field>
                <Field label="Vergi No"><Input name="companyTaxNumber" defaultValue={s.companyInfo?.taxNumber ?? ""} /></Field>
                <Field label="MERSİS No"><Input name="companyMersisNo" defaultValue={s.companyInfo?.mersisNo ?? ""} /></Field>
                <Field label="KEP Adresi"><Input name="companyKepAddress" defaultValue={s.companyInfo?.kepAddress ?? ""} /></Field>
                <Field label="Resmi E-posta"><Input name="companyEmail" defaultValue={s.companyInfo?.email ?? ""} /></Field>
              </div>
            </TabsContent>

            <TabsContent value="membership" className="space-y-4">
              <div className="flex items-center gap-3">
                <Switch id="registrationOpen" name="registrationOpen" defaultChecked={s.registrationOpen} />
                <Label htmlFor="registrationOpen">Üyelikler açık (self-serve kayıt)</Label>
              </div>
              <p className="ml-11 -mt-2 text-xs text-muted-foreground">Kapatıldığında kayıt sayfası &quot;Kayıt şu anda kapalı&quot; mesajı gösterir; mevcut üyeler girmeye devam eder.</p>
              <div className="flex items-center gap-3">
                <Switch id="requireEmailVerification" name="requireEmailVerification" defaultChecked={s.requireEmailVerification} />
                <Label htmlFor="requireEmailVerification">E-posta doğrulaması zorunlu</Label>
              </div>
              <p className="ml-11 -mt-2 text-xs text-muted-foreground">Yeni üyeler e-postalarını doğrulamadan panele giremez (SMTP ayarlarının tanımlı olması gerekir).</p>
            </TabsContent>

            <TabsContent value="google">
              <h3 className="mb-3 font-medium">Google ile Giriş (OAuth)</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Google Client ID"><Input name="googleClientId" defaultValue={s.googleClientId ?? ""} placeholder="xxxx.apps.googleusercontent.com" /></Field>
                <Field label="Google Client Secret" badge={secretBadge(s.googleClientSecretSet)}>
                  <Input name="googleClientSecret" type="password" placeholder={s.googleClientSecretSet ? "Değiştirmek için yeni secret girin" : ""} />
                </Field>
              </div>
              <p className="mt-2 mb-6 text-xs text-muted-foreground">İkisi de doluysa giriş sayfasında &quot;Google ile Giriş&quot; butonu görünür. Yönlendirme URI&apos;si: <code className="rounded bg-muted px-1">https://siteniz.com/api/auth/callback/google</code></p>

              <h3 className="mb-3 font-medium">Analytics & reCAPTCHA</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Google Analytics Ölçüm ID"><Input name="gaMeasurementId" placeholder="G-XXXXXXX" defaultValue={s.gaMeasurementId ?? ""} /></Field>
                <Field label="reCAPTCHA Site Key"><Input name="recaptchaSiteKey" defaultValue={s.recaptchaSiteKey ?? ""} /></Field>
                <Field label="reCAPTCHA Secret Key" badge={secretBadge(s.recaptchaSecretSet)}>
                  <Input name="recaptchaSecretKey" type="password" placeholder={s.recaptchaSecretSet ? "Değiştirmek için yeni anahtar girin" : ""} />
                </Field>
              </div>

              <h3 className="mt-6 mb-3 font-medium">SEO / Meta & Open Graph</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Meta Başlık (title)"><Input name="seoMetaTitle" defaultValue={s.seoMetaTitle ?? ""} placeholder="Boşsa Site Adı kullanılır" /></Field>
                <Field label="Meta Anahtar Kelimeler"><Input name="seoKeywords" defaultValue={s.seoKeywords ?? ""} placeholder="virgülle ayırın" /></Field>
                <div className="sm:col-span-2"><Field label="Meta Açıklama (description)"><Input name="seoMetaDescription" defaultValue={s.seoMetaDescription ?? ""} /></Field></div>
                <Field label="OG Başlık"><Input name="ogTitle" defaultValue={s.ogTitle ?? ""} /></Field>
                <Field label="Twitter Hesabı"><Input name="twitterSite" defaultValue={s.twitterSite ?? ""} placeholder="@kullaniciadi" /></Field>
                <div className="sm:col-span-2"><Field label="OG Açıklama"><Input name="ogDescription" defaultValue={s.ogDescription ?? ""} /></Field></div>
                <Field label="OG Görseli">
                  <input type="file" name="ogImageFile" accept="image/*" className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-1.5 file:text-sm hover:file:bg-accent" />
                  {s.ogImageUrl && <img src={s.ogImageUrl} alt="og" className="mt-2 h-16 rounded border bg-white object-contain p-1" />}
                </Field>
              </div>
            </TabsContent>

            <TabsContent value="mail">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="SMTP Host"><Input name="smtpHost" defaultValue={s.smtpHost ?? ""} /></Field>
                <Field label="Port"><Input name="smtpPort" type="number" defaultValue={s.smtpPort ?? ""} /></Field>
                <Field label="Kullanıcı"><Input name="smtpUser" defaultValue={s.smtpUser ?? ""} /></Field>
                <Field label="Gönderen (From)"><Input name="smtpFrom" defaultValue={s.smtpFrom ?? ""} /></Field>
                <Field label="SMTP Şifresi" badge={secretBadge(s.smtpPassSet)}>
                  <Input name="smtpPass" type="password" placeholder={s.smtpPassSet ? "Değiştirmek için yeni şifre girin" : ""} />
                </Field>
              </div>
            </TabsContent>

            <TabsContent value="ai" className="space-y-4">
              <Field label="Aktif Model">
                <select
                  name="activeAiModelId"
                  value={activeModelId}
                  onChange={(e) => setActiveModelId(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <option value="">— Seçili değil —</option>
                  {aiModels.filter((m) => m.isActive).map((m) => <option key={m.id} value={m.id}>{`${m.provider} · ${m.label || m.modelId}`}</option>)}
                </select>
              </Field>
              {aiModels.length === 0 && (
                <p className="text-sm text-muted-foreground">Henüz model yok. <a href="/admin/ai" className="text-foreground hover:underline">AI Modelleri</a> sayfasından ücret politikasıyla model ekleyin.</p>
              )}
              <p className="rounded-md border bg-muted/40 p-2 text-sm text-muted-foreground">API anahtarları artık <strong>her müşteri kendi hesabından</strong> yönetir (Araçlar → Entegrasyonlar). Platform anahtarı tutulmaz. Aşağıda tüm müşterilerin AI kullanımı ve maliyeti raporlanır.</p>
              <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">AI maliyet raporu ve istek logları artık menüdeki <a href="/admin/ai-report" className="text-primary hover:underline">AI Raporu</a> sayfasında.</p>
            </TabsContent>

            <TabsContent value="payment">
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Sağlayıcı">
                  <Select name="paymentProvider" defaultValue={s.paymentProvider} options={[["none", "Yok (Sandbox)"], ["iyzico", "iyzico"], ["paytr", "PayTR"]]} />
                </Field>
                <Field label="Public Key (iyzico: API Key · PayTR: Merchant ID)"><Input name="paymentPublicKey" defaultValue={s.paymentPublicKey ?? ""} /></Field>
                <Field label="Secret Key (iyzico: Secret Key · PayTR: Merchant Key)" badge={secretBadge(s.paymentSecretSet)}>
                  <Input name="paymentSecretKey" type="password" placeholder={s.paymentSecretSet ? "Değiştirmek için yeni anahtar girin" : ""} />
                </Field>
                <Field label="Salt (yalnız PayTR: Merchant Salt)" badge={secretBadge(s.paymentSaltSet)}>
                  <Input name="paymentSalt" type="password" placeholder={s.paymentSaltSet ? "Değiştirmek için yeni değer girin" : ""} />
                </Field>
                <Field label="Test Modu">
                  <label className="flex h-9 items-center gap-2 text-sm">
                    <input type="checkbox" name="paymentTestMode" defaultChecked={s.paymentTestMode} className="size-4 rounded border-input accent-primary" />
                    Açık (iyzico sandbox / PayTR test_mode=1)
                  </label>
                </Field>
                <Field label="Ödemesiz Ek Süre (gün)">
                  <Input name="gracePeriodDays" type="number" min="0" max="60" defaultValue={String(s.gracePeriodDays)} />
                </Field>
              </div>
              <p className="mt-3 rounded-md border bg-muted/40 p-2 text-xs text-muted-foreground">
                <strong>PayTR:</strong> Mağaza panelindeki <em>Bildirim URL</em> alanına <code>https://ALAN-ADINIZ/api/payments/paytr</code> yazılmalıdır (ödeme onayı bu adrese gelir).
                <strong className="ml-2">iyzico:</strong> callback otomatik ayarlanır (<code>/api/payments/iyzico</code>); yalnız API Key + Secret Key yeterlidir.
              </p>
            </TabsContent>

            <TabsContent value="theme" className="space-y-6">
              <div>
                <h3 className="text-base font-semibold">Tema ve görünüm · Yeni tasarım</h3>
                <p className="mb-4 text-sm text-muted-foreground">Paneli markanıza göre şekillendirin. Sağdaki önizleme her değişiklikte anında güncellenir; kaydedince yeni tasarımı kullanan herkese uygulanır.</p>
                <ThemeV2Editor initial={s.themeV2} />
              </div>
              <details className="rounded-lg border p-4">
                <summary className="cursor-pointer text-sm font-semibold">Klasik arayüz renkleri</summary>
                <p className="mt-1 mb-3 text-xs text-muted-foreground">Yalnız eski (klasik) tasarımı kullananlara uygulanır.</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Primary Renk">
                  <div className="flex items-center gap-2">
                    <input type="color" name="themePrimary" defaultValue={s.themePrimary} className="h-9 w-12 cursor-pointer rounded border border-input bg-transparent" />
                    <Input name="themePrimaryHex" defaultValue={s.themePrimary} readOnly className="w-32" />
                  </div>
                </Field>
                <Field label="Secondary Renk">
                  <div className="flex items-center gap-2">
                    <input type="color" name="themeSecondary" defaultValue={s.themeSecondary} className="h-9 w-12 cursor-pointer rounded border border-input bg-transparent" />
                    <Input name="themeSecondaryHex" defaultValue={s.themeSecondary} readOnly className="w-32" />
                  </div>
                </Field>
              </div>
              <p className="mt-3 text-sm text-muted-foreground">Aktif menü, butonlar ve vurgular primary renkten türetilir. Kaydettikten sonra sayfayı yenileyin.</p>
              </details>
            </TabsContent>
          </Tabs>

          <div className="mt-6 flex justify-end">
            <Button type="submit" disabled={saving}>{saving ? "Kaydediliyor…" : "Kaydet"}</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
