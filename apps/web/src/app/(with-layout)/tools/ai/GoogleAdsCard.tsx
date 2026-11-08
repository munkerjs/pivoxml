"use client";
// Entegrasyonlar > Google Ads: Anahtar Kelime Planlayıcı bağlantısı. Otopilot aranan kelimeleri buradan alır.
import React from "react";
import { toast } from "sonner";
import { Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { GoogleAdsView } from "@velocity/db";
import { connectGoogleAdsAction, disconnectGoogleAdsAction, loadGoogleAdsAction, saveGoogleAdsAction, testGoogleAdsAction } from "./googleAdsActions";

type View = GoogleAdsView & { redirectUri: string | null };

export function GoogleAdsCard() {
  const [view, setView] = React.useState<View | null>(null);
  const [form, setForm] = React.useState({ clientId: "", clientSecret: "", developerToken: "", customerId: "", loginCustomerId: "" });
  const [busy, setBusy] = React.useState(false);
  const load = React.useCallback(async () => {
    const r = await loadGoogleAdsAction().catch(() => null);
    if (r?.ok) { setView(r.data); setForm((f) => ({ ...f, clientId: r.data.clientId, customerId: r.data.customerId, loginCustomerId: r.data.loginCustomerId, clientSecret: "", developerToken: "" })); }
  }, []);
  React.useEffect(() => { void load(); }, [load]);
  const run = async <T,>(fn: () => Promise<{ ok: true; data: T } | { ok: false; error: string }>, done: (d: T) => void) => {
    setBusy(true);
    try { const r = await fn(); if (r.ok) done(r.data); else toast.error(r.error); }
    catch { toast.error("İşlem tamamlanamadı; sayfayı yenileyip tekrar deneyin."); }
    finally { setBusy(false); }
  };
  const field = (key: keyof typeof form, label: string, opts: { secret?: boolean; set?: boolean; placeholder?: string } = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={`ga-${key}`}>{label}</Label>
      <Input id={`ga-${key}`} type={opts.secret ? "password" : "text"} value={form[key]} placeholder={opts.set ? "•••••• (kayıtlı — değiştirmek için yazın)" : opts.placeholder} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </div>
  );
  return (
    <div className="space-y-4 rounded-xl border p-5">
      <div className="flex items-center gap-2 text-sm font-medium"><Search className="size-4 text-primary" /> Google Ads (Anahtar Kelime Planlayıcı)</div>
      <p className="text-xs text-muted-foreground">Otopilot, sitelerin içeriklerini Google&apos;da aranan kelimelere göre hazırlamak için bu bağlantıyı kullanır. Yalnız kelime verisi okunur, reklam hesabınızda değişiklik yapılmaz.</p>
      {view?.redirectUri && <p className="break-all text-xs text-muted-foreground">Google Cloud&apos;da izin verilen yönlendirme adresi: <code>{view.redirectUri}</code></p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {field("clientId", "OAuth İstemci Kimliği")}
        {field("clientSecret", "OAuth Gizli Anahtarı", { secret: true, set: view?.hasSecret })}
        {field("developerToken", "Geliştirici Anahtarı (varsa)", { secret: true, set: view?.hasDeveloperToken })}
        {field("customerId", "Google Ads Müşteri Kimliği", { placeholder: "123-456-7890" })}
        {field("loginCustomerId", "Yönetici Hesap Kimliği (varsa)")}
      </div>
      <p className="text-xs">{view?.connected ? <span className="text-emerald-600">✓ Google hesabı bağlı.</span> : <span className="text-muted-foreground">Google hesabı bağlı değil.</span>}{view?.lastError && <span className="ml-2 text-destructive">{view.lastError}</span>}</p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => run(() => saveGoogleAdsAction(form), () => { toast.success("Kaydedildi."); void load(); })}>{busy && <Loader2 className="size-4 animate-spin" />} Kaydet</Button>
        <Button variant="outline" disabled={busy || !view?.hasSecret} onClick={() => run(connectGoogleAdsAction, (url) => { window.location.href = url; })}>Google ile bağlan</Button>
        {view?.connected && <Button variant="outline" disabled={busy} onClick={() => run(testGoogleAdsAction, (n) => toast.success(`Bağlantı çalışıyor: ${n} kelime fikri geldi.`))}>Bağlantıyı Test Et</Button>}
        {view?.connected && <Button variant="outline" disabled={busy} onClick={() => run(disconnectGoogleAdsAction, () => { toast.success("Bağlantı kaldırıldı."); void load(); })}>Bağlantıyı kaldır</Button>}
      </div>
    </div>
  );
}
