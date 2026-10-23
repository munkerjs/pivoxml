"use client";
import React, { useState } from "react";
import { toast } from "sonner";
import { Plug } from "lucide-react";
import type { ChannelRow, ChannelAuthMethod, ChannelType } from "@velocity/db";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { InfoTip } from "@/components/ui/InfoTip";
import { saveChannel, testConnection } from "./actions";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";

export function ChannelForm({ channel, onDone, lockWoo, hint }: { channel?: ChannelRow; onDone?: () => void; lockWoo?: boolean; hint?: React.ReactNode }) {
  const editing = !!channel;
  const [f, setF] = useState({
    name: channel?.name ?? "",
    type: (lockWoo ? "woocommerce" : (channel?.type ?? "woocommerce")) as ChannelType,
    storeUrl: channel?.storeUrl ?? "",
    authMethod: (channel?.authMethod ?? "app_password") as ChannelAuthMethod,
    consumerKey: channel?.consumerKey ?? "",
    consumerSecret: "",
    username: channel?.username ?? "",
    appPassword: "",
    pricesTaxInclusive: channel?.pricesTaxInclusive ?? false,
    smartMatchField: channel?.smartMatchField ?? "sku",
    freeShippingThreshold: channel?.settings?.freeShipping?.threshold ? String(channel.settings.freeShipping.threshold) : "",
    shippingCost: channel?.settings?.freeShipping?.cost ? String(channel.settings.freeShipping.cost) : "",
    posCommissionPct: channel?.settings?.posCommissionPct ? String(channel.settings.posCommissionPct) : "",
    status: channel?.status ?? true,
  });
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));
  const isSmart = f.type === "smartstore";

  const onTest = async () => {
    setTesting(true);
    try {
      const r = await testConnection({
        id: channel?.id, type: f.type, storeUrl: f.storeUrl, authMethod: f.authMethod,
        consumerKey: f.consumerKey, consumerSecret: f.consumerSecret, username: f.username, appPassword: f.appPassword,
      });
      if (r.ok) toast.success(`Bağlantı başarılı${r.productCount != null ? ` · ${r.productCount} ürün` : ""}`);
      else toast.error(r.error ?? "Bağlantı başarısız");
    } catch { toast.error("Test edilemedi"); }
    finally { setTesting(false); }
  };

  const secretPh = editing ? "Değiştirmek için yeni girin (boş = mevcut korunur)" : "";

  return (
    // onSubmit (form action DEĞİL): React 19 `action` formu kayıttan sonra sıfırlar → kontrollü <select>'ler DOM'da ilk
    // seçeneğe döner ve sonraki kayıt yanlış değeri gönderir (RuleForm "Ürünü Atla" hatasıyla aynı kök neden).
    <form onSubmit={async (e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); setSaving(true); const res = await saveChannel(fd); setSaving(false); if (res.ok) { toast.success(editing ? "Site güncellendi" : "Site eklendi"); onDone?.(); } else toast.error(res.error ?? "Kaydedilemedi"); }} className="space-y-4">
      {editing && <input type="hidden" name="id" value={channel.id} />}
      <input type="hidden" name="type" value={f.type} />
      {hint}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label>Site Adı</Label><Input name="name" value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="ör. Ana Mağaza" /></div>
        <div className="space-y-1.5">
          <Label className="flex items-center">Platform<InfoTip text="WooCommerce (WordPress REST) veya SmartStore (OData Web API)." /></Label>
          <select value={f.type} onChange={(e) => set("type", e.target.value as ChannelType)} className={sel} disabled={editing || lockWoo}>
            <option value="woocommerce">WooCommerce</option>
            <option value="smartstore">SmartStore</option>
          </select>
        </div>
      </div>

      <div className="space-y-1.5"><Label className="flex items-center">Mağaza URL<InfoTip text={isSmart ? "SmartStore mağaza kök adresi. Örn. https://magazam.com (OData /odata/v1 otomatik eklenir)." : "WordPress/WooCommerce ana adresi. Örn. https://magazam.com"} /></Label><Input name="storeUrl" value={f.storeUrl} onChange={(e) => set("storeUrl", e.target.value)} placeholder="https://magazam.com" /></div>

      {isSmart ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5"><Label>Public Key</Label><Input name="consumerKey" value={f.consumerKey} onChange={(e) => set("consumerKey", e.target.value)} autoComplete="off" /></div>
            <div className="space-y-1.5"><Label>Secret Key</Label><Input name="consumerSecret" type="password" value={f.consumerSecret} onChange={(e) => set("consumerSecret", e.target.value)} placeholder={secretPh} autoComplete="new-password" /></div>
          </div>
          <div className="space-y-1.5">
            <Label className="flex items-center">Eşleştirme Alanı<InfoTip text="SmartStore'da ürünü hangi alanla bulup güncelleyelim? SKU veya Web Servis Numarası (ManufacturerPartNumber). Yayında girdiğiniz eşleştirme değeri bu alanla karşılaştırılır." /></Label>
            <select name="smartMatchField" value={f.smartMatchField} onChange={(e) => set("smartMatchField", e.target.value as "sku" | "mpn")} className={sel}>
              <option value="sku">SKU (stok kodu) ile eşleştir</option>
              <option value="mpn">Web Servis Numarası (ManufacturerPartNumber) ile eşleştir</option>
            </select>
          </div>
        </>
      ) : (
        <>
          <div className="space-y-1.5">
            <Label className="flex items-center">Kimlik Doğrulama Yöntemi<InfoTip text="Application Password (önerilen): WordPress kullanıcı + uygulama parolası. REST API: WooCommerce Consumer Key/Secret." /></Label>
            <select name="authMethod" value={f.authMethod} onChange={(e) => set("authMethod", e.target.value as ChannelAuthMethod)} className={sel}>
              <option value="app_password">Application Password (önerilen)</option>
              <option value="rest_api">REST API Anahtarı (Consumer Key/Secret)</option>
            </select>
          </div>
          {f.authMethod === "app_password" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5"><Label>WordPress Kullanıcı Adı</Label><Input name="username" value={f.username} onChange={(e) => set("username", e.target.value)} autoComplete="off" /></div>
              <div className="space-y-1.5"><Label>Application Password</Label><Input name="appPassword" type="password" value={f.appPassword} onChange={(e) => set("appPassword", e.target.value)} placeholder={secretPh} autoComplete="new-password" /></div>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5"><Label>Consumer Key</Label><Input name="consumerKey" value={f.consumerKey} onChange={(e) => set("consumerKey", e.target.value)} placeholder="ck_..." autoComplete="off" /></div>
              <div className="space-y-1.5"><Label>Consumer Secret</Label><Input name="consumerSecret" type="password" value={f.consumerSecret} onChange={(e) => set("consumerSecret", e.target.value)} placeholder={secretPh || "cs_..."} autoComplete="new-password" /></div>
            </div>
          )}
        </>
      )}

      <div className="space-y-1.5">
        <Label className="flex items-center">Sitedeki fiyatlar KDV<InfoTip text="Sitenizdeki satış fiyatları KDV dahil mi hariç mi? Bu ayar hem mağazayı devralırken mevcut fiyatın doğru yorumlanmasını (KDV'yi bir daha eklememek) hem de ürünlere gidecek fiyatın KDV'li mi olacağını belirler." /></Label>
        <select name="pricesTaxInclusive" value={f.pricesTaxInclusive ? "inc" : "exc"} onChange={(e) => set("pricesTaxInclusive", e.target.value === "inc")} className={sel}>
          <option value="inc">KDV dahil (fiyatlar KDV'li)</option>
          <option value="exc">KDV hariç (fiyatlara KDV eklenir)</option>
        </select>
      </div>

      <div className="space-y-1.5">
        <Label className="flex items-center">Ücretsiz Kargo Limiti (₺)<InfoTip text="Ürün/sepet tutarı bu değerin üstündeyse ücretsiz kargo (KDV dahil). Ürünler listesinde eşiği geçen ürünlere rozet gösterilir. Boş/0 = kapalı." /></Label>
        <Input name="freeShippingThreshold" type="number" step="0.01" min="0" value={f.freeShippingThreshold} onChange={(e) => set("freeShippingThreshold", e.target.value)} placeholder="ör. 500" className="tabular-nums" />
      </div>

      <div className="space-y-1.5">
        <Label className="flex items-center">Kargo Ücreti (₺)<InfoTip text="Ücretsiz kargo limitinin altındaki siparişlerde alınan kargo ücreti (KDV dahil). Platform feedlerinde (Akakçe/Google/Meta) limit altındaki ürünlere bu ücret yazılır; 'Ücretsiz Kargo' açık ürünlere her zaman 0. Feed ayarında ayrıca girilirse o geçerli olur." /></Label>
        <Input name="shippingCost" type="number" step="0.01" min="0" value={f.shippingCost} onChange={(e) => set("shippingCost", e.target.value)} placeholder="ör. 115" className="tabular-nums" />
      </div>

      <div className="space-y-1.5">
        <Label className="flex items-center">Tek Çekim POS Komisyonu (%)<InfoTip text="Sanal POS'un tek çekim komisyon oranı. Siparişler sayfasında 'Komisyonu Düş' açıkken bu sitenin sipariş tutarının bu yüzdesi kârdan düşülerek gösterilir (yalnız gösterim; sipariş verisi değişmez). Boş/0 = yok." /></Label>
        <Input name="posCommissionPct" type="number" step="0.01" min="0" max="50" value={f.posCommissionPct} onChange={(e) => set("posCommissionPct", e.target.value)} placeholder="ör. 3" className="tabular-nums" />
      </div>

      <div className="flex items-center gap-2"><Switch name="status" checked={f.status} onCheckedChange={(v) => set("status", v)} /><Label>Aktif</Label></div>

      <div className="flex items-center justify-between gap-2 border-t pt-4">
        <Button type="button" variant="outline" disabled={testing} onClick={onTest}><Plug className="size-4" /> {testing ? "Test ediliyor…" : "Bağlantıyı Test Et"}</Button>
        <Button type="submit" disabled={saving}>{saving ? "Kaydediliyor…" : editing ? "Güncelle" : "Site Ekle"}</Button>
      </div>
    </form>
  );
}
