"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Plus, Play, Trash2, Pencil, ScrollText } from "lucide-react";
import type { ScrapeTargetRow, ScrapeEventRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/Modal";
import { getTargets, saveTarget, removeTarget, runTargetNow, getTargetEvents } from "./actions";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm";
// Cron çekim sıklığı ön ayarları (manuel en altta, yeni hedeflerde varsayılan).
const CRON_PRESETS: { v: string; label: string }[] = [
  { v: "0 * * * *", label: "Saatte bir" },
  { v: "0 */2 * * *", label: "2 saatte bir" },
  { v: "0 */6 * * *", label: "6 saatte bir" },
  { v: "0 */12 * * *", label: "12 saatte bir" },
  { v: "0 3 * * *", label: "Her gün (03:00)" },
  { v: "0 3 * * 1", label: "Her hafta (Pzt 03:00)" },
  { v: "manual", label: "Manuel (otomatik çekme yok)" },
];
const FIELDS: { key: string; label: string; vat?: boolean }[] = [
  { key: "name", label: "Ürün Adı" }, { key: "brand", label: "Marka" }, { key: "breadcrumb", label: "Kategori" },
  { key: "price", label: "Fiyat", vat: true }, { key: "salePrice", label: "İndirimli Fiyat", vat: true },
  { key: "sku", label: "SKU" }, { key: "stock", label: "Stok Durumu" },
];

export function Targets() {
  const [rows, setRows] = React.useState<ScrapeTargetRow[] | null>(null);
  const [edit, setEdit] = React.useState<ScrapeTargetRow | null | "new">(null);
  const [logFor, setLogFor] = React.useState<ScrapeTargetRow | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const load = React.useCallback(async () => setRows(await getTargets()), []);
  React.useEffect(() => { load(); }, [load]);

  const act = async (k: string, fn: () => Promise<{ ok: boolean }>, ok: string) => {
    setBusy(k); const r = await fn(); setBusy(null);
    if (r.ok) { toast.success(ok); load(); } else toast.error("İşlem başarısız");
  };

  if (rows === null) return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-3">
      <div className="flex justify-end"><Button size="sm" onClick={() => setEdit("new")}><Plus className="size-4" /> Rakip Site Ekle</Button></div>
      {rows.length === 0 ? <p className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">Henüz rakip site yok.</p> : (
        <div className="divide-y rounded-lg border">
          {rows.map((t) => (
            <div key={t.id} className="flex items-center justify-between gap-3 p-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2"><span className="font-medium">{t.name}</span>
                  {t.health === "failing" && <Badge variant="destructive">Sorunlu</Badge>}
                  <Badge variant="secondary">{t.uaPreset}</Badge></div>
                <div className="truncate text-xs text-muted-foreground">{t.baseUrl} · {t.cron === "manual" ? "manuel" : t.cron}{t.lastRunAt ? ` · son: ${new Date(t.lastRunAt).toLocaleString("tr-TR")}` : ""}</div>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => act(t.id, () => runTargetNow(t.id), "Çekim kuyruğa alındı")} title="Şimdi çek"><Play className="size-4" /></Button>
                <Button size="sm" variant="ghost" onClick={() => setLogFor(t)} title="Olaylar / log"><ScrollText className="size-4" /></Button>
                <Button size="sm" variant="ghost" onClick={() => setEdit(t)}><Pencil className="size-4" /></Button>
                <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => act(t.id, () => removeTarget(t.id), "Silindi")}><Trash2 className="size-4" /></Button>
              </div>
            </div>
          ))}
        </div>
      )}
      <Modal open={edit !== null} onClose={() => setEdit(null)} title={edit === "new" ? "Rakip Site Ekle" : "Rakip Site Düzenle"} className="max-w-2xl">
        {edit !== null && <TargetForm row={edit === "new" ? null : edit} onDone={() => { setEdit(null); load(); }} />}
      </Modal>
      <Modal open={logFor !== null} onClose={() => setLogFor(null)} title={logFor ? `Olaylar — ${logFor.name}` : "Olaylar"} className="max-w-2xl">
        {logFor && <EventsLog targetId={logFor.id} />}
      </Modal>
    </div>
  );
}

const KIND_META: Record<string, { label: string; cls: string }> = {
  fetch_error: { label: "Erişim hatası", cls: "bg-red-500/15 text-red-600" },
  selector_miss: { label: "Selector eşleşmedi", cls: "bg-amber-500/15 text-amber-600" },
  price_change: { label: "Fiyat değişimi", cls: "bg-blue-500/15 text-blue-600" },
  repriced: { label: "Yeniden fiyatlandı", cls: "bg-emerald-500/15 text-emerald-600" },
  run_summary: { label: "Çalıştırma özeti", cls: "bg-muted text-muted-foreground" },
};

function EventsLog({ targetId }: { targetId: string }) {
  const [events, setEvents] = React.useState<ScrapeEventRow[] | null>(null);
  React.useEffect(() => { getTargetEvents(targetId).then(setEvents); }, [targetId]);
  if (events === null) return <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;
  if (events.length === 0) return <p className="py-10 text-center text-sm text-muted-foreground">Henüz olay yok. Bir çekim çalıştırın (▶) — sonuçlar burada listelenir.</p>;
  const num = (v: string | null) => (v == null ? null : Number(v).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  return (
    <div className="max-h-[60vh] space-y-2 overflow-y-auto">
      {events.map((e) => {
        const m = KIND_META[e.kind] ?? { label: e.kind, cls: "bg-muted text-muted-foreground" };
        return (
          <div key={e.id} className="rounded-lg border p-2.5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${m.cls}`}>{m.label}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{new Date(e.createdAt).toLocaleString("tr-TR")}</span>
            </div>
            {(e.oldValue != null || e.newValue != null) && (
              <div className="mt-1 text-xs">
                {num(e.oldValue) != null && <span className="text-muted-foreground line-through">{num(e.oldValue)} ₺</span>}
                {num(e.oldValue) != null && num(e.newValue) != null && <span className="mx-1">→</span>}
                {num(e.newValue) != null && <span className="font-medium">{num(e.newValue)} ₺</span>}
              </div>
            )}
            {e.message && <div className="mt-1 break-words text-xs text-muted-foreground">{e.message}</div>}
          </div>
        );
      })}
    </div>
  );
}

const STEPS = ["Temel Bilgiler", "Bağlantı & Zamanlama", "Selector'lar"];

function TargetForm({ row, onDone }: { row: ScrapeTargetRow | null; onDone: () => void }) {
  const [step, setStep] = React.useState(0);
  const [f, setF] = React.useState<Record<string, string>>(() => {
    const base: Record<string, string> = {
      name: row?.name ?? "", baseUrl: row?.baseUrl ?? "", uaPreset: row?.uaPreset ?? "chrome", uaCustom: row?.uaCustom ?? "",
      cron: row?.cron ?? "manual", scheduleActive: row?.scheduleActive ? "1" : "",
      pricesVatIncluded: row ? (row.pricesVatIncluded ? "1" : "") : "1",
    };
    for (const x of FIELDS) { base[`${x.key}Sel`] = (row as unknown as Record<string, string>)?.[`${x.key}Sel`] ?? ""; base[`${x.key}Type`] = (row as unknown as Record<string, string>)?.[`${x.key}Type`] ?? "css"; }
    return base;
  });
  const set = (k: string, v: string) => setF((s) => ({ ...s, [k]: v }));
  const [saving, setSaving] = React.useState(false);

  const next = () => {
    if (step === 0 && !f.name.trim()) { toast.error("Ad gerekli"); return; }
    setStep((s) => Math.min(2, s + 1));
  };
  const submit = async () => {
    if (!f.name.trim()) { setStep(0); toast.error("Ad gerekli"); return; }
    setSaving(true);
    const input = {
      name: f.name.trim(), baseUrl: f.baseUrl.trim(), uaPreset: f.uaPreset as "chrome", uaCustom: f.uaCustom || null,
      cron: f.cron || "manual", scheduleActive: !!f.scheduleActive, pricesVatIncluded: !!f.pricesVatIncluded,
      ...Object.fromEntries(FIELDS.flatMap((x) => [[`${x.key}Sel`, f[`${x.key}Sel`] || null], [`${x.key}Type`, f[`${x.key}Type`]]])),
    } as Parameters<typeof saveTarget>[1];
    const r = await saveTarget(row?.id ?? null, input);
    setSaving(false);
    if (r.ok) { toast.success("Kaydedildi"); onDone(); } else toast.error(r.error ?? "Kaydedilemedi");
  };

  return (
    <div className="space-y-4">
      {/* Adım göstergesi */}
      <div className="flex items-center gap-2">
        {STEPS.map((s, i) => (
          <React.Fragment key={s}>
            <div className={`flex items-center gap-1.5 text-sm ${i === step ? "font-medium text-foreground" : i < step ? "text-emerald-600" : "text-muted-foreground"}`}>
              <span className={`flex size-5 items-center justify-center rounded-full text-xs ${i === step ? "bg-primary text-primary-foreground" : i < step ? "bg-emerald-500/20 text-emerald-600" : "bg-muted"}`}>{i + 1}</span>
              <span className="hidden sm:inline">{s}</span>
            </div>
            {i < STEPS.length - 1 && <div className="h-px flex-1 bg-border" />}
          </React.Fragment>
        ))}
      </div>

      {step === 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label>Ad *</Label><Input value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Örn. Rakip Kırtasiye" autoFocus /></div>
          <div className="space-y-1.5"><Label>Base URL</Label><Input value={f.baseUrl} onChange={(e) => set("baseUrl", e.target.value)} placeholder="https://rakip.com" /></div>
        </div>
      )}

      {step === 1 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label>User-Agent</Label>
            <select className={sel} value={f.uaPreset} onChange={(e) => set("uaPreset", e.target.value)}>
              <option value="chrome">Chrome (masaüstü)</option><option value="googlebot">Googlebot</option><option value="bingbot">Bingbot</option><option value="custom">Özel</option>
            </select>
            <p className="text-xs text-muted-foreground">Googlebot çoğu sitede bloklanmayı azaltır (SEO için tam içerik sunulur).</p>
          </div>
          {f.uaPreset === "custom" && <div className="space-y-1.5"><Label>Özel UA</Label><Input value={f.uaCustom} onChange={(e) => set("uaCustom", e.target.value)} /></div>}
          <div className="space-y-1.5"><Label>Çekim Sıklığı</Label>
            {/* Cron preset seçimi — manuel-dışı seçilince zamanlama otomatik AKTİF olur. */}
            <select className={sel} value={CRON_PRESETS.some((c) => c.v === f.cron) ? f.cron : "manual"}
              onChange={(e) => { const v = e.target.value; setF((s) => ({ ...s, cron: v, scheduleActive: v === "manual" ? "" : "1" })); }}>
              {CRON_PRESETS.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
            </select>
            <p className="text-xs text-muted-foreground">{f.cron === "manual" ? "Otomatik çekme yok — yalnız elle \"Çek\" ile çalışır." : "Bu sıklıkta otomatik çekilir (zamanlama aktif)."}</p>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Her alan için rakip sayfadaki CSS veya XPath selector'ı girin. Boş bırakılan alan çekilmez.</p>
          <div className="grid gap-2">
            {FIELDS.map((x) => (
              <div key={x.key} className="grid grid-cols-[130px_1fr_90px] items-center gap-2">
                <Label className="text-xs">{x.label}</Label>
                <Input value={f[`${x.key}Sel`]} onChange={(e) => set(`${x.key}Sel`, e.target.value)} placeholder=".price / //span[@class]" className="h-8" />
                <select className={sel + " h-8"} value={f[`${x.key}Type`]} onChange={(e) => set(`${x.key}Type`, e.target.value)}><option value="css">CSS</option><option value="xpath">XPath</option></select>
              </div>
            ))}
          </div>
          <label className="flex items-start gap-2 rounded-lg border bg-muted/20 p-3 text-sm">
            <input type="checkbox" checked={!!f.pricesVatIncluded} onChange={(e) => set("pricesVatIncluded", e.target.checked ? "1" : "")} className="mt-0.5 size-4" />
            <span>Bu sitedeki fiyatlar <strong>KDV dahil</strong> yayınlanıyor.<br /><span className="text-xs text-muted-foreground">Kapatırsanız fiyatlar KDV hariç kabul edilir. (Fiyat ve İndirimli Fiyat için; repricing karşılaştırması buna göre normalize edilir.)</span></span>
          </label>
        </div>
      )}

      <div className="flex items-center justify-between border-t pt-3">
        <Button variant="ghost" onClick={onDone}>Vazgeç</Button>
        <div className="flex gap-2">
          {step > 0 && <Button variant="outline" onClick={() => setStep((s) => s - 1)}>Geri</Button>}
          {step < 2 ? <Button onClick={next}>İleri</Button> : <Button disabled={saving} onClick={submit}>{saving ? "Kaydediliyor…" : "Kaydet"}</Button>}
        </div>
      </div>
    </div>
  );
}
