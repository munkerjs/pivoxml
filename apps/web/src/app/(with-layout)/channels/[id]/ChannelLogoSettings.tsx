"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChannelIdentity } from "@/components/channels/ChannelIdentity";
import { saveChannelLogo } from "./identityActions";
export function ChannelLogoSettings({ id, name, type, initialLogo }: { id: string; name: string; type: string; initialLogo?: string | null }) {
  const router = useRouter();
  const [logo, setLogo] = useState(initialLogo);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [inputKey, setInputKey] = useState(0);
  async function save(remove = false) {
    setBusy(true);
    try {
      const form = new FormData();
      if (remove) form.set("remove", "yes"); else if (file) form.set("file", file);
      const result = await saveChannelLogo(id, form);
      if (!result.ok) { toast.error(result.error); return; }
      setLogo(result.logoUrl); setFile(null); setInputKey(k => k + 1);
      router.refresh(); toast.success(remove ? "Panel logosu kaldırıldı" : "Panel logosu kaydedildi");
    } catch { toast.error("Logo kaydedilemedi. Tekrar deneyin."); }
    finally { setBusy(false); }
  }
  return <section className="space-y-3 border-t pt-5">
    <h3 className="text-sm font-medium">Panelde Site Logosu</h3>
    <p className="text-xs text-muted-foreground">Siparişler listesindeki site adı yerine kullanılır. Site adı üzerine gelince görünür. Logonuz yoksa site adı gösterilir; sitenizin kendi logosu değişmez.</p>
    <div className="rounded-md border p-3"><ChannelIdentity id={id} name={name} type={type} logoUrl={logo} /></div>
    <label className="block space-y-1 text-xs"><span>Logo dosyası (PNG, JPG, WebP · en fazla 2 MB)</span>
      <Input key={inputKey} type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e => setFile(e.target.files?.[0] ?? null)} />
    </label>
    <p className="text-xs text-muted-foreground">Yatay, tercihen şeffaf arka planlı logo kullanın. Görsel oranı korunarak 480 × 120 çerçeveye hazırlanır; listede 20 px yüksekliğindeki etikette gösterilir.</p>
    <div className="flex gap-2"><Button type="button" disabled={busy || !file} onClick={() => save()}>{busy ? "Kaydediliyor…" : "Logoyu Kaydet"}</Button>
      {logo && <Button type="button" variant="outline" disabled={busy} onClick={() => save(true)}>Logoyu Kaldır</Button>}</div>
  </section>;
}
