"use client";
// Ad Yazım Önerileri: "Eddıng → Edding yapayım mı?" — kelime bazında gruplanmış öneriler; tek tek ya da toplu
// onayla / yoksay. Onay kart adını düzeltir ve sözlüğe ekler (XML sonraki turda geri bozmaz).
import type { NameCaseSuggestion } from "@velocity/db";
import React from "react";
import { toast } from "sonner";
import { Check, Loader2, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { confirmDialog } from "@/lib/confirm";
import { approveNameCaseFixes, ignoreNameCase, loadNameCaseSuggestions, unignoreNameCase } from "./actions";

const REASON: Record<NameCaseSuggestion["reasons"][number], string> = {
  brand: "Marka adı",
  corpus: "Başka ürünlerde böyle",
  rule: "Türkçe kelime değil",
};

type View = "strong" | "all" | "rule";

export function NameCaseReview() {
  const [data, setData] = React.useState<{ suggestions: NameCaseSuggestion[]; ignored: string[]; fixedCount: number } | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [push, setPush] = React.useState(false);
  const [view, setView] = React.useState<View>("strong");
  const [showIgnored, setShowIgnored] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    try { setData(await loadNameCaseSuggestions()); }
    catch (e) { toast.error(`Öneriler yüklenemedi: ${(e as Error).message}`); }
    finally { setLoading(false); }
  }, []);
  React.useEffect(() => { void load(); }, [load]);

  const strong = (s: NameCaseSuggestion) => s.reasons.some((r) => r !== "rule");
  const rows = React.useMemo(() => (data?.suggestions ?? []).filter((s) => view === "all" || (view === "strong" ? strong(s) : !strong(s))), [data, view]);
  const counts = React.useMemo(() => {
    const list = data?.suggestions ?? [];
    return { strong: list.filter(strong).length, rule: list.filter((s) => !strong(s)).length, all: list.length };
  }, [data]);

  const toggle = (w: string) => setSelected((cur) => { const n = new Set(cur); if (n.has(w)) n.delete(w); else n.add(w); return n; });
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.word));
  const toggleAll = () => setSelected((cur) => {
    const n = new Set(cur);
    if (allSelected) rows.forEach((r) => n.delete(r.word)); else rows.forEach((r) => n.add(r.word));
    return n;
  });

  async function approve(list: NameCaseSuggestion[]) {
    if (!list.length) return;
    const cards = list.reduce((a, s) => a + s.cards, 0);
    const pub = list.reduce((a, s) => a + s.published, 0);
    const head = list.length === 1 ? `"${list[0].display}" → "${list[0].suggestion}" yapılsın mı?` : `${list.length} kelime düzeltilsin mi?`;
    const text = `${cards} ürün kartının adı düzeltilir. Düzeltme sözlüğe eklenir; XML bir sonraki turda eski yazımı geri getirmez.`
      + (push && pub ? ` Yayındaki ${pub} ürünün adı sitelere de gönderilir (WooCommerce'te ürün adresi değişmez).` : pub ? ` Sitelerdeki ${pub} ürünün adı şimdilik DEĞİŞMEZ.` : "");
    if (!(await confirmDialog({ title: head, text, confirmText: "Düzelt" }))) return;
    setBusy(true);
    try {
      const r = await approveNameCaseFixes(list.map((s) => ({ word: s.word, suggestion: s.suggestion })), push);
      if (!r.ok) { toast.error(r.error ?? "Düzeltilemedi."); return; }
      toast.success(`${r.cards} kartın adı düzeltildi${r.queuedForSites ? `, ${r.queuedForSites} ürün sitelere gönderilecek` : ""}.`);
      setSelected(new Set());
      await load();
    } catch (e) { toast.error(`Düzeltilemedi: ${(e as Error).message}`); }
    finally { setBusy(false); }
  }

  async function ignore(words: string[]) {
    if (!words.length) return;
    setBusy(true);
    try {
      const r = await ignoreNameCase(words);
      if (!r.ok) { toast.error(r.error ?? "Yoksayılamadı."); return; }
      toast.success(words.length === 1 ? "Yoksayıldı; bu kelime bir daha önerilmeyecek." : `${words.length} kelime yoksayıldı.`);
      setSelected(new Set());
      await load();
    } catch (e) { toast.error(`Yoksayılamadı: ${(e as Error).message}`); }
    finally { setBusy(false); }
  }

  async function unignore(word: string) {
    setBusy(true);
    try {
      const r = await unignoreNameCase([word]);
      if (!r.ok) { toast.error(r.error ?? "Geri alınamadı."); return; }
      await load();
    } catch (e) { toast.error(`Geri alınamadı: ${(e as Error).message}`); }
    finally { setBusy(false); }
  }

  const columns: SimpleColumn<NameCaseSuggestion>[] = [
    {
      id: "sel", header: "", hideable: false, className: "w-8",
      cell: (r) => <input type="checkbox" aria-label={`${r.display} seç`} checked={selected.has(r.word)} onChange={() => toggle(r.word)} />,
    },
    {
      id: "word", header: "Düzeltme", sortValue: (r) => r.word,
      cell: (r) => (
        <span className="whitespace-nowrap font-medium">
          <span className="text-red-600 line-through decoration-red-300">{r.display}</span>
          <span className="mx-1.5 text-muted-foreground">→</span>
          <span className="text-emerald-700">{r.suggestion}</span>
        </span>
      ),
    },
    { id: "cards", header: "Ürün", sortValue: (r) => r.cards, cell: (r) => r.cards.toLocaleString("tr-TR") },
    { id: "published", header: "Yayında", sortValue: (r) => r.published, cell: (r) => r.published ? r.published.toLocaleString("tr-TR") : <span className="text-muted-foreground">—</span> },
    {
      id: "reasons", header: "Neden", sortValue: (r) => r.evidence,
      cell: (r) => (
        <div className="flex flex-wrap gap-1">
          {r.reasons.map((x) => (
            <Badge key={x} variant={x === "rule" ? "outline" : "secondary"} title={x === "corpus" ? `"${r.suggestion}" yazımı başka adlarda ${r.evidence} kez geçiyor` : undefined}>
              {REASON[x]}{x === "corpus" ? ` (${r.evidence})` : ""}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      id: "samples", header: "Örnek ürünler",
      cell: (r) => <div className="max-w-[420px] space-y-0.5 text-xs text-muted-foreground">{r.samples.map((s, i) => <div key={i} className="truncate" title={s}>{s}</div>)}</div>,
    },
    {
      id: "actions", header: "", hideable: false,
      cell: (r) => (
        <div className="flex justify-end gap-1">
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => approve([r])} title="Bu düzeltmeyi uygula"><Check /> Düzelt</Button>
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => ignore([r.word])} title="Bu kelimeyi bir daha önerme"><X /> Yoksay</Button>
        </div>
      ),
    },
  ];

  const selList = (data?.suggestions ?? []).filter((s) => selected.has(s.word));

  return (
    <div className="space-y-4">
      <div className="rounded-lg border bg-card p-4 text-sm">
        <p>
          XML&apos;den BÜYÜK HARFLE gelen adlar küçültülürken yabancı kelimelerdeki &quot;I&quot; harfi &quot;ı&quot; olmuştu
          (Eddıng, Casıo, Scrıkss). Aşağıda bu kelimeler ürün ürün değil <b>kelime kelime</b> listelenir; düzeltme o kelimenin
          geçtiği tüm kartlara uygulanır ve sözlüğe eklenir, XML sonraki turda eski yazımı geri getirmez (ad kilidi gerekmez).
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Switch id="nc-push" checked={push} onCheckedChange={setPush} />
          <Label htmlFor="nc-push" className="font-normal">Yayındaki ürünlerin adını sitelere de gönder</Label>
          <span className="text-xs text-muted-foreground">
            WooCommerce&apos;te ürün adresi (URL) değişmez, yalnız başlık düzelir. SmartStore sitelerinde ad değişince ürün adresi yeniden üretilebilir.
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {([["strong", "Güçlü kanıtlı", counts.strong], ["rule", "Yalnız kurala göre", counts.rule], ["all", "Tümü", counts.all]] as const).map(([k, label, n]) => (
          <Button key={k} type="button" size="sm" variant={view === k ? "secondary" : "ghost"} onClick={() => setView(k)}>{label} ({n})</Button>
        ))}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" disabled={busy || !rows.length} onClick={toggleAll}>{allSelected ? "Seçimi kaldır" : `Görünenleri seç (${rows.length})`}</Button>
          <Button type="button" size="sm" disabled={busy || !selList.length} onClick={() => approve(selList)}>
            {busy ? <Loader2 className="animate-spin" /> : <Check />} Seçilenleri düzelt ({selList.length})
          </Button>
          <Button type="button" size="sm" variant="ghost" disabled={busy || !selList.length} onClick={() => ignore(selList.map((s) => s.word))}><X /> Seçilenleri yoksay</Button>
        </div>
      </div>

      {loading && !data ? (
        <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Ürün adları taranıyor…</div>
      ) : (
        <SimpleGrid
          columns={columns}
          rows={rows}
          getRowId={(r) => r.word}
          searchText={(r) => `${r.display} ${r.suggestion} ${r.samples.join(" ")}`}
          searchPlaceholder="Kelime ya da ürün adı ara…"
          emptyText="Düzeltilecek yazım hatası bulunamadı."
        />
      )}

      {!!data?.ignored.length && (
        <div className="rounded-lg border p-3 text-sm">
          <button type="button" className="font-medium underline-offset-2 hover:underline" onClick={() => setShowIgnored((v) => !v)}>
            Yoksayılan kelimeler ({data.ignored.length})
          </button>
          {showIgnored && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {data.ignored.map((w) => (
                <span key={w} className="inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs">
                  {w}
                  <button type="button" disabled={busy} onClick={() => unignore(w)} title="Yeniden öner" className="text-muted-foreground hover:text-foreground"><RotateCcw className="size-3" /></button>
                </span>
              ))}
            </div>
          )}
        </div>
      )}
      {!!data?.fixedCount && <p className="text-xs text-muted-foreground">Sözlükte {data.fixedCount} onaylı kelime düzeltmesi var; yeni gelen XML adlarına da otomatik uygulanır.</p>}
    </div>
  );
}
