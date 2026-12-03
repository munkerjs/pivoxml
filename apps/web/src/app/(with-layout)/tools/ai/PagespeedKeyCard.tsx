"use client";
// Entegrasyonlar > Google PageSpeed: ücretsiz API anahtarı (şifreli) + test. Site Sağlığı günlük denetimi hızı da ölçer.
import React from "react";
import { toast } from "sonner";
import { Gauge, KeyRound, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { PagespeedView } from "@velocity/db";
import { savePagespeedAction, testPagespeedAction } from "@/app/(with-layout)/seo/pagespeedActions";

export function PagespeedKeyCard({ initial }: { initial: PagespeedView }) {
  const [view, setView] = React.useState(initial);
  const [key, setKey] = React.useState("");
  const [busy, setBusy] = React.useState<"save" | "test" | "remove" | null>(null);
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);

  const save = async (value: string | null, kind: "save" | "remove") => {
    setBusy(kind); setMsg(null);
    try {
      const r = await savePagespeedAction(value);
      if (!r.ok) { toast.error(r.error); return; }
      setView(r.data); setKey("");
      toast.success(kind === "remove" ? "Anahtar silindi" : "Kaydedildi");
    } catch (e) { toast.error((e as Error).message || "Kaydedilemedi"); }
    finally { setBusy(null); }
  };
  const test = async () => {
    setBusy("test");
    try { const r = await testPagespeedAction(); setMsg({ ok: r.ok, text: r.message }); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    finally { setBusy(null); }
  };

  return (
    <div className="mt-6 space-y-4 rounded-xl border p-5">
      <div className="flex items-center gap-2 text-sm font-medium"><Gauge className="size-4 text-primary" /> Google PageSpeed (site hızı)</div>
      <div className="space-y-1 text-xs text-muted-foreground">
        <p>SEO &gt; Site Sağlığı her gün ana sayfayı ve 2 ürün sayfasını mobilde ölçer: gerçek ziyaretçi hızı (Core Web Vitals), hız/SEO puanı ve en çok kazandıracak düzeltmeler.</p>
        <p>Ücretsizdir (günde 25.000 ölçüm). Anahtar al: Google Cloud Console → API&apos;ler ve Hizmetler → &quot;PageSpeed Insights API&quot;yi etkinleştir → Kimlik bilgileri → API anahtarı oluştur.</p>
      </div>
      <div className="space-y-1.5">
        <Label className="flex items-center gap-1.5"><KeyRound className="size-3.5" /> API Anahtarı</Label>
        <Input type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off"
          placeholder={view.keySet ? `•••••••••• ${view.keyLast4 ?? ""} (kayıtlı — değiştirmek için yeni anahtar girin)` : "AIza… ile başlayan anahtarı yapıştırın"} />
      </div>
      {view.lastError && <p className="text-xs text-destructive">Son hata: {view.lastError}</p>}
      {msg && <p className={`text-xs ${msg.ok ? "text-emerald-600" : "text-destructive"}`}>{msg.text}</p>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={!!busy || !key.trim()} onClick={() => save(key.trim(), "save")}>
          {busy === "save" ? <><Loader2 className="size-4 animate-spin" /> Kaydediliyor…</> : "Kaydet"}
        </Button>
        {view.keySet && <Button variant="outline" disabled={!!busy} onClick={test}>{busy === "test" && <Loader2 className="size-4 animate-spin" />} Bağlantıyı Test Et</Button>}
        {view.keySet && <Button variant="ghost" disabled={!!busy} onClick={() => { if (confirm("PageSpeed anahtarı silinsin mi?")) void save(null, "remove"); }}>Anahtarı sil</Button>}
      </div>
    </div>
  );
}
