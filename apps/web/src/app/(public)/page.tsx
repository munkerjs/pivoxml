import Link from "next/link";
import { ArrowRight, Boxes, RefreshCw, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";

const features = [
  { icon: Boxes, title: "Tek panelde birleştir", desc: "Yüzlerce tedarikçiden gelen XML ürünlerini tek master katalogda toplayın." },
  { icon: RefreshCw, title: "Anlık senkronizasyon", desc: "Fiyat ve stok kurallarınızı uygulayıp otomatik güncel tutun." },
  { icon: Share2, title: "Çok kanallı yayın", desc: "WooCommerce, Shopify ve daha fazlasına tek tıkla yayın yapın." },
];

export default function HomePage() {
  return (
    <>
      <section className="mx-auto max-w-4xl px-4 py-20 text-center sm:py-28">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          Çok tedarikçili e-ticaret orkestrasyonu
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg text-muted-foreground">
          Yüzlerce tedarikçiden gelen ürünleri tek panelde birleştirin; fiyat ve stoğu anlık
          senkronize edip WooCommerce, Shopify ve daha fazlasına yayın yapın.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Button asChild size="lg"><Link href="/register">Ücretsiz başla <ArrowRight className="size-4" /></Link></Button>
          <Button asChild size="lg" variant="outline"><Link href="/fiyatlandirma">Fiyatları gör</Link></Button>
        </div>
      </section>

      <section className="mx-auto grid max-w-5xl gap-6 px-4 pb-24 sm:grid-cols-3">
        {features.map((f) => {
          const Icon = f.icon;
          return (
            <div key={f.title} className="rounded-xl border bg-card p-6">
              <span className="mb-4 flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon className="size-5" />
              </span>
              <h3 className="font-semibold">{f.title}</h3>
              <p className="mt-1.5 text-sm text-muted-foreground">{f.desc}</p>
            </div>
          );
        })}
      </section>
    </>
  );
}
