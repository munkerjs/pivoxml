"use client";
import React, { useState } from "react";
import { toast } from "sonner";
import { Send, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { NotificationLevel } from "@velocity/db";
import { sendAdminNotification } from "./actions";

const sel = "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm outline-none focus-visible:ring-1 focus-visible:ring-ring";

export function SendForm({ tenants }: { tenants: { id: string; name: string }[] }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [level, setLevel] = useState<NotificationLevel>("info");
  const [target, setTarget] = useState<"all" | "tenants">("all");
  const [tenantIds, setTenantIds] = useState<string[]>([]);
  const [sending, setSending] = useState(false);

  const toggleTenant = (id: string) =>
    setTenantIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const submit = async () => {
    setSending(true);
    try {
      const r = await sendAdminNotification({ title, body, level, target, tenantIds });
      if (r.ok) {
        toast.success(`Bildirim gönderildi — ${r.count} müşteri`);
        setTitle(""); setBody(""); setTenantIds([]);
      } else toast.error(r.error ?? "Gönderilemedi");
    } finally { setSending(false); }
  };

  return (
    <div className="max-w-2xl space-y-4">
      <div className="space-y-1.5">
        <Label>Başlık *</Label>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Örn. Planlı bakım duyurusu" />
      </div>
      <div className="space-y-1.5">
        <Label>Mesaj</Label>
        <textarea className={`${sel} h-24 py-2`} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Bildirim içeriği…" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Seviye</Label>
          <select className={sel} value={level} onChange={(e) => setLevel(e.target.value as NotificationLevel)}>
            <option value="info">Bilgi</option>
            <option value="success">Başarı</option>
            <option value="warning">Uyarı</option>
            <option value="error">Hata / Kritik</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label>Hedef</Label>
          <select className={sel} value={target} onChange={(e) => setTarget(e.target.value as "all" | "tenants")}>
            <option value="all">Tüm müşteriler ({tenants.length})</option>
            <option value="tenants">Belirli müşteriler</option>
          </select>
        </div>
      </div>

      {target === "tenants" && (
        <div className="space-y-1.5">
          <Label>Müşteri seç ({tenantIds.length} seçili)</Label>
          <div className="max-h-64 space-y-1 overflow-y-auto rounded-md border p-2">
            {tenants.length === 0 && <p className="p-2 text-sm text-muted-foreground">Müşteri yok.</p>}
            {tenants.map((t) => (
              <label key={t.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent/50">
                <input type="checkbox" checked={tenantIds.includes(t.id)} onChange={() => toggleTenant(t.id)} className="size-4" />
                {t.name}
              </label>
            ))}
          </div>
        </div>
      )}

      <p className="text-xs text-muted-foreground">Bildirim, seçilen müşteri(ler)deki tüm kullanıcılara gönderilir ve zil ikonunda görünür.</p>
      <Button onClick={submit} disabled={sending || !title.trim()}>
        {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Gönder
      </Button>
    </div>
  );
}
