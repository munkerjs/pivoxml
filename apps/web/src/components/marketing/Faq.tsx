import { HelpCircle } from "lucide-react";

export interface FaqItem { q: string; a: string }

/** SSS bölümü — yerel <details> (JS'siz, erişilebilir açılır) + FAQPage JSON-LD (SEO/GEO). */
export function Faq({ title = "Sıkça Sorulan Sorular", subtitle, items }: { title?: string; subtitle?: string; items: FaqItem[] }) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((it) => ({
      "@type": "Question",
      name: it.q,
      acceptedAnswer: { "@type": "Answer", text: it.a },
    })),
  };
  return (
    <section className="mx-auto max-w-3xl px-4 py-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="mb-8 text-center">
        <span className="mb-3 inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm">
          <HelpCircle className="size-3.5 text-primary" /> SSS
        </span>
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h2>
        {subtitle && <p className="mx-auto mt-2 max-w-xl text-muted-foreground">{subtitle}</p>}
      </div>
      <div className="divide-y rounded-2xl border bg-card">
        {items.map((it) => (
          <details key={it.q} className="group px-5 py-4 [&_summary::-webkit-details-marker]:hidden">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium">
              <span>{it.q}</span>
              <span className="shrink-0 text-lg leading-none text-muted-foreground transition-transform duration-200 group-open:rotate-45">+</span>
            </summary>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{it.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
