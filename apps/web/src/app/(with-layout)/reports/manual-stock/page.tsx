import Link from "next/link";
import { redirect } from "next/navigation";
import { listExhaustedManualStocks } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { requireModule } from "@/lib/moduleGate";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { ChevronLeft, ChevronRight, PackageX } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tükenen Manuel Stoklar" };
const pageSize = 25;

export default async function ManualStockReport({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const gate = await requireModule("msc"); if (gate) return gate;
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const params = await searchParams;
  const search = typeof params.q === "string" ? params.q.trim().slice(0, 200) : "";
  const sort = params.sort === "sku" || params.sort === "channel" ? params.sort : "name";
  const rawPage = Number(params.page);
  const pageIndex = Number.isSafeInteger(rawPage) && rawPage > 0 ? Math.min(rawPage - 1, 100000) : 0;
  const result = await listExhaustedManualStocks(tid, { pageIndex, pageSize, search, sort: { id: sort === "channel" ? "channelName" : sort, desc: false } });
  const pages = Math.max(1, Math.ceil(result.total / pageSize));
  const href = (page: number) => `/reports/manual-stock?${new URLSearchParams({ q: search, sort, page: String(page) })}`;
  if (pageIndex >= pages) redirect(href(pages));

  return (
    <div className="min-w-0 space-y-4">
      <PageHeader title="Tükenen Manuel Stoklar" parent="Raporlar" />
      <p className="text-sm text-muted-foreground">
        Stoğu tükenen kilitli ve manuel ürünleri, ayrıca sitelere eklediğiniz tükenmiş ek stokları takip edin.
        Ürünü açarak stok girebilirsiniz. Ortak stok tüm bağlı sitelerde, site ek stoğu yalnız ilgili sitede kullanılır.
      </p>
      <Card><CardContent className="space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-medium"><PackageX className="size-4" /> Tükenen stok kayıtları <Badge variant="secondary">{result.total.toLocaleString("tr-TR")}</Badge></div>
          <Button variant="outline" size="sm" asChild><Link href={href(pageIndex + 1)}>Listeyi yenile</Link></Button>
        </div>
        <form className="flex flex-wrap items-end gap-3" method="get">
          <div className="min-w-48 flex-1 space-y-1.5">
            <Label htmlFor="manual-stock-query">Ürün, stok kodu veya site</Label>
            <Input id="manual-stock-query" name="q" defaultValue={search} placeholder="Ürün adı, SKU veya site ara…" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="manual-stock-sort">Sıralama</Label>
            <select id="manual-stock-sort" name="sort" defaultValue={sort} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
              <option value="name">Ürün adı</option><option value="sku">Stok kodu</option><option value="channel">Site</option>
            </select>
          </div>
          <Button type="submit">Ara</Button>
          {search && <Button variant="ghost" asChild><Link href="/reports/manual-stock">Temizle</Link></Button>}
        </form>
        <div className="overflow-hidden rounded-md border">
          <Table>
            <TableHeader><TableRow><TableHead>Ürün</TableHead><TableHead>Stok kodu</TableHead><TableHead>Stok türü</TableHead><TableHead>Site / kapsam</TableHead><TableHead>Kalan</TableHead><TableHead><span className="sr-only">İşlem</span></TableHead></TableRow></TableHeader>
            <TableBody>
              {result.rows.map(row => <TableRow key={`${row.kind}:${row.mscId}:${row.channelId ?? "all"}`}>
                <TableCell className="max-w-sm whitespace-normal font-medium"><Link className="hover:underline" href={`/msc/${row.mscId}`}>{row.name}</Link></TableCell>
                <TableCell className="font-mono text-xs">{row.sku || "—"}</TableCell>
                <TableCell><Badge variant="outline">{row.kind === "channel" ? "Site ek stoğu" : "Ortak manuel stok"}</Badge></TableCell>
                <TableCell>{row.channelId ? <Link className="hover:underline" href={`/channels/${row.channelId}`}>{row.channelName}</Link> : "Bağlı tüm siteler"}</TableCell>
                <TableCell><Badge variant="destructive">{row.stock}</Badge></TableCell>
                <TableCell><Button variant="outline" size="sm" asChild><Link href={`/msc/${row.mscId}`}>Ürünü aç</Link></Button></TableCell>
              </TableRow>)}
              {!result.rows.length && <TableRow><TableCell colSpan={6} className="py-12 text-center text-muted-foreground">{search ? "Aramanızla eşleşen tükenmiş manuel stok yok." : "Tükenen manuel stok bulunmuyor."}</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
          <span>{result.total ? `${pageIndex * pageSize + 1}–${Math.min((pageIndex + 1) * pageSize, result.total)} / ${result.total.toLocaleString("tr-TR")} kayıt` : "0 kayıt"}</span>
          <div className="flex items-center gap-2">
            {pageIndex > 0 ? <Button size="sm" variant="outline" asChild><Link href={href(pageIndex)} aria-label="Önceki sayfa"><ChevronLeft /></Link></Button> : <Button size="sm" variant="outline" disabled aria-label="Önceki sayfa"><ChevronLeft /></Button>}
            <span>{pageIndex + 1} / {pages}</span>
            {pageIndex + 1 < pages ? <Button size="sm" variant="outline" asChild><Link href={href(pageIndex + 2)} aria-label="Sonraki sayfa"><ChevronRight /></Link></Button> : <Button size="sm" variant="outline" disabled aria-label="Sonraki sayfa"><ChevronRight /></Button>}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">Site ek stoğu tükenmiş olsa da tedarikçi stoğu varsa ürün satışta kalabilir. İade veya iptal, fiziksel stok iadesi doğrulanmadan manuel stoğa otomatik eklenmez.</p>
      </CardContent></Card>
    </div>
  );
}
