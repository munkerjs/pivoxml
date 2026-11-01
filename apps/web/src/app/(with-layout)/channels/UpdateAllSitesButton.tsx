"use client";
// Siteler: tüm App Password'lü WooCommerce sitelerinde Velocity eklentisi + temasını en son sürüme getir (sürüm-kapılı;
// güncel olana dokunulmaz). Sonuç site başına listelenir.
import React from "react";
import { toast } from "sonner";
import { DownloadCloud, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/lib/confirm";
import { updateAllSites } from "../marketing/store-builder/actions";

export function UpdateAllSitesButton() {
  const [busy, setBusy] = React.useState(false);
  const [res, setRes] = React.useState<{ name: string; ok: boolean; detail: string }[] | null>(null);
  const run = async () => {
    if (!(await confirmDialog({ title: "Tüm siteler güncellensin mi?", text: "App Password ile bağlı tüm sitelerde Velocity eklentisi ve sitenin kendi teması (Pivomart ya da Velocity) en son sürüme güncellenir. Zaten güncel olanlara ve Pivomart alt temasına dokunulmaz. Her site birkaç saniye–1 dakika sürebilir.", confirmText: "Güncelle" }))) return;
    setBusy(true);
    try {
      const r = await updateAllSites();
      setRes(r.results);
      const bad = r.results.filter((x) => !x.ok).length;
      if (bad) toast.warning(`${r.results.length - bad} site güncel, ${bad} sitede sorun var.`); else toast.success("Tüm siteler güncel.");
    } catch { toast.error("Güncelleme başlatılamadı."); } finally { setBusy(false); }
  };
  return (
    <div className="mb-4 space-y-2">
      <Button size="sm" variant="outline" onClick={run} disabled={busy}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <DownloadCloud className="size-4" />} Tüm sitelerde eklenti + temayı güncelle
      </Button>
      {res && (
        <ul className="space-y-0.5 text-xs">
          {res.map((r) => <li key={r.name} className={r.ok ? "text-muted-foreground" : "text-destructive"}>{r.ok ? "✓" : "✗"} {r.name} — {r.detail}</li>)}
        </ul>
      )}
    </div>
  );
}
