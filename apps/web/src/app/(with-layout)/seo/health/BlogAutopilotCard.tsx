"use client";
// Blog Otopilotu kartı (Site Sağlığı): haftada N yazı, durum (taslak/yayında), uzunluk, kategori; sıradaki ürün; son yazılar.
import React from "react";
import { toast } from "sonner";
import { Loader2, PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BLOG_AUTOPILOT_MAX_PER_WEEK, BLOG_AUTOPILOT_START_HOUR, WEEKDAY_TR, postingWeekdays } from "@/lib/blogAutopilot/core";
import { blogAutopilotRunNowAction, blogAutopilotSaveAction, blogAutopilotViewAction, type BlogAutopilotView } from "./blogAutopilotActions";

type Form = { enabled: boolean; postsPerWeek: number; targetStatus: "draft" | "publish"; lengthKey: "kisa" | "normal" | "uzun"; categoryIds: number[] };
const LEN: Record<Form["lengthKey"], string> = { kisa: "Kısa (300–500 kelime)", normal: "Normal (600–1000)", uzun: "Uzun (1200–1800)" };

export function BlogAutopilotCard({ channelId }: { channelId: string }) {
  const [v, setV] = React.useState<BlogAutopilotView | null>(null);
  const [form, setForm] = React.useState<Form>({ enabled: false, postsPerWeek: 2, targetStatus: "draft", lengthKey: "normal", categoryIds: [] });
  const [busy, setBusy] = React.useState("");

  const load = React.useCallback(async () => {
    try {
      const r = await blogAutopilotViewAction(channelId);
      if (!r.ok) { toast.error(r.error); return; }
      setV(r.data);
      const rec = r.data.rec;
      if (rec) setForm({ enabled: rec.enabled, postsPerWeek: rec.postsPerWeek, targetStatus: rec.targetStatus, lengthKey: (["kisa", "normal", "uzun"].includes(rec.lengthKey) ? rec.lengthKey : "normal") as Form["lengthKey"], categoryIds: rec.categoryIds });
    } catch { /* geçici */ }
  }, [channelId]);
  React.useEffect(() => { setV(null); void load(); }, [load]);
  React.useEffect(() => {
    if (!v?.rec?.running) return;
    const t = setInterval(() => void load(), 15_000);
    return () => clearInterval(t);
  }, [v?.rec?.running, load]);

  const save = async (enabled: boolean) => {
    setBusy("save");
    try {
      const r = await blogAutopilotSaveAction(channelId, { ...form, enabled });
      if (!r.ok) toast.error(r.error); else { toast.success(enabled ? "Blog Otopilotu açık." : "Kaydedildi."); await load(); }
    } catch (e) { toast.error((e as Error).message || "Kaydedilemedi."); } finally { setBusy(""); }
  };
  const runNow = async () => {
    setBusy("run");
    try {
      const r = await blogAutopilotRunNowAction(channelId);
      if (!r.ok) toast.error(r.error); else { toast.message(r.data.note); await load(); }
    } catch (e) { toast.error((e as Error).message || "Başlatılamadı."); } finally { setBusy(""); }
  };

  if (!v) return <div className="rounded-xl border p-4 text-sm text-muted-foreground"><Loader2 className="mr-1 inline size-4 animate-spin" /> Blog Otopilotu yükleniyor…</div>;
  const rec = v.rec;
  const days = postingWeekdays(form.postsPerWeek).map((d) => WEEKDAY_TR[d]).join(", ");
  const base = v.storeUrl.replace(/\/+$/, "");

  return (
    <div className="rounded-xl border p-4">
      <div className="flex items-start gap-2">
        <PenLine className="mt-0.5 size-5 shrink-0" />
        <div>
          <div className="font-medium">Blog Otopilotu {rec?.enabled ? <span className="ml-1 rounded bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-700">Açık</span> : <span className="ml-1 rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">Kapalı</span>}</div>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Google&apos;da gerçekten aranan ama ilk sayfada olmayan ürünleri seçer; o aramaları cevaplayan bir blog yazısı yazar ve yazıdan ürün sayfasına bağlantı verir.
            Uydurma istatistik, deneyim ya da vaat yazmaz. Google seri üretilmiş içeriği sevmediği için hız düşük tutulur (haftada en çok {BLOG_AUTOPILOT_MAX_PER_WEEK}).
            Başta yazıları <b>taslak</b> olarak eklemenizi, birkaçını okuyup beğenince &quot;yayında&quot;ya almanızı öneririz.
          </p>
        </div>
      </div>
      {!v.hasModule && <p className="mt-2 text-sm text-destructive">Paketinizde Blog modülü yok.</p>}

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-3 text-sm">
            <label><span className="block text-xs text-muted-foreground">Haftada kaç yazı</span>
              <select className="mt-1 h-9 rounded-md border bg-background px-2" value={form.postsPerWeek} onChange={(e) => setForm((f) => ({ ...f, postsPerWeek: Number(e.target.value) }))}>
                {Array.from({ length: BLOG_AUTOPILOT_MAX_PER_WEEK }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <label><span className="block text-xs text-muted-foreground">Yazı durumu</span>
              <select className="mt-1 h-9 rounded-md border bg-background px-2" value={form.targetStatus} onChange={(e) => setForm((f) => ({ ...f, targetStatus: e.target.value as Form["targetStatus"] }))}>
                <option value="draft">Taslak (siz yayınlarsınız)</option><option value="publish">Hemen yayında</option>
              </select>
            </label>
            <label><span className="block text-xs text-muted-foreground">Uzunluk</span>
              <select className="mt-1 h-9 rounded-md border bg-background px-2" value={form.lengthKey} onChange={(e) => setForm((f) => ({ ...f, lengthKey: e.target.value as Form["lengthKey"] }))}>
                {Object.entries(LEN).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            {v.categories.length > 0 && (
              <label><span className="block text-xs text-muted-foreground">Blog kategorisi</span>
                <select className="mt-1 h-9 max-w-56 rounded-md border bg-background px-2" value={form.categoryIds[0] ?? ""} onChange={(e) => setForm((f) => ({ ...f, categoryIds: e.target.value ? [Number(e.target.value)] : [] }))}>
                  <option value="">Sitenin varsayılanı</option>
                  {v.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
            )}
          </div>
          <p className="text-xs text-muted-foreground">Yazı günleri: {days} (saat {String(BLOG_AUTOPILOT_START_HOUR).padStart(2, "0")}:00 sonrası). Gün başına en çok bir yazı.</p>
          <div className="flex flex-wrap gap-2">
            {rec?.enabled
              ? <>
                  <Button variant="outline" onClick={() => void save(true)} disabled={!!busy}>{busy === "save" && <Loader2 className="size-4 animate-spin" />}Kaydet</Button>
                  <Button variant="outline" onClick={() => void save(false)} disabled={!!busy}>Kapat</Button>
                  <Button variant="outline" onClick={() => void runNow()} disabled={!!busy || !!rec.running}>{(busy === "run" || rec.running) && <Loader2 className="size-4 animate-spin" />}Şimdi bir yazı yaz</Button>
                </>
              : <Button onClick={() => void save(true)} disabled={!!busy || !v.hasModule}>{busy === "save" && <Loader2 className="size-4 animate-spin" />}Blog Otopilotunu aç</Button>}
          </div>
          {rec?.enabled && (rec.lastNote || rec.lastError) && (
            <p className={`rounded-md border p-2 text-sm ${rec.lastError ? "border-destructive/40 text-destructive" : ""}`}>{rec.lastError ? `Son hata: ${rec.lastError}` : rec.lastNote}</p>
          )}
          <div className="rounded-md bg-muted/40 p-2 text-sm">
            <span className="text-xs text-muted-foreground">Sıradaki ürün: </span>
            {v.next ? <>{v.next.name}{v.next.queries.length > 0 && <span className="text-xs text-muted-foreground"> · aramalar: {v.next.queries.join(", ")}</span>}</> : <span className="text-muted-foreground">Uygun ürün yok (Search Console bağlı ve ürün adresleri okunmuş olmalı).</span>}
          </div>
        </div>
        <div>
          <div className="mb-1 text-xs text-muted-foreground">Otopilotun yazdıkları · toplam {v.total} · son 7 gün {v.last7}</div>
          {!v.posts.length ? <p className="text-sm text-muted-foreground">Henüz yazı yok.</p> : (
            <ul className="space-y-1 text-sm">
              {v.posts.slice(0, 8).map((p) => (
                <li key={p.id} className="flex items-baseline justify-between gap-2 border-b pb-1">
                  <span className="truncate">{p.wpPostId && base ? <a className="hover:underline" href={`${base}/?p=${p.wpPostId}`} target="_blank" rel="noreferrer">{p.title}</a> : p.title}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{p.status === "publish" ? "Yayında" : "Taslak"} · {new Date(p.createdAt).toLocaleDateString("tr-TR")}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
