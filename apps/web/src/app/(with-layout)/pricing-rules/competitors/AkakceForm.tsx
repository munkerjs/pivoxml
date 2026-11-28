"use client";
// Akakçe platformu: seçici yok — mağaza adlarımız (kendimizi listede tanımak için) + çekim sıklığı + adresle deneme.
import React from "react";
import { toast } from "sonner";
import { CheckCircle2, FlaskConical, Loader2, XCircle } from "lucide-react";
import type { ScrapeTargetRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveAkakceTarget, testAkakce } from "./actions";

const CRONS: { v: string; label: string }[] = [
  { v: "0 */2 * * *", label: "2 saatte bir" },
  { v: "0 */4 * * *", label: "4 saatte bir" },
  { v: "0 */6 * * *", label: "6 saatte bir (önerilen)" },
  { v: "0 */12 * * *", label: "12 saatte bir" },
  { v: "0 6 * * *", label: "Her gün (06:00)" },
  { v: "manual", label: "Manuel" },
];
const tl = (n: number) => `₺${n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function AkakceForm({ row, onDone }: { row: ScrapeTargetRow | null; onDone: (saved: boolean) => void }) {
  const [sellers, setSellers] = React.useState(row?.ourSellers ?? "");
  const [cron, setCron] = React.useState(row?.cron && row.cron !== "" ? row.cron : "0 */6 * * *");
  const [url, setUrl] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [res, setRes] = React.useState<Awaited<ReturnType<typeof testAkakce>> | null>(null);

  const save = async () => {
    setBusy(true);
    try {
      const r = await saveAkakceTarget(row?.id ?? null, { ourSellers: sellers, cron });
      if (r.ok) { toast.success(row ? "Kaydedildi" : "Akakçe eklendi — şimdi ürünlerinize Akakçe sayfa adreslerini bağlayın."); onDone(true); }
      else toast.error(r.error ?? "Kaydedilemedi");
    } catch { toast.error("Kaydedilemedi — sayfayı yenileyip tekrar deneyin."); }
    finally { setBusy(false); }
  };
  const test = async () => {
    setTesting(true); setRes(null);
    try { setRes(await testAkakce(url, sellers)); } catch { setRes({ ok: false, error: "Denenemedi — tekrar deneyin." }); }
    finally { setTesting(false); }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Akakçe'deki ürün sayfasında tüm satıcılar fiyata göre sıralanır. Ürününüze Akakçe sayfa adresini bağladığınızda kaçıncı olduğunuzu,
        birinci olan rakibi ve fiyat farkını izleriz; bir rakip öne geçerse bildirim gelir. Otomatik fiyat kuralı olan ürünlerde fiyat,
        kâr tabanınızın altına inmeden rakibe göre ayarlanır.
      </p>
      <div className="space-y-1.5">
        <Label>Akakçe'deki mağaza adınız</Label>
        <Input value={sellers} onChange={(e) => setSellers(e.target.value)} placeholder="ör. Faksfotokopi.com (birden çoksa virgülle)" />
        <p className="text-xs text-muted-foreground">Boş bırakırsanız sitelerinizin adresinden tanınır. Akakçe'de farklı bir adla görünüyorsanız buraya yazın.</p>
      </div>
      <div className="space-y-1.5">
        <Label>Kontrol sıklığı</Label>
        <select className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm" value={cron} onChange={(e) => setCron(e.target.value)}>
          {CRONS.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
        </select>
        <p className="text-xs text-muted-foreground">Sayfalar arka arkaya değil, aralıklı okunur. Akakçe fiyatınızı kendi tarayışıyla günceller; çok sık kontrol fayda getirmez.</p>
      </div>
      <div className="space-y-2 rounded-lg border p-3">
        <Label>Bir Akakçe ürün sayfasıyla dene</Label>
        <div className="flex gap-2">
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.akakce.com/…-fiyati,123456.html" />
          <Button type="button" variant="outline" disabled={testing || !url.trim()} onClick={test}>{testing ? <Loader2 className="size-4 animate-spin" /> : <FlaskConical className="size-4" />} Dene</Button>
        </div>
        {res && !res.ok && <p className="flex items-start gap-2 text-sm text-[var(--sev-critical-fg)]"><XCircle className="mt-0.5 size-4 shrink-0" />{res.error}</p>}
        {res?.ok && (
          <div className="space-y-2 text-sm">
            <p className="font-medium">{res.name}</p>
            <p className={res.ourRank ? "text-[var(--sev-success-fg)]" : "text-[var(--sev-warning-fg)]"}>
              {res.ourRank ? <><CheckCircle2 className="mr-1 inline size-4" />Mağazanız tanındı: {res.ourRank}. sıradasınız.</> : "Mağazanız bu listede tanınmadı — mağaza adınızı yukarıya Akakçe'de göründüğü gibi yazın (ya da bu üründe satışta değilsiniz)."}
            </p>
            <table className="w-full text-xs">
              <thead><tr className="text-muted-foreground"><th className="py-1 text-left">#</th><th className="text-left">Satıcı</th><th className="text-right">Fiyat</th><th className="text-right">Kargo</th></tr></thead>
              <tbody className="divide-y">
                {(res.sellers ?? []).map((s, i) => (
                  <tr key={`${s.seller}-${i}`} className={s.us ? "bg-[var(--sev-success-soft)] font-semibold" : ""}>
                    <td className="py-1">{i + 1}</td><td>{s.seller}{s.us && " (siz)"}</td>
                    <td className="text-right tabular-nums">{tl(s.price)}</td><td className="text-right tabular-nums">{s.ship != null ? tl(s.ship) : "Ücretsiz / belirtilmemiş"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => onDone(false)}>Vazgeç</Button>
        <Button type="button" disabled={busy} onClick={save}>{busy && <Loader2 className="size-4 animate-spin" />} {row ? "Kaydet" : "Akakçe'yi ekle"}</Button>
      </div>
    </div>
  );
}
