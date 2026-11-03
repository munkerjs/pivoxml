"use client";
// Entegrasyonlar > Ürün Videosu: ElevenLabs (ücretli seslendirme) + Pixabay (ücretsiz stok video) anahtarları.
// Pexels (stok video) blog görsel kartındaki anahtarı, Gemini (ses/görsel) yukarıdaki AI anahtarını, fal.ai (AI klip) görsel kartını kullanır.
import React from "react";
import { toast } from "sonner";
import { Clapperboard, KeyRound, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveAiSettings, testVideoKey } from "./actions";

function KeyField({ id, label, help, set, placeholder, onSave }: { id: "elevenlabs" | "pixabay"; label: string; help: string; set: boolean; placeholder: string; onSave: (v: string) => Promise<boolean> }) {
  const [val, setVal] = React.useState("");
  const [saved, setSaved] = React.useState(set);
  const [busy, setBusy] = React.useState<"save" | "test" | null>(null);
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  const save = async () => {
    if (!val.trim()) { toast.error("Anahtar girin."); return; }
    setBusy("save");
    const ok = await onSave(val.trim());
    if (ok) {
      setSaved(true); setVal(""); toast.success(`${label} kaydedildi`);
      const r = await testVideoKey(id); setMsg({ ok: r.ok, text: r.message });
    }
    setBusy(null);
  };
  const test = async () => { setBusy("test"); const r = await testVideoKey(id); setMsg({ ok: r.ok, text: r.message }); setBusy(null); };
  return (
    <div className="space-y-1.5">
      <Label className="flex items-center gap-1.5"><KeyRound className="size-3.5" /> {label}</Label>
      <Input type="password" value={val} onChange={(e) => setVal(e.target.value)} placeholder={saved ? "•••••••••• (kayıtlı — değiştirmek için yeni anahtar girin)" : placeholder} autoComplete="off" />
      <p className="text-xs text-muted-foreground">{saved ? <span className="text-emerald-600">✓ Kayıtlı.</span> : "Anahtar henüz kaydedilmedi."} {help}</p>
      {msg && <p className={`text-xs ${msg.ok ? "text-emerald-600" : "text-destructive"}`}>{msg.text}</p>}
      <div className="flex flex-wrap gap-2 pt-1">
        <Button onClick={save} disabled={!!busy}>{busy === "save" ? <><Loader2 className="size-4 animate-spin" /> Kaydediliyor…</> : "Kaydet"}</Button>
        {saved && <Button variant="outline" onClick={test} disabled={!!busy}>{busy === "test" ? <Loader2 className="size-4 animate-spin" /> : null} Bağlantıyı Test Et</Button>}
      </div>
    </div>
  );
}

export function VideoKeysCard({ elevenlabsSet, pixabaySet }: { elevenlabsSet: boolean; pixabaySet: boolean }) {
  const saveKey = (field: "elevenlabsApiKey" | "pixabayApiKey") => async (v: string) => {
    const r = await saveAiSettings({ [field]: v });
    if (!r.ok) toast.error(r.error ?? "Kaydedilemedi");
    return r.ok;
  };
  return (
    <div className="space-y-5 rounded-xl border p-5">
      <div className="flex items-center gap-2 text-sm font-medium"><Clapperboard className="size-4 text-primary" /> Ürün Videosu (AI ile video oluştur)</div>
      <div className="space-y-1 text-xs text-muted-foreground">
        <p>Ücretsiz: Türkçe seslendirme (EMA Lightning) ve İngilizce seslendirme (Piper) sunucuda çalışır, anahtar gerekmez. Stok video için Pexels (yukarıdaki blog görsel anahtarı) ya da Pixabay ücretsizdir.</p>
        <p>Ücretli (kendi hesabınızdan): Gemini sesi ve sahne görseli yukarıdaki Gemini anahtarını, AI kullanım klipleri fal.ai anahtarını kullanır. ElevenLabs en doğal sesi verir; karakterler aboneliğinizden düşer.</p>
      </div>
      <KeyField id="elevenlabs" label="ElevenLabs API Anahtarı" set={elevenlabsSet} placeholder="sk_ ile başlayan anahtarı yapıştırın" help="Anahtar alın: elevenlabs.io → Profile → API Keys." onSave={saveKey("elevenlabsApiKey")} />
      <div className="border-t pt-4">
        <KeyField id="pixabay" label="Pixabay API Anahtarı" set={pixabaySet} placeholder="Pixabay API anahtarını yapıştırın" help="Ücretsiz anahtar: pixabay.com/api/docs (giriş yapınca sayfada görünür)." onSave={saveKey("pixabayApiKey")} />
      </div>
    </div>
  );
}
