import Link from "next/link";
import { headers } from "next/headers";
import {
  ArrowRight, Boxes, RefreshCw, Share2, Store, Radar, Sparkles, ShoppingBag,
  FileUp, GitMerge, LineChart, ShieldCheck, Truck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { BenchmarkShowcase } from "@/components/marketing/BenchmarkShowcase";
import { MarketplaceHero } from "@/components/marketing/MarketplaceHero";
import { Faq, type FaqItem } from "@/components/marketing/Faq";
import { getSiteBrand } from "@/lib/brand";

const features = [
  { icon: FileUp, title: "XML feed'leri içeri al", desc: "Tedarikçi XML'lerini dakikalar içinde bağlayın; yüz binlerce ürün akışta otomatik güncellensin." },
  { icon: GitMerge, title: "Akıllı eşleştirme", desc: "Barkod ve isim benzerliğiyle aynı ürünü satan tedarikçileri tek kartta birleştirin, hep en ucuz kaynaktan satın." },
  { icon: Boxes, title: "Tek master katalog", desc: "Satış kartı (MSC) ile fiyat, marj, KDV ve stok kuralları tek yerde — tüm kanallara oradan dağıtın." },
  { icon: Share2, title: "Çok kanallı yayın", desc: "WooCommerce siteleriniz + Trendyol, Hepsiburada ve N11'e tek tıkla ürün açın; fiyat/stok otomatik senkron." },
  { icon: Radar, title: "Rakip takibi & repricing", desc: "Rakip fiyatlarını izleyin, marj tabanlı kurallarla fiyatınız otomatik ayarlansın." },
  { icon: Sparkles, title: "AI içerik & SEO", desc: "AI ile blog yazıları, ürün analizleri ve SEO metaları üretin; IndexNow ile anında dizine gönderin." },
  { icon: Store, title: "Dükkân Portalı", desc: "Mahalledeki tedarikçi dükkânlara kendi paneli açın; girdikleri ürünler kataloğunuza aksın, siparişler otomatik yönlensin." },
  { icon: Truck, title: "Sipariş & tedarik", desc: "Tüm kanalların siparişleri tek listede; düşük stokta otomatik satın alma önerisi ve PO akışı." },
];

const steps = [
  { no: "1", title: "Bağla", desc: "Tedarikçi XML'lerini ve satış kanallarınızı (site + pazaryeri) bağlayın." },
  { no: "2", title: "Kurallaştır", desc: "Marj, iskonto ve fiyat kurallarınızı bir kez tanımlayın." },
  { no: "3", title: "Yayınla", desc: "Ürünleri seçin, tek tıkla tüm kanallara açın." },
  { no: "4", title: "Arkanıza yaslanın", desc: "Fiyat ve stok her feed turunda otomatik güncellenir; siz sadece satışı izleyin." },
];

const faq: FaqItem[] = [
  { q: "Bu platform tam olarak ne işe yarar?", a: "Tedarikçi XML kataloglarını bağlarsınız; ürünler tek bir master katalogda toplanır ve WooCommerce sitelerinize + Trendyol, Hepsiburada, N11 gibi pazaryerlerine tek yerden yayınlanır. Fiyat ve stok her tedarikçi turunda otomatik güncellenir." },
  { q: "Tedarikçi XML feed'ini nasıl bağlarım?", a: "XML adresini ve (gerekiyorsa) erişim bilgilerini girmeniz yeterli. Alan eşleştirmesini bir kez yaparsınız; on binlerce ürün akışa girer ve zamanlanmış turlarla kendiliğinden tazelenir." },
  { q: "Trendyol, Hepsiburada ve N11'e aynı anda ürün gönderebilir miyim?", a: "Evet. Bir ürün kartını seçip birden çok kanala tek tıkla açarsınız; her kanalın kendi kâr marjı, kargo ve stok kuralını ayrı ayrı belirleyebilirsiniz." },
  { q: "Fiyat ve stok otomatik güncelleniyor mu?", a: "Evet, 7/24. Tedarikçi fiyatı veya stoğu değiştiğinde sistem yalnızca değişen ürünleri ilgili kanallara gönderir; siteyi gereksiz yere dövmez, hızlı ve tutarlı kalır." },
  { q: "Mevcut sitemdeki ürünleri fiyatlarını bozmadan bağlayabilir miyim?", a: "Evet. Mağaza devralma ile mevcut WooCommerce ürünlerinizi olduğu gibi içeri aktarır, tedarikçi kaynaklarıyla eşleştirir ve satış fiyatlarınızı koruyarak yönetime alırsınız." },
  { q: "Rakip fiyat takibi ve otomatik fiyatlandırma var mı?", a: "Evet. Rakip ürün sayfalarını izler, marj tabanlı kurallarla fiyatınızı otomatik ayarlar ve her değişikliği geçmişe kaydeder." },
  { q: "Ücretsiz sürüm var mı?", a: "Ücretsiz üyelik bulunmuyor. İhtiyacınıza göre paketler sunuyoruz; mevcut kataloğunuzu bağlayıp değeri hızlıca görebilmeniz için kurulum dakikalar sürer. Ayrıntılar için Fiyatlandırma sayfasına bakabilir ya da bizimle iletişime geçebilirsiniz." },
];

export default async function HomePage() {
  const [brand, h] = await Promise.all([getSiteBrand(), headers()]);
  const host = h.get("host") ?? "pivoxml.com";
  const proto = h.get("x-forwarded-proto") ?? "https";
  const base = `${proto}://${host}`;
  const orgLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: brand.name,
    url: base,
    ...(brand.logoUrl ? { logo: brand.logoUrl.startsWith("http") ? brand.logoUrl : `${base}${brand.logoUrl}` } : {}),
  };
  const appLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: brand.name,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: base,
    description: "Tedarikçi XML kataloglarını WooCommerce sitelerine ve Trendyol, Hepsiburada, N11 pazaryerlerine tek panelden yayınlayan, fiyat ve stoğu 7/24 otomatik senkronlayan çok kanallı satış otomasyonu.",
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(orgLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(appLd) }} />
      {/* Hero — sol: mesaj, sağ: canlı panel önizlemesi (saf CSS, tema uyumlu) */}
      <section className="relative overflow-hidden border-b">
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom_right,theme(colors.primary/10%),transparent_45%)]" />
        <div className="pointer-events-none absolute inset-0 opacity-[0.35] [background-image:radial-gradient(theme(colors.border)_1px,transparent_1px)] [background-size:24px_24px]" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:py-24 lg:grid-cols-2">
          <div>
            <span className="mb-5 inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm">
              <ShieldCheck className="size-3.5 text-primary" /> Türkiye'nin çok kanallı satış motoru
            </span>
            <h1 className="text-4xl font-bold leading-[1.1] tracking-tight sm:text-5xl xl:text-6xl">
              Ürünü bir kez ekle,<br />
              <span className="bg-gradient-to-r from-primary to-primary/60 bg-clip-text text-transparent">her yerde sat.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-muted-foreground">
              Tedarikçi XML'lerini bağla, marjını kur; Velocity ürünlerini sitene ve Trendyol, Hepsiburada,
              N11'e açsın. Fiyat ve stok 7/24 kendiliğinden güncel kalsın.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg" className="shadow-lg shadow-primary/25"><Link href="/register">Hemen başla <ArrowRight className="size-4" /></Link></Button>
              <Button asChild size="lg" variant="outline"><Link href="/nasil-calisir">Nasıl çalışır?</Link></Button>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
              <span className="flex items-center gap-1.5"><RefreshCw className="size-4 text-primary" /> Otomatik fiyat/stok</span>
              <span className="flex items-center gap-1.5"><Radar className="size-4 text-primary" /> Rakip takibi</span>
              <span className="flex items-center gap-1.5"><Sparkles className="size-4 text-primary" /> AI içerik</span>
            </div>
          </div>

          {/* Panel önizleme mock'u */}
          <div className="relative hidden lg:block" aria-hidden="true">
            <div className="absolute -inset-6 rounded-3xl bg-primary/5 blur-2xl" />
            <div className="relative rounded-2xl border bg-card p-4 shadow-2xl">
              <div className="mb-3 flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-destructive/60" /><span className="size-2.5 rounded-full bg-amber-400/70" /><span className="size-2.5 rounded-full bg-emerald-500/70" />
                <span className="ml-3 h-5 flex-1 rounded bg-muted" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                {[["Yayında", "1.284"], ["Bugünkü Senkron", "3.512"], ["Ort. Marj", "%24"]].map(([k, v]) => (
                  <div key={k} className="rounded-lg border bg-background p-3">
                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{k}</div>
                    <div className="mt-0.5 text-xl font-bold">{v}</div>
                  </div>
                ))}
              </div>
              <div className="mt-3 space-y-2">
                {[
                  { name: "Lazer Toner 85A Muadil", ch: ["Site", "Trendyol", "N11"], price: "₺389,90", up: true },
                  { name: "A4 Fotokopi Kağıdı 80gr", ch: ["Site", "Hepsiburada"], price: "₺549,00", up: false },
                  { name: "Kablosuz Mouse Sessiz Tık", ch: ["Trendyol", "N11"], price: "₺214,50", up: true },
                ].map((r) => (
                  <div key={r.name} className="flex items-center gap-3 rounded-lg border bg-background px-3 py-2.5">
                    <span className="size-8 shrink-0 rounded-md bg-gradient-to-br from-primary/25 to-primary/5" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium">{r.name}</div>
                      <div className="mt-0.5 flex gap-1">
                        {r.ch.map((c) => <span key={c} className="rounded bg-primary/10 px-1.5 py-px text-[9px] font-medium text-primary">{c}</span>)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-bold tabular-nums">{r.price}</div>
                      <div className={`text-[9px] font-medium ${r.up ? "text-emerald-600" : "text-muted-foreground"}`}>{r.up ? "▲ senkronlandı" : "● güncel"}</div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between rounded-lg bg-primary/10 px-3 py-2 text-[11px] font-medium text-primary">
                <span className="flex items-center gap-1.5"><RefreshCw className="size-3.5" /> Feed senkronu tamamlandı</span>
                <span>az önce</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Özellikler */}
      <section className="mx-auto max-w-6xl px-4 pb-20">
        <h2 className="mb-2 text-center text-2xl font-bold tracking-tight">Operasyonun tamamı, tek motor</h2>
        <p className="mx-auto mb-10 max-w-2xl text-center text-muted-foreground">Feed'den siparişe, fiyattan içeriğe — dropshipping ve çok kanallı satışın her adımı içeride.</p>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => {
            const Icon = f.icon;
            return (
              <div key={f.title} className="rounded-xl border bg-card p-5 transition-shadow hover:shadow-md">
                <span className="mb-3 flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icon className="size-5" /></span>
                <h3 className="font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-sm text-muted-foreground">{f.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Benchmark */}
      <BenchmarkShowcase />

      {/* Pazaryeri entegrasyonu */}
      <MarketplaceHero />

      {/* Nasıl çalışır */}
      <section className="border-y bg-muted/30">
        <div className="mx-auto max-w-5xl px-4 py-16">
          <h2 className="mb-10 text-center text-2xl font-bold tracking-tight">4 adımda yayında</h2>
          <div className="grid gap-6 sm:grid-cols-4">
            {steps.map((s) => (
              <div key={s.no} className="text-center">
                <span className="mx-auto mb-3 flex size-10 items-center justify-center rounded-full bg-primary font-bold text-primary-foreground">{s.no}</span>
                <h3 className="font-semibold">{s.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Değer önerisi */}
      <section className="mx-auto max-w-5xl px-4 py-16">
        <div className="grid gap-6 rounded-2xl border bg-card p-8 sm:grid-cols-3">
          {[
            { icon: RefreshCw, big: "7/24", small: "otomatik fiyat & stok senkronu" },
            { icon: ShoppingBag, big: "4+ kanal", small: "site + Trendyol + Hepsiburada + N11" },
            { icon: LineChart, big: "%100", small: "marj kontrolü — kâr her üründe hesaplı" },
          ].map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.big} className="flex items-center gap-4">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon className="size-6" /></span>
                <div><div className="text-2xl font-bold">{s.big}</div><div className="text-sm text-muted-foreground">{s.small}</div></div>
              </div>
            );
          })}
        </div>
      </section>

      {/* SSS — SEO/GEO hedefli */}
      <Faq
        subtitle="Çok kanallı satış, XML tedarikçi entegrasyonu ve otomasyon hakkında en sık sorulanlar."
        items={faq}
      />

      {/* CTA */}
      <section className="mx-auto max-w-4xl px-4 pb-24 text-center">
        <div className="rounded-2xl border bg-gradient-to-b from-primary/10 to-transparent p-10">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Kataloğunuzu bugün otomatikleştirin</h2>
          <p className="mx-auto mt-3 max-w-xl text-muted-foreground">Mevcut sitenizdeki ürünleri fiyatlarını bozmadan içeri aktarın (mağaza devralma) ya da sıfırdan kurun — ikisi de dakikalar sürer.</p>
          <div className="mt-6 flex justify-center gap-3">
            <Button asChild size="lg"><Link href="/register">Hemen başla <ArrowRight className="size-4" /></Link></Button>
            <Button asChild size="lg" variant="outline"><Link href="/iletisim">Bize ulaşın</Link></Button>
          </div>
        </div>
      </section>
    </>
  );
}
