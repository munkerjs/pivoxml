"use client";
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { FeedRow, NumberFormat } from "@velocity/db";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { InfoTip } from "@/components/ui/InfoTip";
import { Accordion } from "@/components/ui/Accordion";
import { Loader2, Network, Upload } from "lucide-react";
import { saveFeed, previewNumberFormat, type NumberFormatPreview } from "./formActions";
import { XmlExplorer } from "./XmlExplorer";
import { ServerIpInfo } from "./ServerIpInfo";
import { feedFileName, FEED_FILE_CHUNK_BYTES, FEED_FILE_MAX_BYTES } from "@/lib/feeds/feedFile";

export interface FeedCatalogs {
  matchMethods: readonly { key: string; label: string }[];
  encodings: readonly string[];
  userAgents: readonly { key: string; label: string; value: string }[];
  cronPresets: readonly { key: string; label: string }[];
  currencies: readonly string[];
  fxSources: readonly { key: string; label: string }[];
}

const FMT_LABEL: Record<NumberFormat, string> = { auto: "Otomatik (sezgisel)", comma: "Virgül ondalık (1.234,56)", dot: "Nokta ondalık (1,234.56)" };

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

/** XML adresi + "Dosyadan yükle" (parçalı yükleme → /api/feeds/upload; dönen adres alana yazılır, kaydedince geçerli olur). */
function FeedSourceInput({ defaultValue }: { defaultValue: string }) {
  const [url, setUrl] = useState(defaultValue);
  const [progress, setProgress] = useState<number | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const isFile = feedFileName(url) != null;
  const upload = async (file: File) => {
    if (!/\.xml$/i.test(file.name) && file.type !== "text/xml" && file.type !== "application/xml") { toast.error("Yalnız .xml dosyası yüklenebilir."); return; }
    if (file.size > FEED_FILE_MAX_BYTES) { toast.error("Dosya en fazla 300 MB olabilir."); return; }
    const uploadId = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    const total = Math.max(1, Math.ceil(file.size / FEED_FILE_CHUNK_BYTES));
    setProgress(0);
    try {
      for (let i = 0; i < total; i++) {
        const body = file.slice(i * FEED_FILE_CHUNK_BYTES, Math.min(file.size, (i + 1) * FEED_FILE_CHUNK_BYTES));
        let r: Response | null = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          r = await fetch(`/api/feeds/upload?uploadId=${uploadId}&index=${i}&total=${total}&size=${file.size}`, { method: "POST", body }).catch(() => null);
          if (r && (r.ok || r.status < 500)) break;
        }
        const j = (await r?.json().catch(() => null)) as { ok?: boolean; error?: string; url?: string } | null;
        if (!r || !r.ok || !j?.ok) throw new Error(j?.error ?? "Yükleme başarısız; tekrar deneyin.");
        setProgress(Math.round(((i + 1) / total) * 100));
        if (j.url) { setUrl(j.url); toast.success("Dosya yüklendi. Kaydetmeyi unutmayın."); }
      }
    } catch (e) { toast.error((e as Error).message); }
    finally { setProgress(null); if (inputRef.current) inputRef.current.value = ""; }
  };
  return (
    <div className="space-y-1.5">
      <div className="flex gap-2">
        <Input name="xmlUrl" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://tedarikci.com/feed.xml" className="min-w-0 flex-1" />
        <input ref={inputRef} type="file" accept=".xml,text/xml,application/xml" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
        <Button type="button" variant="outline" disabled={progress != null} onClick={() => inputRef.current?.click()} className="shrink-0">
          {progress != null ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
          {progress != null ? `Yükleniyor %${progress}` : isFile ? "Yeni dosya yükle" : "Dosyadan yükle"}
        </Button>
      </div>
      {isFile && <p className="text-xs text-muted-foreground">Kaynak: yüklenen XML dosyası. Tedarikçi yeni dosya gönderdiğinde “Yeni dosya yükle” ile değiştirip kaydedin.</p>}
    </div>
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
  const [pricesIncludeVat, setPricesIncludeVat] = useState(feed?.pricesIncludeVat ?? false);
  const [discountsOn, setDiscountsOn] = useState<boolean>(feed?.discountsEnabled ?? true);
  const [vsplit, setVsplit] = useState<boolean>(feed?.variantSplit?.enabled ?? false);
  const [vsList, setVsList] = useState<string>(feed?.variantSplit?.listPath ?? "variants.variant");
  const [vsColor, setVsColor] = useState<string>(feed?.variantSplit?.colorPath ?? "");
  const [vsSize, setVsSize] = useState<string>(feed?.variantSplit?.sizePath ?? "");
  const [vsStock, setVsStock] = useState<string>(feed?.variantSplit?.stockPath ?? "quantity");
  // Seçilen yol ürün-düğümüne göreli gelir (ör. "variants.variant.value1"); varyant düğümü ön-ekini soyup
  // varyant-göreli yola indir ("value1"). Böylece colorPath/sizePath/stockPath varyant içinde çözümlenir.
  const relToVariant = (p: string) => (vsList && p.startsWith(vsList + ".") ? p.slice(vsList.length + 1) : p);
  const [numberFormat, setNumberFormat] = useState<NumberFormat>(feed?.numberFormat ?? "auto");
  const [preview, setPreview] = useState<NumberFormatPreview | null>(null);
  const [previewing, setPreviewing] = useState(false);

  const runPreview = async (fmt: NumberFormat = numberFormat) => {
    if (!feed) return;
    setPreviewing(true);
    try {
      const r = await previewNumberFormat(feed.id, fmt);
      setPreview(r);
      if (!r.ok && r.error) toast.error(r.error);
    } catch { toast.error("Önizleme alınamadı"); }
    finally { setPreviewing(false); }
  };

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
            <div className="sm:col-span-2">
              <Field label="XML Kaynağı (URL veya dosya)" tip="Tedarikçi XML'i adresle değil DOSYA olarak paylaşıyorsa “Dosyadan yükle”yi kullanın. Dosya güncellendiğinde yeniden yükleyip kaydetmeniz yeterli; eski dosya silinir. Dosyadan gelen feed kendiliğinden güncellenmez — yeni dosya yüklenene kadar son yüklenen dosya kullanılır.">
                <FeedSourceInput defaultValue={feed?.xmlUrl ?? ""} />
              </Field>
            </div>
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
            <Field label="Yeni Ürün Gün Sayısı" tip="Feed'e ilk kez giren ürünler bu kadar gün boyunca 'Yeni Gelenler' sekmesinde gösterilir. 0 = varsayılan (7 gün).">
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

          <div className="rounded-md border p-3 space-y-2">
            <input type="hidden" name="pricesIncludeVat" value={pricesIncludeVat ? "on" : "off"} />
            <div className="flex items-center gap-3">
              <Switch id="prices-include-vat" checked={pricesIncludeVat} onCheckedChange={setPricesIncludeVat} />
              <Label htmlFor="prices-include-vat">Bu feed’deki fiyatlar KDV dahildir</Label>
            </div>
            <p className="text-xs text-muted-foreground">
              Açıksa fiyat, ürünün eşlenen KDV oranıyla KDV hariç tutara çevrilir; iskonto, kur ve kâr hesapları bu tutarı kullanır.
              Örnek: 120 TL / %20 KDV → 100 TL. KDV oranı eşleştirmesi gereklidir.
              Değişiklik sonraki feed okumasında uygulanır; hemen uygulamak için kaydettikten sonra feed’i çalıştırın.
            </p>
          </div>

          {/* Varyanta böl: renk/beden satırlarını ayrı havuz ürünlerine patlat */}
          <div className="rounded-md border p-3">
            <input type="hidden" name="variantSplitEnabled" value={vsplit ? "on" : "off"} />
            <div className="flex items-center gap-3">
              <Switch checked={vsplit} onCheckedChange={setVsplit} />
              <Label className="flex items-center">Renk/Beden varyantlarına böl
                <InfoTip text="Açıksa: bir ürün düğümündeki her renk+beden kombinasyonu havuzda AYRI ürün olur (ör. 'Royal… Gri XL', 'Royal… Lacivert M'), her biri kendi stoğuyla. Ad = ürün adı + Renk + Beden; SKU = ürün kodu + '_' + Beden. STD/tek beden → tek ürün kalır." />
              </Label>
            </div>
            {/* Alanlar HER ZAMAN DOM'da (yalnız gizlenir) → anahtar kapalıyken kaydedince yollar KAYBOLMAZ.
                Her alan feed'den SEÇİLEBİLİR ("Feed'den Seç" → XML ağacından tıkla). Alt-alanlar (renk/beden/stok)
                varyant düğümüne göreli saklanır (ön-ek otomatik soyulur). */}
            <div hidden={!vsplit} className="mt-3 space-y-3">
              <div className="space-y-1.5">
                <Label className="flex items-center">Varyant Düğümü<InfoTip text="Ürün içinde her varyantı (renk/beden satırı) tekrarlayan düğüm. XML ağacında ×N tekrar rozetli düğümü seç. Kardelen: variants.variant" /></Label>
                <div className="flex items-end gap-2">
                  <Input name="variantSplitListPath" value={vsList} onChange={(e) => setVsList(e.target.value)} placeholder="variants.variant" className="flex-1 font-mono text-xs" />
                  <XmlExplorer feedId={feed?.id} label="Feed'den Seç" onPick={(p) => setVsList(p)} />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label className="flex items-center text-xs">Renk Alanı<InfoTip text="Varyant içinde RENK değerini taşıyan alan (ada eklenir, baş harfi büyütülür). Kardelen: value1. Boş bırakılırsa nameN='Renk' eşleşmesine düşer." /></Label>
                  <Input name="variantSplitColorPath" value={vsColor} onChange={(e) => setVsColor(e.target.value)} placeholder="value1" className="font-mono text-xs" />
                  <XmlExplorer feedId={feed?.id} label="Feed'den Seç" onPick={(p) => setVsColor(relToVariant(p))} />
                </div>
                <div className="space-y-1.5">
                  <Label className="flex items-center text-xs">Beden Alanı<InfoTip text="Varyant içinde BEDEN değerini taşıyan alan (SKU son-eki + ada eklenir). Kardelen: value2. Boş bırakılırsa nameN='Beden' eşleşmesine düşer." /></Label>
                  <Input name="variantSplitSizePath" value={vsSize} onChange={(e) => setVsSize(e.target.value)} placeholder="value2" className="font-mono text-xs" />
                  <XmlExplorer feedId={feed?.id} label="Feed'den Seç" onPick={(p) => setVsSize(relToVariant(p))} />
                </div>
                <div className="space-y-1.5">
                  <Label className="flex items-center text-xs">Stok Alanı<InfoTip text="Varyant içinde o beden/rengin STOK değeri. Kardelen: quantity" /></Label>
                  <Input name="variantSplitStockPath" value={vsStock} onChange={(e) => setVsStock(e.target.value)} placeholder="quantity" className="font-mono text-xs" />
                  <XmlExplorer feedId={feed?.id} label="Feed'den Seç" onPick={(p) => setVsStock(relToVariant(p))} />
                </div>
              </div>
            </div>
            <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-500">
              ⚠️ Bu ayarı feed'in ürünleri sitelere YAYINLANMADAN ÖNCE (tercihen yeni feed'de) açın. Ürün kodlama şeması
              değiştiği için (renk → renk+beden), zaten yayınlanmış bir feed'de sonradan açmak/kapatmak eski ürünleri
              yeniden yapılandırır. Havuzdaki ürün sayısı beden adedince artar. Yalnız bu feed için geçerlidir.
            </p>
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
            <div className="sm:col-span-2">
              <Field label="Sayı Biçimi (Ondalık Ayırıcı)" tip="Feed'ler fiyat ayracını farklı kullanır. 'Virgül ondalık': 556,2480 = 556,25 ₺ · 1.234,56 = 1.234,56. 'Nokta ondalık': 1,234.56 = 1.234,56 · 25,555 = 25.555. Emin değilseniz Otomatik bırakın ya da aşağıdan 'Önizle / Otomatik Algıla' ile örneklerinizi test edin. Stok/adet alanları bundan ETKİLENMEZ (daima tam sayı).">
                <NativeSelect name="numberFormat" value={numberFormat} onChange={(v) => { const nf = v as NumberFormat; setNumberFormat(nf); if (preview) void runPreview(nf); }}>
                  <option value="auto">{FMT_LABEL.auto}</option>
                  <option value="comma">{FMT_LABEL.comma}</option>
                  <option value="dot">{FMT_LABEL.dot}</option>
                </NativeSelect>
              </Field>
            </div>
          </div>

          {/* Canlı önizleme: örnek fiyatların seçili biçimle nasıl çözüldüğünü göster (yalnız kayıtlı feed'de). */}
          <div className="mt-4 rounded-md border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">Sayı Biçimi Önizleme <span className="font-normal text-muted-foreground">(fiyat alanı)</span></p>
              {feed && <Button type="button" variant="outline" size="sm" onClick={() => runPreview()} disabled={previewing}>{previewing ? "Yükleniyor…" : "Önizle / Otomatik Algıla"}</Button>}
            </div>
            {!feed && <p className="mt-2 text-xs text-muted-foreground">Önizleme için önce feed&apos;i kaydedin, sonra Eşleştirme sekmesinden örnek çekin.</p>}
            {preview?.ok && (
              <div className="mt-3 space-y-3">
                {preview.suggested !== "auto" && preview.suggested !== numberFormat && (
                  <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                    <span>Öneri: <b>{FMT_LABEL[preview.suggested]}</b> — örnek fiyatlar bu biçimi işaret ediyor.</span>
                    <Button type="button" variant="secondary" size="sm" onClick={() => { setNumberFormat(preview.suggested); void runPreview(preview.suggested); }}>Öneriyi Uygula</Button>
                  </div>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-muted-foreground">
                        <th className="py-1 pr-6 font-medium">Ham (XML)</th>
                        <th className="py-1 font-medium">Çözülmüş — {FMT_LABEL[numberFormat]}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.rows.map((r, i) => (
                        <tr key={i} className="border-t">
                          <td className="py-1 pr-6 font-mono">{r.raw}</td>
                          <td className={`py-1 font-mono ${r.parsed == null ? "text-muted-foreground" : ""}`}>{r.parsed ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-muted-foreground">Çözülmüş değerler doğruysa Kaydet&apos;e basın; feed&apos;i yeniden çalıştırınca fiyatlar bu biçimle işlenir (mevcut ürünler de düzelir).</p>
              </div>
            )}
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
