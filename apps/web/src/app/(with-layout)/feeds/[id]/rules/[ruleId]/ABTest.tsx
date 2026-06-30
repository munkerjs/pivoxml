"use client";
import React, { useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { abTestRules, type AbResult } from "../actions";

export function ABTest({ feedId }: { feedId: string }) {
  const [value, setValue] = useState("");
  const [loading, setLoading] = useState(false);
  const [res, setRes] = useState<AbResult | null>(null);

  const run = async () => {
    setLoading(true);
    const r = await abTestRules(feedId, value);
    setRes(r);
    setLoading(false);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[220px] flex-1 space-y-1.5">
          <Label>Eşleştirme Değeri (barkod/SKU)</Label>
          <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder="ör. 8690000000000" />
        </div>
        <Button type="button" onClick={run} disabled={loading}>{loading ? "Test ediliyor…" : "Test Et"}</Button>
      </div>

      {res && (res.error ? (
        <p className="text-sm text-destructive">{res.error}</p>
      ) : (
        <div className="space-y-2 rounded-md border p-3">
          <div className="flex items-center gap-2 font-medium">
            {res.included ? <><CheckCircle2 className="size-5 text-emerald-600" /> Ürün <span className="text-emerald-600">çekilir</span></> : <><XCircle className="size-5 text-destructive" /> Ürün <span className="text-destructive">çekilemez</span> (bir atlama kuralına takıldı)</>}
          </div>
          {res.results && res.results.length > 0 ? (
            <ul className="space-y-1 text-sm">
              {res.results.map((r, i) => (
                <li key={i} className="flex items-center justify-between">
                  <span>{r.name} <span className="text-muted-foreground">({r.actionType})</span></span>
                  {r.matched ? <Badge variant={r.actionType === "skip" ? "destructive" : "success"}>Uydu</Badge> : <Badge variant="secondary">Uymadı</Badge>}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">Aktif kural yok.</p>}
        </div>
      ))}
    </div>
  );
}
