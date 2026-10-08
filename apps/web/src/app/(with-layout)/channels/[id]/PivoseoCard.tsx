"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PIVOSEO_FIELD_OPTIONS, PIVOSEO_ALL_FIELDS, PIVOSEO_SAFE_FIELDS } from "@/lib/channels/pivoseoFields";
import { getSitePivoseoStatus, setSitePivoseoFields } from "./actions";

type Status = { detected: boolean | null; checkedAt: string | null; fields: string[]; restricted: boolean };

/** Site > Ayarlar: PivoSEO Companion kuruluysa pivoxml'in MEVCUT ürünlerde güncellemeye devam edeceği alanlar.
 *  Seçilmeyen alanlar PivoSEO'ya kalır. Varsayılan: hepsi seçili (pivoxml her şeyi günceller). */
export function PivoseoCard({ channelId }: { channelId: string }) {
  const [st, setSt] = React.useState<Status | null>(null);
  const [sel, setSel] = React.useState<Set<string>>(new Set(PIVOSEO_ALL_FIELDS));
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async (refresh: boolean) => {
    setBusy(true);
    try {
      const r = await getSitePivoseoStatus(channelId, refresh);
      if (r.ok) {
        const fields = r.fields ?? PIVOSEO_ALL_FIELDS;
        setSt({ detected: r.detected ?? null, checkedAt: r.checkedAt ?? null, fields, restricted: !!r.restricted });
        setSel(new Set(fields));
      } else toast.error(r.error ?? "Durum alınamadı");
    } finally { setBusy(false); }
  }, [channelId]);
  React.useEffect(() => { load(false); }, [load]);

  const dirty = !!st && (sel.size !== st.fields.length || st.fields.some((f) => !sel.has(f)));
  const toggle = (k: string) => setSel((prev) => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const save = async () => {
    setBusy(true);
    try {
      const r = await setSitePivoseoFields(channelId, [...sel]);
      if (r.ok) { toast.success("PivoSEO alan seçimi kaydedildi"); await load(false); }
      else toast.error(r.error ?? "Kaydedilemedi");
    } finally { setBusy(false); }
  };

  const badge = st == null ? null
    : st.detected === true ? <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">Kurulu</Badge>
    : st.detected === false ? <Badge variant="secondary">Kurulu değil</Badge>
    : <Badge variant="outline">Kontrol edilemedi</Badge>;
  const groups: { id: "ticari" | "icerik"; title: string }[] = [{ id: "ticari", title: "Ticari" }, { id: "icerik", title: "İçerik / SEO" }];
  const leftToPivoseo = PIVOSEO_FIELD_OPTIONS.filter((f) => !sel.has(f.key)).map((f) => f.label);

  return (
    <div className="border-t pt-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <p className="text-sm font-medium">PivoSEO Companion</p>
          {badge}
        </div>
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => load(true)}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yeniden kontrol et
        </Button>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Sitede PivoSEO Companion kuruluysa pivoxml, sitedeki <strong>mevcut ürünlerde</strong> yalnız aşağıda işaretli alanları günceller;
        işareti kaldırdığınız alanlar PivoSEO&apos;ya bırakılır. Varsayılan olarak hepsi işaretlidir (pivoxml her şeyi yönetir). Ürün kartındaki &quot;İçerik sahibi&quot; ayarı bu site ayarının önüne geçer. pivoxml&apos;in tam yönettiği ürünlere PivoSEO&apos;nun tanıdığı bir işaret yazılır.
      </p>
      {st?.checkedAt && <p className="mt-1 text-[11px] text-muted-foreground">Son kontrol: {new Date(st.checkedAt).toLocaleString("tr-TR")}</p>}

      <div className="mt-3 space-y-3 rounded-md border p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm">pivoxml&apos;in güncellemeye devam edeceği alanlar</p>
          <div className="flex gap-1">
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setSel(new Set(PIVOSEO_ALL_FIELDS))}>Tümü</Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setSel(new Set(PIVOSEO_SAFE_FIELDS))}>Yalnız fiyat/stok/ağırlık/ölçü</Button>
          </div>
        </div>
        {groups.map((g) => (
          <div key={g.id}>
            <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{g.title}</p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
              {PIVOSEO_FIELD_OPTIONS.filter((f) => f.group === g.id).map((f) => (
                <label key={f.key} className="flex cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4 accent-primary" checked={sel.has(f.key)} disabled={busy || st == null} onChange={() => toggle(f.key)} />
                  {f.label}
                </label>
              ))}
            </div>
          </div>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <p className="text-xs text-muted-foreground">
            {leftToPivoseo.length ? <>PivoSEO&apos;ya bırakılan: <strong>{leftToPivoseo.join(", ")}</strong></> : "Tüm alanlar pivoxml tarafından güncellenir."}
          </p>
          <Button type="button" size="sm" onClick={save} disabled={busy || !dirty}>{busy ? "Kaydediliyor…" : "Kaydet"}</Button>
        </div>
      </div>
      {st && st.restricted && <p className="mt-2 text-xs text-amber-700">Şu an korumada: işaretsiz alanlar bu sitede pivoxml tarafından değiştirilmiyor.</p>}
      {st && !st.restricted && st.fields.length < PIVOSEO_ALL_FIELDS.length && st.detected !== true && (
        <p className="mt-2 text-xs text-muted-foreground">Sitede PivoSEO Companion bulunmadığı için seçim şu an uygulanmıyor; eklenti kurulunca otomatik devreye girer.</p>
      )}
    </div>
  );
}
