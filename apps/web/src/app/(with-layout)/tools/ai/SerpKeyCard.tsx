"use client";
// Entegrasyonlar > Google Arama Sonuçları (serper.dev): anahtar (şifreli), aylık sınır, sayaç, test.
import React from "react";
import { toast } from "sonner";
import { KeyRound, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SerpView } from "@velocity/db";
import { saveSerpAction, testSerpAction } from "@/app/(with-layout)/seo/serpActions";

export function SerpKeyCard({ initial }: { initial: SerpView }) {
  const [view, setView] = React.useState(initial);
  const [key, setKey] = React.useState("");
  const [limit, setLimit] = React.useState(String(initial.monthlyLimit));
  const [busy, setBusy] = React.useState<"save" | "test" | "remove" | null>(null);
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);

  const save = async (patch: Parameters<typeof saveSerpAction>[0], kind: "save" | "remove") => {
    setBusy(kind); setMsg(null);
    try {
      const r = await saveSerpAction(patch);
      if (!r.ok) { toast.error(r.error); return; }
      setView(r.data); setKey(""); setLimit(String(r.data.monthlyLimit));
      toast.success(kind === "remove" ? "Anahtar silindi" : "Kaydedildi");
    } catch (e) { toast.error((e as Error).message || "Kaydedilemedi"); }
    finally { setBusy(null); }
  };
  const test = async () => {
    setBusy("test");
    try { const r = await testSerpAction(); setMsg({ ok: r.ok, text: r.message }); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    finally { setBusy(null); }
  };

  return (
    <div className="mt-6 space-y-4 rounded-xl border p-5">
      <div className="flex items-center gap-2 text-sm font-medium"><Search className="size-4 text-primary" /> Google Arama Sonuçları (serper.dev)</div>
      <div className="space-y-1 text-xs text-muted-foreground">
        <p>Bir kelimede Google&apos;da ilk 10&apos;daki sayfaların başlık ve açıklamalarını getirir. Toplu SEO Editörü bunları yapay zekâya örnek olarak verir (kopyalamaz), SEO &gt; Sıralama Takibi&apos;nde &quot;Google&apos;da kimler var?&quot; ile görürsünüz.</p>
        <p>Ücretli resmi servis, kendi hesabınızdan: kayıtta 2.500 arama ücretsiz, sonrası yaklaşık 1.000 arama için 1 $. Aynı kelime 14 gün yeniden aranmaz. Anahtar al: serper.dev → Dashboard → API Key.</p>
      </div>
      <div className="space-y-1.5">
        <Label className="flex items-center gap-1.5"><KeyRound className="size-3.5" /> API Anahtarı</Label>
        <Input type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off"
          placeholder={view.keySet ? `•••••••••• ${view.keyLast4 ?? ""} (kayıtlı — değiştirmek için yeni anahtar girin)` : "serper.dev API anahtarını yapıştırın"} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Aylık en çok arama</Label>
          <Input type="number" min={0} max={100000} value={limit} onChange={(e) => setLimit(e.target.value)} />
          <p className="text-xs text-muted-foreground">Bu ay kullanılan: <b>{view.usedThisMonth.toLocaleString("tr-TR")}</b> / {view.monthlyLimit.toLocaleString("tr-TR")}. Sınıra gelince arama durur, SEO üretimi rakip bilgisi olmadan sürer.</p>
        </div>
      </div>
      {view.lastError && <p className="text-xs text-destructive">Son hata: {view.lastError}</p>}
      {msg && <p className={`text-xs ${msg.ok ? "text-emerald-600" : "text-destructive"}`}>{msg.text}</p>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={!!busy} onClick={() => save({ ...(key.trim() ? { apiKey: key.trim() } : {}), monthlyLimit: Number(limit) }, "save")}>
          {busy === "save" ? <><Loader2 className="size-4 animate-spin" /> Kaydediliyor…</> : "Kaydet"}
        </Button>
        {view.keySet && <Button variant="outline" disabled={!!busy} onClick={test}>{busy === "test" && <Loader2 className="size-4 animate-spin" />} Bağlantıyı Test Et (1 arama)</Button>}
        {view.keySet && <Button variant="ghost" disabled={!!busy} onClick={() => { if (confirm("serper.dev anahtarı silinsin mi?")) void save({ apiKey: null }, "remove"); }}>Anahtarı sil</Button>}
      </div>
    </div>
  );
}
