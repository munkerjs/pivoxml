"use client";
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { FeedRow } from "@velocity/db";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { InfoTip } from "@/components/ui/InfoTip";
import { Accordion } from "@/components/ui/Accordion";
import { Network } from "lucide-react";
import { saveFeed } from "./formActions";
import { XmlExplorer } from "./XmlExplorer";
import { ServerIpInfo } from "./ServerIpInfo";

export interface FeedCatalogs {
  matchMethods: readonly { key: string; label: string }[];
  encodings: readonly string[];
  userAgents: readonly { key: string; label: string; value: string }[];
  cronPresets: readonly { key: string; label: string }[];
  currencies: readonly string[];
  fxSources: readonly { key: string; label: string }[];
}

function Field({ label, tip, children }: { label: string; tip?: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label className="flex items-center">{label}{tip && <InfoTip text={tip} />}</Label>{children}</div>;
}
function NativeSelect({ name, value, onChange, defaultValue, children }: { name: string; value?: string; onChange?: (v: string) => void; defaultValue?: string; children: React.ReactNode }) {
  return (
    <select name={name} value={value} defaultValue={value === undefined ? defaultValue : undefined} onChange={onChange ? (e) => onChange(e.target.value) : undefined}
      className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none">
      {children}
    </select>
  );
}

export function FeedForm({ feed, suppliers, catalogs }: { feed?: FeedRow; suppliers: { id: string; name: string }[]; catalogs: FeedCatalogs }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const uaPresetValues = catalogs.userAgents.filter((u) => u.key !== "manual").map((u) => u.value);
  const cronPresetKeys = catalogs.cronPresets.filter((c) => c.key !== "manual").map((c) => c.key);

  const [ua, setUa] = useState<string>(
    feed?.userAgent ? (uaPresetValues.includes(feed.userAgent) ? feed.userAgent : "manual") : (uaPresetValues[0] ?? ""),
  );
  const [cron, setCron] = useState<string>(
    feed?.cronExpr ? (cronPresetKeys.includes(feed.cronExpr) ? feed.cronExpr : "manual") : "",
  );
  const [fxSource, setFxSource] = useState<string>(feed?.fxSource ?? "tcmb");
  const [discountsOn, setDiscountsOn] = useState<boolean>(feed?.discountsEnabled ?? true);

  return (
    <form
      // action= DEĞİL, onSubmit: React 19 form action'ı bitince formu otomatik reset() eder.
      // Reset, kontrollü select'leri (Çalışma Aralığı/User-Agent/Kur Kaynağı) DOM'da ilk
      // seçeneğe düşürür; state değişmediği için React yeniden render edip düzeltmez →
      // kayıt sonrası "— Seçiniz —" görünür, F5'te doğru gelir (veri doğru, ekran bozuk).
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget); // await'ten ÖNCE: sonrasında currentTarget null olur
        setSaving(true);
        try {
          const res = await saveFeed(fd);
          if (!res.ok) { toast.error(res.error ?? "Kaydedilemedi"); return; }
          if (feed) { toast.success("Değişiklikler kaydedildi"); router.refresh(); }
          else { toast.success("Feed oluşturuldu"); router.push(`/feeds/${res.id}`); }
        } catch { toast.error("Kaydedilemedi"); }
        finally { setSaving(false); }
      }}
      className="space-y-6"
    >
      {feed && <input type="hidden" name="id" value={feed.id} />}
      <Tabs defaultValue="general">
        <TabsList className="flex-wrap">
          <TabsTrigger value="general">Genel</TabsTrigger>
          <TabsTrigger value="match">Eşleştirme</TabsTrigger>
          <TabsTrigger value="auth">Kimlik Doğrulama</TabsTrigger>
          <TabsTrigger value="tech">Teknik</TabsTrigger>
          <TabsTrigger value="finance">Finansal</TabsTrigger>
          <TabsTrigger value="schedule">Planlama</TabsTrigger>
        </TabsList>

        <TabsContent value="general" className="pt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Feed Adı"><Input name="name" defaultValue={feed?.name} required /></Field>
            <Field label="Tedarikçi">
              <NativeSelect name="supplierId" defaultValue={feed?.supplierId}>
                <option value="">— Seçiniz —</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </NativeSelect>
            </Field>
            <div className="sm:col-span-2"><Field label="XML Kaynağı (URL)"><Input name="xmlUrl" defaultValue={feed?.xmlUrl} placeholder="https://tedarikci.com/feed.xml" /></Field></div>
            {/* Bazı tedarikçiler IP yetkisi ister → sunucunun çıkış IP'si (tıklayınca tembel yüklenir). */}
            <div className="sm:col-span-2">
              <Accordion defaultOpen="" items={[{
                key: "ip",
                icon: <Network className="size-4 text-muted-foreground" />,
                title: "IP Adresi Bilgilendirmesi",
                content: <ServerIpInfo />,
              }]} />
            </div>
            <Field label="Parti Boyutu" tip="XML'deki TÜM ürünler işlenir; bu değer kaçar ürünlük gruplar halinde işleneceğini belirler (sisteme yükü dağıtmak için). Ürün sayısını SINIRLAMAZ."><Input name="productBatchSize" type="number" min="1" max="1500" defaultValue={feed?.productBatchSize ?? 500} /></Field>
            <div className="flex items-center gap-3 pt-6"><Switch name="status" defaultChecked={feed?.status ?? true} /><Label>Feed Durumu (Aktif)</Label></div>
            <Field label="Varsayılan Kâr Marjı (%)" tip="Bu feed'in ürünlerinin fiyat hesabına eklenir. Boş bırakılırsa tedarikçinin marjı kullanılır. KAYDEDİNCE bu feed'in mevcut ürünlerine de uygulanır (yüzde marja çevrilir). İSTİSNA: site fiyatı korunarak (Ekstra Kâr Tipi = Sabit Tutar, özel/dolu değer) devralınan ürünlere UYGULANMAZ — onların fiyatı korunur. Feed bazlıdır; her feed'e farklı oran verebilirsiniz."><Input name="defaultProfitMargin" type="number" step="0.01" defaultValue={feed?.defaultProfitMargin ?? ""} placeholder="ör. 15" /></Field>
            <div className="flex items-center gap-3 pt-6">
              <input type="hidden" name="discountsEnabled" value={discountsOn ? "on" : "off"} />
              <Switch checked={discountsOn} onCheckedChange={setDiscountsOn} /><Label title="Kapalıysa XML'den gelen iskonto verileri (İskonto 1–5) fiyat hesabında kullanılmaz.">İskontoları Kullan</Label>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="match" className="space-y-4 pt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Eşleştirme Yöntemi" tip="Ürünün hangi alanla eşleştirileceği (ör. SKU→SKU, Barkod→Barkod). Tüm sistem bu değerden yürür.">
              <NativeSelect name="matchMethod" defaultValue={feed?.matchMethod ?? "sku_sku"}>
                {catalogs.matchMethods.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
              </NativeSelect>
            </Field>
            <Field label="Yeni Ürün Gün Sayısı" tip="Feed'e ilk kez giren ürünler bu kadar gün boyunca 'Yeni Gelenler' sekmesinde gösterilir. 0 = kapalı.">
              <Input name="newProductDays" type="number" min="0" defaultValue={feed?.newProductDays ?? 0} />
            </Field>
          </div>
          <div className="space-y-1.5">
            <Label className="flex items-center">XML&apos;deki Ürün Bloğu<InfoTip text="XML'de tekrar eden ürün düğümünün yolu. Sağdaki 'XML Yapısını Getir' ile ağaçtan tıklayarak seçebilirsiniz." /></Label>
            <div className="flex items-end gap-2">
              <Input name="productNodePath" defaultValue={feed?.productNodePath ?? ""} placeholder="ör. Root.Products.Product" className="flex-1" />
              <XmlExplorer targetField="productNodePath" label="XML Yapısını Getir" structureOnly />
            </div>
          </div>
        </TabsContent>

        <TabsContent value="auth" className="pt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Kullanıcı Adı"><Input name="authUsername" defaultValue={feed?.authUsername ?? ""} /></Field>
            <Field label="Şifre"><Input name="authPassword" type="password" placeholder={feed ? "Değiştirmek için girin" : ""} /></Field>
            <div className="sm:col-span-2">
              <Label htmlFor="authHeaders">Özel HTTP Başlıkları (JSON)</Label>
              <textarea id="authHeaders" name="authHeaders" rows={3} defaultValue={feed ? JSON.stringify(feed.authHeaders ?? {}, null, 2) : ""} placeholder='{"X-Token":"..."}' className="mt-1.5 w-full rounded-md border border-input bg-transparent p-3 font-mono text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none" />
            </div>
          </div>
        </TabsContent>

        <TabsContent value="tech" className="pt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Karakter Kodlaması">
              <NativeSelect name="encoding" defaultValue={feed?.encoding ?? "UTF-8"}>
                {catalogs.encodings.map((e) => <option key={e} value={e}>{e}</option>)}
              </NativeSelect>
            </Field>
            <Field label="User-Agent">
              <NativeSelect name="userAgent" value={ua} onChange={setUa}>
                {catalogs.userAgents.map((u) => <option key={u.key} value={u.key === "manual" ? "manual" : u.value}>{u.label}</option>)}
              </NativeSelect>
            </Field>
            {ua === "manual" && (
              <div className="sm:col-span-2"><Field label="User-Agent (Manuel)"><Input name="userAgentManual" defaultValue={feed?.userAgent && !uaPresetValues.includes(feed.userAgent) ? feed.userAgent : ""} /></Field></div>
            )}
            <Field label="Proxy Sunucu IP"><Input name="proxyIp" defaultValue={feed?.proxyIp ?? ""} placeholder="ör. 1.2.3.4:8080" /></Field>
          </div>
        </TabsContent>

        <TabsContent value="finance" className="pt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Varsayılan Para Birimi (fallback)">
              <NativeSelect name="fallbackCurrency" defaultValue={feed?.fallbackCurrency ?? "TRY"}>
                {catalogs.currencies.map((c) => <option key={c} value={c}>{c}</option>)}
              </NativeSelect>
            </Field>
            <Field label="Döviz Kuru Kaynağı" tip="TCMB: güncel USD/TRY otomatik. Manuel: aşağıya kendi kurlarınızı girin, sistem onları kullanır.">
              <NativeSelect name="fxSource" value={fxSource} onChange={setFxSource}>
                {catalogs.fxSources.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
              </NativeSelect>
            </Field>
          </div>
          {fxSource === "manual" && (
            <div className="mt-4 rounded-md border p-4">
              <p className="mb-3 text-sm font-medium">Manuel Döviz Kurları <span className="font-normal text-muted-foreground">(1 birim = kaç TRY)</span></p>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Dolar (USD → ₺)"><Input name="fxManualUsd" type="number" step="0.0001" min="0" defaultValue={feed?.fxManualUsd ?? ""} placeholder="ör. 32.50" /></Field>
                <Field label="Euro (EUR → ₺)"><Input name="fxManualEur" type="number" step="0.0001" min="0" defaultValue={feed?.fxManualEur ?? ""} placeholder="ör. 35.00" /></Field>
                <Field label="Sterlin (GBP → ₺)"><Input name="fxManualGbp" type="number" step="0.0001" min="0" defaultValue={feed?.fxManualGbp ?? ""} placeholder="ör. 41.00" /></Field>
              </div>
            </div>
          )}
          {fxSource === "xml" && (
            <div className="mt-4 rounded-md border p-4">
              <p className="mb-1 text-sm font-medium">XML Kur Attribute Adları</p>
              <p className="mb-3 text-xs text-muted-foreground">Kur, XML&apos;de bir düğümün özniteliğinde geliyorsa öznitelik adını yazın. Örn. <span className="font-mono">&lt;Urunler USDKUR=&quot;46&quot; EURKUR=&quot;53&quot;&gt;</span> için USD alanına <span className="font-mono">USDKUR</span> yazın.</p>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="USD öznitelik adı"><Input name="fxXmlUsdAttr" defaultValue={feed?.fxXmlUsdAttr ?? ""} placeholder="ör. USDKUR" /></Field>
                <Field label="EUR öznitelik adı"><Input name="fxXmlEurAttr" defaultValue={feed?.fxXmlEurAttr ?? ""} placeholder="ör. EURKUR" /></Field>
                <Field label="GBP öznitelik adı"><Input name="fxXmlGbpAttr" defaultValue={feed?.fxXmlGbpAttr ?? ""} placeholder="ör. GBPKUR" /></Field>
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="schedule" className="pt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex items-center gap-3"><Switch name="scheduleStatus" defaultChecked={feed?.scheduleStatus ?? false} /><Label>Zamanlama Durumu (Aktif)</Label></div>
            <Field label="Çalışma Aralığı">
              <NativeSelect name="cronExpr" value={cron} onChange={setCron}>
                <option value="">— Seçiniz —</option>
                {catalogs.cronPresets.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </NativeSelect>
            </Field>
            {cron === "manual" && (
              <div className="sm:col-span-2"><Field label="Cron (Manuel)"><Input name="cronManual" defaultValue={feed?.cronExpr && !cronPresetKeys.includes(feed.cronExpr) ? feed.cronExpr : ""} placeholder="*/15 * * * *" /></Field></div>
            )}
          </div>
        </TabsContent>
      </Tabs>

      <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving ? "Kaydediliyor…" : "Kaydet"}</Button></div>
    </form>
  );
}
