"use client";
// Ürün detayı > Uyumlu Ürünler: kartın cihaz olarak bağlandığı sarflar ve sarf olarak bağlandığı cihazlar (onaylı + öneri).
// Düzenleme Ürünler > Uyumlu Ürünler sayfasında; siteye Pivomart "Uyumlu ürünler" kutusu olarak yazılır.
import React from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { fetchCardCompat } from "./compatActions";

type Row = Awaited<ReturnType<typeof fetchCardCompat>>[number];

export function CompatTab({ mscId }: { mscId: string }) {
  const [rows, setRows] = React.useState<Row[] | null>(null);
  React.useEffect(() => { fetchCardCompat(mscId).then(setRows).catch(() => setRows([])); }, [mscId]);
  if (!rows) return <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</div>;
  const groups = new Map<string, { label: string; role: string; status: string; items: Row[] }>();
  for (const r of rows) {
    const k = `${r.role}|${r.groupId}`;
    const g = groups.get(k) ?? { label: r.label, role: r.role, status: r.status, items: [] };
    g.items.push(r);
    groups.set(k, g);
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Onaylanan ilişkiler ürünün sitedeki sayfasında &quot;Uyumlu ürünler&quot; kutusu olarak görünür (Pivomart teması).
        Önerileri onaylamak ve düzenlemek için <Link href="/msc/compatibility" className="underline">Ürünler &gt; Uyumlu Ürünler</Link>.</p>
      {!groups.size && <p className="rounded-md border p-4 text-sm text-muted-foreground">Bu ürün için uyumluluk ilişkisi yok.</p>}
      {[...groups.values()].map((g, i) => (
        <div key={i} className="rounded-lg border">
          <div className="flex items-center gap-2 border-b px-3 py-2 text-sm font-medium">
            {g.label}
            <Badge variant={g.status === "approved" ? "success" : "outline"}>{g.status === "approved" ? "Onaylı" : "Öneri"}</Badge>
            <span className="ml-auto text-xs text-muted-foreground">{g.role === "anchor" ? "bu ürün → sarflar" : "bu ürünü kullanan cihazlar"}</span>
          </div>
          <ul className="divide-y text-sm">
            {g.items.map((r) => (
              <li key={r.otherId} className="flex items-center gap-2 px-3 py-1.5">
                <Link href={`/msc/${r.otherId}`} className="min-w-0 flex-1 truncate hover:underline">{r.otherName}</Link>
                <span className="text-xs text-muted-foreground">{r.otherSku ?? ""}</span>
                {r.itemStatus === "suggested" && <Badge variant="outline">öneri</Badge>}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
