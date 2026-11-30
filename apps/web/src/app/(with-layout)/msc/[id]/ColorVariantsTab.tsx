"use client";
// Ürün detayı > Renk varyantları: bu ürünün diğer renkleri. Üç durum:
//  - Otomatik (kayıt yok): sitede Pivomart addan eşleştirir (aynı marka + tek renk kelimesi farkı + ortak kategori),
//  - Elle grup: buradaki liste sitede AYNEN görünür (otomatik eşleştirmeyi ezer),
//  - Eşleştirmeye katma: sitede bu üründe renk kutucuğu hiç çıkmaz.
// Sekme kartın <form>'u İÇİNDE: her düğme type="button" OLMALI (yoksa tıklama kartı kaydedip senkron başlatır).
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Ban, Loader2, Palette, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/lib/confirm";
import { swatchHex } from "@/lib/colorVariants/match";
import { ColorGroupEditor, pushSummary, type EditorMember } from "../variants/ColorGroupEditor";
import { clearCardColor, excludeCardColor, getCardColorState, type CardColorState } from "../variants/actions";
import { ColorCopyButton } from "./ColorCopyDialog";
import { VariablePublishPanel } from "./VariablePublishPanel";

export function ColorVariantsTab({ mscId, name, sku, image }: { mscId: string; name: string; sku: string | null; image: string | null }) {
  const [st, setSt] = React.useState<CardColorState | null>(null);
  const [editing, setEditing] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    try { setSt(await getCardColorState(mscId)); } catch { setSt({ ok: false, error: "Okunamadı.", mode: "auto", groupKey: null, members: [], guess: "", suggestions: [] }); }
  }, [mscId]);
  React.useEffect(() => { void load(); }, [load]);

  if (!st) return <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</div>;
  if (!st.ok) return <p className="py-6 text-sm text-destructive">{st.error}</p>;

  const self: EditorMember = { mscId, name, sku, image, color: st.guess, hex: null };
  const initial: EditorMember[] = st.mode === "group"
    ? st.members.map((m) => ({ mscId: m.mscId, name: m.name, sku: m.sku, image: m.image, stock: m.stock, color: m.color, hex: m.hex }))
    : [self];

  const run = async (fn: () => Promise<{ ok: true; push: { sites: number; written: number; failed: number; errors: string[] } } | { ok: false; error: string }>, msg: string) => {
    setBusy(true);
    try {
      const r = await fn();
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(`${msg} ${pushSummary(r.push)}`);
      setEditing(false); await load();
    } catch { toast.error("Kaydedilemedi."); }
    finally { setBusy(false); }
  };
  const toAuto = async () => {
    if (!(await confirmDialog({ title: "Otomatiğe döndür", text: st.mode === "group" ? "Bu ürün elle kurulan renk grubundan çıkarılır; sitede renkleri yeniden addan otomatik bulunur." : "Bu ürün yeniden addan otomatik eşleştirilir.", confirmText: "Döndür" }))) return;
    await run(() => clearCardColor(mscId), "Otomatik eşleştirmeye döndü.");
  };
  const toNone = async () => {
    if (!(await confirmDialog({ title: "Renk eşleştirmesine katma", text: "Sitede bu ürünün sayfasında renk seçenekleri hiç gösterilmez; diğer ürünlerin kutucuklarında da bu ürün çıkmaz.", confirmText: "Katma" }))) return;
    await run(() => excludeCardColor(mscId), "Ürün renk eşleştirmesinden çıkarıldı.");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-semibold"><Palette className="size-4" /> Renk varyantları</h3>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Sitede ürün sayfasında aynı ürünün diğer renkleri kutucuk olarak görünür (Pivomart ≥0.2.38). Elle grup kurmazsanız tema
            renkleri addan otomatik bulur. Görünüm ve aç/kapa: <Link href="/msc/variants" className="underline">Ürünler &gt; Ürün Varyantları</Link>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <ColorCopyButton mscId={mscId} onDone={() => void load()} />
        <div className="flex rounded-md border p-0.5 text-sm" role="radiogroup" aria-label="Renk eşleştirme türü">
          {([["auto", "Otomatik"], ["group", "Elle grup"], ["none", "Katma"]] as const).map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={(editing ? "group" : st.mode) === k} disabled={busy}
              onClick={() => { if (k === "group") setEditing(true); else if (k === "auto" && st.mode !== "auto") void toAuto(); else if (k === "none" && st.mode !== "none") void toNone(); else setEditing(false); }}
              className={`rounded px-3 py-1.5 transition ${(editing ? "group" : st.mode) === k ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>{l}</button>
          ))}
        </div>
        </div>
      </div>

      {(editing || st.mode === "group") ? (
        <ColorGroupEditor key={st.groupKey ?? "new"} groupKey={st.groupKey} anchorId={mscId} initial={initial}
          suggestions={st.suggestions}
          onSaved={() => { setEditing(false); void load(); }}
          onCancel={st.mode === "group" ? undefined : () => setEditing(false)} />
      ) : st.mode === "none" ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/40 p-4 text-sm">
          <Ban className="size-5 text-muted-foreground" />
          <span className="flex-1">Bu ürün renk eşleştirmesine katılmıyor; sitede renk seçenekleri gösterilmez.</span>
          <Button type="button" size="sm" variant="outline" onClick={toAuto} disabled={busy}>Otomatiğe döndür</Button>
        </div>
      ) : (
        <div className="space-y-3 rounded-lg border p-4 text-sm">
          <p className="flex items-center gap-2 font-medium"><Wand2 className="size-4" /> Otomatik: sitede addan eşleştirilir</p>
          {st.suggestions.length ? (
            <>
              <p className="text-muted-foreground">Bu ürünün adından bulunan diğer renkler (aynı marka, adı yalnız renkte farklı). Sitede ortak kategorideki ve yayındaki olanlar kutucuk olarak görünür:</p>
              <ul className="flex flex-wrap gap-2">
                <Chip color={st.guess} current />
                {st.suggestions.map((s) => <Chip key={s.id} color={s.color} title={s.name} />)}
              </ul>
              <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)}>Bunlarla elle grup kur (düzenleyerek)</Button>
            </>
          ) : (
            <p className="text-muted-foreground">Adından eşleşen başka renk bulunamadı{st.guess ? ` (bu ürünün rengi: ${st.guess})` : " (adında renk yok)"}. İsterseniz elle grup kurun: &quot;Elle grup&quot; → Ürün ekle.</p>
          )}
        </div>
      )}
      {st.mode === "group" && st.groupKey && !editing && (
        <VariablePublishPanel groupKey={st.groupKey} memberCount={st.members.filter((m) => !m.deleted && m.color.trim()).length} />
      )}
    </div>
  );
}

function Chip({ color, current, title }: { color: string; current?: boolean; title?: string }) {
  const hex = swatchHex(color);
  return (
    <li title={title} className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${current ? "border-primary font-medium" : ""}`}>
      <span className="size-3 rounded-full border" style={{ background: hex ?? "transparent" }} />
      {color || "—"}{current && " (bu ürün)"}
    </li>
  );
}
