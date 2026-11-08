"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Sparkles, KeyRound, PlugZap, CheckCircle2, Image as ImageIcon } from "lucide-react";
import type { TenantAiSettingsView } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveAiSettings, testAiConnection, testFalKey, type AiModelOption } from "./actions";
import { VideoKeysCard } from "./VideoKeysCard";
import { GoogleAdsCard } from "./GoogleAdsCard";

const PROVIDER_LABEL: Record<string, string> = { anthropic: "Anthropic (Claude)", openai: "OpenAI (GPT)", gemini: "Google (Gemini)" };
const KEY_HELP: Record<string, string> = {
  anthropic: "console.anthropic.com → API Keys",
  openai: "platform.openai.com → API keys",
  gemini: "aistudio.google.com → Get API key",
};
const sel = "h-10 w-full rounded-md border border-input bg-transparent px-3 text-sm";

export function AiSettingsForm({ models, settings }: { models: AiModelOption[]; settings: TenantAiSettingsView | null }) {
  const [modelId, setModelId] = React.useState(settings?.activeAiModelId ?? "");
  const [apiKey, setApiKey] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [testMsg, setTestMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  // Bu oturumda kaydedilen anahtarların sağlayıcıları (keySet göstergesini anında güncellemek için).
  const [savedProviders, setSavedProviders] = React.useState<Set<string>>(new Set());
  // Blog görsel kaynakları (Pexels/Unsplash) — modelden bağımsız.
  const [pexelsKey, setPexelsKey] = React.useState("");
  const [unsplashKey, setUnsplashKey] = React.useState("");
  const [savingImg, setSavingImg] = React.useState(false);
  const [pexelsSet, setPexelsSet] = React.useState(!!settings?.pexelsKeySet);
  const [unsplashSet, setUnsplashSet] = React.useState(!!settings?.unsplashKeySet);
  // AI Görünürlük (Perplexity) anahtarı.
  const [perplexityKey, setPerplexityKey] = React.useState("");
  const [perplexitySet, setPerplexitySet] = React.useState(!!settings?.perplexityKeySet);
  const [savingPplx, setSavingPplx] = React.useState(false);
  // fal.ai (AI ürün görseli + arka plan silme) anahtarı.
  const [falKey, setFalKey] = React.useState("");
  const [falSet, setFalSet] = React.useState(!!settings?.falKeySet);
  const [falBusy, setFalBusy] = React.useState<"save" | "test" | null>(null);
  const [falMsg, setFalMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  const saveFal = async () => {
    if (!falKey.trim()) { toast.error("Anahtar girin."); return; }
    setFalBusy("save"); setFalMsg(null);
    const r = await saveAiSettings({ falApiKey: falKey.trim() });
    if (!r.ok) { setFalBusy(null); toast.error(r.error ?? "Kaydedilemedi"); return; }
    setFalSet(true); setFalKey(""); toast.success("fal.ai anahtarı kaydedildi");
    const t = await testFalKey(); setFalMsg({ ok: t.ok, text: t.message }); setFalBusy(null);
  };
  // Ideogram (alternatif görsel sağlayıcı) anahtarı — doğrulama ilk üretimde (ücretsiz test ucu yok).
  const [ideoKey, setIdeoKey] = React.useState("");
  const [ideoSet, setIdeoSet] = React.useState(!!settings?.ideogramKeySet);
  const [ideoBusy, setIdeoBusy] = React.useState(false);
  const saveIdeo = async () => {
    if (!ideoKey.trim()) { toast.error("Anahtar girin."); return; }
    setIdeoBusy(true);
    const r = await saveAiSettings({ ideogramApiKey: ideoKey.trim() });
    setIdeoBusy(false);
    if (r.ok) { toast.success("Ideogram anahtarı kaydedildi"); setIdeoSet(true); setIdeoKey(""); } else toast.error(r.error ?? "Kaydedilemedi");
  };
  const testFal = async () => { setFalBusy("test"); const t = await testFalKey(); setFalMsg({ ok: t.ok, text: t.message }); setFalBusy(null); };

  const savePerplexity = async () => {
    if (!perplexityKey.trim()) { toast.error("Anahtar girin."); return; }
    setSavingPplx(true);
    const r = await saveAiSettings({ perplexityApiKey: perplexityKey.trim() });
    setSavingPplx(false);
    if (r.ok) { toast.success("Perplexity anahtarı kaydedildi"); setPerplexitySet(true); setPerplexityKey(""); }
    else toast.error(r.error ?? "Kaydedilemedi");
  };

  const selected = models.find((m) => m.id === modelId);
  const provider = selected?.provider;
  const storedKeySet = provider === "openai" ? settings?.openaiKeySet : provider === "gemini" ? settings?.geminiKeySet : provider === "anthropic" ? settings?.anthropicKeySet : false;
  const keySet = !!storedKeySet || (provider ? savedProviders.has(provider) : false);

  if (models.length === 0) {
    return <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">Henüz kullanılabilir model tanımlı değil. Model kataloğu yönetici tarafından tanımlanır.</div>;
  }

  const save = async () => {
    if (!modelId) { toast.error("Bir model seçin."); return; }
    setSaving(true);
    const patch: Parameters<typeof saveAiSettings>[0] = { activeAiModelId: modelId };
    if (apiKey.trim() && provider) {
      if (provider === "openai") patch.openaiApiKey = apiKey.trim();
      else if (provider === "gemini") patch.geminiApiKey = apiKey.trim();
      else patch.anthropicApiKey = apiKey.trim();
    }
    const hadKey = !!apiKey.trim();
    const r = await saveAiSettings(patch);
    setSaving(false);
    if (r.ok) {
      toast.success("Kaydedildi");
      setApiKey(""); setTestMsg(null);
      if (hadKey && provider) setSavedProviders((s) => new Set(s).add(provider));
    } else toast.error(r.error ?? "Kaydedilemedi");
  };

  const test = async () => {
    setTesting(true); setTestMsg(null);
    const r = await testAiConnection();
    setTesting(false);
    setTestMsg({ ok: r.ok, text: r.message });
  };

  const saveImageKeys = async () => {
    if (!pexelsKey.trim() && !unsplashKey.trim()) { toast.error("Kaydedilecek bir anahtar girin."); return; }
    setSavingImg(true);
    const patch: Parameters<typeof saveAiSettings>[0] = {};
    if (pexelsKey.trim()) patch.pexelsApiKey = pexelsKey.trim();
    if (unsplashKey.trim()) patch.unsplashApiKey = unsplashKey.trim();
    const r = await saveAiSettings(patch);
    setSavingImg(false);
    if (r.ok) {
      toast.success("Görsel anahtarları kaydedildi");
      if (pexelsKey.trim()) setPexelsSet(true);
      if (unsplashKey.trim()) setUnsplashSet(true);
      setPexelsKey(""); setUnsplashKey("");
    } else toast.error(r.error ?? "Kaydedilemedi");
  };

  return (
    <div className="max-w-2xl space-y-5">
    <div className="space-y-5 rounded-xl border p-5">
      <div className="flex items-center gap-2 text-sm font-medium"><Sparkles className="size-4 text-primary" /> Model Seçimi</div>

      <div className="space-y-1.5">
        <Label>Kullanılacak Model</Label>
        <select className={sel} value={modelId} onChange={(e) => { setModelId(e.target.value); setTestMsg(null); }}>
          <option value="">— Model seçin —</option>
          {models.map((m) => (
            <option key={m.id} value={m.id}>{m.label} · {PROVIDER_LABEL[m.provider] ?? m.provider}</option>
          ))}
        </select>
        {selected && <p className="text-xs text-muted-foreground">Model: <code>{selected.modelId}</code></p>}
      </div>

      {provider && (
        <div className="space-y-1.5">
          <Label className="flex items-center gap-1.5"><KeyRound className="size-3.5" /> {PROVIDER_LABEL[provider]} API Anahtarı</Label>
          <Input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={keySet ? "•••••••••• (kayıtlı — değiştirmek için yeni anahtar girin)" : "API anahtarınızı yapıştırın"} autoComplete="off" />
          <p className="text-xs text-muted-foreground">
            {keySet ? <span className="text-emerald-600">✓ Bu sağlayıcı için anahtar kayıtlı.</span> : "Anahtar henüz kaydedilmedi."} {" "}Anahtar alın: {KEY_HELP[provider]}
          </p>
        </div>
      )}

      {testMsg && (
        <div className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${testMsg.ok ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700" : "border-red-500/30 bg-red-500/10 text-red-700"}`}>
          {testMsg.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : <PlugZap className="mt-0.5 size-4 shrink-0" />}
          <span className="break-words">{testMsg.text}</span>
        </div>
      )}

      <div className="flex items-center gap-2 border-t pt-4">
        <Button onClick={save} disabled={saving}>{saving ? <><Loader2 className="size-4 animate-spin" /> Kaydediliyor…</> : "Kaydet"}</Button>
        <Button variant="outline" onClick={test} disabled={testing || !keySet}>{testing ? <><Loader2 className="size-4 animate-spin" /> Test ediliyor…</> : <><PlugZap className="size-4" /> Bağlantıyı Test Et</>}</Button>
      </div>
      <p className="text-xs text-muted-foreground">Test, <strong>kayıtlı</strong> ayarları kullanır — önce anahtarı kaydedin, sonra test edin.</p>
    </div>

    <div className="space-y-5 rounded-xl border p-5">
      <div className="flex items-center gap-2 text-sm font-medium"><ImageIcon className="size-4 text-primary" /> Blog Görsel Kaynakları</div>
      <p className="text-xs text-muted-foreground">Blog içeriği için görsel arayabileceğiniz sağlayıcıların API anahtarları. Şifreli saklanır ve hiçbir zaman geri gösterilmez.</p>

      <div className="space-y-1.5">
        <Label className="flex items-center gap-1.5"><KeyRound className="size-3.5" /> Pexels API Anahtarı</Label>
        <Input type="password" value={pexelsKey} onChange={(e) => setPexelsKey(e.target.value)} placeholder={pexelsSet ? "•••••••••• (kayıtlı — değiştirmek için yeni anahtar girin)" : "API anahtarınızı yapıştırın"} autoComplete="off" />
        <p className="text-xs text-muted-foreground">
          {pexelsSet ? <span className="text-emerald-600">✓ Kayıtlı.</span> : "Anahtar henüz kaydedilmedi."} {" "}Anahtar alın: pexels.com/api
        </p>
      </div>

      <div className="space-y-1.5">
        <Label className="flex items-center gap-1.5"><KeyRound className="size-3.5" /> Unsplash Access Key</Label>
        <Input type="password" value={unsplashKey} onChange={(e) => setUnsplashKey(e.target.value)} placeholder={unsplashSet ? "•••••••••• (kayıtlı — değiştirmek için yeni anahtar girin)" : "Access Key'inizi yapıştırın"} autoComplete="off" />
        <p className="text-xs text-muted-foreground">
          {unsplashSet ? <span className="text-emerald-600">✓ Kayıtlı.</span> : "Anahtar henüz kaydedilmedi."} {" "}Anahtar alın: unsplash.com/developers
        </p>
      </div>

      <div className="border-t pt-4">
        <Button onClick={saveImageKeys} disabled={savingImg}>{savingImg ? <><Loader2 className="size-4 animate-spin" /> Kaydediliyor…</> : "Görsel Anahtarlarını Kaydet"}</Button>
      </div>
    </div>

    <div className="space-y-5 rounded-xl border p-5">
      <div className="flex items-center gap-2 text-sm font-medium"><KeyRound className="size-4 text-primary" /> AI Ürün Görselleri (fal.ai · Ideogram)</div>
      <p className="text-xs text-muted-foreground">Ürün görseli üretimi (hazır kalıplar, referans görselle düzenleme) ve arka plan silme için fal.ai API anahtarı. Ücret fal.ai hesabınızdan görsel başına düşer. Şifreli saklanır, geri gösterilmez.</p>
      <div className="space-y-1.5">
        <Label className="flex items-center gap-1.5"><KeyRound className="size-3.5" /> fal.ai API Anahtarı</Label>
        <Input type="password" value={falKey} onChange={(e) => setFalKey(e.target.value)} placeholder={falSet ? "•••••••••• (kayıtlı — değiştirmek için yeni anahtar girin)" : "key_id:key_secret biçimindeki anahtarı yapıştırın"} autoComplete="off" />
        <p className="text-xs text-muted-foreground">
          {falSet ? <span className="text-emerald-600">✓ Kayıtlı.</span> : "Anahtar henüz kaydedilmedi."} {" "}Anahtar alın: fal.ai/dashboard/keys
        </p>
        {falMsg && <p className={`text-xs ${falMsg.ok ? "text-emerald-600" : "text-destructive"}`}>{falMsg.text}</p>}
      </div>
      <div className="flex flex-wrap gap-2 border-t pt-4">
        <Button onClick={saveFal} disabled={!!falBusy}>{falBusy === "save" ? <><Loader2 className="size-4 animate-spin" /> Kaydediliyor…</> : "fal.ai Anahtarını Kaydet"}</Button>
        {falSet && <Button variant="outline" onClick={testFal} disabled={!!falBusy}>{falBusy === "test" ? <Loader2 className="size-4 animate-spin" /> : null} Bağlantıyı Test Et</Button>}
      </div>
      <div className="space-y-1.5 border-t pt-4">
        <Label className="flex items-center gap-1.5"><KeyRound className="size-3.5" /> Ideogram API Anahtarı <span className="font-normal text-muted-foreground">(alternatif)</span></Label>
        <p className="text-xs text-muted-foreground">Ideogram: ürünü bozmadan arka plan değiştirme ve görsel üzerinde net yazı üretiminde güçlü. Ücret Ideogram hesabınızdan düşer.</p>
        <Input type="password" value={ideoKey} onChange={(e) => setIdeoKey(e.target.value)} placeholder={ideoSet ? "•••••••••• (kayıtlı — değiştirmek için yeni anahtar girin)" : "Ideogram API anahtarını yapıştırın"} autoComplete="off" />
        <p className="text-xs text-muted-foreground">{ideoSet ? <span className="text-emerald-600">✓ Kayıtlı.</span> : "Anahtar henüz kaydedilmedi."} {" "}Anahtar alın: ideogram.ai/manage-api</p>
        <Button className="mt-2" onClick={saveIdeo} disabled={ideoBusy}>{ideoBusy ? <><Loader2 className="size-4 animate-spin" /> Kaydediliyor…</> : "Ideogram Anahtarını Kaydet"}</Button>
      </div>
    </div>

    <VideoKeysCard elevenlabsSet={!!settings?.elevenlabsKeySet} pixabaySet={!!settings?.pixabayKeySet} />

    <GoogleAdsCard />

    <div className="space-y-5 rounded-xl border p-5">
      <div className="flex items-center gap-2 text-sm font-medium"><KeyRound className="size-4 text-primary" /> AI Görünürlük (Perplexity)</div>
      <p className="text-xs text-muted-foreground">Raporlar &gt; AI Görünürlük ölçümü için Perplexity API anahtarı (atıf/kaynak sinyali). Şifreli saklanır, geri gösterilmez. Gemini görünürlüğü mevcut Gemini anahtarını kullanır.</p>
      <div className="space-y-1.5">
        <Label className="flex items-center gap-1.5"><KeyRound className="size-3.5" /> Perplexity API Anahtarı</Label>
        <Input type="password" value={perplexityKey} onChange={(e) => setPerplexityKey(e.target.value)} placeholder={perplexitySet ? "•••••••••• (kayıtlı — değiştirmek için yeni anahtar girin)" : "API anahtarınızı yapıştırın"} autoComplete="off" />
        <p className="text-xs text-muted-foreground">
          {perplexitySet ? <span className="text-emerald-600">✓ Kayıtlı.</span> : "Anahtar henüz kaydedilmedi."} {" "}Anahtar alın: perplexity.ai/settings/api
        </p>
      </div>
      <div className="border-t pt-4">
        <Button onClick={savePerplexity} disabled={savingPplx}>{savingPplx ? <><Loader2 className="size-4 animate-spin" /> Kaydediliyor…</> : "Perplexity Anahtarını Kaydet"}</Button>
      </div>
    </div>
    </div>
  );
}
