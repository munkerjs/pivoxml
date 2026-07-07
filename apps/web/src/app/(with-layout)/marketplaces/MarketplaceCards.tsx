"use client";
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, PlugZap, ChevronRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { testMarketplace } from "./actions";

export interface MpCardRow { id: string; name: string; type: string; testMode: boolean; status: boolean; sellerId: string | null; lastConnectedAt: string | null }

const TYPE_LABEL: Record<string, string> = { trendyol: "Trendyol", hepsiburada: "Hepsiburada", n11: "N11" };

/** Bağlı pazaryeri kartları — test butonu + detaya git. */
export function MarketplaceCards({ rows }: { rows: MpCardRow[] }) {
  const [testing, setTesting] = React.useState<string | null>(null);
  const test = async (id: string) => {
    setTesting(id);
    const r = await testMarketplace(id);
    setTesting(null);
    if (r.ok) toast.success("Bağlantı başarılı ✅");
    else toast.error(r.error ?? "Bağlantı hatası");
  };

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {rows.map((r) => (
        <Card key={r.id}>
          <CardContent className="flex h-full flex-col gap-2 p-5">
            <div className="flex items-center justify-between gap-2">
              <Link href={`/marketplaces/${r.id}`} className="truncate text-lg font-bold hover:underline">{r.name}</Link>
              <div className="flex shrink-0 items-center gap-1.5">
                <Badge variant="secondary">{TYPE_LABEL[r.type] ?? r.type}</Badge>
                {r.testMode && <Badge variant="outline">Stage</Badge>}
                {r.status ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge>}
              </div>
            </div>
            <p className="text-sm text-muted-foreground">
              Satıcı ID: <span className="font-mono">{r.sellerId ?? "—"}</span>
              {r.lastConnectedAt && <> · Son bağlantı: {new Date(r.lastConnectedAt).toLocaleString("tr-TR")}</>}
            </p>
            <div className="mt-auto flex gap-2 pt-2">
              <Button size="sm" variant="outline" onClick={() => test(r.id)} disabled={testing === r.id}>
                {testing === r.id ? <Loader2 className="size-4 animate-spin" /> : <PlugZap className="size-4" />} Bağlantıyı Test Et
              </Button>
              <Button size="sm" asChild>
                <Link href={`/marketplaces/${r.id}`}>Yönet <ChevronRight className="size-4" /></Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
