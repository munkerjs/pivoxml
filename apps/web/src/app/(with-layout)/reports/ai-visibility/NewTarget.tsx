"use client";
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { createTarget } from "./actions";

export function NewTarget({ channels }: { channels: { id: string; name: string; storeUrl: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [channelId, setChannelId] = React.useState("");
  const [aliases, setAliases] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const save = async () => {
    if (!channelId) { toast.error("Bir site seçin."); return; }
    setSaving(true);
    const r = await createTarget(channelId, aliases.split(",").map((s) => s.trim()).filter(Boolean));
    setSaving(false);
    if (r.ok && r.id) { toast.success("Hedef oluşturuldu"); setOpen(false); router.push(`/reports/ai-visibility/${r.id}`); }
    else toast.error(r.error ?? "Oluşturulamadı");
  };

  return (
    <>
      <Button onClick={() => setOpen(true)}><Plus className="size-4" /> Site Ekle</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="AI Görünürlük — Site Ekle" className="max-w-md">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Site</Label>
            <SearchSelect value={channelId} onChange={setChannelId} options={channels.map((c) => ({ value: c.id, label: `${c.name} (${c.storeUrl})` }))} placeholder="Site seçin…" />
          </div>
          <div className="space-y-1.5">
            <Label>Marka Adları (virgülle)</Label>
            <Input value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="ör. Acme, Acme Store" />
            <p className="text-xs text-muted-foreground">Cevaplarda bu adlar aranır. Domain, sitenin adresinden otomatik alınır.</p>
          </div>
          <div className="flex justify-end gap-2 border-t pt-4">
            <Button variant="outline" onClick={() => setOpen(false)}>Vazgeç</Button>
            <Button disabled={saving} onClick={save}>{saving ? "Oluşturuluyor…" : "Oluştur"}</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
