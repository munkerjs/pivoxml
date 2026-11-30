"use client";
// Renk grubu → sitede TEK ürün (WooCommerce varyasyonlu ürün, 0209). Her renk kartı bir varyasyon olur: kendi fiyatı, stoğu,
// stok kodu ve görseli. Kartın <form>'u İÇİNDE: her düğme type="button".
import React from "react";
import { toast } from "sonner";
import { ExternalLink, Layers, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmDialog } from "@/lib/confirm";
import { getVariableGroupState, publishColorGroupAsVariable, type VariableGroupState } from "../variants/actions";

export function VariablePublishPanel({ groupKey, memberCount }: { groupKey: string; memberCount: number }) {
  const [st, setSt] = React.useState<VariableGroupState | null>(null);
  const [title, setTitle] = React.useState("");
  const [channelId, setChannelId] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      const s = await getVariableGroupState(groupKey);
      setSt(s); setTitle((t) => t || s.suggestedTitle);
      setChannelId((c) => c || s.sites.find((x) => !s.parents.some((p) => p.channelId === x.channelId))?.channelId || s.sites[0]?.channelId || "");
    } catch { setSt({ ok: false, error: "Okunamadı.", suggestedTitle: "", sites: [], parents: [], blocked: {} }); }
  }, [groupKey]);
  React.useEffect(() => { void load(); }, [load, memberCount]);

  if (!st) return null;
  if (!st.ok) return <p className="text-sm text-destructive">{st.error}</p>;

  const existing = st.parents.find((p) => p.channelId === channelId);
  const blocked = st.blocked[channelId] ?? [];
  const publish = async () => {
    if (!title.trim()) { toast.error("Ürün adını yazın."); return; }
    if (!existing && !(await confirmDialog({
      title: "Sitede tek ürün olarak yayınla",
      text: `Sitede "${title.trim()}" adlı tek bir ürün açılacak; ${memberCount} rengin her biri kendi fiyatı ve stoğuyla seçenek olacak. Ürün hemen yayında olur.`,
      confirmText: "Yayınla",
    }))) return;
    setBusy(true);
    try {
      const r = await publishColorGroupAsVariable(groupKey, channelId, title);
      if (!r.ok) { toast.error(r.error ?? "Yayınlanamadı."); return; }
      const parts = [r.created ? `${r.created} renk eklendi` : "", r.updated ? `${r.updated} renk güncellendi` : ""].filter(Boolean).join(", ");
      toast.success(`Sitede tek ürün olarak ${existing ? "güncellendi" : "yayınlandı"}${parts ? ` (${parts})` : ""}.`);
      if (r.warnings?.length) toast.warning(r.warnings.join(" · "));
      await load();
    } catch { toast.error("Yayınlanamadı."); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-3 rounded-lg border p-4 text-sm">
      <p className="flex items-center gap-2 font-medium"><Layers className="size-4" /> Sitede tek ürün olarak yayınla (renk seçenekli)</p>
      <p className="text-muted-foreground">Gruptaki renkler sitede tek bir ürün sayfasında seçenek olur. Her renk kendi fiyatı, stoğu, stok kodu ve görseliyle
        gider; fiyat/stok değişiklikleri o rengin seçeneğine yazılır. Şimdilik yalnız sitede henüz ayrı ürün olarak yayında olmayan gruplar için.</p>
      {st.parents.length > 0 && (
        <ul className="space-y-1">
          {st.parents.map((p) => (
            <li key={p.channelId} className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{p.channelName}:</span> {p.title}
              {p.wooProductId && p.storeUrl && (
                <a href={`${p.storeUrl.replace(/\/$/, "")}/?p=${p.wooProductId}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline">
                  sitede gör <ExternalLink className="size-3" />
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
      {st.sites.length === 0 ? (
        <p className="text-muted-foreground">Bağlı WooCommerce mağaza sitesi yok.</p>
      ) : memberCount < 2 ? (
        <p className="text-muted-foreground">Tek ürün yayını için grupta en az 2 renk olmalı.</p>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <label className="space-y-1">
            <span className="text-xs font-medium">Site</span>
            <select value={channelId} onChange={(e) => setChannelId(e.target.value)} className="h-9 rounded-md border bg-background px-2">
              {st.sites.map((s) => <option key={s.channelId} value={s.channelId}>{s.name}</option>)}
            </select>
          </label>
          <label className="min-w-[16rem] flex-1 space-y-1">
            <span className="text-xs font-medium">Sitedeki ürün adı {existing && "(boş bırakırsanız değişmez)"}</span>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ör. Posca Kalem 0.7" />
          </label>
          <Button type="button" onClick={publish} disabled={busy || blocked.length > 0}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Layers className="size-4" />} {existing ? "Sitede güncelle" : "Tek ürün olarak yayınla"}
          </Button>
        </div>
      )}
      {blocked.length > 0 && (
        <p className="text-amber-700 dark:text-amber-400">Bu sitede şu renkler zaten ayrı ürün olarak yayında: {blocked.join(", ")}. Ayrı ürünleri tek ürüne
          dönüştürme sonraki adımda gelecek; şimdilik başka bir site seçin.</p>
      )}
    </div>
  );
}
