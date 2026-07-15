"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { listPublishTargets, bulkPublishManual } from "../../msc/actions";
import { bulkConvertToMsc } from "../../feeds/products/mscActions";
import type { Margin } from "./actions";

export function BuildStoreModal({ ids, margin, onDone, onClose }: { ids: string[]; margin: Margin; onDone: () => void; onClose: () => void }) {
  const [targets, setTargets] = React.useState<{ id: string; name: string; type: string }[]>([]);
  const [channel, setChannel] = React.useState("");
  const [mType, setMType] = React.useState<Margin["type"]>(margin.type);
  const [mValue, setMValue] = React.useState(String(margin.value));
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { listPublishTargets().then(setTargets).catch(() => {}); }, []);
  const run = async () => {
    if (!channel) { toast.error("Bir site seçin"); return; }
    setBusy(true);
    const conv = await bulkConvertToMsc(ids, { type: mType, value: Number(mValue) || 0 });
    if (conv.error) { setBusy(false); toast.error(conv.error); return; }
    const pub = await bulkPublishManual(conv.mscIds, channel);
    setBusy(false);
    if (pub.ok) { toast.success(`${conv.created} ürün işleme alındı, ${pub.published} yayınlandı${pub.failed ? `, ${pub.failed} başarısız` : ""}`); onDone(); }
    else toast.error(pub.error ?? "Yayınlanamadı");
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{ids.length} ürün, hedef marjla işleme alınıp seçilen siteye yayınlanacak.</p>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1"><Label>Marj Tipi</Label>
          <SearchSelect value={mType} onChange={(v) => setMType(v as Margin["type"])} options={[{ value: "percent", label: "Yüzde (%)" }, { value: "multiplier", label: "Katına (×)" }, { value: "fixed", label: "Sabit (₺)" }]} />
        </div>
        <div className="space-y-1"><Label>Değer</Label><Input type="number" value={mValue} onChange={(e) => setMValue(e.target.value)} /></div>
      </div>
      <div className="space-y-1"><Label>Hedef Site</Label>
        <SearchSelect value={channel} onChange={setChannel} options={targets.map((t) => ({ value: t.id, label: `${t.name} (${t.type === "smartstore" ? "SmartStore" : "WooCommerce"})` }))} allLabel="— Site seçin —" placeholder="Site" />
      </div>
      <div className="flex justify-end gap-2 border-t pt-3">
        <Button variant="outline" onClick={onClose} disabled={busy}>Vazgeç</Button>
        <Button onClick={run} disabled={busy || !channel}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Store className="size-4" />} Kur ve Yayınla</Button>
      </div>
    </div>
  );
}
