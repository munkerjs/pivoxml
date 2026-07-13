import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight, PlugZap, GitMerge, SlidersHorizontal, Share2, RefreshCw, ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Faq, type FaqItem } from "@/components/marketing/Faq";

export const metadata: Metadata = {
  title: "Nasıl Çalışır? — XML tedarikçiden çok kanallı satışa",
  description: "Tedarikçi XML kataloglarını bağlayın, tek master katalogda birleştirin, kâr kurallarınızı belirleyin ve WooCommerce + Trendyol, Hepsiburada, N11'e tek panelden yayınlayın. Fiyat ve stok 7/24 otomatik senkron.",
};

const steps = [
  {
    icon: PlugZap, no: "01", title: "Tedarikçilerinizi bağlayın",
    desc: "Tedarikçi XML adreslerini girer, alanları bir kez eşleştirirsiniz. On binlerce ürün akışa girer; zamanlanmış turlarla kendiliğinden tazelenir. Erişim, başlık ve zamanlama tümüyle sizin kontrolünüzde.",
  },
  {
    icon: GitMerge, no: "02", title: "Tek master katalogda toplayın",
    desc: "Aynı ürünü satan farklı tedarikçiler barkod ve isim benzerliğiyle tek karta indirgenir. Böylece her ürün için en uygun kaynağı tek bakışta görür, dağınıklığı ortadan kaldırırsınız.",
  },
  {
    icon: SlidersHorizontal, no: "03", title: "Kâr kurallarınızı belirleyin",
    desc: "Marj, iskonto, KDV ve kanal bazlı fiyat kurallarını bir kez tanımlarsınız. Fiyatı sabitlemek istediğiniz ürünleri kilitler, gerisini kurallara bırakırsınız — kâr her üründe hesaplı kalır.",
  },
  {
    icon: Share2, no: "04", title: "Kanallara yayınlayın",
    desc: "Ürünleri seçip WooCommerce sitelerinize ve Trendyol, Hepsiburada, N11'e tek tıkla açarsınız. Her kanalın kendi marjı, kargo ve stok ayarı ayrı yönetilir; mevcut mağazanızı devralarak fiyatlarınızı bozmadan da başlayabilirsiniz.",
  },
  {
    icon: RefreshCw, no: "05", title: "Otomatiğe alın, büyümeye bakın",
    desc: "Tedarikçi fiyatı veya stoğu değiştiğinde sistem yalnızca değişen ürünleri ilgili kanallara gönderir. Rakip takibi, otomatik fiyatlandırma ve sipariş havuzu arka planda çalışır; siz satışı izlersiniz.",
  },
];

const faq: FaqItem[] = [
  { q: "Kurulum ne kadar sürer?", a: "Tedarikçi XML'ini bağlayıp alan eşleştirmesini yapmak ve ilk ürünleri yayınlamak genellikle dakikalar sürer. Mevcut bir mağazayı devralıyorsanız ürünleriniz olduğu gibi içeri aktarılır." },
  { q: "Teknik bilgi gerekiyor mu?", a: "Hayır. Bağlantılar form üzerinden yapılır; kod yazmanız gerekmez. Fiyat kuralları, marjlar ve kanallar panelden birkaç tıkla ayarlanır." },
  { q: "Fiyatlarım kontrolümde kalır mı?", a: "Evet. Tüm satış fiyatları sizin belirlediğiniz marj ve kurallarla hesaplanır. Dilediğiniz ürünün fiyatını kilitleyebilir, hangi alanların güncelleneceğini kanal kanal seçebilirsiniz." },
  { q: "Aynı ürünü birden çok tedarikçiden alıyorum, ne olur?", a: "Aynı ürün tek kartta birleştirilir ve satışta uygun kaynak kullanılır; kart tek kalır, kanallara tek ürün olarak yansır." },
  { q: "Stok biterse pazaryerinde ne olur?", a: "Tedarikçi beslemesinden düşen ürünün stoğu bağlı kanallarda sıfırlanır ve işaretlenir; ürün silinmez, yeniden geldiğinde kaldığı yerden devam eder." },
];

export default function HowItWorksPage() {
  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden border-b">
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom_right,theme(colors.primary/10%),transparent_45%)]" />
        <div className="pointer-events-none absolute inset-0 opacity-[0.35] [background-image:radial-gradient(theme(colors.border)_1px,transparent_1px)] [background-size:24px_24px]" />
        <div className="relative mx-auto max-w-4xl px-4 py-16 text-center sm:py-24">
          <span className="mb-5 inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm">
            <ShieldCheck className="size-3.5 text-primary" /> Bağla · Kurallaştır · Yayınla
          </span>
          <h1 className="text-4xl font-bold leading-[1.1] tracking-tight sm:text-5xl">
            XML tedarikçiden çok kanallı satışa,{" "}
            <span className="bg-gradient-to-r from-primary to-primary/60 bg-clip-text text-transparent">tek akışta.</span>
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-muted-foreground">
            Ürünü bir kez ekler, kâr kurallarınızı belirler ve tüm kanallara açarsınız. Fiyat ve stok
            her tedarikçi turunda kendiliğinden güncellenir — elle güncelleme dönemi biter.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button asChild size="lg" className="shadow-lg shadow-primary/25"><Link href="/register">Hemen başla <ArrowRight className="size-4" /></Link></Button>
            <Button asChild size="lg" variant="outline"><Link href="/fiyatlandirma">Fiyatları incele</Link></Button>
          </div>
        </div>
      </section>

      {/* Adımlar */}
      <section className="mx-auto max-w-4xl px-4 py-16">
        <div className="space-y-4">
          {steps.map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.no} className="flex flex-col gap-4 rounded-2xl border bg-card p-6 sm:flex-row sm:items-start sm:gap-6">
                <div className="flex items-center gap-3 sm:flex-col sm:items-center sm:gap-2">
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon className="size-6" /></span>
                  <span className="text-sm font-bold tabular-nums text-muted-foreground">{s.no}</span>
                </div>
                <div>
                  <h2 className="text-lg font-semibold">{s.title}</h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{s.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* SSS */}
      <Faq
        title="Nasıl çalışır — Sık sorulanlar"
        subtitle="Kurulumdan otomatik senkrona kadar en çok merak edilenler."
        items={faq}
      />

      {/* CTA */}
      <section className="mx-auto max-w-4xl px-4 pb-24 text-center">
        <div className="rounded-2xl border bg-gradient-to-b from-primary/10 to-transparent p-10">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Kendi kataloğunuzda deneyin</h2>
          <p className="mx-auto mt-3 max-w-xl text-muted-foreground">Tedarikçinizi bağlayın, kurallarınızı kurun ve ilk ürünlerinizi dakikalar içinde tüm kanallara açın.</p>
          <div className="mt-6 flex justify-center gap-3">
            <Button asChild size="lg"><Link href="/register">Hemen başla <ArrowRight className="size-4" /></Link></Button>
            <Button asChild size="lg" variant="outline"><Link href="/iletisim">Bize ulaşın</Link></Button>
          </div>
        </div>
      </section>
    </>
  );
}
