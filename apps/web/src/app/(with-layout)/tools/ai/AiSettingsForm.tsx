"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Sparkles, KeyRound, PlugZap, CheckCircle2 } from "lucide-react";
import type { TenantAiSettingsView } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveAiSettings, testAiConnection, type AiModelOption } from "./actions";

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

  return (
    <div className="max-w-2xl space-y-5 rounded-xl border p-5">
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
  );
}
