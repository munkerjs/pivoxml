"use client";
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, PlugZap, Save, CheckCircle2, XCircle } from "lucide-react";
import type { ChannelType } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { MpProviderMeta } from "@/lib/marketplace/registry";
import { testMarketplaceInput, createMarketplace, type MarketplaceInput } from "../actions";

/** Sağlayıcıdan bağımsız pazaryeri bağlama formu — kimlik alan etiketleri MpProviderMeta'dan gelir. */
export function ConnectMarketplaceForm({ meta }: { meta: MpProviderMeta }) {
  const router = useRouter();
  const [f, setF] = React.useState({ name: meta.label, sellerId: "", apiKey: "", apiSecret: "", testMode: false });
  const [busy, setBusy] = React.useState<"test" | "save" | null>(null);
  const [testResult, setTestResult] = React.useState<{ ok: boolean; error?: string } | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => { setF((s) => ({ ...s, [k]: e.target.value })); setTestResult(null); };

  const keyRequired = meta.apiKeyRequired !== false; // false → sağlayıcının tek gizli anahtarı var (yalnız secret alanı)
  const input = (): MarketplaceInput => ({ name: f.name, type: meta.key as ChannelType, sellerId: f.sellerId, apiKey: keyRequired ? f.apiKey : "", apiSecret: f.apiSecret, testMode: f.testMode });
  const valid = f.name.trim() && (!meta.sellerIdRequired || f.sellerId.trim()) && (!keyRequired || f.apiKey.trim()) && f.apiSecret.trim();

  const test = async () => {
    if (!valid) { toast.error("Zorunlu alanları doldurun."); return; }
    setBusy("test");
    const r = await testMarketplaceInput(input());
    setBusy(null); setTestResult(r);
    if (r.ok) toast.success("Bağlantı başarılı ✅"); else toast.error(r.error ?? "Bağlantı hatası");
  };

  const save = async () => {
    if (!valid) { toast.error("Zorunlu alanları doldurun."); return; }
    setBusy("save");
    const r = await createMarketplace(input());
    setBusy(null);
    if (r.ok && r.id) { toast.success(`${meta.label} bağlandı 🎉`); router.push(`/marketplaces/${r.id}`); }
    else toast.error(r.error ?? "Kaydedilemedi");
  };

  return (
    <div className="space-y-4">
      <Field label="Hesap Adı *"><Input value={f.name} onChange={set("name")} placeholder={`Ör. ${meta.label} Mağazam`} /></Field>

      <div className="flex items-center justify-between rounded-lg border p-3">
        <div>
          <div className="text-sm font-medium">{meta.testModeLabel}</div>
          <p className="text-xs text-muted-foreground">{meta.testModeHelp}</p>
        </div>
        <Switch checked={f.testMode} onCheckedChange={(v) => { setF((s) => ({ ...s, testMode: v })); setTestResult(null); }} />
      </div>

      <Field label={`${meta.sellerIdLabel}${meta.sellerIdRequired ? " *" : ""}`}><Input value={f.sellerId} onChange={set("sellerId")} className="font-mono" /></Field>
      {keyRequired ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={`${meta.apiKeyLabel} *`}><Input value={f.apiKey} onChange={set("apiKey")} className="font-mono" autoComplete="off" /></Field>
          <Field label={`${meta.apiSecretLabel} *`}><Input type="password" value={f.apiSecret} onChange={set("apiSecret")} className="font-mono" autoComplete="new-password" /></Field>
        </div>
      ) : (
        <Field label={`${meta.apiSecretLabel} *`}><Input type="password" value={f.apiSecret} onChange={set("apiSecret")} className="font-mono" autoComplete="new-password" /></Field>
      )}

      {testResult && (
        <div className={`flex items-start gap-2 rounded-md border p-3 text-sm ${testResult.ok ? "border-emerald-500/40 bg-emerald-500/5 text-emerald-700" : "border-destructive/40 bg-destructive/5 text-destructive"}`}>
          {testResult.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : <XCircle className="mt-0.5 size-4 shrink-0" />}
          <span>{testResult.ok ? "Bağlantı doğrulandı — kaydedebilirsiniz." : testResult.error}</span>
        </div>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={test} disabled={busy !== null}>
          {busy === "test" ? <Loader2 className="size-4 animate-spin" /> : <PlugZap className="size-4" />} Bağlantıyı Test Et
        </Button>
        <Button onClick={save} disabled={busy !== null}>
          {busy === "save" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">API bilgileri şifrelenerek saklanır ve bir daha görüntülenmez.</p>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;
}
