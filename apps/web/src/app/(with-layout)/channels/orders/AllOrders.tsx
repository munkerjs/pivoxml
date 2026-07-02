"use client";
import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { fetchSiteOrders, type WooOrder } from "../[id]/actions";

interface Channel { id: string; name: string }
interface Row extends WooOrder { channelId: string; channelName: string }

const STATUS: Record<string, { label: string; variant: "success" | "secondary" | "destructive" | "outline" }> = {
  completed: { label: "Tamamlandı", variant: "success" },
  processing: { label: "Hazırlanıyor", variant: "outline" },
  "on-hold": { label: "Beklemede", variant: "secondary" },
  pending: { label: "Ödeme bekliyor", variant: "secondary" },
  cancelled: { label: "İptal", variant: "destructive" },
  refunded: { label: "İade", variant: "destructive" },
  failed: { label: "Başarısız", variant: "destructive" },
};
const fmtDate = (d: string) => (d ? new Date(d).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" }) : "—");
const fmtMoney = (v: string, cur: string) => `${cur === "TRY" ? "₺" : cur + " "}${parseFloat(v || "0").toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function AllOrders({ channels }: { channels: Channel[] }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);
  const [site, setSite] = useState("");

  const load = async () => {
    setLoading(true); setErrors([]);
    const results = await Promise.all(channels.map(async (c) => {
      const r = await fetchSiteOrders(c.id, 1);
      if (!r.ok) return { channel: c, orders: [] as WooOrder[], error: r.error };
      return { channel: c, orders: r.orders ?? [], error: undefined };
    }));
    const merged: Row[] = [];
    const errs: string[] = [];
    for (const res of results) {
      if (res.error) errs.push(`${res.channel.name}: ${res.error}`);
      for (const o of res.orders) merged.push({ ...o, channelId: res.channel.id, channelName: res.channel.name });
    }
    merged.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    setRows(merged); setErrors(errs); setLoading(false);
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const shown = useMemo(() => (site ? rows.filter((r) => r.channelId === site) : rows), [rows, site]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-56">
          <SearchSelect value={site} onChange={setSite} options={channels.map((c) => ({ value: c.id, label: c.name }))} placeholder="Tüm siteler" />
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>
          {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yenile
        </Button>
        <span className="ml-auto text-sm text-muted-foreground">{shown.length} sipariş</span>
      </div>

      {errors.length > 0 && (
        <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-400">
          {errors.map((e, i) => <div key={i}>{e}</div>)}
        </div>
      )}

      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Site</th>
              <th className="px-3 py-2 font-medium">Sipariş</th>
              <th className="px-3 py-2 font-medium">Müşteri</th>
              <th className="px-3 py-2 font-medium">Durum</th>
              <th className="px-3 py-2 text-right font-medium">Tutar</th>
              <th className="px-3 py-2 font-medium">Tarih</th>
            </tr>
          </thead>
          <tbody>
            {loading && rows.length === 0 && (
              <tr><td colSpan={6} className="px-3 py-10 text-center text-muted-foreground"><Loader2 className="mx-auto size-5 animate-spin" /></td></tr>
            )}
            {!loading && shown.length === 0 && (
              <tr><td colSpan={6} className="px-3 py-10 text-center text-muted-foreground">Sipariş bulunamadı.</td></tr>
            )}
            {shown.map((o) => {
              const st = STATUS[o.status] ?? { label: o.status, variant: "secondary" as const };
              return (
                <tr key={`${o.channelId}-${o.id}`} className="border-t">
                  <td className="px-3 py-2">{o.channelName}</td>
                  <td className="px-3 py-2">
                    <Link href={`/channels/${o.channelId}/orders/${o.id}`} className="font-medium text-primary hover:underline">#{o.number}</Link>
                  </td>
                  <td className="px-3 py-2">{o.customer || "—"}</td>
                  <td className="px-3 py-2"><Badge variant={st.variant}>{st.label}</Badge></td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtMoney(o.total, o.currency)}</td>
                  <td className="px-3 py-2 text-muted-foreground">{fmtDate(o.date)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
