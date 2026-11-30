"use client";
// Kart > Kişiselleştirme: müşterinin ürün sayfasında dolduracağı alanlar (isim, not, seçim, renk, hediye paketi,
// görsel/dosya yükleme). Kendi "Kaydet" düğmesi var; kartın <form>'u İÇİNDE → tüm düğmeler type="button", Enter formu göndermez.
// Siteye Woo meta `_vst_personalization` ile gider; sitede velocity-storefront eklentisi ≥0.77.0 gerekir.
import React from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2, Upload, Type, AlignLeft, List, Palette, CheckSquare, Image as ImageIcon, FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { PZ_TYPES, PZ_IMAGE_EXTS, PZ_UPLOAD_EXTS, PZ_MAX_FIELDS, PZ_MAX_MB, type PzField, type PzType, type MscPersonalization } from "@/lib/personalization/schema";
import { getPersonalizationAction, savePersonalizationAction } from "./personalizationActions";

const ICON: Record<PzType, React.ComponentType<{ className?: string }>> = { text: Type, textarea: AlignLeft, select: List, color: Palette, checkbox: CheckSquare, image: ImageIcon, file: FileUp };
type Draft = PzField & { key: string; optText?: string };
const newKey = () => Math.random().toString(36).slice(2, 10);

function blank(type: PzType): Draft {
  const base: Draft = { key: newKey(), id: "", type, label: "", required: false };
  if (type === "text") return { ...base, label: "İsim", required: true, placeholder: "Ör. Ayşe", maxLength: 20 };
  if (type === "textarea") return { ...base, label: "Notunuz", maxLength: 300 };
  if (type === "select") return { ...base, label: "Yazı tipi", required: true, options: [{ label: "Düz" }, { label: "El yazısı" }] };
  if (type === "color") return { ...base, label: "Renk", required: true, options: [{ label: "Siyah", hex: "#111111" }, { label: "Beyaz", hex: "#ffffff" }] };
  if (type === "checkbox") return { ...base, label: "Hediye paketi", price: 20 };
  if (type === "image") return { ...base, label: "Fotoğrafınız", required: true, accept: ["jpg", "jpeg", "png", "webp"], maxMb: 10 };
  return { ...base, label: "Dosyanız", accept: ["pdf", "jpg", "jpeg", "png"], maxMb: 10 };
}
const toDraft = (p: MscPersonalization | null): Draft[] => (p?.fields ?? []).map((f) => ({ ...f, key: newKey() }));
const numOrUndef = (s: string) => { const n = parseFloat(s.replace(",", ".")); return Number.isFinite(n) && n > 0 ? n : undefined; };
const sel = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";

export function PersonalizationTab({ mscId }: { mscId: string }) {
  const [loaded, setLoaded] = React.useState(false);
  const [enabled, setEnabled] = React.useState(true);
  const [fields, setFields] = React.useState<Draft[]>([]);
  const [saving, setSaving] = React.useState(false);
  const [dirty, setDirty] = React.useState(false);
  React.useEffect(() => {
    getPersonalizationAction(mscId).then((p) => { setEnabled(p ? p.enabled : true); setFields(toDraft(p)); setLoaded(true); }).catch(() => setLoaded(true));
  }, [mscId]);

  const patch = (key: string, p: Partial<Draft>) => { setDirty(true); setFields((l) => l.map((f) => (f.key === key ? { ...f, ...p } : f))); };
  const move = (i: number, d: number) => { setDirty(true); setFields((l) => { const n = [...l]; const j = i + d; if (j < 0 || j >= n.length) return l; [n[i], n[j]] = [n[j], n[i]]; return n; }); };
  const add = (t: PzType) => { if (fields.length >= PZ_MAX_FIELDS) return; setDirty(true); setFields((l) => [...l, blank(t)]); };
  const remove = (key: string) => { setDirty(true); setFields((l) => l.filter((f) => f.key !== key)); };

  const save = async () => {
    setSaving(true);
    try {
      const r = await savePersonalizationAction(mscId, { enabled, fields: fields.map(({ key: _k, optText: _o, ...f }) => f) });
      if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi."); return; }
      setFields(toDraft(r.config ?? null)); setDirty(false);
      toast.success(r.queued ? `Kaydedildi. ${r.queued} sitede güncelleme sıraya alındı (birkaç dakika içinde).` : "Kaydedildi.");
    } catch { toast.error("Kaydedilemedi; sayfayı yenileyip tekrar deneyin."); }
    finally { setSaving(false); }
  };

  if (!loaded) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</p>;
  return (
    <div className="space-y-4" onKeyDown={(e) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") e.preventDefault(); }}>
      <div className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground">
        Müşteri ürün sayfasında, <strong>Sepete Ekle</strong>&apos;nin üstünde bu alanları doldurur (ör. kalemliğe yazılacak isim, fotoğraf, renk).
        Girilenler sepette, siparişte ve buradaki sipariş detayında görünür. Ek ücret girerseniz sepette ürün fiyatına eklenir (sitenin para birimi, KDV dahil).
        Sitede <strong>Velocity eklentisi 0.77.0 veya üstü</strong> gerekir. Yalnız WooCommerce sitelerinde çalışır (pazaryerlerine gitmez).
      </div>

      <label className="flex items-center gap-2 text-sm font-medium">
        <Switch checked={enabled} onCheckedChange={(v) => { setEnabled(v); setDirty(true); }} /> Kişiselleştirme açık
      </label>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-3">
          {fields.length === 0 && <p className="text-sm text-muted-foreground">Henüz alan yok. Aşağıdan alan türü seçerek ekleyin.</p>}
          {fields.map((f, i) => {
            const Icon = ICON[f.type];
            const isText = f.type === "text" || f.type === "textarea";
            const isUpload = f.type === "image" || f.type === "file";
            const extList = f.type === "image" ? PZ_IMAGE_EXTS : PZ_UPLOAD_EXTS;
            return (
              <div key={f.key} className="space-y-2 rounded-lg border p-3">
                <div className="flex items-center gap-2">
                  <Icon className="size-4 text-muted-foreground" />
                  <span className="text-xs font-medium text-muted-foreground">{PZ_TYPES.find((t) => t.value === f.type)?.label}</span>
                  <div className="ml-auto flex gap-1">
                    <Button type="button" size="icon" variant="ghost" className="size-7" disabled={i === 0} onClick={() => move(i, -1)} title="Yukarı"><ArrowUp className="size-3.5" /></Button>
                    <Button type="button" size="icon" variant="ghost" className="size-7" disabled={i === fields.length - 1} onClick={() => move(i, 1)} title="Aşağı"><ArrowDown className="size-3.5" /></Button>
                    <Button type="button" size="icon" variant="ghost" className="size-7 text-destructive" onClick={() => remove(f.key)} title="Sil"><Trash2 className="size-3.5" /></Button>
                  </div>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div><p className="mb-1 text-xs text-muted-foreground">Başlık (müşteri görür) *</p><Input value={f.label} maxLength={80} onChange={(e) => patch(f.key, { label: e.target.value })} /></div>
                  <div><p className="mb-1 text-xs text-muted-foreground">Açıklama (isteğe bağlı)</p><Input value={f.help ?? ""} maxLength={200} onChange={(e) => patch(f.key, { help: e.target.value })} placeholder="Ör. En fazla 12 harf, Türkçe karakter olur" /></div>
                  {isText && <div><p className="mb-1 text-xs text-muted-foreground">Örnek metin (kutuda soluk görünür)</p><Input value={f.placeholder ?? ""} maxLength={80} onChange={(e) => patch(f.key, { placeholder: e.target.value })} /></div>}
                  {isText && <div><p className="mb-1 text-xs text-muted-foreground">En çok karakter</p><Input type="number" min={1} max={f.type === "text" ? 200 : 2000} value={f.maxLength ?? ""} onChange={(e) => patch(f.key, { maxLength: parseInt(e.target.value) || undefined })} /></div>}
                  <div><p className="mb-1 text-xs text-muted-foreground">{f.type === "checkbox" ? "İşaretlenince ek ücret" : f.type === "select" || f.type === "color" ? "Alan ek ücreti (seçenek ücretine ek)" : "Doldurulunca ek ücret"}</p>
                    <Input inputMode="decimal" value={f.price ?? ""} placeholder="0" onChange={(e) => patch(f.key, { price: numOrUndef(e.target.value) })} /></div>
                  {isUpload && <div><p className="mb-1 text-xs text-muted-foreground">En büyük dosya (MB, ≤{PZ_MAX_MB})</p><Input type="number" min={1} max={PZ_MAX_MB} value={f.maxMb ?? ""} onChange={(e) => patch(f.key, { maxMb: parseInt(e.target.value) || undefined })} /></div>}
                </div>
                {isUpload && (
                  <div className="flex flex-wrap gap-1.5">
                    <span className="text-xs text-muted-foreground">İzinli türler:</span>
                    {extList.map((x) => {
                      const on = (f.accept ?? []).includes(x);
                      return <button type="button" key={x} onClick={() => patch(f.key, { accept: on ? (f.accept ?? []).filter((y) => y !== x) : [...(f.accept ?? []), x] })}
                        className={`rounded border px-1.5 py-0.5 text-[11px] uppercase ${on ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground"}`}>{x}</button>;
                    })}
                  </div>
                )}
                {(f.type === "select" || f.type === "color") && (
                  <div className="space-y-1.5">
                    <p className="text-xs text-muted-foreground">Seçenekler</p>
                    {(f.options ?? []).map((o, oi) => (
                      <div key={oi} className="flex items-center gap-2">
                        {f.type === "color" && <input type="color" value={o.hex ?? "#cccccc"} onChange={(e) => patch(f.key, { options: (f.options ?? []).map((x, k) => (k === oi ? { ...x, hex: e.target.value } : x)) })} className="h-9 w-10 cursor-pointer rounded border" />}
                        <Input value={o.label} maxLength={60} placeholder="Seçenek adı" onChange={(e) => patch(f.key, { options: (f.options ?? []).map((x, k) => (k === oi ? { ...x, label: e.target.value } : x)) })} />
                        <Input className="w-28" inputMode="decimal" placeholder="+ ücret" value={o.price ?? ""} onChange={(e) => patch(f.key, { options: (f.options ?? []).map((x, k) => (k === oi ? { ...x, price: numOrUndef(e.target.value) } : x)) })} />
                        <Button type="button" size="icon" variant="ghost" className="size-8" onClick={() => patch(f.key, { options: (f.options ?? []).filter((_, k) => k !== oi) })}><Trash2 className="size-3.5" /></Button>
                      </div>
                    ))}
                    <Button type="button" size="sm" variant="outline" onClick={() => patch(f.key, { options: [...(f.options ?? []), f.type === "color" ? { label: "", hex: "#cccccc" } : { label: "" }] })}><Plus className="size-3.5" /> Seçenek ekle</Button>
                  </div>
                )}
                {f.type !== "checkbox" && (
                  <label className="flex items-center gap-2 text-xs"><Switch checked={f.required} onCheckedChange={(v) => patch(f.key, { required: v })} /> Zorunlu (boş bırakılırsa sepete eklenmez)</label>
                )}
              </div>
            );
          })}

          {fields.length < PZ_MAX_FIELDS && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">Alan ekle</p>
              <div className="flex flex-wrap gap-2">
                {PZ_TYPES.map((t) => { const Icon = ICON[t.value]; return (
                  <Button key={t.value} type="button" size="sm" variant="outline" onClick={() => add(t.value)} title={t.hint}><Icon className="size-3.5" /> {t.label}</Button>
                ); })}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Ürün sayfasında görünüm (örnek)</p>
          <div className={`space-y-3 rounded-lg border bg-background p-3 ${enabled ? "" : "opacity-50"}`}>
            {fields.filter((f) => f.label.trim()).map((f) => (
              <div key={f.key} className="space-y-1">
                {f.type !== "checkbox" && <p className="text-sm font-medium">{f.label}{f.required && <span className="text-destructive"> *</span>}{f.price ? <span className="font-normal text-muted-foreground"> (+{f.price})</span> : null}</p>}
                {f.type === "text" && <div className="h-9 rounded-md border px-2 text-sm leading-9 text-muted-foreground">{f.placeholder}</div>}
                {f.type === "textarea" && <div className="h-16 rounded-md border px-2 py-1 text-sm text-muted-foreground">{f.placeholder}</div>}
                {f.type === "select" && <select className={sel} disabled><option>{f.options?.[0]?.label ?? "Seçiniz"}</option></select>}
                {f.type === "color" && <div className="flex flex-wrap gap-1.5">{(f.options ?? []).map((o, k) => <span key={k} title={o.label} className="size-7 rounded-full border" style={{ background: o.hex }} />)}</div>}
                {f.type === "checkbox" && <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled /> {f.label}{f.price ? ` (+${f.price})` : ""}</label>}
                {(f.type === "image" || f.type === "file") && <div className="flex items-center gap-2 rounded-md border border-dashed px-2 py-2 text-xs text-muted-foreground"><Upload className="size-3.5" /> Dosya seç ({(f.accept ?? []).join(", ")}, ≤{f.maxMb ?? 10} MB)</div>}
                {f.help && <p className="text-[11px] text-muted-foreground">{f.help}</p>}
              </div>
            ))}
            <div className="h-9 rounded-md bg-primary/80 text-center text-sm leading-9 text-primary-foreground">Sepete Ekle</div>
          </div>
        </div>
      </div>

      <div className="sticky bottom-0 flex justify-end gap-2 border-t bg-background/80 py-3 backdrop-blur">
        <Button type="button" onClick={save} disabled={saving || !dirty}>{saving ? <Loader2 className="size-4 animate-spin" /> : null} Kişiselleştirmeyi Kaydet</Button>
      </div>
    </div>
  );
}
