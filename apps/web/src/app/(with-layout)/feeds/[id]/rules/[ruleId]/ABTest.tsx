"use client";
import React, { useEffect, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { abTestRules, listRuleTestSamples, type RuleTestSamples, type AbResult } from "../actions";

export function ABTest({ feedId }: { feedId: string }) {
  const [value, setValue] = useState("");
  const [loading, setLoading] = useState(false);
  const [res, setRes] = useState<AbResult | null>(null);

  const [samples, setSamples] = useState<RuleTestSamples | null>(null);
  const [sampleIndex, setSampleIndex] = useState("");
  useEffect(() => {
    let active = true;
    listRuleTestSamples(feedId).then((result) => {
      if (active) setSamples(result);
    }).catch(() => {
      if (active) setSamples({ samples: [], cachedAt: null, stale: true, error: "Önbellek okunamadı." });
    });
    return () => { active = false; };
  }, [feedId]);

  const run = async () => {
    setLoading(true);
    try {
      setRes(await abTestRules(feedId, value, sampleIndex === "" ? undefined : Number(sampleIndex)));
    } catch {
      setRes({ found: false, error: "Test tamamlanamadı. Tekrar deneyin." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Yalnız kayıtlı örnekler kullanılır. Tedarikçi XML’ine istek gönderilmez. Sonuç, mevcut aktif kuralların önbellekteki ürüne uygulanmasını gösterir.</p>
      {samples && <div className="space-y-2">
        <p className="text-sm text-muted-foreground">Önbellek tarihi: {samples.cachedAt ? new Date(samples.cachedAt).toLocaleString("tr-TR") : "Bilinmiyor"}{samples.stale ? " — Eski örnek; güncel stokları yansıtmayabilir." : ""}</p>
        {samples.error ? <p className="text-sm text-destructive">{samples.error}</p> : <div className="space-y-1.5">
          <Label htmlFor="rule-test-sample">Kayıtlı örneklerden seç ({samples.samples.length})</Label>
          <select id="rule-test-sample" className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={sampleIndex} onChange={(e) => { setSampleIndex(e.target.value); setValue(""); setRes(null); }}>
            <option value="">Ürün seçin veya aşağıya barkod/SKU yazın</option>
            {samples.samples.map((sample) => <option key={sample.index} value={sample.index}>{sample.label}</option>)}
          </select>
        </div>}
      </div>}
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[220px] flex-1 space-y-1.5">
          <Label htmlFor="rule-test-sku">Eşleştirme Değeri (barkod/SKU)</Label>
          <Input id="rule-test-sku" value={value} onChange={(e) => { setValue(e.target.value); setSampleIndex(""); setRes(null); }} placeholder="ör. 8690000000000" />
        </div>
        <Button type="button" onClick={run} disabled={loading || !samples?.samples.length || (sampleIndex === "" && !value.trim())}>{loading ? "Test ediliyor…" : "Test Et"}</Button>
      </div>

      {res && (res.error ? (
        <p className="text-sm text-destructive">{res.error}</p>
      ) : (
        <div className="space-y-2 rounded-md border p-3">
          <div className="flex items-center gap-2 font-medium">
            {res.included ? <><CheckCircle2 className="size-5 text-emerald-600" /> Ürün <span className="text-emerald-600">içe alınır</span> <span className="text-sm font-normal text-muted-foreground">(atlanmaz; eşleşen kurallar aşağıdaki gibi uygulanır)</span></> : <><XCircle className="size-5 text-destructive" /> Ürün <span className="text-destructive">atlanır</span> (bir atlama kuralına takıldı)</>}
          </div>
          {res.results && res.results.length > 0 ? (
            <ul className="space-y-1 text-sm">
              {res.results.map((r, i) => (
                <li key={i} className="space-y-2 border-t py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span>{r.name} <span className="text-muted-foreground">({r.actionType})</span></span>
                    {r.matched ? <Badge variant={r.actionType === "skip" ? "destructive" : "success"}>Uydu</Badge> : <Badge variant="secondary">Uymadı</Badge>}
                  </div>
                  {r.effect && <p className="rounded bg-emerald-500/10 px-2 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">Sonuç: {r.effect.label}: {r.effect.from || "(boş)"} → {r.effect.to}</p>}
                  {r.matched && r.actionType !== "skip" && !r.effect && <p className="text-xs text-muted-foreground">Kural uydu ama hedef alanda değişiklik olmadı (aksiyon değeri/hedef alanı kontrol edin).</p>}
                  {r.conditions.map((condition, index) => <div key={index} className="rounded bg-muted/40 p-2 text-xs">
                    <p className="break-all">{condition.sourcePath} {condition.operator} {condition.compareValue} — {condition.matched ? "Uydu" : "Uymadı"}</p>
                    <p className="break-all text-muted-foreground">{condition.components.map((component) => `${component.path}: ${component.value || "(boş / eksik)"}`).join(" + ")} → Değer / toplam: {condition.error ? "hesaplanamadı" : condition.value || "(boş)"}</p>
                    {condition.error && <p className="text-destructive">{condition.error}</p>}
                  </div>)}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">Aktif kural yok.</p>}
        </div>
      ))}
    </div>
  );
}
