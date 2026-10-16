import Link from "next/link";
import { redirect } from "next/navigation";
import { searchProducts } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { appNav } from "@/components/layout/nav-data";
import { Boxes, ChevronLeft, ChevronRight, Search } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata = { title: "Arama" };

const PAGE = 50;
const fmtTRY = (n: number) => "₺" + n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const norm = (s: string) => s.toLocaleLowerCase("tr-TR");

/** Üst çubuk araması (⌘K → Enter): ürünlerde ad / SKU / barkod / model / marka / kategori + eşleşen sayfalar. */
export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 120);
  const page = Math.max(0, Number(sp.page ?? 0) || 0);
  const res = q ? await searchProducts(tid, q, { limit: PAGE, offset: page * PAGE }) : { rows: [], total: 0 };
  const qn = norm(q);
  const pages = q ? appNav.flatMap((g) => (g.href ? [{ label: g.label, href: g.href, group: "" }] : g.items.map((i) => ({ label: i.label, href: i.href, group: g.label }))))
    .filter((p) => norm(p.label).includes(qn) || norm(p.group).includes(qn)).slice(0, 8) : [];
  const pageCount = Math.max(1, Math.ceil(res.total / PAGE));
  const href = (p: number) => `/search?q=${encodeURIComponent(q)}${p ? `&page=${p}` : ""}`;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold tracking-tight">Arama</h2>
        <form action="/search" className="mt-2 flex max-w-xl gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <input name="q" defaultValue={q} autoFocus placeholder="Ürün adı, SKU, barkod, model, marka, kategori…"
              className="h-(--control-h) w-full rounded-md border border-input bg-transparent pr-3 pl-8 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50" />
          </div>
          <button type="submit" className="h-(--control-h) rounded-md bg-cta px-4 text-sm font-medium text-cta-foreground hover:bg-(--cta-hover)">Ara</button>
        </form>
        {q && <p className="mt-2 text-sm text-muted-foreground">“{q}” için <b className="text-foreground">{res.total.toLocaleString("tr-TR")}</b> ürün{pages.length ? ` ve ${pages.length} sayfa` : ""} bulundu. Her kelime ad, SKU, barkod, model, marka ya da kategoriden birinde geçmeli.</p>}
      </div>

      {pages.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {pages.map((p) => <Link key={p.href} href={p.href} className="rounded-full border bg-card px-3 py-1 text-xs hover:bg-muted">{p.label}{p.group && <span className="text-muted-foreground"> · {p.group}</span>}</Link>)}
        </div>
      )}

      {q && (
        <div className="overflow-hidden rounded-lg border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                <tr><th className="px-3 py-2 font-medium">Ürün</th><th className="px-3 py-2 font-medium">SKU</th><th className="px-3 py-2 font-medium">Barkod</th><th className="px-3 py-2 font-medium">Marka</th>
                  <th className="px-3 py-2 text-right font-medium">Satış Fiyatı</th><th className="px-3 py-2 text-right font-medium">Stok</th><th className="px-3 py-2 font-medium">Durum</th></tr>
              </thead>
              <tbody>
                {res.rows.map((r) => (
                  <tr key={r.id} className="border-t hover:bg-muted/40">
                    <td className="px-3 py-2">
                      <Link href={`/msc/${r.id}?from=sold`} className="flex items-center gap-2.5">
                        {r.image
                          // eslint-disable-next-line @next/next/no-img-element -- ürün görseli harici URL
                          ? <img src={r.image} alt="" className="size-9 shrink-0 rounded border bg-white object-contain" loading="lazy" />
                          : <span className="grid size-9 shrink-0 place-items-center rounded border bg-muted"><Boxes className="size-4 text-muted-foreground" /></span>}
                        <span className="min-w-0"><span className="line-clamp-2 font-medium hover:underline">{r.name}</span>{r.category && <span className="block truncate text-[11px] text-muted-foreground">{r.category}</span>}</span>
                      </Link>
                    </td>
                    <td className="px-3 py-2 font-mono text-xs">{r.sku ?? "—"}</td>
                    <td className="px-3 py-2 font-mono text-xs">{r.barcode ?? "—"}</td>
                    <td className="px-3 py-2">{r.brand ?? "—"}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{fmtTRY(r.salePrice)}</td>
                    <td className={`px-3 py-2 text-right tabular-nums ${r.stock <= 0 ? "text-destructive" : ""}`}>{r.stock.toLocaleString("tr-TR")}</td>
                    <td className="px-3 py-2">
                      {r.publishedCount
                        ? <span className="rounded-full bg-[var(--sev-success-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--sev-success-fg)]">{r.publishedCount} sitede yayında</span>
                        : <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">Yayında değil</span>}
                      {r.manual && <span className="ml-1 rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground">Manuel</span>}
                    </td>
                  </tr>
                ))}
                {!res.rows.length && <tr><td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">Eşleşen ürün yok. Daha kısa ya da farklı bir ifade deneyin.</td></tr>}
              </tbody>
            </table>
          </div>
          {res.total > PAGE && (
            <div className="flex items-center justify-between border-t px-3 py-2 text-xs text-muted-foreground">
              <span>{(page * PAGE + 1).toLocaleString("tr-TR")}–{Math.min(res.total, (page + 1) * PAGE).toLocaleString("tr-TR")} / {res.total.toLocaleString("tr-TR")}</span>
              <div className="flex items-center gap-1">
                {page > 0 ? <Link href={href(page - 1)} className="grid size-8 place-items-center rounded border hover:bg-muted"><ChevronLeft className="size-4" /></Link> : <span className="grid size-8 place-items-center rounded border opacity-40"><ChevronLeft className="size-4" /></span>}
                <span className="px-2 tabular-nums">{page + 1} / {pageCount}</span>
                {page + 1 < pageCount ? <Link href={href(page + 1)} className="grid size-8 place-items-center rounded border hover:bg-muted"><ChevronRight className="size-4" /></Link> : <span className="grid size-8 place-items-center rounded border opacity-40"><ChevronRight className="size-4" /></span>}
              </div>
            </div>
          )}
        </div>
      )}
      {!q && <p className="text-sm text-muted-foreground">Aramak için bir ifade yazın. Üst çubukta ⌘K (Ctrl+K) ile her yerden arayabilirsiniz.</p>}
    </div>
  );
}
