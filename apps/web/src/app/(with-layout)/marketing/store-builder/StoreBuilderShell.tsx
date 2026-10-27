"use client";
// AI Mağaza Kurucu kabuğu: kısa tanıtım şeridi + "Mağaza Kur" (sihirbaz) / "Hızlı Demo" sekmeleri.
import React from "react";
import { ShieldCheck, Sparkles, Store, Wand2, Zap } from "lucide-react";
import { cn } from "@/lib/utils";

const POINTS = [
  { icon: Wand2, title: "AI ile plan", text: "Niş yazın; tasarım, içerik ve ürün seçimi hazırlansın." },
  { icon: Store, title: "Uçtan uca kurulum", text: "Tema, sayfalar, menüler, ürünler ve mağaza ayarları." },
  { icon: ShieldCheck, title: "Google Merchant uyumlu", text: "Vaatler gerçek ayarlarınızdan; kurulum öncesi kontrol." },
];

export function StoreBuilderShell({ wizard, demo, startTab }: { wizard: React.ReactNode; demo: React.ReactNode; startTab?: "build" | "demo" }) {
  const [tab, setTab] = React.useState<"build" | "demo">(startTab ?? "build");
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        {POINTS.map((p) => (
          <div key={p.title} className="flex items-start gap-3 rounded-xl border bg-card p-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><p.icon className="size-[18px]" /></span>
            <div className="min-w-0"><div className="text-sm font-semibold">{p.title}</div><div className="text-xs text-muted-foreground">{p.text}</div></div>
          </div>
        ))}
      </div>
      <div className="flex gap-1 border-b" role="tablist">
        {([["build", "Mağaza Kur", Sparkles], ["demo", "Hızlı Demo", Zap]] as const).map(([k, label, Icon]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cn("-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition-colors",
              tab === k ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
            <Icon className="size-4" /> {label}
          </button>
        ))}
      </div>
      {/* İki panel de bağlı kalır (sekme değişince sihirbaz durumu kaybolmasın) — yalnız gizlenir. */}
      <div hidden={tab !== "build"}>{wizard}</div>
      <div hidden={tab !== "demo"}>{demo}</div>
    </div>
  );
}
