"use client";
// Anasayfa pazaryeri bölümü: 3 pazaryeri logosu. Logolar kullanıcı tarafından
// apps/web/public/assets/marketplaces/{trendyol,hepsiburada,n11}.png olarak konur;
// dosya yoksa isim rozetine düşer (onError).
import React from "react";
import Link from "next/link";
import { ArrowRight, ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";

const MARKETPLACES = [
  { key: "trendyol", name: "Trendyol", src: "/assets/marketplaces/trendyol.png" },
  { key: "hepsiburada", name: "Hepsiburada", src: "/assets/marketplaces/hepsiburada.png" },
  { key: "n11", name: "N11", src: "/assets/marketplaces/n11.png" },
];

function Logo({ name, src }: { name: string; src: string }) {
  const [broken, setBroken] = React.useState(false);
  if (broken) {
    // Kart zemini dark'ta beyaz olduğu için isim rozeti her temada koyu renk.
    return <span className="text-xl font-bold tracking-tight text-neutral-700">{name}</span>;
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={name} className="max-h-12 max-w-40 object-contain" onError={() => setBroken(true)} />;
}

export function MarketplaceHero() {
  return (
    <section className="mx-auto max-w-6xl px-4 py-16">
      <div className="grid items-center gap-10 rounded-2xl border bg-card p-8 sm:p-12 lg:grid-cols-2">
        <div>
          <span className="mb-3 inline-flex items-center gap-1.5 rounded-full border bg-background px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm">
            <ShoppingBag className="size-3.5 text-primary" /> Pazaryeri Entegrasyonu
          </span>
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Türkiye&apos;nin 3 büyük pazaryeri, tek panelden</h2>
          <p className="mt-3 text-muted-foreground">
            Ürün açma, fiyat/stok senkronu, sipariş toplama, komisyon ve kâr hesabı — Trendyol, Hepsiburada ve N11
            için hepsi tek merkezden. Mağazanızdaki mevcut ürünleri de tek tıkla devralırsınız.
          </p>
          <div className="mt-6">
            <Button asChild size="lg"><Link href="/register">Pazaryerlerini bağla <ArrowRight className="size-4" /></Link></Button>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
          {MARKETPLACES.map((m) => (
            <div key={m.key} className="flex h-24 items-center justify-center rounded-xl border bg-background p-4 shadow-sm transition-shadow hover:shadow-md dark:bg-white">
              <Logo name={m.name} src={m.src} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
