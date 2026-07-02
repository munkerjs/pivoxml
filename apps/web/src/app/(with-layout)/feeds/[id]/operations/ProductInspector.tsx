"use client";
import React, { useMemo, useState } from "react";
import { Search, Loader2, Copy, Check, CheckCircle2, XCircle } from "lucide-react";
import type { DiagnoseOutcome, RuleTraceEntry } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { computeMscPricing, fmtTRY, type MarginType } from "@/lib/msc/pricing";
import { inspectProduct, type InspectResult } from "./actions";

const sel = "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm outline-none focus-visible:ring-1 focus-visible:ring-ring";

const OUTCOME: Record<DiagnoseOutcome, { label: string; ok: boolean; hint: string }> = {
  ready: { label: "Havuza girer", ok: true, hint: "Tüm adımları geçti." },
  mapping_failed: { label: "Atlanır — eşleştirme", ok: false, hint: "Zorunlu bir alan boş kaldı." },
  skipped_rule: { label: "Atlanır — filtre kuralı", ok: false, hint: "Bir filtre kuralı ürünü atladı." },
  skipped_no_value: { label: "Atlanır — matchValue boş", ok: false, hint: "Eşleştirme değeri (matchValue) üretilemedi." },
};

export function ProductInspector({ feedId }: { feedId: string }) {
  const [mv, setMv] = useState("");
  const [loading, setLoading] = useState(false);
  const [res, setRes] = useState<InspectResult | null>(null);
  const [copied, setCopied] = useState(false);

  const run = async () => {
    if (!mv.trim()) return;
    setLoading(true); setRes(null);
    try {
      const r = await inspectProduct(feedId, mv);
      setRes(r);
      if (!r.ok) toast.error(r.error ?? "Bulunamadı");
    } catch (e) { toast.error((e as Error).message); }
    finally { setLoading(false); }
  };

  const copyXml = async () => {
    if (!res?.xml) return;
    await navigator.clipboard.writeText(res.xml);
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex-1 space-y-1.5">
          <label className="text-sm font-medium">matchValue</label>
          <Input value={mv} onChange={(e) => setMv(e.target.value)} onKeyDown={(e) => e.key === "Enter" && run()} placeholder="Ör. ürün SKU / eşleştirme değeri" />
        </div>
        <Button onClick={run} disabled={loading || !mv.trim()}>
          {loading ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
          {loading ? "Aranıyor…" : "İncele"}
        </Button>
      </div>

      {res?.ok && (
        <div className="space-y-6">
          <OutcomeBanner outcome={res.diagnose.outcome} matchValue={res.matchValue} missingField={res.diagnose.missingField} fieldLabels={res.fieldLabels} />

          {/* 1) XML Bloğu */}
          <Section title="XML Bloğu" action={
            <Button variant="outline" size="sm" onClick={copyXml}>{copied ? <Check className="size-4" /> : <Copy className="size-4" />}{copied ? "Kopyalandı" : "Kopyala"}</Button>
          }>
            <pre className="max-h-96 overflow-auto rounded-md border bg-muted/40 p-3 text-xs leading-relaxed"><code>{res.xml}</code></pre>
          </Section>

          {/* 2) Değerlendirme */}
          <Section title="Değerlendirme">
            <div className="space-y-4">
              <div>
                <h4 className="mb-2 text-sm font-medium text-muted-foreground">Eşleştirilen Alanlar</h4>
                <div className="overflow-hidden rounded-md border">
                  <table className="w-full text-sm">
                    <tbody>
                      {res.diagnose.mapping.map((m) => (
                        <tr key={m.field} className="border-b last:border-0">
                          <td className="w-1/3 bg-muted/30 px-3 py-1.5 font-medium">{res.fieldLabels[m.field] ?? m.field}{m.required && <span className="ml-1 text-destructive">*</span>}</td>
                          <td className={`px-3 py-1.5 ${m.missing ? "font-medium text-destructive" : ""}`}>{m.missing ? "— (zorunlu, boş)" : (m.value === "" ? <span className="text-muted-foreground">boş</span> : <span className="break-all font-mono text-xs">{m.value}</span>)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h4 className="mb-2 text-sm font-medium text-muted-foreground">Filtre Kuralları {res.diagnose.rules.length === 0 && <span className="font-normal">— tanımlı kural yok</span>}</h4>
                {res.diagnose.rules.length > 0 && (
                  <ul className="space-y-1.5">
                    {res.diagnose.rules.map((r) => <RuleRow key={r.id} r={r} fieldLabels={res.fieldLabels} actionLabels={res.actionLabels} />)}
                  </ul>
                )}
              </div>
            </div>
          </Section>

          {/* 3) Fiyat & Kâr Özeti */}
          <Section title="Fiyat & Kâr Özeti">
            <PricingPanel res={res} />
          </Section>
        </div>
      )}
    </div>
  );
}

function OutcomeBanner({ outcome, matchValue, missingField, fieldLabels }: { outcome: DiagnoseOutcome; matchValue: string; missingField: string | null; fieldLabels: Record<string, string> }) {
  const o = OUTCOME[outcome];
  return (
    <div className={`flex items-start gap-3 rounded-md border p-3 ${o.ok ? "border-emerald-500/30 bg-emerald-500/10" : "border-amber-500/30 bg-amber-500/10"}`}>
      {o.ok ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" /> : <XCircle className="mt-0.5 size-5 shrink-0 text-amber-600" />}
      <div className="text-sm">
        <div className="font-semibold">{o.label}</div>
        <div className="text-muted-foreground">{o.hint}{missingField ? ` (${fieldLabels[missingField] ?? missingField})` : ""}</div>
        {matchValue && <div className="mt-0.5 text-xs text-muted-foreground">matchValue: <span className="font-mono">{matchValue}</span></div>}
      </div>
    </div>
  );
}

function RuleRow({ r, fieldLabels, actionLabels }: { r: RuleTraceEntry; fieldLabels: Record<string, string>; actionLabels: Record<string, string> }) {
  let badge: React.ReactNode;
  if (!r.active) badge = <Badge variant="secondary">Pasif</Badge>;
  else if (r.skipped) badge = <Badge variant="destructive">Ürünü atladı</Badge>;
  else if (r.matched) badge = <Badge variant="success">Eşleşti</Badge>;
  else badge = <Badge variant="outline">Eşleşmedi</Badge>;
  return (
    <li className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/20 px-3 py-1.5 text-sm">
      {badge}
      <span className="font-medium">{r.name}</span>
      <span className="text-muted-foreground">→ {actionLabels[r.actionType] ?? r.actionType}{r.actionField ? ` · ${fieldLabels[r.actionField] ?? r.actionField}` : ""}{r.actionValue ? ` = ${r.actionValue}` : ""}</span>
      {r.changed && <span className="ml-auto font-mono text-xs text-muted-foreground">{r.changed.from || "boş"} → <span className="text-foreground">{r.changed.to || "boş"}</span></span>}
    </li>
  );
}

function PricingPanel({ res }: { res: InspectResult }) {
  const p = res.pricing;
  const [marginValue, setMarginValue] = useState("");
  const [marginType, setMarginType] = useState<MarginType>("percent");
  const foreign = p.currency !== "TRY";

  const pricing = useMemo(() => computeMscPricing({
    listPrice: p.listPrice, fxRate: p.fxRate, discounts: p.discounts,
    supplierMargin: p.supplierMargin, marginValue: parseFloat(marginValue) || 0, marginType,
    vatRate: p.vatRate, extraShipping: p.extraShipping,
  }), [p, marginValue, marginType]);

  const anyDiscount = p.discounts.some((d) => d > 0);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 text-sm sm:grid-cols-3">
        <Info label="Liste Fiyatı" value={`${p.listPrice.toLocaleString("tr-TR")} ${p.currency}`} />
        <Info label="Döviz Kuru" value={foreign ? `1 ${p.currency} = ₺${p.fxRate.toLocaleString("tr-TR", { maximumFractionDigits: 4 })}` : "—"} />
        <Info label="KDV" value={`%${p.vatRate}`} />
        <Info label="İskontolar" value={anyDiscount ? p.discounts.filter((d) => d > 0).map((d) => `%${d}`).join(" + ") : "yok"} />
        <Info label="Tedarikçi Marjı" value={p.supplierMargin ? `%${p.supplierMargin}` : "tanımsız"} />
        <Info label="Ekstra Nakliye" value={p.extraShipping ? fmtTRY(p.extraShipping) : "—"} />
      </div>

      <div className="grid gap-3 rounded-md border bg-muted/20 p-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label className="text-sm font-medium">Ekstra Kâr (senaryo)</label>
          <Input type="number" step="0.01" value={marginValue} onChange={(e) => setMarginValue(e.target.value)} placeholder="0" />
        </div>
        <div className="space-y-1.5">
          <label className="text-sm font-medium">Kâr Tipi</label>
          <select className={sel} value={marginType} onChange={(e) => setMarginType(e.target.value as MarginType)}>
            <option value="percent">Yüzde Ekle (%)</option>
            <option value="fixed" disabled={foreign}>Sabit Tutar{foreign ? " (yalnız TRY)" : ""}</option>
            <option value="multiplier">Çarpan (×)</option>
          </select>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <Metric label="Net Maliyet (₺)" value={fmtTRY(pricing.netCostTRY)} />
        <Metric label="Satış (KDV hariç)" value={fmtTRY(pricing.saleExVatTRY)} />
        <Metric label="Satış (KDV dahil)" value={fmtTRY(pricing.saleIncVatTRY)} highlight />
        <Metric label="KDV Tutarı" value={fmtTRY(pricing.vatAmountTRY)} />
        <Metric label="Net Kâr (₺)" value={fmtTRY(pricing.netProfitTRY)} positive={pricing.netProfitTRY >= 0} />
        <Metric label="Net Kâr (%)" value={`%${pricing.netProfitPct.toLocaleString("tr-TR", { maximumFractionDigits: 1 })}`} positive={pricing.netProfitPct >= 0} />
      </div>
      <p className="text-xs text-muted-foreground">Değerler kural + finans sonrası üründen türetilir. Ekstra kârı değiştirdikçe anında yeniden hesaplanır. Tedarikçi marjı doluysa hesaba katılır.</p>
    </div>
  );
}

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold">{title}</h3>
        {action}
      </div>
      {children}
    </div>
  );
}

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="rounded-md border bg-muted/20 px-3 py-2"><div className="text-xs text-muted-foreground">{label}</div><div className="font-medium">{value}</div></div>;
}

function Metric({ label, value, highlight, positive }: { label: string; value: React.ReactNode; highlight?: boolean; positive?: boolean }) {
  const color = positive === undefined ? "" : positive ? "text-emerald-600" : "text-destructive";
  return (
    <div className={`rounded-md border px-3 py-2 ${highlight ? "border-primary/40 bg-primary/5" : "bg-muted/20"}`}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-lg font-bold tabular-nums ${color}`}>{value}</div>
    </div>
  );
}
