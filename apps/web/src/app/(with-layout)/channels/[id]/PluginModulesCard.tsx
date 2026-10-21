"use client";
// Site > Ayarlar: Velocity eklentisinde çalışan modüller. Checkout'u başka eklentilerle (Hezarfen vb.) özelleştirilmiş
// sitelerde yalnız güvenli modüller (Ücretsiz Kargo, Fiyat Sorunuz) açık tutulur; diğerleri sepete/checkout'a dokunmaz.
import React from "react";
import { toast } from "sonner";
import { Loader2, Puzzle, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { confirmDialog } from "@/lib/confirm";
import { getPluginModules, setPluginModules, type PluginModulesState } from "./pluginModuleActions";

export function PluginModulesCard({ channelId }: { channelId: string }) {
  const [st, setSt] = React.useState<PluginModulesState | null>(null);
  const [busy, setBusy] = React.useState<string | null>("load");

  const load = React.useCallback(async () => {
    setBusy("load");
    try { setSt(await getPluginModules(channelId)); }
    catch { setSt({ ok: false, error: "Durum alınamadı.", installed: false, supported: false, items: [] }); }
    finally { setBusy(null); }
  }, [channelId]);
  React.useEffect(() => { load(); }, [load]);

  const toggle = async (key: string, on: boolean) => {
    setBusy(key);
    try {
      const r = await setPluginModules(channelId, { [key]: on });
      setSt(r);
      if (r.ok) toast.success(`${r.items.find((i) => i.key === key)?.label ?? "Modül"} ${on ? "açıldı" : "kapatıldı"}`);
      else toast.error(r.error ?? "Kaydedilemedi");
    } finally { setBusy(null); }
  };

  const unsafeOn = (st?.items ?? []).filter((m) => !m.safeDefault && m.enabled);
  const safeMode = async () => {
    if (!unsafeOn.length) return;
    if (!(await confirmDialog({ title: "Güvenli moda alınsın mı?", text: `Sepete/checkout'a ve görünüme dokunan ${unsafeOn.length} modül kapatılacak (${unsafeOn.map((m) => m.label).join(", ")}). Ücretsiz Kargo ve Fiyat Sorunuz açık kalır.`, confirmText: "Güvenli moda al" }))) return;
    setBusy("safe");
    try {
      const r = await setPluginModules(channelId, Object.fromEntries(unsafeOn.map((m) => [m.key, false])));
      setSt(r);
      if (r.ok) toast.success("Güvenli moda alındı"); else toast.error(r.error ?? "Kaydedilemedi");
    } finally { setBusy(null); }
  };

  return (
    <div className="rounded-lg border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold"><Puzzle className="size-4" /> Eklenti Modülleri</h3>
          <p className="mt-1 max-w-2xl text-xs text-muted-foreground">Velocity eklentisinin bu sitede hangi özellikleri çalıştıracağı. Checkout&apos;u başka eklentilerle (ör. Hezarfen) özelleştirilmiş sitelerde sepete/checkout&apos;a dokunan modülleri kapalı tutun; Ücretsiz Kargo yalnız kargo ücretini sıfırlar, checkout alanlarına dokunmaz.</p>
        </div>
        <div className="flex gap-2">
          {st?.supported && unsafeOn.length > 0 && <Button size="sm" variant="outline" onClick={safeMode} disabled={!!busy}>{busy === "safe" ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />} Güvenli moda al</Button>}
          <Button size="sm" variant="outline" onClick={load} disabled={!!busy}>{busy === "load" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yenile</Button>
        </div>
      </div>

      {!st ? null : !st.ok && !st.installed ? (
        <p className="mt-3 text-sm text-destructive">{st.error}</p>
      ) : !st.installed ? (
        <p className="mt-3 text-sm text-muted-foreground">Bu sitede Velocity eklentisi kurulu değil. Kurduğunuzda checkout&apos;a dokunan modüller kapalı başlar (Velocity teması kullanılmıyorsa); buradan ihtiyacınız olanı açarsınız.</p>
      ) : !st.supported ? (
        <p className="mt-3 text-sm text-[var(--sev-warning-fg)]">Eklenti sürümü {st.version ?? "?"} modül yönetimini desteklemiyor — Tasarım sekmesindeki “Uzaktan Güncelle” ile 0.62.0 veya üzerine güncelleyin.</p>
      ) : (
        <>
          {st.safeModeInstall && (
            <p className="mt-3 flex items-center gap-1.5 rounded-md bg-[var(--sev-success-soft)] px-3 py-2 text-xs text-[var(--sev-success-fg)]"><ShieldCheck className="size-4 shrink-0" /> Bu site güvenli modda kuruldu: checkout&apos;a ve görünüme dokunan modüller varsayılan olarak kapalı.</p>
          )}
          {!st.ok && st.error && <p className="mt-3 text-sm text-destructive">{st.error}</p>}
          <ul className="mt-3 divide-y rounded-md border">
            {st.items.map((m) => (
              <li key={m.key} className="flex items-start justify-between gap-4 px-3 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm font-medium">{m.label}{m.safeDefault && <Badge variant="outline" className="h-4 px-1 text-[10px]">güvenli</Badge>}</div>
                  <p className="text-xs text-muted-foreground">{m.description}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {busy === m.key && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
                  <Switch checked={m.enabled} disabled={!!busy} onCheckedChange={(v) => toggle(m.key, v)} aria-label={m.label} />
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-muted-foreground">Eklenti {st.version}. Değişiklik sitede anında geçerli olur.</p>
        </>
      )}
    </div>
  );
}
