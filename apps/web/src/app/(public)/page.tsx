import Link from "next/link";
import {
  ArrowRight, Boxes, RefreshCw, Share2, Store, Radar, Sparkles, ShoppingBag,
  FileUp, GitMerge, LineChart, ShieldCheck, Truck,
} from "lucide-react";
import { Button } from "@/components/ui/button";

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

export default function HomePage() {
  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,theme(colors.primary/8%),transparent_60%)]" />
        <div className="mx-auto max-w-4xl px-4 py-20 text-center sm:py-28">
          <span className="mb-4 inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <ShieldCheck className="size-3.5 text-primary" /> Trendyol · Hepsiburada · N11 · WooCommerce entegrasyonlu
          </span>
          <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">
            Tüm tedarikçileriniz, tüm kanallarınız.<br className="hidden sm:block" />
            <span className="text-primary"> Tek panel.</span>
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-muted-foreground">
            Yüzlerce tedarikçiden gelen ürünleri tek katalogda birleştirin; marj ve fiyat kurallarınızı kurun,
            sitelerinize ve pazaryerlerine otomatik yayınlayın. Fiyat/stok her zaman güncel — elle iş yok.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button asChild size="lg"><Link href="/register">Hemen başla <ArrowRight className="size-4" /></Link></Button>
            <Button asChild size="lg" variant="outline"><Link href="/fiyatlandirma">Kendi paketini oluştur</Link></Button>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Kredi kartı gerekmeden kayıt olun, paketinizi sonra seçin.</p>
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

      {/* CTA */}
      <section className="mx-auto max-w-4xl px-4 pb-24 text-center">
        <div className="rounded-2xl border bg-gradient-to-b from-primary/10 to-transparent p-10">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Kataloğunuzu bugün otomatikleştirin</h2>
          <p className="mx-auto mt-3 max-w-xl text-muted-foreground">Mevcut sitenizdeki ürünleri fiyatlarını bozmadan içeri aktarın (mağaza devralma) ya da sıfırdan kurun — ikisi de dakikalar sürer.</p>
          <div className="mt-6 flex justify-center gap-3">
            <Button asChild size="lg"><Link href="/register">Ücretsiz kayıt ol <ArrowRight className="size-4" /></Link></Button>
            <Button asChild size="lg" variant="outline"><Link href="/iletisim">Bize ulaşın</Link></Button>
          </div>
        </div>
      </section>
    </>
  );
}
