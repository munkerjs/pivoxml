"use client";
// AI Mağaza Kurucu kabuğu: kısa tanıtım şeridi + Pivomart sihirbazı (hazır şablonla AI'sız "Hızlı Demo" da sihirbazın içinde).
import React from "react";
import { Search, ShieldCheck, Store, Wand2 } from "lucide-react";

const POINTS = [
  { icon: Wand2, title: "Anahtar teslim", text: "Seçtiğiniz marka, kategori ve ürünleri analiz eder; tüm bileşenleri doldurur." },
  { icon: Store, title: "Pivomart ile", text: "Hızlı tema, ana sayfa, menüler, liste sayfaları, kurumsal ve yasal sayfalar." },
  { icon: Search, title: "SEO hazır", text: "Kategori ve marka açıklamaları, sayfa başlık ve meta açıklamaları." },
  { icon: ShieldCheck, title: "Google Merchant uyumlu", text: "Vaatler yalnız ayarlarınızdan; riskli ifadeler kurulumdan önce uyarılır." },
];

export function StoreBuilderShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {POINTS.map((p) => (
          <div key={p.title} className="flex items-start gap-3 rounded-xl border bg-card p-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><p.icon className="size-[18px]" /></span>
            <div className="min-w-0"><div className="text-sm font-semibold">{p.title}</div><div className="text-xs text-muted-foreground">{p.text}</div></div>
          </div>
        ))}
      </div>
      {children}
    </div>
  );
}
