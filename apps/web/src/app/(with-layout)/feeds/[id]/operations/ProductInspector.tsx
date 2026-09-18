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
  invalid_vat: { label: "Fiyat güncellenmez — KDV oranı geçersiz", ok: false, hint: "KDV dahil fiyatı ayrıştırmak için geçerli bir KDV oranı eşleyin. Mevcut ürün korunur, yeni ürün oluşturulmaz." },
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

          {res.diagnose.finalProduct.priceExVat != null && (
            <p className="rounded-md border p-3 text-sm">
              Gelen fiyat (KDV dahil): {res.diagnose.finalProduct.price || "—"} → KDV hariç: {res.diagnose.finalProduct.priceExVat || "—"} {res.diagnose.finalProduct.currency}
            </p>
          )}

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
                <h4 className="mb-2 text-sm font-medium text-muted-foreground">XML Kuralları {res.diagnose.rules.length === 0 && <span className="font-normal">— tanımlı kural yok</span>}</h4>
                {res.diagnose.rules.length > 0 && (
                  <ul className="space-y-1.5">
                    {res.diagnose.rules.map((r) => <RuleRow key={r.id} r={r} fieldLabels={res.fieldLabels} actionLabels={res.actionLabels} />)}
                  </ul>
                )}
              </div>
            </div>
          </Section>

          {/* 3) Fiyat & Kâr Özeti */}
          {res.diagnose.outcome === "ready" && <Section title="Fiyat & Kâr Özeti">
            <PricingPanel res={res} />
          </Section>}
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

const nf2 = (n: number) => (Number.isFinite(n) ? n : 0).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtCur = (n: number, cur: string) => (cur === "TRY" ? fmtTRY(n) : `${nf2(n)} ${cur}`);

function PricingPanel({ res }: { res: InspectResult }) {
  const p = res.pricing;
  const [marginValue, setMarginValue] = useState("");
  const [marginType, setMarginType] = useState<MarginType>("percent");
  const foreign = p.currency !== "TRY";

  const pr = useMemo(() => computeMscPricing({
    listPrice: p.listPrice, fxRate: p.fxRate, discounts: p.discounts,
    supplierMargin: p.supplierMargin, marginValue: parseFloat(marginValue) || 0, marginType,
    vatRate: p.vatRate, extraShipping: p.extraShipping,
  }), [p, marginValue, marginType]);

  const discPcts = p.discounts.filter((d) => d > 0);
  const supplierAddTRY = pr.afterSupplierTRY - pr.netCostTRY;      // tedarikçi kârı (TL)
  const myAddTRY = pr.saleExVatTRY - pr.afterSupplierTRY;          // senin kârın (TL)
  const profit = pr.netProfitTRY;
  const good = profit >= 0;

  const mv = parseFloat(marginValue) || 0;
  const myMarginNote = mv === 0 ? "kâr eklenmedi"
    : marginType === "percent" ? `%${nf2(mv)} eklendi`
    : marginType === "fixed" ? `${fmtTRY(mv)} eklendi`
    : `× ${nf2(mv)} uygulandı`;

  return (
    <div className="space-y-4">
      {/* Kullanıcının oynadığı tek alan: kâr */}
      <div className="rounded-lg border-2 border-primary/30 bg-primary/5 p-4">
        <label className="text-sm font-semibold">Bu ürüne ne kadar kâr koymak istiyorsun?</label>
        <p className="mb-3 text-xs text-muted-foreground">Aşağıdaki hesap sen yazdıkça anında değişir.</p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="flex-1">
            <Input type="number" step="0.01" value={marginValue} onChange={(e) => setMarginValue(e.target.value)} placeholder="Örn. 25" className="h-11 text-lg" />
          </div>
          <select className={`${sel} h-11 sm:w-56`} value={marginType} onChange={(e) => setMarginType(e.target.value as MarginType)}>
            <option value="percent">Yüzde kâr ekle (%)</option>
            <option value="fixed" disabled={foreign}>Sabit tutar ekle (₺){foreign ? " — yalnız TL" : ""}</option>
            <option value="multiplier">Katına çıkar (×)</option>
          </select>
        </div>
      </div>

      {/* Adım adım hesap — fiş gibi */}
      <div className="rounded-lg border bg-card p-4">
        <h4 className="mb-2 text-sm font-semibold text-muted-foreground">Adım adım hesap</h4>
        <Line label="Ürünün liste fiyatı" value={fmtCur(p.listPrice, p.currency)} />
        {discPcts.length > 0 && (
          <Line label={`İskonto düşülür (${discPcts.map((d) => `%${nf2(d)}`).join(" + ")})`} sign="minus" tone="bad"
            value={fmtCur(p.listPrice - pr.discountedCostForeign, p.currency)} note="tedarikçi indirimi" />
        )}
        {discPcts.length > 0 && <Line label="İndirimli alış fiyatı" value={fmtCur(pr.discountedCostForeign, p.currency)} strong />}
        {foreign && (
          <Line label="Türk Lirası'na çevrilir" sign="times" value={`${nf2(p.fxRate)} kur`} note={`1 ${p.currency} = ${fmtTRY(p.fxRate)}`} />
        )}

        <Divider />
        <Line label="Ürünün sana maliyeti" value={fmtTRY(pr.netCostTRY)} strong tone="cost" />

        {p.supplierMargin > 0 && (
          <Line label={`Tedarikçi kâr payı (%${nf2(p.supplierMargin)})`} sign="plus" tone="good" value={fmtTRY(supplierAddTRY)} note="tedarikçi ayarından" />
        )}
        <Line label="Senin eklediğin kâr" sign="plus" tone="good" value={fmtTRY(myAddTRY)} note={myMarginNote} />

        <Divider />
        <Line label="Satış fiyatı (KDV hariç)" value={fmtTRY(pr.saleExVatTRY)} strong />
        <Line label={`Üstüne KDV eklenir (%${nf2(p.vatRate)})`} sign="plus" value={fmtTRY(pr.vatAmountTRY)} />

        <Divider />
        <Line label="MÜŞTERİ TOPLAM ÖDER" value={fmtTRY(pr.saleIncVatTRY)} big />

        {p.extraShipping > 0 && (
          <Line label="Ek nakliye ücreti" value={fmtTRY(p.extraShipping)} note="kâra dahil edilmez (bilgi)" />
        )}
      </div>

      {/* Sonuç: cebe kalan */}
      <div className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border-2 p-4 ${good ? "border-emerald-500/40 bg-emerald-500/10" : "border-destructive/40 bg-destructive/10"}`}>
        <div>
          <div className="text-sm font-semibold">{good ? "💰 Sana kalan kâr" : "⚠️ Zarar ediyorsun"}</div>
          <div className="text-xs text-muted-foreground">Maliyet ve giderler düşüldükten sonra elinde kalan.</div>
        </div>
        <div className="text-right">
          <div className={`text-2xl font-extrabold tabular-nums ${good ? "text-emerald-600" : "text-destructive"}`}>{fmtTRY(profit)}</div>
          <div className={`text-sm font-semibold ${good ? "text-emerald-600" : "text-destructive"}`}>maliyetin %{nf2(pr.netProfitPct)} kadarı</div>
        </div>
      </div>

      {mv === 0 && <p className="text-xs text-muted-foreground">Henüz kâr eklemedin — yukarıya bir rakam yaz, hesabın nasıl değiştiğini gör.</p>}
    </div>
  );
}

function Divider() { return <div className="my-1.5 border-t border-dashed" />; }

type Tone = "good" | "bad" | "cost";
function Line({ label, value, sign, note, strong, big, tone }: {
  label: string; value: React.ReactNode; sign?: "plus" | "minus" | "times"; note?: string; strong?: boolean; big?: boolean; tone?: Tone;
}) {
  const signCh = sign === "plus" ? "+" : sign === "minus" ? "−" : sign === "times" ? "×" : "";
  const toneColor = tone === "good" ? "text-emerald-600" : tone === "bad" ? "text-destructive" : tone === "cost" ? "text-foreground" : "";
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <div className="min-w-0">
        <span className={big ? "text-base font-bold" : strong ? "font-semibold" : ""}>{label}</span>
        {note && <span className="ml-2 text-xs text-muted-foreground">· {note}</span>}
      </div>
      <div className={`shrink-0 tabular-nums ${big ? "text-xl font-extrabold" : strong ? "font-bold" : ""} ${toneColor}`}>
        {signCh && <span className="mr-0.5">{signCh}</span>}{value}
      </div>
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
