import Link from "next/link";
import type { AnalysisListRow, AnalysisResult } from "@velocity/db";
import { Badge } from "@/components/ui/badge";

const dt = (v: string) => new Date(v).toLocaleString("tr-TR");
const productHref = (r: AnalysisListRow) => (r.mscId ? `/msc/${r.mscId}` : null);

/** Ürün analizinin tam detayı — analiz iç sayfasında (ve MSC detay sekmesinde) kullanılır. */
export function AnalysisDetail({ row }: { row: AnalysisListRow }) {
  const r: AnalysisResult = row.result;
  const href = productHref(row);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {row.category && <Badge variant="outline">{row.category}</Badge>}
        {row.model && <Badge variant="secondary">{row.model}</Badge>}
        <span>{dt(row.createdAt)}</span>
        {href && <Link href={href} className="ml-auto text-primary hover:underline">Ürüne git →</Link>}
      </div>

      {r?.summary && <p className="rounded-md bg-muted/50 p-3 text-sm">{r.summary}</p>}
      {r?.sector && (
        <div>
          <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sektör Analizi</h4>
          <p className="text-sm">{r.sector}</p>
        </div>
      )}

      {r?.keywords?.length > 0 && (
        <div>
          <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Anahtar Kelimeler</h4>
          <div className="flex flex-wrap gap-1">{r.keywords.map((k, i) => <Badge key={i} variant="outline">{k}</Badge>)}</div>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Section title="SEO" items={r?.seo} />
        <Section title="GEO (Üretken Motor)" items={r?.geo} />
        <Section title="Trendler" items={r?.trends} />
        <Section title="Pazarlama" items={r?.marketing} />
        <Section title="İçerik Hiyerarşisi" items={r?.contentHierarchy} ordered />
        <Section title="Stok Önerilen Aylar" items={r?.stockMonths} />
        <Section title="Pazarlama Önerilen Aylar" items={r?.marketingMonths} />
        {r?.humanizer?.length > 0 && <Section title="İnsanileştirme İpuçları" items={r.humanizer} />}
      </div>

      {r?.salesForecast?.length > 0 && (
        <div>
          <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Satış Tahmini</h4>
          <ul className="space-y-0.5 text-sm">
            {r.salesForecast.map((f, i) => <li key={i}><span className="font-medium">{f.period}:</span> {f.note}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

function Section({ title, items, ordered }: { title: string; items?: string[]; ordered?: boolean }) {
  if (!items || items.length === 0) return null;
  return (
    <div className="rounded-lg border p-3">
      <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h4>
      {ordered
        ? <ol className="list-inside list-decimal space-y-1 text-sm">{items.map((it, i) => <li key={i}>{it}</li>)}</ol>
        : <ul className="space-y-1 text-sm">{items.map((it, i) => <li key={i} className="flex gap-1.5"><span className="mt-1 size-1 shrink-0 rounded-full bg-primary/60" /><span>{it}</span></li>)}</ul>}
    </div>
  );
}
