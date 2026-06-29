import Link from "next/link";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";

const plans = [
  { name: "Başlangıç", price: "₺0", features: ["1 tedarikçi", "Tek kanal", "Manuel import"] },
  { name: "Profesyonel", price: "₺—", features: ["Sınırsız tedarikçi", "Çok kanal", "Otomatik import + kural motoru"], highlight: true },
  { name: "Kurumsal", price: "İletişime geçin", features: ["AI eşleştirme", "Öncelikli destek", "Özel entegrasyon"] },
];

export default function PricingPage() {
  return (
    <section className="mx-auto max-w-5xl px-4 py-16">
      <h1 className="mb-10 text-center text-2xl font-bold tracking-tight">Fiyatlandırma</h1>
      <div className="grid gap-6 sm:grid-cols-3">
        {plans.map((p) => (
          <div key={p.name} className={`flex flex-col rounded-xl border p-6 text-center ${p.highlight ? "border-primary shadow-sm ring-1 ring-primary/20" : "bg-card"}`}>
            <h3 className="font-semibold">{p.name}</h3>
            <div className="my-4 text-3xl font-bold">{p.price}</div>
            <ul className="mb-6 space-y-2 text-sm text-muted-foreground">
              {p.features.map((f) => (
                <li key={f} className="flex items-center justify-center gap-1.5"><Check className="size-4 text-primary" />{f}</li>
              ))}
            </ul>
            <Button asChild className="mt-auto" variant={p.highlight ? "default" : "outline"}>
              <Link href="/register">Başla</Link>
            </Button>
          </div>
        ))}
      </div>
      <p className="mt-8 text-center text-sm text-muted-foreground">
        Ödeme entegrasyonu yakında; şimdilik kayıt ücretsizdir.
      </p>
    </section>
  );
}
