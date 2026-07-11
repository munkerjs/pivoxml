"use client";
import React from "react";
import type { AiCostByTenant, AiCostByModel } from "@velocity/db";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { AiUsageLog } from "./AiUsageLog";
import { getAiCostSummary } from "./actions";

export function AiCostReport() {
  const [sum, setSum] = React.useState<{ total: number; requestCount: number; byTenant: AiCostByTenant[]; byModel: AiCostByModel[] } | null>(null);
  React.useEffect(() => { getAiCostSummary().then(setSum).catch(() => setSum({ total: 0, requestCount: 0, byTenant: [], byModel: [] })); }, []);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Toplam AI Maliyeti</CardTitle></CardHeader><CardContent><div className="text-2xl font-bold">${(sum?.total ?? 0).toFixed(2)}</div></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Toplam AI İsteği</CardTitle></CardHeader><CardContent><div className="text-2xl font-bold">{(sum?.requestCount ?? 0).toLocaleString("tr-TR")}</div></CardContent></Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Müşteri Bazında AI Harcaması</CardTitle></CardHeader>
        <CardContent>
          {!sum || sum.byTenant.length === 0 ? <p className="text-sm text-muted-foreground">Henüz kullanım kaydı yok.</p> : (
            <div className="rounded-md border">
              <Table>
                <TableHeader><TableRow><TableHead>Müşteri</TableHead><TableHead className="text-right">İşlem</TableHead><TableHead className="text-right">Giriş Token</TableHead><TableHead className="text-right">Çıkış Token</TableHead><TableHead className="text-right">Maliyet</TableHead></TableRow></TableHeader>
                <TableBody>
                  {sum.byTenant.map((t) => (
                    <TableRow key={t.tenantId ?? "none"}>
                      <TableCell className="font-medium">{t.tenantName ?? "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{t.count.toLocaleString("tr-TR")}</TableCell>
                      <TableCell className="text-right tabular-nums">{t.inputTokens.toLocaleString("tr-TR")}</TableCell>
                      <TableCell className="text-right tabular-nums">{t.outputTokens.toLocaleString("tr-TR")}</TableCell>
                      <TableCell className="text-right tabular-nums font-medium">${Number(t.total).toFixed(4)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Model Bazında Maliyet</CardTitle></CardHeader>
        <CardContent>
          {!sum || sum.byModel.length === 0 ? <p className="text-sm text-muted-foreground">Henüz kullanım kaydı yok.</p> : (
            <div className="rounded-md border">
              <Table>
                <TableHeader><TableRow><TableHead>Model</TableHead><TableHead className="text-right">İşlem</TableHead><TableHead className="text-right">Maliyet</TableHead></TableRow></TableHeader>
                <TableBody>
                  {sum.byModel.map((m) => (
                    <TableRow key={m.modelId}>
                      <TableCell className="font-medium">{m.modelId}</TableCell>
                      <TableCell className="text-right tabular-nums">{m.count.toLocaleString("tr-TR")}</TableCell>
                      <TableCell className="text-right tabular-nums font-medium">${Number(m.total).toFixed(4)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">AI İstek Logu</CardTitle></CardHeader>
        <CardContent><AiUsageLog /></CardContent>
      </Card>
    </div>
  );
}
