"use client";
import React from "react";
import { toast } from "sonner";
import { Plus, Trash2, Loader2, Truck, Calculator, Pencil, Zap } from "lucide-react";
import type { ShippingCarrierRow, ShippingEstimate, ShippingExtraKind } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Modal } from "@/components/ui/Modal";
import { SHIPPING_PROVIDERS, providerMeta } from "@/lib/shipping-carriers/registry";
import { getCarriers, saveCarrier, removeCarrier, estimateForDesi, getCarrierIntegration, saveCarrierIntegrationAction } from "./actions";
import { presetTrackingTemplate } from "@/lib/shipping-carriers/presets";

const SENDER_FIELDS: { key: string; label: string }[] = [
  { key: "name", label: "Gönderici Adı" }, { key: "phone", label: "Telefon" },
  { key: "address", label: "Adres" }, { key: "city", label: "İl" }, { key: "district", label: "İlçe" },
];
const sel = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";

type Tier = { minDesi: string; maxDesi: string; price: string };
type Extra = { label: string; amount: string; kind: ShippingExtraKind };
type Draft = { id: string | null; name: string; active: boolean; vat: string; trackingUrl: string; tiers: Tier[]; extras: Extra[] };

const toDraft = (c: ShippingCarrierRow): Draft => ({
  id: c.id, name: c.name, active: c.active, vat: String(c.vatRate ?? 0), trackingUrl: c.trackingUrlTemplate ?? "",
  tiers: c.tiers.length ? c.tiers.map((t) => ({ minDesi: String(t.minDesi), maxDesi: String(t.maxDesi), price: String(t.price) })) : [{ minDesi: "0", maxDesi: "", price: "" }],
  extras: c.extras.map((e) => ({ label: e.label, amount: String(e.amount), kind: e.kind })),
});
const blank = (): Draft => ({ id: null, name: "", active: true, vat: "20", trackingUrl: "", tiers: [{ minDesi: "0", maxDesi: "", price: "" }], extras: [] });
const n = (v: string) => parseFloat(v) || 0;
const fmt = (x: number) => x.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function ShippingManager({ initial }: { initial: ShippingCarrierRow[] }) {
  const [carriers, setCarriers] = React.useState<ShippingCarrierRow[]>(initial);
  const [edit, setEdit] = React.useState<Draft | null>(null);
  const [integ, setInteg] = React.useState<{ id: string; name: string } | null>(null);
  const [testDesi, setTestDesi] = React.useState("");
  const [estimates, setEstimates] = React.useState<ShippingEstimate[] | null>(null);

  const refresh = async () => setCarriers(await getCarriers());
  const runTest = async () => { setEstimates(await estimateForDesi(n(testDesi))); };

  return (
    <div className="space-y-5">
      {/* Desi test aracı */}
      <div className="flex flex-wrap items-end gap-2 rounded-xl border bg-muted/20 p-4">
        <div className="space-y-1"><Label className="flex items-center gap-1.5"><Calculator className="size-4" /> Desi ile tahmini ücret</Label>
          <Input type="number" step="0.01" value={testDesi} onChange={(e) => setTestDesi(e.target.value)} placeholder="ör. 3.5" className="w-32" /></div>
        <Button variant="outline" onClick={runTest} disabled={!testDesi}>Hesapla</Button>
        {estimates && (
          <div className="flex flex-wrap gap-2">
            {estimates.length === 0 ? <span className="self-center text-sm text-muted-foreground">Uygun tarife yok.</span>
              : estimates.map((e) => (
                <span key={e.carrierId} className="rounded-lg border bg-background px-2.5 py-1 text-sm"><strong>{e.name}</strong>: {fmt(e.total)} ₺ <span className="text-xs text-muted-foreground">KDV dahil ({fmt(e.base)}{e.extras > 0 ? ` + ${fmt(e.extras)} ekstra` : ""}{e.vat > 0 ? ` + ${fmt(e.vat)} KDV` : ""})</span></span>
              ))}
          </div>
        )}
      </div>

      <div className="flex justify-end"><Button size="sm" onClick={() => setEdit(blank())}><Plus className="size-4" /> Kargo Firması Ekle</Button></div>

      {carriers.length === 0 ? (
        <p className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">Henüz kargo firması yok. &quot;Kargo Firması Ekle&quot; ile başlayın.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr><th className="px-3 py-2 font-medium">Firma</th><th className="px-3 py-2 font-medium">Durum</th><th className="px-3 py-2 font-medium">Desi Aralıkları</th><th className="px-3 py-2 font-medium">Ekstra</th><th className="px-3 py-2 text-right font-medium">İşlem</th></tr>
            </thead>
            <tbody className="divide-y">
              {carriers.map((c) => {
                const prices = c.tiers.map((t) => t.price);
                const extraTot = c.extras.reduce((s, e) => s + e.amount, 0);
                return (
                  <tr key={c.id} className="cursor-pointer hover:bg-muted/20" onClick={() => setEdit(toDraft(c))}>
                    <td className="px-3 py-2 font-medium"><Truck className="mr-1.5 inline size-4 text-primary" />{c.name}</td>
                    <td className="px-3 py-2">{c.active ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge>}</td>
                    <td className="px-3 py-2 text-muted-foreground">{c.tiers.length} aralık{prices.length > 0 && ` · ${fmt(Math.min(...prices))}–${fmt(Math.max(...prices))} ₺`}</td>
                    <td className="px-3 py-2 text-muted-foreground">{c.extras.length ? `${c.extras.length} kalem · ${fmt(extraTot)} ₺` : "—"}</td>
                    <td className="px-3 py-2 text-right">
                      <Button size="sm" variant="ghost" title="Kargo entegrasyonu" onClick={(e) => { e.stopPropagation(); setInteg({ id: c.id, name: c.name }); }}><Zap className="size-4 text-amber-500" /></Button>
                      <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setEdit(toDraft(c)); }}><Pencil className="size-4" /></Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={edit !== null} onClose={() => setEdit(null)} title={edit?.id ? "Kargo Firması Düzenle" : "Kargo Firması Ekle"} className="max-w-2xl">
        {edit && <CarrierForm draft={edit} onDone={() => { setEdit(null); refresh(); }} onCancel={() => setEdit(null)} />}
      </Modal>

      <Modal open={integ !== null} onClose={() => setInteg(null)} title={`Kargo Entegrasyonu — ${integ?.name ?? ""}`} className="max-w-xl">
        {integ && <IntegrationForm carrierId={integ.id} onDone={() => setInteg(null)} onCancel={() => setInteg(null)} />}
      </Modal>
    </div>
  );
}

function IntegrationForm({ carrierId, onDone, onCancel }: { carrierId: string; onDone: () => void; onCancel: () => void }) {
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [providerType, setProviderType] = React.useState("manual");
  const [creds, setCreds] = React.useState<Record<string, string>>({});
  const [filled, setFilled] = React.useState<string[]>([]);
  const [sender, setSender] = React.useState<Record<string, string>>({});
  const [testMode, setTestMode] = React.useState(true);
  const [enabled, setEnabled] = React.useState(false);

  React.useEffect(() => {
    getCarrierIntegration(carrierId).then((c) => {
      if (c) { setProviderType(c.providerType); setSender(c.senderInfo ?? {}); setTestMode(c.testMode); setEnabled(c.shippingEnabled); setFilled(c.filledCredKeys); }
      setLoading(false);
    });
  }, [carrierId]);

  const meta = providerMeta(providerType);
  const save = async () => {
    setSaving(true);
    const r = await saveCarrierIntegrationAction(carrierId, { providerType, credentials: creds, senderInfo: sender, testMode, shippingEnabled: enabled });
    setSaving(false);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success("Entegrasyon kaydedildi"); onDone();
  };
  if (loading) return <div className="flex justify-center py-8"><Loader2 className="size-5 animate-spin" /></div>;

  return (
    <div className="space-y-4">
      <div className="space-y-1"><Label>Sağlayıcı</Label>
        <select className={sel} value={providerType} onChange={(e) => { setProviderType(e.target.value); setCreds({}); }}>
          {SHIPPING_PROVIDERS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
        </select>
        {meta && <p className="text-xs text-muted-foreground">{meta.description}</p>}
      </div>

      {meta && meta.credFields.length > 0 && (
        <div className="space-y-2 rounded-lg border p-3">
          <div className="text-xs font-medium text-muted-foreground">Kimlik Bilgileri (şifreli saklanır)</div>
          {meta.credFields.map((f) => (
            <div key={f.key} className="space-y-1"><Label className="text-xs">{f.label}{filled.includes(f.key) && <span className="ml-1 text-emerald-600">• dolu</span>}</Label>
              <Input type={f.secret ? "password" : "text"} value={creds[f.key] ?? ""} onChange={(e) => setCreds((c) => ({ ...c, [f.key]: e.target.value }))} placeholder={filled.includes(f.key) ? "•••• değiştirmek için yaz" : ""} />
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2 rounded-lg border p-3">
        <div className="text-xs font-medium text-muted-foreground">Gönderici Bilgisi (etiket için)</div>
        <div className="grid grid-cols-2 gap-2">
          {SENDER_FIELDS.map((f) => (
            <div key={f.key} className="space-y-1"><Label className="text-xs">{f.label}</Label>
              <Input value={sender[f.key] ?? ""} onChange={(e) => setSender((s) => ({ ...s, [f.key]: e.target.value }))} className="h-8" />
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-4">
        <label className="flex items-center gap-2 text-sm"><Switch checked={testMode} onCheckedChange={setTestMode} /> Test modu</label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={enabled} onCheckedChange={setEnabled} /> Sevkiyatta kullanılabilir</label>
      </div>

      <div className="flex justify-end gap-2 border-t pt-3">
        <Button variant="outline" onClick={onCancel}>İptal</Button>
        <Button onClick={save} disabled={saving}>{saving ? "Kaydediliyor…" : "Kaydet"}</Button>
      </div>
    </div>
  );
}

function CarrierForm({ draft, onDone, onCancel }: { draft: Draft; onDone: () => void; onCancel: () => void }) {
  const [d, setD] = React.useState<Draft>(draft);
  const [saving, setSaving] = React.useState(false);
  const upd = (patch: Partial<Draft>) => setD((s) => ({ ...s, ...patch }));

  const save = async () => {
    if (!d.name.trim()) { toast.error("Firma adı gerekli."); return; }
    setSaving(true);
    const r = await saveCarrier(d.id, {
      name: d.name.trim(), active: d.active, vatRate: n(d.vat), trackingUrlTemplate: d.trackingUrl.trim(),
      tiers: d.tiers.filter((t) => t.maxDesi !== "" || t.price !== "").map((t) => ({ minDesi: n(t.minDesi), maxDesi: n(t.maxDesi), price: n(t.price) })),
      extras: d.extras.filter((e) => e.label.trim()).map((e) => ({ label: e.label.trim(), amount: n(e.amount), kind: e.kind })),
    });
    setSaving(false);
    if (r.ok) { toast.success("Kaydedildi"); onDone(); } else toast.error(r.error ?? "Kaydedilemedi");
  };
  const del = async () => {
    if (!d.id) { onCancel(); return; }
    const r = await removeCarrier(d.id);
    if (r.ok) { toast.success("Silindi"); onDone(); } else toast.error("Silinemedi");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1"><Label className="text-xs text-muted-foreground">Firma Adı</Label>
          <Input value={d.name} onChange={(e) => upd({ name: e.target.value })}
            onBlur={(e) => { if (!d.trackingUrl.trim()) { const t = presetTrackingTemplate(e.target.value); if (t) upd({ trackingUrl: t }); } }}
            placeholder="Kargo firması adı" className="max-w-xs" autoFocus /></div>
        <div className="space-y-1"><Label className="text-xs text-muted-foreground">KDV Oranı (%)</Label>
          <Input type="number" step="0.01" value={d.vat} onChange={(e) => upd({ vat: e.target.value })} placeholder="ör. 20" className="w-28" /></div>
        <label className="flex h-9 items-center gap-2 text-sm"><Switch checked={d.active} onCheckedChange={(v) => upd({ active: v })} /> Aktif</label>
      </div>
      <div className="space-y-1">
        <Label className="text-xs text-muted-foreground">Takip URL Şablonu <span className="font-normal">(opsiyonel — bilinen firmalarda otomatik dolar)</span></Label>
        <Input value={d.trackingUrl} onChange={(e) => upd({ trackingUrl: e.target.value })} placeholder="https://kargotakip.araskargo.com.tr/mainpage.aspx?code={tracking}" className="max-w-xl font-mono text-xs" />
        <p className="text-xs text-muted-foreground"><code>{"{tracking}"}</code> yerine takip numarası yazılır. Firma adı bilinen bir TR kargosuysa şablon otomatik gelir (gerekirse düzenleyin). Kargolayınca müşterinin sipariş detayında tıklanabilir takip bağlantısı olur.</p>
      </div>
      <p className="-mt-1 text-xs text-muted-foreground">Tarife ve ekstra tutarları <strong>KDV hariç</strong> girilir; KDV oranı hesapta üzerine eklenir.</p>

      <div>
        <p className="mb-1.5 text-xs font-medium text-muted-foreground">Desi Aralıkları (min ≤ desi ≤ max → tutar)</p>
        <div className="space-y-1.5">
          {d.tiers.map((t, ti) => (
            <div key={ti} className="flex items-center gap-2">
              <Input type="number" step="0.01" value={t.minDesi} onChange={(e) => upd({ tiers: d.tiers.map((x, j) => (j === ti ? { ...x, minDesi: e.target.value } : x)) })} placeholder="min" className="h-8 w-24" />
              <span className="text-xs text-muted-foreground">–</span>
              <Input type="number" step="0.01" value={t.maxDesi} onChange={(e) => upd({ tiers: d.tiers.map((x, j) => (j === ti ? { ...x, maxDesi: e.target.value } : x)) })} placeholder="max" className="h-8 w-24" />
              <span className="text-xs text-muted-foreground">desi →</span>
              <Input type="number" step="0.01" value={t.price} onChange={(e) => upd({ tiers: d.tiers.map((x, j) => (j === ti ? { ...x, price: e.target.value } : x)) })} placeholder="₺" className="h-8 w-28" />
              <Button size="sm" variant="ghost" className="size-8 p-0" onClick={() => upd({ tiers: d.tiers.filter((_, j) => j !== ti) })}><Trash2 className="size-3.5" /></Button>
            </div>
          ))}
        </div>
        <Button size="sm" variant="outline" className="mt-1.5" onClick={() => upd({ tiers: [...d.tiers, { minDesi: "", maxDesi: "", price: "" }] })}><Plus className="size-3.5" /> Aralık Ekle</Button>
      </div>

      <div>
        <p className="mb-1.5 text-xs font-medium text-muted-foreground">Ekstra Ücretler (opsiyonel)</p>
        <div className="space-y-1.5">
          {d.extras.map((e, ei) => (
            <div key={ei} className="flex items-center gap-2">
              <Input value={e.label} onChange={(ev) => upd({ extras: d.extras.map((x, j) => (j === ei ? { ...x, label: ev.target.value } : x)) })} placeholder="ör. Yakıt bedeli" className="h-8 max-w-xs" />
              <select value={e.kind} onChange={(ev) => upd({ extras: d.extras.map((x, j) => (j === ei ? { ...x, kind: ev.target.value as ShippingExtraKind } : x)) })}
                className="h-8 rounded-md border border-input bg-transparent px-2 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none">
                <option value="fixed">Sabit ₺</option>
                <option value="percent">Yüzde %</option>
              </select>
              <Input type="number" step="0.01" value={e.amount} onChange={(ev) => upd({ extras: d.extras.map((x, j) => (j === ei ? { ...x, amount: ev.target.value } : x)) })} placeholder={e.kind === "percent" ? "%" : "₺"} className="h-8 w-24" />
              <Button size="sm" variant="ghost" className="size-8 p-0" onClick={() => upd({ extras: d.extras.filter((_, j) => j !== ei) })}><Trash2 className="size-3.5" /></Button>
            </div>
          ))}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">Yüzde ekstra, uygun desi tarifesinin (KDV hariç) üzerinden hesaplanır.</p>
        <Button size="sm" variant="outline" className="mt-1.5" onClick={() => upd({ extras: [...d.extras, { label: "", amount: "", kind: "fixed" }] })}><Plus className="size-3.5" /> Ekstra Ekle</Button>
      </div>

      <div className="flex items-center justify-between border-t pt-3">
        {d.id ? <Button variant="ghost" size="sm" onClick={del} className="text-destructive"><Trash2 className="size-4" /> Sil</Button> : <span />}
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={onCancel}>Vazgeç</Button>
          <Button size="sm" onClick={save} disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button>
        </div>
      </div>
    </div>
  );
}
