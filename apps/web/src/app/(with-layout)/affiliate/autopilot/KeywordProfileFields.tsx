"use client";
// Anahtar Kelime Planlayıcı profili: boş alan filtre uygulamaz. Değişiklik sonraki saatlik çalışmada uygulanır.
import React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { KeywordCompetition, KeywordProfile, KeywordRangeKey } from "@/lib/affiliate/keywordProfile";

const ROWS: { key: KeywordRangeKey; label: string; step?: string }[] = [
  { key: "volume", label: "Aylık ortalama arama" },
  { key: "competitionIndex", label: "Rekabet endeksi (0–100)" },
  { key: "change3m", label: "Son 3 ay değişimi (%)" },
  { key: "changeYoy", label: "Yıllık değişim (%)" },
  { key: "lowBid", label: "Sayfa üstü teklif, düşük", step: "0.01" },
  { key: "highBid", label: "Sayfa üstü teklif, yüksek", step: "0.01" },
  { key: "avgCpc", label: "Ortalama TBM", step: "0.01" },
  { key: "words", label: "Kelime sayısı" },
];
const COMPETITION: { key: KeywordCompetition; label: string }[] = [{ key: "LOW", label: "Düşük" }, { key: "MEDIUM", label: "Orta" }, { key: "HIGH", label: "Yüksek" }];

export function KeywordProfileFields({ value, onChange }: { value: KeywordProfile; onChange: (v: KeywordProfile) => void }) {
  const setRange = (key: KeywordRangeKey, side: "min" | "max", raw: string) => onChange({ ...value, [key]: { ...value[key], [side]: raw === "" ? null : Number(raw) } });
  return (
    <div className="space-y-3 rounded-md border p-3">
      <div>
        <p className="text-sm font-medium">Kelime profili</p>
        <p className="text-xs text-muted-foreground">Google Anahtar Kelime Planlayıcı ölçütleri. Boş bıraktığınız alan filtrelemez. Teklifler Google Ads hesabınızın para birimindedir.</p>
      </div>
      <div className="space-y-2">
        {ROWS.map((r) => (
          <div key={r.key} className="grid grid-cols-[1fr_5.5rem_5.5rem] items-center gap-2">
            <Label className="text-xs font-normal" htmlFor={`kp-${r.key}-min`}>{r.label}</Label>
            <Input id={`kp-${r.key}-min`} type="number" step={r.step ?? "1"} placeholder="En az" aria-label={`${r.label}, en az`} value={value[r.key].min ?? ""} onChange={(e) => setRange(r.key, "min", e.target.value)} />
            <Input type="number" step={r.step ?? "1"} placeholder="En çok" aria-label={`${r.label}, en çok`} value={value[r.key].max ?? ""} onChange={(e) => setRange(r.key, "max", e.target.value)} />
          </div>
        ))}
      </div>
      <fieldset className="flex flex-wrap items-center gap-3 text-sm">
        <legend className="mb-1 text-xs">Rekabet</legend>
        {COMPETITION.map((c) => (
          <label key={c.key} className="flex items-center gap-1.5">
            <input type="checkbox" checked={value.competition.includes(c.key)} onChange={(e) => onChange({ ...value, competition: e.target.checked ? [...value.competition, c.key] : value.competition.filter((x) => x !== c.key) })} />
            {c.label}
          </label>
        ))}
      </fieldset>
      <div className="space-y-1">
        <Label htmlFor="kp-inc" className="text-xs font-normal">İçermeli (virgülle; biri yeterli)</Label>
        <Input id="kp-inc" value={value.include} onChange={(e) => onChange({ ...value, include: e.target.value })} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="kp-exc" className="text-xs font-normal">İçermemeli (virgülle)</Label>
        <Input id="kp-exc" value={value.exclude} onChange={(e) => onChange({ ...value, exclude: e.target.value })} />
      </div>
    </div>
  );
}
