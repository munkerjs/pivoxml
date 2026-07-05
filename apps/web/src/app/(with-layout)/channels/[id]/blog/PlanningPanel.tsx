"use client";
import React from "react";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Loader2, RefreshCw, Play, Clock, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { Switch } from "@/components/ui/switch";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { confirmDialog } from "@/lib/confirm";
import { listWpCategories, listWpTags, type WpTerm } from "../blogActions";
import { listBlogPlansAction, saveBlogPlanAction, deleteBlogPlanAction, runBlogPlanNowAction, listChannelProductLinks, type BlogPlanRow } from "../blogPlanActions";
import { LANGUAGES, TONES, LENGTHS } from "./wizard/types";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";

// Cron ön ayarları.
const CRON_PRESETS: { key: string; label: string; cron: string }[] = [
  { key: "manual", label: "Zamanlama yok (elle)", cron: "manual" },
  { key: "daily9", label: "Her gün 09:00", cron: "0 9 * * *" },
  { key: "daily18", label: "Her gün 18:00", cron: "0 18 * * *" },
  { key: "every3", label: "3 günde bir 09:00", cron: "0 9 */3 * *" },
  { key: "weekly", label: "Haftalık (Pzt 09:00)", cron: "0 9 * * 1" },
  { key: "custom", label: "Özel (cron)", cron: "" },
];
function cronLabel(cron: string): string {
  const p = CRON_PRESETS.find((x) => x.cron === cron && x.key !== "custom");
  return p ? p.label : (cron === "manual" || !cron ? "Elle" : cron);
}

type Form = { id?: string; name: string; topic: string; presetKey: string; cronCustom: string; scheduleActive: boolean; targetStatus: string; productId: string; productName: string; productUrl: string; categoryIds: number[]; tagIds: number[];
  contentType: "blog" | "product"; language: string; tone: string; lengthKey: string; useH3: boolean; faq: boolean; bold: boolean; conclusion: boolean };
const EMPTY: Form = { name: "", topic: "", presetKey: "daily9", cronCustom: "", scheduleActive: true, targetStatus: "draft", productId: "", productName: "", productUrl: "", categoryIds: [], tagIds: [],
  contentType: "blog", language: "Türkçe", tone: "profesyonel", lengthKey: "normal", useH3: true, faq: false, bold: true, conclusion: false };

export function PlanningPanel({ channelId }: { channelId: string }) {
  const [plans, setPlans] = React.useState<BlogPlanRow[] | null>(null);
  const [products, setProducts] = React.useState<{ id: string; name: string; url: string }[]>([]);
  const [cats, setCats] = React.useState<WpTerm[]>([]);
  const [tags, setTags] = React.useState<WpTerm[]>([]);
  const [form, setForm] = React.useState<Form | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [runningId, setRunningId] = React.useState<string | null>(null);
  const formRef = React.useRef<HTMLFormElement>(null);

  const load = React.useCallback(async () => {
    const r = await listBlogPlansAction(channelId);
    if (r.ok) setPlans(r.plans ?? []); else { setPlans([]); toast.error(r.error ?? "Planlar alınamadı"); }
  }, [channelId]);
  React.useEffect(() => { load(); }, [load]);
  React.useEffect(() => {
    listChannelProductLinks(channelId).then((r) => { if (r.ok) setProducts(r.items ?? []); });
    listWpCategories(channelId).then((r) => { if (r.ok) setCats(r.items ?? []); });
    listWpTags(channelId).then((r) => { if (r.ok) setTags(r.items ?? []); });
  }, [channelId]);

  const openNew = () => setForm({ ...EMPTY });
  const openEdit = (p: BlogPlanRow) => {
    const preset = CRON_PRESETS.find((x) => x.cron === p.cron && x.key !== "custom");
    const st = (p.settings ?? {}) as Record<string, unknown>;
    const en = (st.enrich ?? {}) as Record<string, unknown>;
    setForm({
      id: p.id, name: p.name, topic: p.topic, presetKey: preset ? preset.key : "custom", cronCustom: preset ? "" : (p.cron === "manual" ? "" : p.cron),
      scheduleActive: p.scheduleActive, targetStatus: p.targetStatus, productId: "", productName: p.productName ?? "", productUrl: p.productUrl ?? "",
      categoryIds: (p.categoryIds as number[]) ?? [], tagIds: (p.tagIds as number[]) ?? [],
      contentType: st.contentType === "product" ? "product" : "blog", language: String(st.language ?? "Türkçe"), tone: String(st.tone ?? "profesyonel"),
      lengthKey: String(st.lengthKey ?? "normal"), useH3: st.useH3 !== false, faq: en.faq === true, bold: en.boldKeywords !== false, conclusion: en.conclusion === true,
    });
  };

  const pickProduct = (id: string) => { const pr = products.find((x) => x.id === id); setForm((f) => (f ? { ...f, productId: id, productName: pr ? pr.name : f.productName, productUrl: pr ? pr.url : f.productUrl } : f)); };

  const save = async () => {
    if (!form) return;
    if (!form.name.trim()) return toast.error("Plan adı zorunlu.");
    if (!form.topic.trim()) return toast.error("Konu zorunlu.");
    const cron = form.presetKey === "custom" ? (form.cronCustom.trim() || "manual") : (CRON_PRESETS.find((x) => x.key === form.presetKey)?.cron ?? "manual");
    const fd = formRef.current ? new FormData(formRef.current) : null;
    const categoryIds = fd ? fd.getAll("planCategoryIds").map(Number) : form.categoryIds;
    const tagIds = fd ? fd.getAll("planTagIds").map(Number) : form.tagIds;
    setSaving(true);
    const settings = { contentType: form.contentType, language: form.language, tone: form.tone, person: "third", lengthKey: form.lengthKey, useH3: form.useH3, enrich: { faq: form.faq, boldKeywords: form.bold, conclusion: form.conclusion, youtube: false } };
    const r = await saveBlogPlanAction(channelId, { id: form.id, name: form.name, topic: form.topic, cron, scheduleActive: form.scheduleActive, targetStatus: form.targetStatus, productName: form.productName, productUrl: form.productUrl, categoryIds, tagIds, settings });
    setSaving(false);
    if (r.ok) { toast.success(form.id ? "Plan güncellendi" : "Plan oluşturuldu"); setForm(null); load(); } else toast.error(r.error ?? "Kaydedilemedi");
  };

  const del = async (p: BlogPlanRow) => {
    if (!(await confirmDialog({ text: `"${p.name}" planı silinsin mi?`, danger: true, confirmText: "Evet, sil" }))) return;
    const r = await deleteBlogPlanAction(p.id);
    if (r.ok) { toast.success("Silindi"); load(); } else toast.error(r.error ?? "Silinemedi");
  };

  const runNow = async (p: BlogPlanRow) => {
    setRunningId(p.id);
    const r = await runBlogPlanNowAction(p.id);
    setRunningId(null);
    if (!r.ok) toast.error(r.error ?? "Çalıştırılamadı");
    else if (r.skipped) toast.warning(`Atlandı (tekrar): "${r.title}"`);
    else toast.success(`Üretildi: "${r.title}"`);
    load();
  };

  if (plans === null) return <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;
  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <p className="text-sm text-muted-foreground">Belirli aralıklarla, verdiğiniz konudan otomatik içerik üretir (tekrar eden başlıklar atlanır).</p>
        <Button variant="outline" size="sm" className="ml-auto" onClick={load}><RefreshCw className="size-4" /> Yenile</Button>
        <Button size="sm" onClick={openNew}><Plus className="size-4" /> Yeni Plan</Button>
      </div>
      <div className="rounded-lg border"><Table>
        <TableHeader><TableRow><TableHead>Ad</TableHead><TableHead>Konu</TableHead><TableHead>Zamanlama</TableHead><TableHead>Durum</TableHead><TableHead>Son Çalışma</TableHead><TableHead className="text-right">İşlem</TableHead></TableRow></TableHeader>
        <TableBody>
          {plans.length === 0 ? <TableRow><TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">Plan yok.</TableCell></TableRow>
            : plans.map((p) => (
              <TableRow key={p.id}>
                <TableCell><button type="button" className="font-medium text-primary hover:underline" onClick={() => openEdit(p)}>{p.name}</button></TableCell>
                <TableCell className="max-w-48 truncate text-sm text-muted-foreground">{p.topic}</TableCell>
                <TableCell className="text-xs"><span className="inline-flex items-center gap-1"><Clock className="size-3.5 text-muted-foreground" /> {cronLabel(p.cron)}</span><div className="text-[11px] text-muted-foreground">{p.targetStatus === "publish" ? "→ Yayında" : "→ Taslak"}</div></TableCell>
                <TableCell>{p.scheduleActive && p.cron !== "manual" ? <span className="text-xs text-emerald-600">Aktif</span> : <span className="text-xs text-muted-foreground">Pasif</span>}</TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {p.lastRunAt ? new Date(p.lastRunAt).toLocaleString("tr-TR") : "—"}
                  {p.lastError && <div className="flex items-center gap-1 text-[11px] text-amber-600"><AlertTriangle className="size-3" /> <span className="max-w-40 truncate" title={p.lastError}>{p.lastError}</span></div>}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <Button variant="ghost" size="sm" disabled={runningId === p.id} onClick={() => runNow(p)} title="Şimdi çalıştır">{runningId === p.id ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}</Button>
                  <Button variant="ghost" size="sm" onClick={() => openEdit(p)}><Pencil className="size-4" /></Button>
                  <Button variant="ghost" size="sm" className="text-destructive" onClick={() => del(p)}><Trash2 className="size-4" /></Button>
                </TableCell>
              </TableRow>
            ))}
        </TableBody>
      </Table></div>

      <Modal open={form !== null} onClose={() => setForm(null)} title={form?.id ? "Planı Düzenle" : "Yeni Plan"}>
        {form && (
          <form ref={formRef} onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-3">
            <F label="Plan Adı"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Kış bakım içerikleri" /></F>
            <F label="Konu / Tema"><textarea className={sel + " min-h-16 py-2"} value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} placeholder="Pencere/kapı yalıtımı, silikon kullanımı, kış hazırlığı" /></F>
            <div className="grid gap-3 sm:grid-cols-2">
              <F label="Zamanlama">
                <select className={sel} value={form.presetKey} onChange={(e) => setForm({ ...form, presetKey: e.target.value })}>
                  {CRON_PRESETS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                </select>
                {form.presetKey === "custom" && <Input className="mt-1.5" value={form.cronCustom} onChange={(e) => setForm({ ...form, cronCustom: e.target.value })} placeholder="cron: 0 9 * * *" />}
              </F>
              <F label="Hedef Durum"><select className={sel} value={form.targetStatus} onChange={(e) => setForm({ ...form, targetStatus: e.target.value })}><option value="draft">Taslak (incele)</option><option value="publish">Doğrudan Yayında</option></select></F>
            </div>
            <label className="flex items-center gap-2 text-sm"><Switch checked={form.scheduleActive} onCheckedChange={(v) => setForm({ ...form, scheduleActive: v })} /> Zamanlayıcı aktif</label>

            <div className="rounded-lg border p-3 space-y-3">
              <p className="text-xs font-medium text-muted-foreground">Üretim Ayarları (her çalıştırmada kullanılır)</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <F label="İçerik Türü"><select className={sel} value={form.contentType} onChange={(e) => setForm({ ...form, contentType: e.target.value as "blog" | "product" })}><option value="blog">Blog Yazısı</option><option value="product">Ürün Tanıtım Yazısı</option></select></F>
                <F label="Dil"><select className={sel} value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })}>{LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}</select></F>
                <F label="Ton"><select className={sel} value={form.tone} onChange={(e) => setForm({ ...form, tone: e.target.value })}>{TONES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select></F>
                <F label="Uzunluk"><select className={sel} value={form.lengthKey} onChange={(e) => setForm({ ...form, lengthKey: e.target.value })}>{LENGTHS.map((l) => <option key={l.key} value={l.key}>{l.label} ({l.words})</option>)}</select></F>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
                <label className="flex items-center gap-2"><Switch checked={form.useH3} onCheckedChange={(v) => setForm({ ...form, useH3: v })} /> H3</label>
                <label className="flex items-center gap-2"><Switch checked={form.bold} onCheckedChange={(v) => setForm({ ...form, bold: v })} /> Kalın kelimeler</label>
                <label className="flex items-center gap-2"><Switch checked={form.faq} onCheckedChange={(v) => setForm({ ...form, faq: v })} /> SSS</label>
                <label className="flex items-center gap-2"><Switch checked={form.conclusion} onCheckedChange={(v) => setForm({ ...form, conclusion: v })} /> Sonuç</label>
              </div>
            </div>
            <F label="Ürün (katalogdan, opsiyonel)"><SearchSelect value={form.productId} onChange={pickProduct} options={products.map((p) => ({ value: p.id, label: p.name }))} placeholder="Ürün seç…" allLabel="— Ürün yok —" /></F>
            <div className="grid gap-3 sm:grid-cols-2">
              <F label="Ürün Adı (elle)"><Input value={form.productName} onChange={(e) => setForm({ ...form, productName: e.target.value, productId: "" })} placeholder="Sista Silikon" /></F>
              <F label="Ürün Linki (elle)"><Input value={form.productUrl} onChange={(e) => setForm({ ...form, productUrl: e.target.value, productId: "" })} placeholder="https://…" /></F>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <F label="Kategoriler"><MultiSelect name="planCategoryIds" options={cats.map((c) => ({ key: String(c.id), label: c.name }))} defaultValue={form.categoryIds.map(String)} placeholder="Kategori seç…" /></F>
              <F label="Etiketler"><MultiSelect name="planTagIds" options={tags.map((t) => ({ key: String(t.id), label: t.name }))} defaultValue={form.tagIds.map(String)} placeholder="Etiket seç…" /></F>
            </div>
            <div className="flex justify-end gap-2 border-t pt-3">
              <Button type="button" variant="outline" onClick={() => setForm(null)}>Vazgeç</Button>
              <Button type="submit" disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

function F({ label, children }: { label: string; children: React.ReactNode }) { return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>; }
