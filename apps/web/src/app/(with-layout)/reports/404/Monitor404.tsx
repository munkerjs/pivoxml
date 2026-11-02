"use client";
import React from "react";
import Link from "next/link";
import { Search, PackageX, CheckCircle2, Circle, ExternalLink } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";

export interface RemovedRow { pubId: string; mscId: string; productName: string; sku: string | null; siteName: string; removedAt: string }

export function Monitor404({ rows }: { rows: RemovedRow[] }) {
  const [q, setQ] = React.useState("");
  const [site, setSite] = React.useState("");
  const [range, setRange] = React.useState<"all" | "7" | "30">("all");
  const [sort, setSort] = React.useState<{ k: "date" | "name" | "site"; desc: boolean }>({ k: "date", desc: true });
  const [detail, setDetail] = React.useState<RemovedRow | null>(null);
  const sites = React.useMemo(() => [...new Set(rows.map((r) => r.siteName))].sort((a, b) => a.localeCompare(b, "tr")), [rows]);

  const filtered = React.useMemo(() => {
    const s = q.trim().toLocaleLowerCase("tr");
    const since = range === "all" ? 0 : Date.now() - Number(range) * 864e5;
    const list = rows.filter((r) => (!site || r.siteName === site) && (!since || new Date(r.removedAt).getTime() >= since)
      && (!s || [r.productName, r.sku, r.siteName].some((v) => (v ?? "").toLocaleLowerCase("tr").includes(s))));
    const dir = sort.desc ? -1 : 1;
    return list.sort((a, b) => dir * (sort.k === "date" ? new Date(a.removedAt).getTime() - new Date(b.removedAt).getTime()
      : sort.k === "name" ? a.productName.localeCompare(b.productName, "tr") : a.siteName.localeCompare(b.siteName, "tr")));
  }, [rows, q, site, range, sort]);
  const sortBy = (k: "date" | "name" | "site") => setSort((x) => ({ k, desc: x.k === k ? !x.desc : k === "date" }));
  const arrow = (k: "date" | "name" | "site") => (sort.k === k ? (sort.desc ? " ↓" : " ↑") : "");

  const fmt = (d: string) => new Date(d).toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short" });

  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed py-12 text-center">
        <CheckCircle2 className="size-8 text-emerald-500" />
        <p className="font-medium">Kaldırılan ürün yok</p>
        <p className="text-sm text-muted-foreground">XML&apos;den düşen ve sitede stoğu sıfırlanan ürün bulunmuyor.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ürün, SKU veya site ara…" className="pl-8" />
        </div>
        {sites.length > 1 && (
          <select value={site} onChange={(e) => setSite(e.target.value)} className="h-9 rounded-md border border-input bg-transparent px-3 text-sm" aria-label="Site">
            <option value="">Tüm siteler</option>
            {sites.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        )}
        <div className="inline-flex rounded-md border p-0.5" role="radiogroup" aria-label="Tarih aralığı">
          {([["all", "Tümü"], ["7", "Son 7 gün"], ["30", "Son 30 gün"]] as const).map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={range === k} onClick={() => setRange(k)} className={`rounded px-2.5 py-1 text-xs ${range === k ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>{l}</button>
          ))}
        </div>
        <span className="ml-auto text-xs tabular-nums text-muted-foreground">{filtered.length.toLocaleString("tr-TR")} / {rows.length.toLocaleString("tr-TR")} kayıt</span>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium"><button type="button" onClick={() => sortBy("site")} className="hover:text-foreground">Site{arrow("site")}</button></th>
              <th className="px-3 py-2 font-medium"><button type="button" onClick={() => sortBy("name")} className="hover:text-foreground">Ürün Adı{arrow("name")}</button></th>
              <th className="px-3 py-2 font-medium">SKU</th>
              <th className="px-3 py-2 font-medium"><button type="button" onClick={() => sortBy("date")} className="hover:text-foreground">Kaldırılma Tarihi{arrow("date")}</button></th>
              <th className="px-3 py-2 font-medium text-right">Detay</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {filtered.map((r) => (
              <tr key={r.pubId} className="hover:bg-muted/20">
                <td className="px-3 py-2">{r.siteName}</td>
                <td className="px-3 py-2 font-medium">{r.productName}</td>
                <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{r.sku || "—"}</td>
                <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{fmt(r.removedAt)}</td>
                <td className="px-3 py-2 text-right">
                  <Button size="sm" variant="outline" onClick={() => setDetail(r)}>Detay</Button>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && <tr><td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">Eşleşen kayıt yok.</td></tr>}
          </tbody>
        </table>
      </div>

      <Modal open={detail !== null} onClose={() => setDetail(null)} title="Kaldırılan Ürün Detayı" className="max-w-lg">
        {detail && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-lg border bg-muted/20 p-3">
              <PackageX className="mt-0.5 size-5 shrink-0 text-amber-600" />
              <div className="min-w-0">
                <p className="font-medium">{detail.productName}</p>
                <p className="text-xs text-muted-foreground">{detail.siteName} · SKU: {detail.sku || "—"} · {fmt(detail.removedAt)}</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">
              Bu ürün tedarikçi XML&apos;inden kaldırıldığı için sitenizde <strong>stoğu 0&apos;a çekildi</strong> — ancak ürün <strong>silinmedi</strong> (linkler, yorumlar ve SEO değeri korunur).
            </p>
            <div className="space-y-2 rounded-lg border p-3">
              <p className="text-sm font-semibold">Yapılacaklar</p>
              <ul className="space-y-2 text-sm">
                <li className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" /><span>Stok otomatik olarak <strong>0</strong>&apos;a çekildi (satışa kapatıldı).</span></li>
                <li className="flex items-start gap-2"><Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" /><span>Tedarikçiye tekrar gelirse ürün otomatik yeniden yayına alınır — <strong>beklemek</strong> önerilir.</span></li>
                <li className="flex items-start gap-2"><Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" /><span>Ürünü siteden <strong>tamamen kaldırmak</strong> isterseniz, ürün detayındaki <strong>Aktif Siteler</strong> sekmesinden işlem yapabilirsiniz.</span></li>
              </ul>
            </div>
            <div className="flex justify-end gap-2 border-t pt-3">
              <Button variant="outline" size="sm" onClick={() => setDetail(null)}>Kapat</Button>
              <Link href={`/msc/${detail.mscId}`}><Button size="sm"><ExternalLink className="size-4" /> Ürüne Git</Button></Link>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
