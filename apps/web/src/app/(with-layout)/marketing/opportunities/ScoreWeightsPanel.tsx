"use client";
import React from "react";
import { toast } from "sonner";
import { SlidersHorizontal, Loader2, RotateCcw } from "lucide-react";
import type { OpportunityWeights } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveOpportunityWeights } from "./actions";

const DEFAULTS: OpportunityWeights = { profit: 35, dataQuality: 25, stockStability: 20, priceStability: 10, penaltyNoVat: 10, penaltyNoCategory: 10, penaltyNoBarcode: 5 };
const POS: { k: keyof OpportunityWeights; label: string }[] = [
  { k: "profit", label: "Kâr potansiyeli" }, { k: "dataQuality", label: "Veri kalitesi" },
  { k: "stockStability", label: "Stok istikrarı" }, { k: "priceStability", label: "Fiyat istikrarı" },
];
const PEN: { k: keyof OpportunityWeights; label: string }[] = [
  { k: "penaltyNoVat", label: "KDV yok cezası" }, { k: "penaltyNoCategory", label: "Kategori yok cezası" }, { k: "penaltyNoBarcode", label: "Barkod yok cezası" },
];

export function ScoreWeightsPanel({ initial, onSaved }: { initial: OpportunityWeights; onSaved: (w: OpportunityWeights) => void }) {
  const [open, setOpen] = React.useState(false);
  const [w, setW] = React.useState<OpportunityWeights>(initial);
  const [busy, setBusy] = React.useState(false);
  const set = (k: keyof OpportunityWeights, v: string) => setW((s) => ({ ...s, [k]: Number(v) || 0 }));
  const save = async () => {
    setBusy(true);
    const r = await saveOpportunityWeights(w);
    setBusy(false);
    if (r.ok) { toast.success("Ağırlıklar kaydedildi"); onSaved(r.weights); }
    else toast.error(r.error);
  };
  return (
    <div className="rounded-lg border">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 px-3 py-2.5 text-sm font-medium hover:bg-muted/40">
        <SlidersHorizontal className="size-4 text-muted-foreground" /> Skor Ağırlıkları
        <span className="ml-auto text-xs text-muted-foreground">{open ? "gizle" : "düzenle"}</span>
      </button>
      {open && (
        <div className="space-y-3 border-t p-3">
          <p className="text-xs text-muted-foreground">Pozitif ağırlıklar 100&apos;e normalize edilir (göreli önem). Cezalar skordan sabit puan düşer.</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {POS.map(({ k, label }) => (
              <div key={k} className="space-y-1"><Label className="text-xs">{label}</Label><Input type="number" value={w[k]} onChange={(e) => set(k, e.target.value)} /></div>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-3">
            {PEN.map(({ k, label }) => (
              <div key={k} className="space-y-1"><Label className="text-xs">{label}</Label><Input type="number" value={w[k]} onChange={(e) => set(k, e.target.value)} /></div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setW(DEFAULTS)}><RotateCcw className="size-4" /> Varsayılana dön</Button>
            <Button type="button" size="sm" disabled={busy} onClick={save}>{busy ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button>
          </div>
        </div>
      )}
    </div>
  );
}
