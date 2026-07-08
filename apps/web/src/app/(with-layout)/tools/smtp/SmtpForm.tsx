"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Save, Send, Mail } from "lucide-react";
import type { SmtpSettingsRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { saveSmtp, sendSmtpTest } from "./actions";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";

export function SmtpForm({ initial }: { initial: SmtpSettingsRow | null }) {
  const [f, setF] = React.useState({
    host: initial?.host ?? "", port: String(initial?.port ?? 587), secure: initial?.secure ?? false,
    username: initial?.username ?? "", password: "", fromName: initial?.fromName ?? "", fromEmail: initial?.fromEmail ?? "",
    active: initial?.active ?? false,
  });
  const [hasPassword, setHasPassword] = React.useState(initial?.hasPassword ?? false);
  const [busy, setBusy] = React.useState<"save" | "test" | null>(null);
  const [testTo, setTestTo] = React.useState("");
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));

  const save = async () => {
    setBusy("save");
    const r = await saveSmtp({
      host: f.host, port: parseInt(f.port) || 587, secure: f.secure,
      username: f.username || null, password: f.password || undefined,
      fromName: f.fromName || null, fromEmail: f.fromEmail || null, active: f.active,
    });
    setBusy(null);
    if (r.ok) { toast.success("SMTP ayarları kaydedildi"); if (f.password) setHasPassword(true); setF((s) => ({ ...s, password: "" })); }
    else toast.error(r.error ?? "Kaydedilemedi");
  };
  const test = async () => {
    setBusy("test");
    const r = await sendSmtpTest(testTo);
    setBusy(null);
    if (r.ok) toast.success(`Test maili gönderildi → ${testTo}`); else toast.error(r.error ?? "Gönderilemedi");
  };

  return (
    <div className="max-w-2xl space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2"><Label>SMTP Sunucu (host) *</Label><Input value={f.host} onChange={(e) => set("host", e.target.value)} placeholder="ör. smtp.gmail.com" /></div>
        <div className="space-y-1.5"><Label>Port</Label>
          <select className={sel} value={f.port + (f.secure ? "|s" : "")} onChange={(e) => { const [p, s] = e.target.value.split("|"); setF((x) => ({ ...x, port: p, secure: s === "s" })); }}>
            <option value="587">587 (STARTTLS)</option>
            <option value="465|s">465 (SSL/TLS)</option>
            <option value="25">25 (şifresiz)</option>
            <option value={f.port + (f.secure ? "|s" : "")}>{f.port} (özel)</option>
          </select>
        </div>
        <div className="flex items-end gap-2 pb-1"><Switch checked={f.secure} onCheckedChange={(v) => set("secure", v)} /><Label>SSL/TLS (465)</Label></div>
        <div className="space-y-1.5"><Label>Kullanıcı Adı</Label><Input value={f.username} onChange={(e) => set("username", e.target.value)} autoComplete="off" placeholder="genelde e-posta adresi" /></div>
        <div className="space-y-1.5"><Label>Parola</Label><Input type="password" value={f.password} onChange={(e) => set("password", e.target.value)} autoComplete="new-password" placeholder={hasPassword ? "Değiştirmek için yeni girin (boş = korunur)" : ""} /></div>
        <div className="space-y-1.5"><Label>Gönderen Adı</Label><Input value={f.fromName} onChange={(e) => set("fromName", e.target.value)} placeholder="ör. Mağazam" /></div>
        <div className="space-y-1.5"><Label>Gönderen E-posta</Label><Input type="email" value={f.fromEmail} onChange={(e) => set("fromEmail", e.target.value)} placeholder="ör. siparis@magazam.com" /></div>
      </div>

      <div className="flex items-center gap-2 rounded-lg border p-3">
        <Switch checked={f.active} onCheckedChange={(v) => set("active", v)} />
        <div><div className="text-sm font-medium">Aktif</div><p className="text-xs text-muted-foreground">Açıkken sistem e-postaları (ör. tedarikçi sipariş maili) bu SMTP ile gönderilir.</p></div>
      </div>

      <div className="flex justify-end border-t pt-3">
        <Button onClick={save} disabled={busy !== null}>{busy === "save" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet</Button>
      </div>

      <div className="rounded-lg border bg-muted/20 p-3">
        <p className="mb-2 flex items-center gap-1.5 text-sm font-medium"><Mail className="size-4 text-primary" /> Test Maili Gönder</p>
        <p className="mb-2 text-xs text-muted-foreground">Kaydedilmiş ayarlarla bir test e-postası gönderir. (Önce Kaydet.)</p>
        <div className="flex gap-2">
          <Input type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="alici@ornek.com" className="max-w-xs" />
          <Button variant="outline" onClick={test} disabled={busy !== null || !testTo.trim()}>{busy === "test" ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Gönder</Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Parola şifrelenerek saklanır ve bir daha görüntülenmez.</p>
    </div>
  );
}
