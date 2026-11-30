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
  const [anchor, setAnchor] = React.useState("");

  const load = React.useCallback(async () => {
    try {
      const s = await getVariableGroupState(groupKey);
      setSt(s); setTitle((t) => t || s.suggestedTitle);
      setChannelId((c) => c || s.sites.find((x) => !s.parents.some((p) => p.channelId === x.channelId))?.channelId || s.sites[0]?.channelId || "");
    } catch { setSt({ ok: false, error: "Okunamadı.", suggestedTitle: "", sites: [], parents: [], separate: {}, redirects: {} }); }
  }, [groupKey]);
  React.useEffect(() => { void load(); }, [load, memberCount]);

  if (!st) return null;
  if (!st.ok) return <p className="text-sm text-destructive">{st.error}</p>;

  const existing = st.parents.find((p) => p.channelId === channelId);
  const separate = st.separate[channelId] ?? [];
  const converting = separate.length > 0;
  // Ana renk: grup bu sitede zaten tek ürünse gerekmez (kalan ayrı ürünler o ürüne katılır).
  const needAnchor = converting && !existing;
  const anchorId = needAnchor ? (separate.some((x) => x.mscId === anchor) ? anchor : separate[0].mscId) : null;
  const anchorRow = separate.find((x) => x.mscId === anchorId);
  const others = separate.filter((x) => x.mscId !== anchorId);
  const hasRedirect = !!st.redirects[channelId];
  const publish = async () => {
    if (!title.trim()) { toast.error("Ürün adını yazın."); return; }
    if (converting) {
      const text = [
        needAnchor ? `"${anchorRow?.color}" renginin sitedeki ürünü "${title.trim()}" adıyla tek ürüne çevrilecek; adresi ve Google'daki yeri korunur.` : `Ayrı ürünler sitedeki "${existing?.title}" ürününe seçenek olarak katılacak.`,
        `${memberCount} rengin her biri kendi fiyatı ve stoğuyla seçenek olur.`,
        others.length ? `Şu renklerin eski ürünleri taslağa alınacak ve eski linkleri yeni ürüne yönlenecek: ${others.map((x) => x.color).join(", ")}.` : "",
        others.length && !hasRedirect ? "Bu sitedeki eklenti eski: yönlendirme eklenti 0.76.0'a güncellenince başlar, o zamana kadar eski linkler 'bulunamadı' verir." : "",
      ].filter(Boolean).join(" ");
      if (!(await confirmDialog({ title: "Ayrı ürünleri tek ürüne dönüştür", text, confirmText: "Dönüştür" }))) return;
    } else if (!existing && !(await confirmDialog({
      title: "Sitede tek ürün olarak yayınla",
      text: `Sitede "${title.trim()}" adlı tek bir ürün açılacak; ${memberCount} rengin her biri kendi fiyatı ve stoğuyla seçenek olacak. Ürün hemen yayında olur.`,
      confirmText: "Yayınla",
    }))) return;
    setBusy(true);
    try {
      const r = await publishColorGroupAsVariable(groupKey, channelId, title, converting ? (anchorId ?? separate[0].mscId) : null);
      if (!r.ok) { toast.error(r.error ?? "Yayınlanamadı."); return; }
      const parts = [r.created ? `${r.created} renk eklendi` : "", r.updated ? `${r.updated} renk güncellendi` : "", r.retired ? `${r.retired} eski ürün yönlendirildi` : ""].filter(Boolean).join(", ");
      toast.success(`Sitede tek ürün olarak ${converting ? "dönüştürüldü" : existing ? "güncellendi" : "yayınlandı"}${parts ? ` (${parts})` : ""}.`);
      if (r.warnings?.length) toast.warning(r.warnings.join(" · "));
      await load();
    } catch { toast.error("Yayınlanamadı."); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-3 rounded-lg border p-4 text-sm">
      <p className="flex items-center gap-2 font-medium"><Layers className="size-4" /> Sitede tek ürün olarak yayınla (renk seçenekli)</p>
      <p className="text-muted-foreground">Gruptaki renkler sitede tek bir ürün sayfasında seçenek olur. Her renk kendi fiyatı, stoğu, stok kodu ve görseliyle
        gider; fiyat/stok değişiklikleri o rengin seçeneğine yazılır. Renkler sitede zaten ayrı ürünlerse tek ürüne dönüştürülür.</p>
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
          {needAnchor && (
            <label className="space-y-1">
              <span className="text-xs font-medium">Sayfası kalacak renk</span>
              <select value={anchorId ?? ""} onChange={(e) => setAnchor(e.target.value)} className="h-9 rounded-md border bg-background px-2">
                {separate.map((x) => <option key={x.mscId} value={x.mscId}>{x.color}</option>)}
              </select>
            </label>
          )}
          <Button type="button" onClick={publish} disabled={busy}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Layers className="size-4" />} {converting ? "Ayrı ürünleri tek ürüne dönüştür" : existing ? "Sitede güncelle" : "Tek ürün olarak yayınla"}
          </Button>
        </div>
      )}
      {converting && memberCount >= 2 && (
        <div className="space-y-1 rounded-md bg-muted/50 p-3 text-xs">
          <p>Bu sitede şu renkler şu an ayrı ürün: {separate.map((x) => x.color).join(", ")}.</p>
          {needAnchor && <p>Seçtiğiniz rengin sayfası kalır (adresi, Google sırası ve yorumları korunur) ve tüm renkler onun seçeneği olur.</p>}
          {others.length > 0 && <p>Diğer renklerin eski ürünleri taslağa alınır, eski linkleri yeni ürüne yönlenir (301).</p>}
          {others.length > 0 && !hasRedirect && (
            <p className="text-amber-700 dark:text-amber-400">Bu sitedeki Velocity eklentisi yönlendirmeyi bilmiyor. Eski linkler, eklenti 0.76.0&apos;a güncellenince
              yönlenmeye başlar (Site &gt; Tasarım &gt; Sürüm). Önce eklentiyi güncellemeniz önerilir.</p>
          )}
        </div>
      )}
    </div>
  );
}
